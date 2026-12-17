import { Router, Response } from 'express';
import type { NamedRouteRequest as Request } from '../types/namedRouteRequest';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';
import { mediaProviderForRoom } from '../services/mediaProvider';
import { createLiveKitRoom, deleteLiveKitRoom } from '../services/livekit';
import { hashNewPassword, isBcryptPasswordWithinLimit } from '../services/passwordPolicy';

const router = Router();

type SafeRoomRow = {
  id: string;
  title: string;
  description: string | null;
  creator_id: number;
  created_at: Date | string;
  ended_at: Date | string | null;
  is_locked: boolean | number;
};

function safeRoomDetails(room: SafeRoomRow) {
  return {
    id: room.id,
    title: room.title,
    description: room.description,
    creator_id: room.creator_id,
    created_at: room.created_at,
    ended_at: room.ended_at,
    is_locked: Boolean(room.is_locked),
  };
}

// Create a new meeting room
router.post('/', async (req: Request, res: Response) => {
  try {
    const { title, description, password } = req.body;
    if (password != null && typeof password !== 'string') {
      return res.status(400).json({ error: 'Meeting password must be text' });
    }
    const normalizedPassword = typeof password === 'string' ? password.trim() : '';
    if (!isBcryptPasswordWithinLimit(normalizedPassword)) {
      return res.status(400).json({ error: 'Meeting password must be at most 72 UTF-8 bytes' });
    }
    const roomId = uuidv4();
    const userId = req.userId;

    let passwordHash = null;
    if (normalizedPassword.length > 0) {
      passwordHash = await hashNewPassword(normalizedPassword);
    }

    const result = await pool.query(
      'INSERT INTO rooms (id, title, description, creator_id, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id, title, description, creator_id, created_at, ended_at',
      [roomId, title || 'Untitled Meeting', description || '', userId, passwordHash]
    );

    try {
      await createLiveKitRoom(roomId);
    } catch (error) {
      await pool.query('DELETE FROM rooms WHERE id = $1', [roomId]);
      throw error;
    }

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create room error:', error);
    res.status(500).json({ error: 'Failed to create room' });
  }
});

// The join screen needs provider/status before a guest can request admission.
// Keep this separate from the owner/admitted-only room details response.
router.get('/:roomId/bootstrap', async (req: Request, res: Response) => {
  try {
    const { roomId } = req.params;
    const result = await pool.query<{ creator_id: number; ended_at: Date | string | null }>(
      'SELECT creator_id, ended_at FROM rooms WHERE id = $1',
      [roomId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Room not found' });
    }

    return res.json({
      media_provider: mediaProviderForRoom(roomId),
      ended_at: result.rows[0].ended_at,
      is_creator: String(result.rows[0].creator_id) === String(req.userId),
    });
  } catch (error) {
    console.error('Get room bootstrap error:', error);
    return res.status(500).json({ error: 'Failed to get room bootstrap' });
  }
});

// Get room details only for the creator or an admitted participant.
router.get('/:roomId', async (req: Request, res: Response) => {
  try {
    const { roomId } = req.params;
    const userId = req.userId;

    const result = await pool.query<SafeRoomRow & { waiting_status: string | null }>(
      `SELECT rooms.id, rooms.title, rooms.description, rooms.creator_id,
              rooms.created_at, rooms.ended_at, rooms.is_locked,
              meeting_waiting_participants.status AS waiting_status
       FROM rooms
       LEFT JOIN meeting_waiting_participants
         ON meeting_waiting_participants.room_id = rooms.id
        AND meeting_waiting_participants.user_id = $2
       WHERE rooms.id = $1`,
      [roomId, userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Room not found' });
    }

    const room = result.rows[0];
    if (String(room.creator_id) !== String(userId) && room.waiting_status !== 'approved') {
      return res.status(403).json({ error: 'Waiting-room approval is required' });
    }

    const mediaProvider = mediaProviderForRoom(roomId);
    res.json({
      ...safeRoomDetails(room),
      media_provider: mediaProvider,
    });
  } catch (error) {
    console.error('Get room error:', error);
    res.status(500).json({ error: 'Failed to get room' });
  }
});

// Get user's rooms
router.get('/user/rooms', async (req: Request, res: Response) => {
  try {
    const userId = req.userId;

    const result = await pool.query<SafeRoomRow>(
      `SELECT id, title, description, creator_id, created_at, ended_at, is_locked
       FROM rooms WHERE creator_id = $1 ORDER BY created_at DESC`,
      [userId]
    );

    res.json(result.rows.map(safeRoomDetails));
  } catch (error) {
    console.error('Get user rooms error:', error);
    res.status(500).json({ error: 'Failed to get rooms' });
  }
});

// End a meeting room
router.post('/:roomId/end', async (req: Request, res: Response) => {
  try {
    const { roomId } = req.params;
    const userId = req.userId;

    // Check if user is the creator
    const result = await pool.query<{ creator_id: number }>('SELECT creator_id FROM rooms WHERE id = $1', [roomId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Room not found' });
    }

    const room = result.rows[0];
    if (String(room.creator_id) !== String(userId)) {
      return res.status(403).json({ error: 'Only room creator can end the meeting' });
    }

    // Disconnect all media participants before closing the durable room.
    await deleteLiveKitRoom(roomId);

    // Update room status to ended
    await pool.query('UPDATE rooms SET ended_at = NOW() WHERE id = $1', [roomId]);

    res.json({ message: 'Room ended successfully' });
  } catch (error) {
    console.error('End room error:', error);
    res.status(500).json({ error: 'Failed to end room' });
  }
});

export default router;
