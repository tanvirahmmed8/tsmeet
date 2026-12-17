'use client';

import React from "react"

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useMeetingMedia, type MeetingMediaProvider } from '@/hooks/useMeetingMedia';
import { getSessionUser } from '@/lib/browserSession';
import { fetchRoomBootstrap } from '@/lib/roomBootstrap';
import { MeetingMediaProvider as MeetingMediaBoundary, MeetingPlayback, MeetingVideo } from '@/components/meeting/meeting-media';
import { OverlayPortalContext } from '@/components/ui/overlay-portal';
import { toggleMeetingFullscreen } from '@/lib/meetingFullscreen';
import { useMeetingSounds } from '@/hooks/useMeetingSounds';
import { SOUND_LABELS, type MeetingSound } from '@/lib/meetingSounds';
import { Input } from '@/components/ui/input';
import { APP_NAME } from '@/lib/appConfig';
import { resolveBackgroundSelection, type BackgroundMode } from '@/lib/backgroundSelection';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Toaster } from '@/components/ui/sonner';
import { copyMeetingLinkWithFeedback } from '@/components/meeting/copy-meeting-link';
import { prepareBackgroundImage } from '@/lib/backgroundImageFile';
import { toast } from 'sonner';
import { describeRequestTime, latestRequest, trackFirstSeen, waitingSummary } from '@/lib/meetingRequests';
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  Share2,
  MessageSquare,
  Users,
  Settings,
  Copy,
  ChevronUp,
  ChevronDown,
  Pin,
  PinOff,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Image as ImageIcon,
  Sparkles,
  UserCheck,
  UserX,
  Hand,
  Crown,
  Volume2,
  GripVertical,
  Circle,
  Check,
  Pause,
  Play,
  Square,
  Signal,
  Shield,
  ShieldOff,
  Lock,
  LockOpen,
  UserMinus,
  Search,
  MoreHorizontal,
  UserPlus,
  PanelRight,
} from 'lucide-react';

interface Participant {
  id: string;
  name: string;
  socketId: string;
}

type RecordingSessionStatus =
  | 'idle'
  | 'awaiting_recorder'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'failed';

type OutputCapableVideoElement = HTMLVideoElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

function getSignalingServerUrl() {
  // Production signaling stays on the frontend origin. The HttpOnly session
  // cookie is host-scoped and cannot authenticate a WebSocket opened directly
  // against a different API subdomain.
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return window.location.origin;
  }
  const url = process.env.NEXT_PUBLIC_SIGNALING_SERVER || 'http://localhost:3002';
  return url.replace(/\/+$/, '');
}

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomId = params.roomId as string;
  const autoRecordEnabled = searchParams.get('autoRecord') === '1';

  // Keep the server render and the browser's first hydration render identical.
  // Browser-only identity is loaded after mount before media/signaling starts.
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('Guest');
  const [clientIdentityReady, setClientIdentityReady] = useState(false);

  const [hideSelf, setHideSelf] = useState(false);
  const [mirrorSelfView, setMirrorSelfView] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null); // 'local' | peerId | null
  const [layoutMode, setLayoutMode] = useState<'gallery' | 'spotlight' | 'sidebar'>('gallery');
  // Zoom-style: a newly started remote screen share takes the stage unless the
  // host has set a layout or this viewer dismissed it (pin, unpin, layout pick).
  const [screenShareFocus, setScreenShareFocus] = useState<{ peerId: string; dismissed: boolean } | null>(null);
  const previousScreenSharersRef = useRef<string[]>([]);
  const [fullscreenControlsHidden, setFullscreenControlsHidden] = useState(false);
  const controlBarRef = useRef<HTMLDivElement | null>(null);
  const [galleryPeerOrder, setGalleryPeerOrder] = useState<string[]>([]);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
    const [hostPanelCompact, setHostPanelCompact] = useState(false);
  const [hostPanelPosition, setHostPanelPosition] = useState({ x: 0, y: 0 });
    const [isFullscreen, setIsFullscreen] = useState(false);
  const [displayName, setDisplayName] = useState(userName);
  const [needsName, setNeedsName] = useState(false);
  const [joinInitiated, setJoinInitiated] = useState(false);
  const [isCreator, setIsCreator] = useState(false);
  const [creatorChecked, setCreatorChecked] = useState(false);
  const [mediaProvider, setMediaProvider] = useState<MeetingMediaProvider>(null);
  const [guestSessionReady, setGuestSessionReady] = useState(false);
  const [guestSessionError, setGuestSessionError] = useState<string | null>(null);
  const [roomLookupError, setRoomLookupError] = useState<string | null>(null);
  const [guestSessionLoading, setGuestSessionLoading] = useState(false);

  const [activeSidebarTab, setActiveSidebarTab] = useState<"chat" | "participants" | "host" | null>(null);
  const [participantSearch, setParticipantSearch] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatSendingRef = useRef(false);
  const [messageInput, setMessageInput] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [videoSettingsOpen, setVideoSettingsOpen] = useState(false);
  const [soundSettingsOpen, setSoundSettingsOpen] = useState(false);
  const [soundPreview, setSoundPreview] = useState<MeetingSound>('chat');
  const [microphoneDevices, setMicrophoneDevices] = useState<MediaDeviceInfo[]>([]);
  const [speakerDevices, setSpeakerDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicrophoneId, setSelectedMicrophoneId] = useState<string>('default');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>('default');
  const [selectedCameraId, setSelectedCameraId] = useState<string>('default');
  const [audioSettingsError, setAudioSettingsError] = useState<string | null>(null);
  const [videoSettingsError, setVideoSettingsError] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const localThumbRef = useRef<HTMLVideoElement>(null);
  const stageVideoRef = useRef<HTMLVideoElement | null>(null);
  const [meetingRoot, setMeetingRoot] = useState<HTMLDivElement | null>(null);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const recordingSessionIdRef = useRef<string | null>(null);
  const recordingPollTimerRef = useRef<number | null>(null);
  const activeSpeakerRef = useRef<string | null>(null);
  const activeSpeakerLastSeenRef = useRef<number>(0);
  const hostPanelDraggingRef = useRef(false);
  const hostPanelDragOffsetRef = useRef({ x: 0, y: 0 });
  const draggedGalleryPeerRef = useRef<string | null>(null);

  const [recordingStatus, setRecordingStatus] = useState<RecordingSessionStatus>('idle');
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [showAutoRecordPrompt, setShowAutoRecordPrompt] = useState(false);
  const [autoRecordPromptHandled, setAutoRecordPromptHandled] = useState(false);
  const [showRecordingConsent, setShowRecordingConsent] = useState(false);

  const {
    livekitRoom,
    signalingInterrupted, recordingNotice, rosterReady,
    chatMessages, unreadChatCount, setChatReadState, chatError, sendMessage: sendChatMessage,
    localStream,
    localScreenStream,
    peers,
    error: webrtcError,
    isCameraOn,
    isMicOn,
    isScreenSharing,
    isScreenShareBusy,
    joinStatus,
    pendingRequests,
    isHost,
    unmuteRequests,
    isMutedByHost,
    unmuteRequested,
    raisedHands,
    isHandRaised,
    backgroundMode,
    backgroundImage,
    isLowDataMode,
    networkQuality,
    coHosts,
    promoteToCoHost,
    demoteFromCoHost,
    setBackgroundMode,
    setBackgroundImage,
    setIsLowDataMode,
    setParticipantVideoQuality,
    removeParticipant,
    isMeetingLocked,
    hostSpotlight,
    setHostSpotlightForParticipant,
    clearHostSpotlight,
    setHostLayout,
    setMeetingLocked,
    requestJoin,
    approveJoin,
    denyJoin,
    approveAll,
    hostMute,
    hostStopVideo,
    hostMuteAll,
    requestUnmute,
    approveUnmute,
    denyUnmute,
    transferHost,
    endMeeting,
    raiseHand,
    lowerHand,
    toggleCamera,
    toggleMicrophone,
    switchCameraInput,
    switchMicrophoneInput,
    toggleScreenShare,
    leaveRoom: leaveWebRTC,
    meetingEnded,
  } = useMeetingMedia(mediaProvider, roomId, userId, {
    signalingServer: getSignalingServerUrl(),
    userName,
    pinnedParticipantId: pinnedId,
    activeSpeakerId,
  });

  const isModerator = isHost || coHosts.has(userId);
  // Waiting-room and unmute requests must be visible without opening the
  // participants sheet and without relying on notification sounds.
  const visibleJoinRequests = isModerator ? pendingRequests : [];
  const visibleUnmuteRequests = isModerator ? unmuteRequests : [];
  const waiting = waitingSummary(visibleJoinRequests.length, visibleUnmuteRequests.length);
  const [requestSeenAt, setRequestSeenAt] = useState<Record<string, number>>({});
  useEffect(() => {
    const keys = [
      ...pendingRequests.map((request) => `join:${request.socketId}`),
      ...unmuteRequests.map((request) => `unmute:${request.socketId}`),
    ];
    setRequestSeenAt((current) => trackFirstSeen(current, keys, Date.now()));
  }, [pendingRequests, unmuteRequests]);
  const newestJoinRequest = latestRequest(visibleJoinRequests);
  const newestUnmuteRequest = latestRequest(visibleUnmuteRequests);
  const requestAnnouncement = newestJoinRequest
    ? `${newestJoinRequest.userData?.name || 'Guest'} is waiting to join`
    : newestUnmuteRequest
      ? `${newestUnmuteRequest.userData?.name || 'Participant'} is asking to unmute`
      : '';
  // Confirmation for actions that are hard to undo; routine moderation stays one click.
  const [moderationConfirm, setModerationConfirm] = useState<
    | { kind: 'remove' | 'transfer-host'; peerId: string; name: string }
    | { kind: 'mute-all' }
    | null
  >(null);
  const notificationSounds = useMeetingSounds(roomId, {
    approved: joinStatus === 'approved', ready: rosterReady,
    moderator: isHost || coHosts.has(userId), selfId: userId,
    participants: [...new Set(peers.filter((peer) => !('hidden' in peer && peer.hidden)).map((peer) => peer.userId || peer.peerId).filter((id) => id !== userId))],
    requests: pendingRequests.map((request) => request.userId || request.socketId),
    hands: raisedHands.map((hand) => hand.userId || hand.socketId),
    unread: unreadChatCount, interrupted: signalingInterrupted,
    ended: meetingEnded, recording: recordingNotice?.status || 'idle',
  }, livekitRoom);

  useEffect(() => {
    let cancelled = false;
    void getSessionUser().then((session) => {
      if (cancelled) return;
      const usable = session && (!session.guest || session.roomId === roomId);
      setUserId(usable ? session.id : crypto.randomUUID());
      setUserName(usable ? session.name : 'Guest');
      setDisplayName(usable ? session.name : '');
      setGuestSessionReady(Boolean(usable));
      setNeedsName(!usable);
      setClientIdentityReady(true);
    }).catch(() => {
      if (cancelled) return;
      setNeedsName(true);
      setGuestSessionError('Unable to verify your session. Check the connection and retry.');
    });
    return () => { cancelled = true; };
  }, [roomId]);

  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    video.srcObject = (isScreenSharing && localScreenStream ? localScreenStream : localStream) || null;
    if (video.srcObject) void video.play().catch(() => {
      // A browser may defer playback until the next user gesture.
    });
  }, [isScreenSharing, localScreenStream, localStream, pinnedId]);

  useEffect(() => {
    if (localThumbRef.current && localStream) {
      localThumbRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    const syncDevices = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const nextMicrophones = devices.filter(
          (device) => device.kind === 'audioinput' && device.deviceId.trim() !== ''
        );
        const nextSpeakers = devices.filter(
          (device) => device.kind === 'audiooutput' && device.deviceId.trim() !== ''
        );
        const nextCameras = devices.filter(
          (device) => device.kind === 'videoinput' && device.deviceId.trim() !== ''
        );
        setMicrophoneDevices(nextMicrophones);
        setSpeakerDevices(nextSpeakers);
        setCameraDevices(nextCameras);

        const activeMicDeviceId = localStream?.getAudioTracks()[0]?.getSettings().deviceId;
        const activeCameraDeviceId = localStream?.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeMicDeviceId) {
          setSelectedMicrophoneId(activeMicDeviceId);
        } else if (nextMicrophones.some((device) => device.deviceId === 'default')) {
          setSelectedMicrophoneId('default');
        } else if (nextMicrophones[0]?.deviceId) {
          setSelectedMicrophoneId(nextMicrophones[0].deviceId);
        }

        if (activeCameraDeviceId) {
          setSelectedCameraId(activeCameraDeviceId);
        } else if (nextCameras.some((device) => device.deviceId === 'default')) {
          setSelectedCameraId('default');
        } else if (nextCameras[0]?.deviceId) {
          setSelectedCameraId(nextCameras[0].deviceId);
        }

        if (!selectedSpeakerId) {
          if (nextSpeakers.some((device) => device.deviceId === 'default')) {
            setSelectedSpeakerId('default');
          } else if (nextSpeakers[0]?.deviceId) {
            setSelectedSpeakerId(nextSpeakers[0].deviceId);
          }
        }
      } catch (err) {
        console.error('Failed to enumerate audio devices:', err);
        setAudioSettingsError('Unable to load audio devices.');
        setVideoSettingsError('Unable to load camera devices.');
      }
    };

    syncDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', syncDevices);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', syncDevices);
    };
  }, [localStream, selectedSpeakerId]);

  useEffect(() => {
    if (!selectedSpeakerId) return;
    const applySpeakerSelection = async () => {
      const videoNodes = Array.from(document.querySelectorAll('video, audio')) as OutputCapableVideoElement[];
      await Promise.allSettled(
        videoNodes.map(async (node) => {
          if (typeof node.setSinkId !== 'function') return;
          await node.setSinkId(selectedSpeakerId);
        })
      );
    };

    applySpeakerSelection().catch((err) => {
      console.error('Failed to switch speaker output:', err);
      setAudioSettingsError('This browser does not allow changing speaker output here.');
    });
  }, [selectedSpeakerId, peers, pinnedId, localStream]);

  useEffect(() => {
    if (!clientIdentityReady || !userId) return;
    if (!guestSessionReady) {
      setNeedsName(true);
      setCreatorChecked(true);
      return;
    }

    setNeedsName(false);
    let cancelled = false;
    const loadRoom = async () => {
      try {
        const data = await fetchRoomBootstrap(roomId);
        if (cancelled) return;
        setRoomLookupError(null);
        setIsCreator(data.is_creator);
        if (data.ended_at) {
          setRoomLookupError('This meeting has ended.');
          return;
        }
        setMediaProvider(data.media_provider);
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load room data:', err);
        setRoomLookupError(err instanceof Error ? err.message : 'Unable to load this meeting');
      } finally {
        if (!cancelled) setCreatorChecked(true);
      }
    };

    void loadRoom();
    return () => { cancelled = true; };
  }, [roomId, userId, displayName, guestSessionReady, clientIdentityReady]);

  useEffect(() => {
    if (joinInitiated) return;
    if (!displayName.trim()) return;
    if (needsName) return;
    if (!creatorChecked || !mediaProvider) return;

    requestJoin({ userName: displayName.trim(), isHost: isCreator });
    setJoinInitiated(true);
  }, [displayName, needsName, isCreator, creatorChecked, joinInitiated, mediaProvider, requestJoin]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(meetingRoot && document.fullscreenElement === meetingRoot));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [meetingRoot]);

  // Zoom-style fullscreen: controls hide after inactivity and return on any input.
  // Disabled while a side panel (chat/host) is open so its controls stay reachable.
  const autoHideControls = isFullscreen && activeSidebarTab === null;
  useEffect(() => {
    if (!autoHideControls || !meetingRoot) {
      setFullscreenControlsHidden(false);
      return;
    }
    const IDLE_MS = 3000;
    let timer: number | undefined;
    const overlayOpen = () => Boolean(document.querySelector(
      '[data-radix-popper-content-wrapper], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
    ));
    const controlsInUse = () => {
      const bar = controlBarRef.current;
      return Boolean(bar && (bar.matches(':hover') || bar.querySelector(':focus-visible')));
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (overlayOpen() || controlsInUse()) {
          schedule();
          return;
        }
        setFullscreenControlsHidden(true);
      }, IDLE_MS);
    };
    const reveal = () => {
      setFullscreenControlsHidden(false);
      schedule();
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'focusin'] as const;
    events.forEach((name) => meetingRoot.addEventListener(name, reveal, { passive: true }));
    schedule();
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => meetingRoot.removeEventListener(name, reveal));
    };
  }, [autoHideControls, meetingRoot]);

  useEffect(() => {
    if (!meetingEnded) return;
    router.push('/dashboard');
  }, [meetingEnded, router]);

  useEffect(() => {
    // If the pinned participant left, clear the pin.
    if (!pinnedId || pinnedId === 'local') return;
    if (!peers.some((p) => p.peerId === pinnedId)) {
      setPinnedId(null);
      setLayoutMode('gallery');
    }
  }, [pinnedId, peers]);

  useEffect(() => {
    const peerIds = peers.map((peer) => peer.peerId);
    setGalleryPeerOrder((current) => [
      ...current.filter((peerId) => peerIds.includes(peerId)),
      ...peerIds.filter((peerId) => !current.includes(peerId)),
    ]);
  }, [peers]);

  useEffect(() => {
    if (pinnedId) return;

    const monitoredStreams: Array<{ id: string; stream: MediaStream }> = [];
    if (!hideSelf && localStream?.getAudioTracks().length) {
      monitoredStreams.push({ id: 'local', stream: localStream });
    }
    peers.forEach((peer) => {
      if (peer.stream?.getAudioTracks().length) {
        monitoredStreams.push({ id: peer.peerId, stream: peer.stream });
      }
    });

    if (monitoredStreams.length === 0) {
      activeSpeakerRef.current = null;
      setActiveSpeakerId(null);
      return;
    }

    const audioContext = new AudioContext();
    const analysers = monitoredStreams.map(({ id, stream }) => {
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      return {
        id,
        source,
        analyser,
        data: new Uint8Array(analyser.frequencyBinCount),
      };
    });

    let rafId = 0;
    const threshold = 22;
    const holdMs = 1200;

    const sampleLevels = () => {
      const now = performance.now();
      let loudestId: string | null = null;
      let loudestLevel = 0;

      analysers.forEach((entry) => {
        entry.analyser.getByteFrequencyData(entry.data);
        const level = entry.data.reduce((sum, value) => sum + value, 0) / entry.data.length;
        if (level > loudestLevel) {
          loudestLevel = level;
          loudestId = entry.id;
        }
      });

      if (loudestId && loudestLevel >= threshold) {
        activeSpeakerLastSeenRef.current = now;
        if (activeSpeakerRef.current !== loudestId) {
          activeSpeakerRef.current = loudestId;
          setActiveSpeakerId(loudestId);
        }
      } else if (activeSpeakerRef.current && now - activeSpeakerLastSeenRef.current > holdMs) {
        activeSpeakerRef.current = null;
        setActiveSpeakerId(null);
      }

      rafId = window.requestAnimationFrame(sampleLevels);
    };

    sampleLevels();

    return () => {
      window.cancelAnimationFrame(rafId);
      analysers.forEach((entry) => {
        entry.source.disconnect();
        entry.analyser.disconnect();
      });
      audioContext.close().catch(() => undefined);
    };
  }, [pinnedId, hideSelf, localStream, peers]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setHostPanelPosition((current) => {
      if (current.x !== 0 || current.y !== 0) return current;
      return {
        x: Math.max(window.innerWidth - 520, 16),
        y: Math.max(window.innerHeight - 240, 120),
      };
    });
  }, []);

  useEffect(() => {
    const clampHostPanel = () => {
      const panelWidth = hostPanelCompact ? 240 : 360;
      const panelHeight = 140;
      setHostPanelPosition((current) => ({
        x: Math.min(Math.max(12, current.x), Math.max(12, window.innerWidth - panelWidth - 12)),
        y: Math.min(Math.max(84, current.y), Math.max(84, window.innerHeight - panelHeight - 12)),
      }));
    };

    clampHostPanel();
    window.addEventListener('resize', clampHostPanel);
    return () => {
      window.removeEventListener('resize', clampHostPanel);
    };
  }, [hostPanelCompact]);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!hostPanelDraggingRef.current) return;
      const panelWidth = hostPanelCompact ? 240 : 360;
      const panelHeight = 140;
      const nextX = Math.min(
        Math.max(12, event.clientX - hostPanelDragOffsetRef.current.x),
        window.innerWidth - panelWidth - 12
      );
      const nextY = Math.min(
        Math.max(84, event.clientY - hostPanelDragOffsetRef.current.y),
        window.innerHeight - panelHeight - 12
      );
      setHostPanelPosition({ x: nextX, y: nextY });
    };

    const handleMouseUp = () => {
      hostPanelDraggingRef.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [hostPanelCompact]);

  const hostFocusedParticipantId = hostSpotlight
    ? hostSpotlight.participantUserId === userId
      ? 'local'
      : peers.find((peer) => peer.userId === hostSpotlight.participantUserId || peer.peerId === hostSpotlight.participantSocketId)?.peerId || null
    : null;
  const screenSharingKey = peers
    .filter((peer) => Boolean(peer.screenStream?.getVideoTracks().length))
    .map((peer) => peer.peerId)
    .join('|');
  useEffect(() => {
    const sharers = screenSharingKey ? screenSharingKey.split('|') : [];
    const previous = previousScreenSharersRef.current;
    previousScreenSharersRef.current = sharers;
    const started = sharers.find((id) => !previous.includes(id));
    setScreenShareFocus((current) => {
      if (started) return { peerId: started, dismissed: false };
      if (current && sharers.includes(current.peerId)) return current;
      return sharers[0] ? { peerId: sharers[0], dismissed: current?.dismissed ?? false } : null;
    });
  }, [screenSharingKey]);
  const autoScreenShareId = !hostSpotlight
    && screenShareFocus
    && !screenShareFocus.dismissed
    && screenSharingKey.split('|').includes(screenShareFocus.peerId)
    ? screenShareFocus.peerId
    : null;
  const dismissScreenShareFocus = () => {
    setScreenShareFocus((current) => (current && !current.dismissed ? { ...current, dismissed: true } : current));
  };
  // Priority: host layout > auto screen share > this viewer's own pin.
  const activePinnedId = hostSpotlight ? hostFocusedParticipantId : autoScreenShareId ?? pinnedId;
  const effectiveLayoutMode = hostSpotlight?.layout || (autoScreenShareId ? 'sidebar' : layoutMode);
  const hostSpotlightActive = Boolean(hostSpotlight);
  const canReorderGallery = !hostSpotlightActive && !pinnedId && effectiveLayoutMode === 'gallery';

  const getStageSelection = () => {
    if (activePinnedId) {
      return activePinnedId;
    }
    if (activeSpeakerId === 'local' && !hideSelf) {
      return 'local';
    }
    if (activeSpeakerId && peers.some((p) => p.peerId === activeSpeakerId)) {
      return activeSpeakerId;
    }
    if (!hideSelf) {
      return 'local';
    }
    return peers[0]?.peerId ?? null;
  };

  const stageSelection = getStageSelection();
  const pinnedPeer = stageSelection && stageSelection !== 'local'
    ? peers.find((p) => p.peerId === stageSelection)
    : undefined;
  const stageStream = stageSelection === 'local'
    ? localStream
    : pinnedPeer?.screenStream ?? pinnedPeer?.stream ?? null;
  const participantCount = peers.length + 1;
  const singleParticipantStage = !hostSpotlightActive && !activePinnedId && participantCount === 1 && !hideSelf;
  const stageVisible = Boolean(activePinnedId) || singleParticipantStage;
  const normalizedParticipantSearch = participantSearch.trim().toLowerCase();
  const filteredPeers = (normalizedParticipantSearch
    ? peers.filter((peer) => (peer.userData?.name || 'Participant').toLowerCase().includes(normalizedParticipantSearch))
    : peers
  ).slice().sort((a, b) =>
    Number(raisedHands.some((hand) => hand.socketId === b.peerId)) - Number(raisedHands.some((hand) => hand.socketId === a.peerId))
  );
  const orderedPeers = filteredPeers.slice().sort((a, b) => {
    const aOrder = galleryPeerOrder.indexOf(a.peerId);
    const bOrder = galleryPeerOrder.indexOf(b.peerId);
    return (aOrder < 0 ? Number.MAX_SAFE_INTEGER : aOrder) - (bOrder < 0 ? Number.MAX_SAFE_INTEGER : bOrder);
  });
  const showLocalParticipant = !normalizedParticipantSearch
    || 'you'.includes(normalizedParticipantSearch)
    || userName.toLowerCase().includes(normalizedParticipantSearch);
  const roomLabel = roomId.slice(0, 8);
  const stageLabel = hostSpotlight
    ? 'Spotlight for everyone'
    : autoScreenShareId
      ? `Viewing ${pinnedPeer?.userData?.name || 'Guest'}'s screen`
      : pinnedId ? (stageSelection === 'local' ? 'You' : 'Pinned participant') : null;
  const stageName = stageSelection === 'local'
    ? `You${isHost ? ' (Host)' : ''}`
    : pinnedPeer?.userData?.name || 'Guest';
  const stageMicOn = stageSelection === 'local'
    ? isMicOn
    : Boolean(pinnedPeer?.stream?.getAudioTracks().length);

  const toggleFullscreen = async () => {
    try {
      await toggleMeetingFullscreen(meetingRoot, document);
      setFullscreenError(null);
    } catch {
      setFullscreenError('Unable to enter fullscreen. Use your browser fullscreen option or try again.');
    }
  };

  const pinLocal = () => {
    if (hostSpotlightActive) return;
    dismissScreenShareFocus();
    setPinnedId('local'); setLayoutMode('spotlight');
  };
  const pinPeer = (peerId: string) => {
    if (hostSpotlightActive) return;
    dismissScreenShareFocus();
    setPinnedId(peerId); setLayoutMode('spotlight');
  };
  const unpin = () => {
    if (hostSpotlightActive) return;
    dismissScreenShareFocus();
    setPinnedId(null); setLayoutMode('gallery');
  };
  const moveGalleryPeer = (peerId: string, beforePeerId: string) => {
    if (!canReorderGallery || peerId === beforePeerId) return;
    setGalleryPeerOrder((current) => {
      const next = current.filter((id) => id !== peerId);
      const targetIndex = next.indexOf(beforePeerId);
      next.splice(targetIndex < 0 ? next.length : targetIndex, 0, peerId);
      return next;
    });
  };
  const chooseLayout = (mode: 'gallery' | 'spotlight' | 'sidebar') => {
    if (isHost) {
      if (mode === 'gallery') {
        dismissScreenShareFocus();
        setHostLayout('gallery');
        setPinnedId(null);
        setLayoutMode('gallery');
      } else {
        const targetSocketId = hostSpotlight?.participantSocketId
          || autoScreenShareId
          || (pinnedId && pinnedId !== 'local' ? pinnedId : undefined);
        setHostLayout(mode, targetSocketId);
      }
      return;
    }
    if (hostSpotlight) return;
    dismissScreenShareFocus();
    setLayoutMode(mode);
    if (mode === 'gallery') {
      setPinnedId(null);
      return;
    }

    if (autoScreenShareId) {
      setPinnedId(autoScreenShareId);
      return;
    }
    if (pinnedId) return;
    const target = activeSpeakerId && (activeSpeakerId === 'local' || peers.some((peer) => peer.peerId === activeSpeakerId))
      ? activeSpeakerId
      : !hideSelf
        ? 'local'
        : peers[0]?.peerId || null;
    if (target) setPinnedId(target);
  };
  const startHostPanelDrag = (event: React.MouseEvent<HTMLDivElement>) => {
    hostPanelDraggingRef.current = true;
    hostPanelDragOffsetRef.current = {
      x: event.clientX - hostPanelPosition.x,
      y: event.clientY - hostPanelPosition.y,
    };
    event.preventDefault();
  };

  useEffect(() => {
    const updateReadState = () => setChatReadState(activeSidebarTab === 'chat' && document.visibilityState === 'visible' && document.hasFocus());
    updateReadState();
    window.addEventListener('focus', updateReadState);
    window.addEventListener('blur', updateReadState);
    document.addEventListener('visibilitychange', updateReadState);
    return () => {
      window.removeEventListener('focus', updateReadState);
      window.removeEventListener('blur', updateReadState);
      document.removeEventListener('visibilitychange', updateReadState);
      setChatReadState(false);
    };
  }, [activeSidebarTab, setChatReadState]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() || chatSendingRef.current) return;
    const draft = messageInput;
    chatSendingRef.current = true;
    setChatSending(true);
    try {
      if (await sendChatMessage(draft)) setMessageInput((current) => current === draft ? '' : current);
    } finally {
      chatSendingRef.current = false;
      setChatSending(false);
    }
  };

  const leaveRoom = () => {
    leaveWebRTC();
    router.push('/dashboard');
  };

  const handleEndMeeting = () => {
    endMeeting();
  };

  const copyRoomLink = () => {
    void copyMeetingLinkWithFeedback(roomId);
  };

  useEffect(() => {
    // A participant can leave while their confirmation is open; never act on a stale target.
    if (moderationConfirm && moderationConfirm.kind !== 'mute-all' && !peers.some((peer) => peer.peerId === moderationConfirm.peerId)) {
      setModerationConfirm(null);
    }
  }, [moderationConfirm, peers]);

  // Confirmations opened from a menu item must return focus to the menu's trigger:
  // the item itself is unmounted once the menu closes.
  const confirmReturnFocusRef = useRef<HTMLElement | null>(null);
  const openModerationConfirm = (value: NonNullable<typeof moderationConfirm>) => {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const triggerId = active?.closest('[role="menu"]')?.getAttribute('aria-labelledby');
    confirmReturnFocusRef.current = (triggerId ? document.getElementById(triggerId) : null) || active;
    setModerationConfirm(value);
  };

  const confirmModeration = () => {
    const pending = moderationConfirm;
    setModerationConfirm(null);
    if (!pending) return;
    if (pending.kind === 'mute-all') hostMuteAll();
    else if (pending.kind === 'remove') removeParticipant(pending.peerId);
    else transferHost(pending.peerId);
  };

  const handleBackgroundFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    // Downscaled so the image can be remembered across reloads (localStorage quota).
    void prepareBackgroundImage(file)
      .then((dataUrl) => setBackgroundImage(dataUrl))
      .catch((cause) => toast.error(cause instanceof Error ? cause.message : 'Unable to use this image'));
  };

  const handleBackgroundModeChange = (value: string) => {
    const selection = resolveBackgroundSelection(value as BackgroundMode, backgroundImage);
    if (selection.kind === 'pick-image') {
      bgFileInputRef.current?.click();
      return;
    }
    setBackgroundMode(selection.mode);
  };

  const handleMicrophoneSelect = async (deviceId: string) => {
    setSelectedMicrophoneId(deviceId);
    setAudioSettingsError(null);
    setAudioSettingsOpen(false);
    await switchMicrophoneInput(deviceId);
  };

  const handleSpeakerSelect = async (deviceId: string) => {
    setSelectedSpeakerId(deviceId);
    setAudioSettingsError(null);
    setAudioSettingsOpen(false);
  };

  const handleCameraSelect = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    setVideoSettingsError(null);
    await switchCameraInput(deviceId);
  };

  const selectedMicrophoneLabel =
    microphoneDevices.find((device) => device.deviceId === selectedMicrophoneId)?.label ||
    microphoneDevices[0]?.label ||
    'Microphone';
  const selectedCameraLabel =
    cameraDevices.find((device) => device.deviceId === selectedCameraId)?.label ||
    cameraDevices[0]?.label ||
    'Camera';
  const selectedCameraValue = cameraDevices.some((device) => device.deviceId === selectedCameraId)
    ? selectedCameraId
    : undefined;

  const submitGuestName = async () => {
    if (!displayName.trim()) return;
    setGuestSessionLoading(true);
    setGuestSessionError(null);
    try {
      const response = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, name: displayName.trim() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.user?.id) {
        throw new Error(data?.error || 'Unable to start the guest session.');
      }
      setUserId(String(data.user.id));
      setUserName(String(data.user.name || displayName.trim()));
      setDisplayName(String(data.user.name || displayName.trim()));
      setClientIdentityReady(true);
      setGuestSessionReady(true);
      setCreatorChecked(false);
      setJoinInitiated(false);
      setNeedsName(false);
    } catch (error) {
      setGuestSessionError(error instanceof Error ? error.message : 'Unable to join this meeting.');
    } finally {
      setGuestSessionLoading(false);
    }
  };

  const retryJoin = () => {
    if (!displayName.trim()) return;
    requestJoin({ userName: displayName.trim(), isHost: isCreator });
    setJoinInitiated(true);
  };

  const getAuthToken = () => {
    return '';
  };

  const fetchActiveRecordingSession = async () => {
    if (!isHost) return null;
    try {
      const response = await fetch(`/api/recordings/rooms/${roomId}/active`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${getAuthToken()}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to load recording session.');
      }

      const data = await response.json();
      const session = data?.session || null;
      recordingSessionIdRef.current = session?.id || null;
      setRecordingStatus(session?.status || 'idle');
      setRecordingError(session?.status === 'failed' ? session?.failureReason || 'Recorder service failed.' : null);
      return session;
    } catch (error) {
      setRecordingError(error instanceof Error ? error.message : 'Failed to load recording session.');
      return null;
    }
  };

  const postRecordingAction = async (
    path: string,
    body?: Record<string, string | boolean | null | undefined>
  ) => {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAuthToken()}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || 'Failed to update recording session.');
    }

    return response.json();
  };

  const startRecording = () => {
    if (!isHost) return;
    setShowRecordingConsent(true);
  };

  const confirmStartRecording = () => {
    if (!isHost) return;
    setShowRecordingConsent(false);
    void (async () => {
      try {
        const session = await postRecordingAction('/api/recordings/sessions/start', { roomId, consentConfirmed: true });
        recordingSessionIdRef.current = session.id;
        setRecordingStatus(session.status || 'awaiting_recorder');
        setRecordingError(null);
      } catch (error) {
        setRecordingError(error instanceof Error ? error.message : 'Failed to start recording.');
      }
    })();
  };

  const pauseRecording = () => {
    if (!recordingSessionIdRef.current || recordingStatus !== 'recording') return;
    void (async () => {
      try {
        const session = await postRecordingAction(
          `/api/recordings/sessions/${recordingSessionIdRef.current}/pause`
        );
        setRecordingStatus(session.status || 'paused');
        setRecordingError(null);
      } catch (error) {
        setRecordingError(error instanceof Error ? error.message : 'Failed to pause recording.');
      }
    })();
  };

  const resumeRecording = () => {
    if (!recordingSessionIdRef.current || recordingStatus !== 'paused') return;
    void (async () => {
      try {
        const session = await postRecordingAction(
          `/api/recordings/sessions/${recordingSessionIdRef.current}/resume`
        );
        setRecordingStatus(session.status || 'recording');
        setRecordingError(null);
      } catch (error) {
        setRecordingError(error instanceof Error ? error.message : 'Failed to resume recording.');
      }
    })();
  };

  const stopRecording = () => {
    if (!recordingSessionIdRef.current || !['awaiting_recorder', 'recording', 'paused'].includes(recordingStatus)) {
      return;
    }
    void (async () => {
      try {
        const session = await postRecordingAction(
          `/api/recordings/sessions/${recordingSessionIdRef.current}/stop`
        );
        setRecordingStatus(session.status || 'stopping');
        setRecordingError(null);
      } catch (error) {
        setRecordingError(error instanceof Error ? error.message : 'Failed to stop recording.');
      }
    })();
  };

  useEffect(() => {
    if (!autoRecordEnabled || !isHost || joinStatus !== 'approved') return;
    if (autoRecordPromptHandled) return;
    if (recordingStatus !== 'idle') return;
    setShowAutoRecordPrompt(true);
  }, [autoRecordEnabled, isHost, joinStatus, recordingStatus, autoRecordPromptHandled]);

  useEffect(() => {
    if (!isHost || joinStatus !== 'approved') return;

    void fetchActiveRecordingSession();
    recordingPollTimerRef.current = window.setInterval(() => {
      void fetchActiveRecordingSession();
    }, 4000);

    return () => {
      if (recordingPollTimerRef.current !== null) {
        window.clearInterval(recordingPollTimerRef.current);
        recordingPollTimerRef.current = null;
      }
    };
  }, [isHost, joinStatus, roomId]);

  return (
    <MeetingMediaBoundary room={livekitRoom}>
    <OverlayPortalContext.Provider value={meetingRoot || undefined}>
    <div ref={setMeetingRoot} data-meeting-shell className={`dark relative h-dvh w-full min-h-0 bg-[radial-gradient(circle_at_top,#12343b_0%,#0c1722_18%,#09111a_56%,#060c13_100%)] text-white flex flex-col overflow-hidden ${fullscreenControlsHidden ? 'cursor-none [&_*]:cursor-none' : ''}`}>
      <MeetingPlayback />
      {/* Rendered inside the meeting root so toasts stay visible in fullscreen. */}
      <Toaster theme="dark" position="top-center" richColors closeButton />
      <div role="status" aria-live="polite" className="sr-only" data-testid="request-announcement">{requestAnnouncement}</div>

      <AlertDialog open={moderationConfirm !== null} onOpenChange={(open) => { if (!open) setModerationConfirm(null); }}>
        <AlertDialogContent
          className="max-w-md border-white/10 bg-[#0d1320] text-white shadow-2xl"
          onCloseAutoFocus={(event) => {
            const target = confirmReturnFocusRef.current;
            confirmReturnFocusRef.current = null;
            if (target?.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-white">
              {moderationConfirm?.kind === 'remove'
                ? `Remove ${moderationConfirm.name}?`
                : moderationConfirm?.kind === 'transfer-host'
                  ? `Make ${moderationConfirm.name} the host?`
                  : 'Mute everyone else?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6 text-white/60">
              {moderationConfirm?.kind === 'remove'
                ? `${moderationConfirm.name} will be disconnected from this meeting. If they try to rejoin, they will wait in the waiting room until the host admits them.`
                : moderationConfirm?.kind === 'transfer-host'
                  ? `You will become a co-host. Host-only controls, including ending the meeting for everyone, approving unmute requests and transferring the host role, move to ${moderationConfirm.name}.`
                  : 'Everyone except you will be muted. They will need to ask the host before they can unmute.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-white/10 bg-white/5 text-white hover:bg-white/10 hover:text-white">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={moderationConfirm?.kind === 'remove' ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-primary hover:bg-primary/90'}
              onClick={confirmModeration}
            >
              {moderationConfirm?.kind === 'remove' ? 'Remove' : moderationConfirm?.kind === 'transfer-host' ? 'Make host' : 'Mute everyone'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {joinStatus === 'approved' && ['recording', 'paused'].includes(recordingNotice?.status || '') ? (
        <div role="status" className="shrink-0 bg-red-950/80 px-4 py-2 text-center text-sm text-red-100">
          <Circle aria-hidden="true" className="mr-2 inline h-3 w-3 fill-red-400 text-red-400" />
          {recordingNotice?.status === 'paused' ? 'Recording paused' : 'This meeting is being recorded'}
        </div>
      ) : null}
      <Dialog open={soundSettingsOpen} onOpenChange={setSoundSettingsOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Notification sounds</DialogTitle>
            <DialogDescription>Soft meeting alerts, played only on this device. Your microphone and meeting audio are not changed.</DialogDescription>
          </DialogHeader>
          <label className="flex items-center justify-between gap-4 py-2 text-sm font-medium">
            Play notification sounds
            <input type="checkbox" className="h-5 w-5 accent-teal-600" checked={notificationSounds.preferences.enabled} onChange={(event) => notificationSounds.updatePreferences({ enabled: event.target.checked })} />
          </label>
          <div className="space-y-2">
            <label htmlFor="notification-volume" className="flex justify-between text-sm font-medium">Notification volume <span>{notificationSounds.preferences.volume}%</span></label>
            <input id="notification-volume" type="range" min="0" max="100" step="5" className="w-full accent-teal-600" disabled={!notificationSounds.preferences.enabled} value={notificationSounds.preferences.volume} onChange={(event) => notificationSounds.updatePreferences({ volume: Number(event.target.value) })} />
          </div>
          <label className="flex items-center justify-between gap-4 py-2 text-sm">
            Participant join and leave sounds
            <input type="checkbox" className="h-5 w-5 accent-teal-600" disabled={!notificationSounds.preferences.enabled} checked={notificationSounds.preferences.joinLeave} onChange={(event) => notificationSounds.updatePreferences({ joinLeave: event.target.checked })} />
          </label>
          <p className="text-xs text-muted-foreground">Join/leave sounds are automatically quiet in meetings with more than 10 people. Recording indicators remain visible even when sounds are off.</p>
          <p role="status" className="text-xs text-muted-foreground">{!notificationSounds.preferences.enabled ? 'Sounds are off.' : notificationSounds.unlocked ? 'Sound playback enabled. Your device silent mode and output volume still apply.' : 'Tap Test sound to enable playback. Safari may require another tap after switching apps.'}</p>
          <div className="space-y-2">
            <label htmlFor="notification-preview" className="text-sm font-medium">Preview a sound</label>
            <select id="notification-preview" className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground" value={soundPreview} onChange={(event) => setSoundPreview(event.target.value as MeetingSound)}>
              {Object.entries(SOUND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => void notificationSounds.testSound(soundPreview)} disabled={!notificationSounds.preferences.enabled || notificationSounds.preferences.volume === 0}><Volume2 className="mr-2 h-4 w-4" /> Test sound</Button>
            <Button onClick={() => setSoundSettingsOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {fullscreenError ? <div role="alert" className="shrink-0 bg-red-950 px-4 py-2 text-sm">{fullscreenError}</div> : null}
      <Dialog open={needsName} onOpenChange={() => {}}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Enter your name</DialogTitle>
            <DialogDescription>
              This meeting requires a display name. You can change it later.
            </DialogDescription>
          </DialogHeader>

          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            aria-label="Your name"
          />
          {guestSessionError && (
            <p className="text-sm text-red-400" role="alert">{guestSessionError}</p>
          )}

          <DialogFooter>
            <Button onClick={() => void submitGuestName()} disabled={!displayName.trim() || guestSessionLoading}>
              {guestSessionLoading ? 'Joining…' : 'Join meeting'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showAutoRecordPrompt}
        onOpenChange={(open) => {
          setShowAutoRecordPrompt(open);
          if (!open) setAutoRecordPromptHandled(true);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start recording?</DialogTitle>
            <DialogDescription>
              This calendar has auto-record prompt enabled. You can start now or cancel and record later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAutoRecordPrompt(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                startRecording();
                setShowAutoRecordPrompt(false);
                setAutoRecordPromptHandled(true);
              }}
            >
              Start recording
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRecordingConsent} onOpenChange={setShowRecordingConsent}>
        <DialogContent className="max-w-md overflow-hidden border-white/10 bg-[#0d1320] p-0 text-white shadow-2xl">
          <div className="border-b border-white/10 bg-gradient-to-br from-red-500/10 via-transparent to-transparent px-6 pb-5 pt-6">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-red-400/25 bg-red-500/10">
              <Circle className="h-5 w-5 fill-red-500 text-red-500" />
            </div>
            <DialogHeader className="text-left">
              <DialogTitle className="text-xl text-white">Start recording?</DialogTitle>
              <DialogDescription className="text-sm leading-6 text-white/55">
                Everyone in the meeting will see a recording indicator while recording is active.
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="space-y-3 px-6 py-5">
            <div className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              <div>
                <p className="text-sm font-medium">Confirm participant consent</p>
                <p className="mt-1 text-xs leading-5 text-white/45">Only continue after required consent has been obtained from meeting participants.</p>
              </div>
            </div>
            <p className="text-xs text-white/35">The recording can be paused or stopped from the Record menu.</p>
          </div>

          <DialogFooter className="flex-row justify-end gap-2 border-t border-white/10 bg-black/10 px-6 py-4 sm:space-x-0">
            <Button variant="ghost" className="rounded-xl text-white/65 hover:bg-white/10 hover:text-white" onClick={() => setShowRecordingConsent(false)}>Cancel</Button>
            <Button className="rounded-xl bg-red-600 px-5 text-white hover:bg-red-500" onClick={confirmStartRecording}>
              <Circle className="mr-2 h-4 w-4 fill-current" /> Start recording
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Header */}
      <header className="hidden">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight">{APP_NAME} Room</h1>
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] uppercase tracking-[0.18em] text-white/55">
              {roomLabel}
            </span>
          </div>
          <p className="mt-0.5 hidden text-xs text-white/50 sm:block">
            {isHost ? 'You are hosting this meeting.' : 'Connected to the meeting workspace.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-white/72">
          <Button
            size="sm"
            variant="ghost"
            className="h-9 rounded-full border border-white/10 bg-white/5 px-3 hover:bg-white/10 hover:text-white"
            onClick={copyRoomLink}
            title="Copy meeting link"
            aria-label="Copy meeting link"
          >
            <Copy className="w-4 h-4" />
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-9 rounded-full border border-white/10 bg-white/5 px-3 hover:bg-white/10 hover:text-white"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>

          <Sheet open={(activeSidebarTab === "participants")} onOpenChange={(v) => setActiveSidebarTab(v ? "participants" : null)}>
            <SheetTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-9 rounded-full border border-white/10 bg-white/5 px-3 hover:bg-white/10 hover:text-white"
                title="Participants"
                aria-label="Participants"
              >
                <Users className="w-4 h-4" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="flex w-full flex-col border-l border-white/10 bg-[#090d18]/98 p-0 text-white sm:w-[400px] sm:max-w-[400px] [&_[data-slot=sheet-close]]:text-white/65 [&_[data-slot=sheet-close]]:hover:text-white"
            >
              <SheetHeader className="border-b border-white/10 px-5 py-4 text-left">
                <SheetTitle className="flex items-center gap-2 text-base font-semibold text-white">
                  Participants
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-white/65">{participantCount}</span>
                </SheetTitle>
              </SheetHeader>

              <div className="space-y-3 border-b border-white/10 px-4 py-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <Input
                    value={participantSearch}
                    onChange={(event) => setParticipantSearch(event.target.value)}
                    placeholder="Search participants"
                    className="h-10 rounded-xl border-white/10 bg-white/[0.06] pl-9 text-sm text-white placeholder:text-white/35"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9 flex-1 rounded-xl border-white/10 bg-white/[0.06] text-white/85 hover:bg-white/10 hover:text-white"
                    onClick={copyRoomLink}
                  >
                    <UserPlus className="mr-2 h-4 w-4" /> Copy invite link
                  </Button>
                  {isModerator ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 flex-1 rounded-xl border-white/10 bg-white/[0.06] text-white/85 hover:bg-white/10 hover:text-white"
                      onClick={() => openModerationConfirm({ kind: 'mute-all' })}
                    >
                      <MicOff className="mr-2 h-4 w-4" /> Mute all
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-2 px-4 pt-3">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 rounded-lg px-2 text-xs text-white/55 hover:bg-white/10 hover:text-white"
                  onClick={() => setHideSelf((v) => !v)}
                >
                  {hideSelf ? (
                    <>
                      <Eye className="mr-2 h-3.5 w-3.5" /> Show my tile
                    </>
                  ) : (
                    <>
                      <EyeOff className="mr-2 h-3.5 w-3.5" /> Hide my tile
                    </>
                  )}
                </Button>

                {activePinnedId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 rounded-lg border-white/10 bg-white/5 px-2 text-xs text-white/70 hover:bg-white/10 hover:text-white"
                    onClick={unpin}
                  >
                    <PinOff className="w-4 h-4 mr-2" /> Unpin
                  </Button>
                ) : null}
              </div>

              <ScrollArea className="mt-2 min-h-0 flex-1 px-4 pb-4">
                <div className="space-y-2">

                  {isModerator && unmuteRequests.length > 0 ? (
                    <Card className="rounded-3xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-white shadow-none">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium">Unmute requests</p>
                          <p className="text-xs text-white/50">
                            {unmuteRequests.length} waiting
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        {unmuteRequests.map((req) => {
                          const name = req.userData?.name || 'Participant';
                          return (
                            <div key={req.socketId} className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">{name}</p>
                                <p className="text-xs text-white/50 truncate">
                                  Muted by host · {describeRequestTime(requestSeenAt[`unmute:${req.socketId}`])}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  size="sm"
                                  className="h-11 sm:h-9 rounded-full bg-primary px-3 hover:bg-primary/90"
                                  onClick={() => approveUnmute(req.socketId)}
                                  aria-label={`Allow ${name} to unmute`}
                                  title={`Allow ${name} to unmute`}
                                >
                                  <Mic className="h-4 w-4" aria-hidden="true" /> Allow
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-11 sm:h-9 rounded-full border-white/10 bg-white/5 px-3 text-white/80 hover:bg-white/10 hover:text-white"
                                  onClick={() => denyUnmute(req.socketId)}
                                  aria-label={`Keep ${name} muted`}
                                  title={`Keep ${name} muted`}
                                >
                                  <MicOff className="h-4 w-4" aria-hidden="true" /> Keep muted
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  ) : null}

                  {(isHost || coHosts.has(userId)) && pendingRequests.length > 0 ? (
                    <Card className="rounded-3xl border border-primary/20 bg-primary/10 p-4 text-white shadow-none">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium">Join requests</p>
                          <p className="text-xs text-white/50">
                            {pendingRequests.length} waiting
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-full border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                          onClick={approveAll}
                          aria-label={`Admit all ${pendingRequests.length} waiting`}
                        >
                          Admit all
                        </Button>
                      </div>

                      <div className="mt-3 space-y-2">
                        {pendingRequests.map((req) => {
                          const name = req.userData?.name || 'Guest';
                          return (
                            <div key={req.socketId} className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">{name}</p>
                                <p className="text-xs text-white/50 truncate">
                                  {describeRequestTime(requestSeenAt[`join:${req.socketId}`])}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  size="sm"
                                  className="h-11 sm:h-9 rounded-full bg-primary px-3 hover:bg-primary/90"
                                  onClick={() => approveJoin(req.socketId)}
                                  aria-label={`Admit ${name}`}
                                  title={`Admit ${name}`}
                                >
                                  <UserCheck className="h-4 w-4" aria-hidden="true" /> Admit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-11 sm:h-9 rounded-full border-white/10 bg-white/5 px-3 text-white/80 hover:bg-white/10 hover:text-white"
                                  onClick={() => denyJoin(req.socketId)}
                                  aria-label={`Deny ${name}`}
                                  title={`Deny ${name}`}
                                >
                                  <UserX className="h-4 w-4" aria-hidden="true" /> Deny
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  ) : null}

                  {showLocalParticipant ? (
                    <div className="flex min-h-14 items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.06]">
                      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-cyan-700 text-sm font-semibold text-white">
                        {userName.charAt(0).toUpperCase() || 'Y'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-white">{userName} <span className="text-white/45">(You)</span></p>
                          {isHost ? <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">HOST</span> : null}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-white/40">{isHandRaised ? 'Hand raised' : isMicOn ? 'Microphone on' : 'Muted'}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {isHandRaised ? <span className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-500/15 text-amber-300" title="Hand raised"><Hand className="h-4 w-4" /></span> : null}
                        <span className={`flex h-8 w-8 items-center justify-center rounded-md ${isMicOn ? 'text-emerald-300' : 'text-red-300'}`} title={isMicOn ? 'Microphone on' : 'Microphone muted'}>
                          {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                        </span>
                        <span className={`flex h-8 w-8 items-center justify-center rounded-md ${isCameraOn ? 'text-emerald-300' : 'text-red-300'}`} title={isCameraOn ? 'Camera on' : 'Camera off'}>
                          {isCameraOn ? <VideoIcon className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                        </span>
                        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full text-white/55 hover:bg-white/10 hover:text-white" onClick={isHost ? (hostSpotlight ? clearHostSpotlight : () => setHostLayout('spotlight')) : hostSpotlight ? undefined : pinnedId === 'local' ? unpin : pinLocal} disabled={hostSpotlightActive && !isHost} title={isHost ? hostSpotlight ? 'Remove spotlight for everyone' : 'Spotlight me for everyone' : hostSpotlight ? 'Host spotlight is active' : pinnedId === 'local' ? 'Unpin' : 'Pin'}>
                          {isHost && hostSpotlight ? <PinOff className="h-4 w-4" /> : hostSpotlight ? <Shield className="h-4 w-4" /> : pinnedId === 'local' ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {filteredPeers.map((p) => (
                    <div
                      key={p.peerId}
                      className="flex min-h-14 items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.06]"
                    >
                      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-700 text-sm font-semibold text-white">
                        {p.userData?.name?.charAt(0).toUpperCase() || 'G'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">
                          {p.userData?.name || 'Participant'}
                          {coHosts.has(p.userId || '') ? <span className="text-white/45"> (Co-host)</span> : null}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-white/40">
                          {raisedHands.some((hand) => hand.socketId === p.peerId) ? 'Hand raised' : 'In the meeting'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {raisedHands.some((hand) => hand.socketId === p.peerId) ? <span className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-500/15 text-amber-300" title="Hand raised"><Hand className="h-4 w-4" /></span> : null}
                        <span className={`flex h-8 w-8 items-center justify-center rounded-md ${p.stream?.getAudioTracks().length ? 'text-emerald-300' : 'text-red-300'}`} title={p.stream?.getAudioTracks().length ? 'Microphone on' : 'Microphone muted'}>
                          {p.stream?.getAudioTracks().length ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                        </span>
                        <span className={`flex h-8 w-8 items-center justify-center rounded-md ${p.stream?.getVideoTracks().length ? 'text-emerald-300' : 'text-red-300'}`} title={p.stream?.getVideoTracks().length ? 'Camera on' : 'Camera off'}>
                          {p.stream?.getVideoTracks().length ? <VideoIcon className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                        </span>
                        <Select
                          defaultValue="medium"
                          onValueChange={(quality) =>
                            setParticipantVideoQuality(
                              p.peerId,
                              quality as 'high' | 'medium' | 'low' | 'off'
                            )
                          }
                        >
                          <SelectTrigger className="h-8 w-[68px] rounded-lg border-white/10 bg-white/5 text-[11px] text-white">
                            <SelectValue aria-label="Video quality" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="high">720p</SelectItem>
                            <SelectItem value="medium">360p</SelectItem>
                            <SelectItem value="low">180p</SelectItem>
                            <SelectItem value="off">Off</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 rounded-full text-white/55 hover:bg-white/10 hover:text-white"
                          onClick={hostSpotlight ? undefined : pinnedId === p.peerId ? unpin : () => pinPeer(p.peerId)}
                          disabled={hostSpotlightActive}
                          title={hostSpotlight ? 'Host spotlight is active' : pinnedId === p.peerId ? 'Unpin' : 'Pin'}
                        >
                          {hostSpotlight ? <Shield className="h-4 w-4" /> : pinnedId === p.peerId ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </Button>
                        {isModerator ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full text-white/55 hover:bg-white/10 hover:text-white" title="Participant actions" aria-label={`Participant actions for ${p.userData?.name || 'Participant'}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              {isHost ? (
                                <>
                                  <DropdownMenuItem onSelect={() => setHostSpotlightForParticipant(p.peerId, 'spotlight')}>
                                    <Pin className="h-4 w-4" /> Spotlight for everyone
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => setHostSpotlightForParticipant(p.peerId, 'sidebar')}>
                                    <PanelRight className="h-4 w-4" /> Sidebar for everyone
                                  </DropdownMenuItem>
                                  {hostSpotlight?.participantSocketId === p.peerId ? (
                                    <DropdownMenuItem onSelect={clearHostSpotlight}>
                                      <PinOff className="h-4 w-4" /> Remove spotlight
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuSeparator />
                                </>
                              ) : null}
                              <DropdownMenuItem onSelect={() => hostMute(p.peerId)}><MicOff className="h-4 w-4" /> Mute participant</DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => hostStopVideo(p.peerId)}><VideoOff className="h-4 w-4" /> Stop video</DropdownMenuItem>
                              {isHost ? (
                                <DropdownMenuItem onSelect={() => coHosts.has(p.userId || '') ? demoteFromCoHost(p.peerId) : promoteToCoHost(p.peerId)}>
                                  {coHosts.has(p.userId || '') ? <ShieldOff className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                                  {coHosts.has(p.userId || '') ? 'Remove co-host' : 'Make co-host'}
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuSeparator />
                              {isHost ? (
                                <DropdownMenuItem onSelect={() => openModerationConfirm({ kind: 'transfer-host', peerId: p.peerId, name: p.userData?.name || 'Participant' })}>
                                  <Crown className="h-4 w-4" /> Make host…
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem className="text-red-400 focus:text-red-300" onSelect={() => openModerationConfirm({ kind: 'remove', peerId: p.peerId, name: p.userData?.name || 'Participant' })}><UserMinus className="h-4 w-4" /> Remove from meeting…</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </div>
                  ))}

                  {!showLocalParticipant && filteredPeers.length === 0 ? (
                    <div className="py-12 text-center text-sm text-white/40">No participants found</div>
                  ) : null}
                </div>
              </ScrollArea>
            </SheetContent>
          </Sheet>

          <div className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white/70 sm:block">
            {participantCount} {participantCount === 1 ? 'participant' : 'participants'}
          </div>
          <div
            className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white/70 lg:block"
            title="LiveKit connection quality"
          >
            Network: {networkQuality}
          </div>
          {isHost ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full border-white/10 bg-white/5 text-white/80 hover:bg-white/10"
              onClick={() => setMeetingLocked(!isMeetingLocked)}
            >
              {isMeetingLocked ? <Lock className="mr-2 h-4 w-4" /> : <LockOpen className="mr-2 h-4 w-4" />}
              {isMeetingLocked ? 'Locked' : 'Lock meeting'}
            </Button>
          ) : null}
        </div>
      </header>

      {webrtcError && (
        <div className="px-4 pt-3">
          <div className="max-w-6xl mx-auto rounded-2xl border border-red-400/25 bg-red-500/10 p-3">
            <p className="text-sm text-red-200">{webrtcError}</p>
          </div>
        </div>
      )}

      {roomLookupError && !webrtcError && (
        <div className="px-4 pt-3" role="alert">
          <div className="mx-auto max-w-6xl rounded-2xl border border-red-400/25 bg-red-500/10 p-3 text-sm text-red-200">
            {roomLookupError}
          </div>
        </div>
      )}

      {!webrtcError && (networkQuality === 'Poor' || networkQuality === 'Critical') ? (
        <div className="pointer-events-none fixed left-1/2 top-3 z-40 -translate-x-1/2 px-3">
          <div className="flex items-center gap-2 rounded-full border border-amber-400/25 bg-slate-950/90 px-3 py-2 text-xs text-amber-100 shadow-xl backdrop-blur-xl">
            <Signal className="h-4 w-4" />
            {networkQuality === 'Critical' ? 'Very weak network · audio prioritized' : 'Unstable network · video quality reduced'}
          </div>
        </div>
      ) : null}

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Main Video Area */}
        <div className={`relative flex min-h-0 flex-1 items-stretch justify-start gap-3 overflow-hidden ${singleParticipantStage ? 'p-0' : 'p-3 sm:p-4'} ${activePinnedId && effectiveLayoutMode === 'sidebar' ? 'flex-row' : 'flex-col'}`}>
            {(newestJoinRequest || newestUnmuteRequest) && activeSidebarTab !== 'participants' ? (() => {
              const joinName = newestJoinRequest?.userData?.name || 'Guest';
              const unmuteName = newestUnmuteRequest?.userData?.name || 'Participant';
              const name = newestJoinRequest ? joinName : unmuteName;
              const others = waiting.total - 1;
              return (
                <div className={`pointer-events-none absolute inset-x-0 z-[70] flex justify-center px-3 ${autoHideControls ? 'bottom-28' : 'bottom-3'} ${activeSidebarTab === 'chat' ? 'max-md:hidden' : ''}`}>
                  <div
                    role="region"
                    aria-label="Waiting requests"
                    data-testid="request-banner"
                    className="pointer-events-auto flex w-full max-w-lg flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-white/10 bg-slate-950/95 p-3 text-white shadow-2xl backdrop-blur-xl sm:flex-nowrap"
                  >
                    <div aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-cyan-700 text-sm font-semibold">
                      {name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="truncate text-xs text-white/55">
                        {newestJoinRequest ? 'Wants to join' : 'Asking to unmute'}
                        {others > 0 ? ` · ${others} more waiting` : ''}
                      </p>
                    </div>
                    <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-auto">
                      {newestJoinRequest ? (
                        <>
                          <Button size="sm" className="h-11 sm:h-9 rounded-full bg-primary px-3 hover:bg-primary/90" onClick={() => approveJoin(newestJoinRequest.socketId)} aria-label={`Admit ${joinName}`}>
                            <UserCheck className="h-4 w-4" aria-hidden="true" /> Admit
                          </Button>
                          <Button size="sm" variant="outline" className="h-11 sm:h-9 rounded-full border-white/10 bg-white/5 px-3 text-white/80 hover:bg-white/10 hover:text-white" onClick={() => denyJoin(newestJoinRequest.socketId)} aria-label={`Deny ${joinName}`}>
                            Deny
                          </Button>
                        </>
                      ) : newestUnmuteRequest ? (
                        <>
                          <Button size="sm" className="h-11 sm:h-9 rounded-full bg-primary px-3 hover:bg-primary/90" onClick={() => approveUnmute(newestUnmuteRequest.socketId)} aria-label={`Allow ${unmuteName} to unmute`}>
                            <Mic className="h-4 w-4" aria-hidden="true" /> Allow
                          </Button>
                          <Button size="sm" variant="outline" className="h-11 sm:h-9 rounded-full border-white/10 bg-white/5 px-3 text-white/80 hover:bg-white/10 hover:text-white" onClick={() => denyUnmute(newestUnmuteRequest.socketId)} aria-label={`Keep ${unmuteName} muted`}>
                            Keep muted
                          </Button>
                        </>
                      ) : null}
                      {others > 0 ? (
                        <Button size="sm" variant="ghost" className="h-11 sm:h-9 rounded-full px-3 text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setActiveSidebarTab('participants')}>
                          View all
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })() : null}
            {joinStatus !== 'approved' && !needsName && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-xl">
                <div className="max-w-4xl w-full flex flex-col md:flex-row gap-8 items-center justify-center p-8">
                  {/* Camera Preview */}
                  <div className="w-full max-w-2xl aspect-video rounded-3xl overflow-hidden bg-black/60 relative border border-white/10 shadow-2xl">
                    <video
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${mirrorSelfView ? '-scale-x-100' : ''}`}
                      ref={(el) => {
                        if (el && localStream && el.srcObject !== localStream) {
                          el.srcObject = localStream;
                        }
                      }}
                    />
                    <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-4">
                      <Button
                        size="icon"
                        variant={isMicOn ? 'default' : 'destructive'}
                        className="rounded-full h-12 w-12"
                        onClick={toggleMicrophone}
                      >
                        {isMicOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                      </Button>
                      <Button
                        size="icon"
                        variant={isCameraOn ? 'default' : 'destructive'}
                        className="rounded-full h-12 w-12"
                        onClick={toggleCamera}
                      >
                        {isCameraOn ? <VideoIcon className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                      </Button>
                    </div>
                  </div>

                  {/* Controls Area */}
                  <div className="flex flex-col gap-6 w-full max-w-sm bg-slate-900/50 p-6 rounded-3xl border border-white/10">
                    <h2 className="text-2xl font-bold">Ready to join?</h2>

                    {joinStatus === 'password-required' && (
                      <div className="flex flex-col gap-2">
                        <label className="text-sm text-white/70">Meeting Password</label>
                        <Input
                          type="password"
                          placeholder="Enter password"
                          value={roomPassword}
                          onChange={(e) => setRoomPassword(e.target.value)}
                          className="bg-black/40 border-white/10"
                        />
                        <Button className="w-full rounded-xl bg-primary hover:bg-primary/90" onClick={retryJoin}>
                          Submit Password
                        </Button>
                      </div>
                    )}

                    {joinStatus === 'password-incorrect' && (
                      <div className="flex flex-col gap-2">
                        <p className="text-red-400 text-sm">Incorrect password. Please try again.</p>
                        <Input
                          type="password"
                          placeholder="Enter password"
                          value={roomPassword}
                          onChange={(e) => setRoomPassword(e.target.value)}
                          className="bg-black/40 border-red-500/50"
                        />
                        <Button className="w-full rounded-xl bg-primary hover:bg-primary/90" onClick={retryJoin}>
                          Submit Password
                        </Button>
                      </div>
                    )}

                    {joinStatus === 'pending' && (
                      <div className="text-center p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl">
                        <h3 className="text-yellow-200 font-medium">Waiting for Host</h3>
                        <p className="text-yellow-100/60 text-sm mt-1">Please wait, the meeting host will let you in soon.</p>
                      </div>
                    )}

                    {joinStatus === 'denied' && (
                      <div className="text-center p-4 bg-red-500/10 border border-red-500/20 rounded-xl">
                        <h3 className="text-red-200 font-medium">Join Denied</h3>
                        <p className="text-red-100/60 text-sm mt-1">
                          {webrtcError || 'The meeting server denied the join request.'}
                        </p>
                        <Button onClick={retryJoin} variant="outline" className="mt-3 border-red-500/30">Request Again</Button>
                      </div>
                    )}

                    {joinStatus === 'idle' && (
                      <div className="text-center p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl">
                        <h3 className="text-blue-200 font-medium">Connecting...</h3>
                        <p className="text-blue-100/60 text-sm mt-1">Establishing secure connection to server.</p>
                      </div>
                    )}

                  </div>
                </div>
              </div>
            )}
          {/* Stage (Pinned) */}
          <div
            className={stageVisible ? (isFullscreen || singleParticipantStage ? 'h-full w-full min-h-0' : effectiveLayoutMode === 'sidebar' ? 'flex min-h-0 min-w-0 flex-1' : 'mx-auto flex min-h-0 w-full max-w-7xl flex-1') : 'hidden'}
          >
            <Card
              className={
                `${singleParticipantStage ? 'h-full w-full' : 'w-full'} ${
                  isFullscreen || singleParticipantStage
                    ? 'h-full'
                    : 'h-full min-h-[320px]'
                } relative overflow-hidden ${singleParticipantStage ? 'rounded-none border-0 bg-black shadow-none' : 'rounded-[28px] border border-white/10 bg-[#08101b] shadow-[0_30px_80px_-36px_rgba(0,0,0,0.9)]'}`
              }
            >
              {stageSelection === 'local' ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-contain bg-black ${mirrorSelfView && !isScreenSharing ? '-scale-x-100' : ''}`}
                  onLoadedMetadata={(event) => {
                    stageVideoRef.current = event.currentTarget;
                  }}
                />
              ) : stageStream && stageStream.getVideoTracks().length > 0 ? (
                <MeetingVideo userId={pinnedPeer?.userId} stream={stageStream}
                  screen={Boolean(pinnedPeer?.screenStream)} className="w-full h-full object-contain bg-black" />
              ) : pinnedPeer?.connected ? (
                <div className="w-full h-full bg-[#08101b]/82 flex items-center justify-center">
                  <div className="text-center">
                    <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border border-white/10 bg-white/5 mb-4">
                      <span className="text-4xl font-medium text-white/80">
                        {pinnedPeer.userData?.name?.charAt(0).toUpperCase() || 'G'}
                      </span>
                    </div>
                    <p className="text-lg font-medium text-white/80">{pinnedPeer.userData?.name || 'Guest'}</p>
                    <p className="mt-1 text-sm text-white/50">Camera is off</p>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full bg-[#08101b] flex items-center justify-center">
                  <div className="text-center">
                    <Users className="w-12 h-12 text-white/30 mx-auto mb-2" />
                    <p className="text-white/70">Connecting…</p>
                  </div>
                </div>
              )}

              <div className="absolute left-4 top-4 flex items-center gap-2">
                {stageLabel ? (
                  <div className="rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-md">
                    {stageLabel}
                  </div>
                ) : null}
              </div>

              {stageSelection ? (
                <div className="absolute bottom-4 left-4 inline-flex max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-md bg-black/65 px-2.5 py-1.5 text-sm font-medium text-white shadow-lg backdrop-blur-sm">
                  {stageMicOn ? <Mic className="h-3.5 w-3.5 shrink-0" /> : <MicOff className="h-3.5 w-3.5 shrink-0 text-red-300" />}
                  <span className="truncate">{stageName}</span>
                </div>
              ) : null}

              <div className={`absolute top-4 right-4 flex items-center gap-2 motion-safe:transition-opacity motion-safe:duration-300 ${fullscreenControlsHidden ? 'pointer-events-none opacity-0' : ''}`}>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-10 rounded-full border border-white/10 bg-black/35 px-3 text-white hover:bg-black/55"
                  onClick={toggleFullscreen}
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </Button>

                {activePinnedId && (!hostSpotlight || isHost) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-10 rounded-full border border-white/10 bg-black/35 px-3 text-white hover:bg-black/55"
                    onClick={hostSpotlight ? clearHostSpotlight : unpin}
                    title={autoScreenShareId ? 'Return to gallery' : 'Unpin'}
                    aria-label={autoScreenShareId ? 'Return to gallery' : 'Unpin'}
                  >
                    <PinOff className="w-4 h-4" />
                  </Button>
                ) : null}
              </div>

              {stageSelection === 'local' && !isCameraOn && !isScreenSharing ? (
                <div className="absolute inset-0 bg-[#08101b]/82 flex items-center justify-center">
                  <div className="text-center">
                    <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/5">
                      <VideoOff className="w-8 h-8 text-white/45" />
                    </div>
                    <p className="text-lg font-medium text-white/80">Camera is off</p>
                    <p className="mt-1 text-sm text-white/50">Turn video on when you are ready.</p>
                  </div>
                </div>
              ) : null}
            </Card>
          </div>

          {/* Filmstrip */}
          <div className="hidden">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                onClick={() => setHideSelf((v) => !v)}
              >
                {hideSelf ? <Eye className="w-4 h-4 mr-2" /> : <EyeOff className="w-4 h-4 mr-2" />}
                {hideSelf ? 'Show me' : 'Hide me'}
              </Button>

              {activePinnedId ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                  onClick={unpin}
                >
                  <PinOff className="w-4 h-4 mr-2" /> Unpin
                </Button>
              ) : null}
            </div>

            <div className="text-xs text-white/45">
              {activePinnedId ? (hostSpotlight ? 'Host spotlight' : 'Focus view') : 'Gallery view'}
            </div>
          </div>

          {!singleParticipantStage && effectiveLayoutMode !== 'spotlight' ? (
          <div className={activePinnedId && effectiveLayoutMode === 'sidebar'
            ? 'min-h-0 w-[min(22rem,28vw)] shrink-0'
            : 'mx-auto w-full max-w-[1600px] flex min-h-0 flex-1 items-center'}>
            <div className={activePinnedId
              ? `pointer-events-auto flex w-full max-w-full gap-3 rounded-2xl border border-white/10 bg-slate-950/75 p-2 shadow-2xl backdrop-blur-xl ${effectiveLayoutMode === 'sidebar' ? 'h-full flex-col overflow-y-auto' : 'overflow-x-auto pb-2'}`
              : `grid w-full content-center gap-3 ${participantCount <= 1 ? 'grid-cols-1' : participantCount <= 4 ? 'grid-cols-1 sm:grid-cols-2' : participantCount <= 9 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'}`}>
              {!hideSelf && !singleParticipantStage && (
                <Card
                    className={`relative mx-auto aspect-video cursor-pointer overflow-hidden rounded-2xl border bg-[#101820] shadow-none transition ${activeSpeakerId === 'local' ? 'border-emerald-400 ring-2 ring-emerald-400/30' : 'border-white/10'} ${activePinnedId ? (effectiveLayoutMode === 'sidebar' ? 'w-full shrink-0' : 'w-52 shrink-0') : participantCount === 1 ? 'w-full max-w-5xl' : 'w-full'}`}
                  onClick={hostSpotlightActive ? undefined : pinLocal}
                >
                  <video
                    ref={localThumbRef}
                    autoPlay
                    playsInline
                    muted
                    className={`h-full w-full object-cover bg-black ${mirrorSelfView ? '-scale-x-100' : ''}`}
                  />
                  {!isCameraOn && !isScreenSharing ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#111820]">
                      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-cyan-700 text-3xl font-semibold shadow-lg">
                        {userName.charAt(0).toUpperCase() || 'Y'}
                      </div>
                    </div>
                  ) : null}
                  <div className="absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md bg-black/65 px-2 py-1 text-xs font-medium text-white shadow-lg backdrop-blur-sm">
                    {isMicOn ? <Mic className="h-3.5 w-3.5 shrink-0" /> : <MicOff className="h-3.5 w-3.5 shrink-0 text-red-300" />}
                    <span className="truncate">You {isHost ? '(Host)' : ''}</span>
                  </div>
                  {activePinnedId === 'local' ? (
                    <div className="absolute top-3 right-3 rounded-full border border-white/10 bg-black/45 p-1.5 text-white">
                      <Pin className="w-3.5 h-3.5" />
                    </div>
                  ) : null}
                </Card>
              )}

              {orderedPeers.map((peerConn, index) => {
                const stream = peerConn.stream;
                return (
                  <React.Fragment key={peerConn.peerId}>
                  <Card
                    draggable={canReorderGallery}
                    onDragStart={() => { draggedGalleryPeerRef.current = peerConn.peerId; }}
                    onDragOver={(event) => { if (canReorderGallery) event.preventDefault(); }}
                    onDrop={(event) => { event.preventDefault(); moveGalleryPeer(draggedGalleryPeerRef.current || '', peerConn.peerId); draggedGalleryPeerRef.current = null; }}
                    className={`relative mx-auto aspect-video ${canReorderGallery ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} overflow-hidden rounded-2xl border bg-[#101820] shadow-none transition ${activeSpeakerId === peerConn.peerId ? 'border-emerald-400 ring-2 ring-emerald-400/30' : 'border-white/10'} ${activePinnedId ? (effectiveLayoutMode === 'sidebar' ? 'w-full shrink-0' : 'w-52 shrink-0') : 'w-full'}`}
                    onClick={hostSpotlightActive ? undefined : () => pinPeer(peerConn.peerId)}
                  >
                    {stream && stream.getVideoTracks().length > 0 ? (
                      <MeetingVideo userId={peerConn.userId} stream={stream} className="w-full h-full object-cover bg-black" />
                    ) : peerConn.connected ? (
                      <div className="w-full h-full bg-[#08101b] flex flex-col items-center justify-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5 mb-2">
                          <span className="text-xl font-medium text-white/80">
                            {peerConn.userData?.name?.charAt(0).toUpperCase() || 'G'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full h-full bg-[#08101b] flex items-center justify-center">
                        <p className="text-white/70 text-sm">Connecting…</p>
                      </div>
                    )}

                    <div className="absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md bg-black/65 px-2 py-1 text-xs font-medium text-white shadow-lg backdrop-blur-sm">
                      {peerConn.stream?.getAudioTracks().length ? <Mic className="h-3.5 w-3.5 shrink-0" /> : <MicOff className="h-3.5 w-3.5 shrink-0 text-red-300" />}
                      <span className="truncate">{peerConn.userData?.name || `Guest ${index + 1}`}</span>
                    </div>

                    {activePinnedId === peerConn.peerId ? (
                      <div className="absolute top-3 right-3 rounded-full border border-white/10 bg-black/45 p-1.5 text-white">
                        <Pin className="w-3.5 h-3.5" />
                      </div>
                    ) : null}
                  </Card>
                  {peerConn.screenStream?.getVideoTracks().length && activePinnedId !== peerConn.peerId ? (
                    <Card
                      className={`relative aspect-video ${effectiveLayoutMode === 'sidebar' ? 'w-full' : 'w-56'} shrink-0 cursor-pointer overflow-hidden rounded-[22px] border border-cyan-400/30 bg-[#08101b]`}
                      onClick={() => pinPeer(peerConn.peerId)}
                    >
                      <MeetingVideo userId={peerConn.userId} screen stream={peerConn.screenStream}
                        className="h-full w-full object-contain" />
                      <div className="absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md bg-black/65 px-2 py-1 text-xs font-medium text-white shadow-lg backdrop-blur-sm">
                        <Share2 className="h-3.5 w-3.5 shrink-0" />
                        {peerConn.userData?.name || `Guest ${index + 1}`} · Presenting
                      </div>
                    </Card>
                  ) : null}
                  </React.Fragment>
                );
              })}

              {hideSelf && peers.length === 0 ? (
                <div className="shrink-0 h-[126px] flex items-center px-2">
                  <p className="text-white/60 text-sm">Waiting for participants…</p>
                </div>
              ) : null}
            </div>
          </div>
          ) : null}
        </div>

        {/* Chat Sidebar */}
        {(activeSidebarTab === "chat") && (
          <Card className="absolute inset-0 z-40 flex min-h-0 min-w-0 flex-col rounded-none border-l border-white/10 bg-slate-950 text-white md:relative md:inset-auto md:w-80 md:shrink-0">
            <div className="flex items-center justify-between border-b border-white/10 p-4">
              <h3 className="font-semibold">Chat</h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setActiveSidebarTab(null)}
                aria-label="Close chat"
                className="text-white/55 hover:text-white"
              >
                ×
              </Button>
            </div>

            <div role="log" aria-label="Meeting chat messages" aria-live="polite" className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
              {chatMessages.length === 0 ? (
                <p className="text-center text-sm text-white/45">No messages yet</p>
              ) : (
                chatMessages.map((msg) => (
                  <div key={msg.id} className={`flex text-sm ${msg.senderId === userId ? 'justify-end' : 'justify-start'}`}>
                  <div className={`min-w-0 max-w-[88%] rounded-2xl px-3 py-2 ${msg.senderId === userId ? 'rounded-br-sm bg-teal-700 text-white' : 'rounded-bl-sm bg-white/10 text-white'}`}>
                    <div className="mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="min-w-0 break-words font-medium text-white">{msg.senderId === userId ? 'You' : msg.senderName}</span>
                      <span className="shrink-0 text-xs text-white/35">{new Date(msg.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-white/70">{msg.message}</p>
                  </div>
                  </div>
                ))
              )}
            </div>

            {chatError ? <p role="alert" className="px-4 py-2 text-sm text-red-300">{chatError}</p> : null}
            <form onSubmit={sendMessage} className="flex shrink-0 gap-2 border-t border-white/10 p-4">
              <input
                type="text"
                placeholder="Type a message..."
                aria-label="Chat message"
                maxLength={2000}
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/35"
              />
              <Button
                type="submit"
                disabled={chatSending || joinStatus !== 'approved' || !messageInput.trim()}
                size="sm"
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                {chatSending ? 'Sending…' : 'Send'}
              </Button>
            </form>
          </Card>
        )}
      </div>

      {false && isHost && (activeSidebarTab === "host") ? (
        <div
          className="fixed z-[95] select-none"
          style={{ left: `${hostPanelPosition.x}px`, top: `${hostPanelPosition.y}px` }}
        >
          <div className="rounded-[28px] border border-white/10 bg-slate-950/92 p-3 shadow-[0_24px_64px_-30px_rgba(0,0,0,0.85)] backdrop-blur-xl">
            <div
              className="mb-3 flex cursor-move items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/[0.04] px-3 py-2"
              onMouseDown={startHostPanelDrag}
            >
              <div className="flex items-center gap-2">
                <GripVertical className="w-4 h-4 text-white/45" />
                <span className="text-[11px] uppercase tracking-[0.18em] text-white/50">Host</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 rounded-full px-2 text-white/65 hover:bg-white/10 hover:text-white"
                  onClick={() => setHostPanelCompact((current) => !current)}
                  title={hostPanelCompact ? 'Expand host controls' : 'Compact host controls'}
                >
                  {hostPanelCompact ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 rounded-full px-2 text-white/65 hover:bg-white/10 hover:text-white"
                  onClick={() => setActiveSidebarTab(null)}
                  title="Hide host controls"
                >
                  <EyeOff className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className={`flex flex-wrap items-center gap-2 ${hostPanelCompact ? 'max-w-[210px]' : 'max-w-[360px]'}`}>
              {recordingStatus === 'idle' ? (
                <Button
                  onClick={startRecording}
                  size="lg"
                  variant="outline"
                  className="h-11 rounded-full border-white/10 bg-transparent px-4 text-white/85 hover:bg-white/10 hover:text-white"
                >
                  <Circle className="w-4 h-4 mr-2 text-red-500" />
                  Start recording
                </Button>
              ) : null}

              {recordingStatus === 'awaiting_recorder' ? (
                <Button size="lg" variant="outline" className="h-11 rounded-full border-amber-400/25 bg-amber-500/10 px-4 text-amber-100" disabled>
                  Waiting for recorder
                </Button>
              ) : null}

              {recordingStatus === 'recording' ? (
                <Button onClick={pauseRecording} size="lg" variant="outline" className="h-11 rounded-full border-white/10 bg-transparent px-4 text-white/85 hover:bg-white/10 hover:text-white">
                  <Pause className="w-4 h-4 mr-2" />
                  Pause
                </Button>
              ) : null}

              {recordingStatus === 'paused' ? (
                <Button onClick={resumeRecording} size="lg" variant="outline" className="h-11 rounded-full border-white/10 bg-transparent px-4 text-white/85 hover:bg-white/10 hover:text-white">
                  <Play className="w-4 h-4 mr-2" />
                  Resume
                </Button>
              ) : null}

              {recordingStatus === 'stopping' ? (
                <Button size="lg" variant="outline" className="h-11 rounded-full border-white/10 bg-transparent px-4 text-white/70" disabled>
                  Stopping recorder...
                </Button>
              ) : null}

              {['awaiting_recorder', 'recording', 'paused'].includes(recordingStatus) ? (
                <Button onClick={stopRecording} size="lg" variant="outline" className="h-11 rounded-full border-white/10 bg-transparent px-4 text-white/85 hover:bg-white/10 hover:text-white">
                  <Square className="w-4 h-4 mr-2" />
                  Stop
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {false && isHost && activeSidebarTab === null ? (
        <div className="fixed bottom-24 right-4 z-[95]">
          <Button
            size="lg"
            variant="outline"
            className="h-11 rounded-full border-white/10 bg-slate-950/92 px-4 text-white/85 shadow-[0_18px_44px_-28px_rgba(0,0,0,0.85)] backdrop-blur-xl hover:bg-white/10 hover:text-white"
            onClick={() => setActiveSidebarTab("host")}
          >
            <Eye className="w-4 h-4 mr-2" />
            Show host controls
          </Button>
        </div>
      ) : null}

      {/* Control Bar */}
      <div
        ref={controlBarRef}
        className={`${autoHideControls ? 'absolute inset-x-0 bottom-0' : 'relative'} z-[100] shrink-0 border-t border-white/10 bg-slate-950/90 px-2 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-2xl shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.5)] motion-safe:transition-[transform,opacity] motion-safe:duration-300 sm:px-4 ${fullscreenControlsHidden ? 'pointer-events-none translate-y-full opacity-0' : ''}`}
      >
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent"></div>
        <Popover open={videoSettingsOpen} onOpenChange={(open) => {
          setVideoSettingsOpen(open);
          if (open) setAudioSettingsOpen(false);
        }}>
          <PopoverContent
            side="top"
            align="center"
            sideOffset={10}
            role="dialog"
            aria-label="Video settings"
            onPointerDownOutside={(event) => {
              const target = event.target;
              if (target instanceof Element && (target.closest('[data-slot="dropdown-menu-content"]') || target.closest('[data-slot="dropdown-menu-trigger"]'))) {
                event.preventDefault();
              }
            }}
            onFocusOutside={(event) => {
              const target = event.target;
              if (target instanceof Element && (target.closest('[data-slot="dropdown-menu-content"]') || target.closest('[data-slot="dropdown-menu-trigger"]'))) {
                event.preventDefault();
              }
            }}
            className="flex max-h-[min(560px,calc(100dvh-96px))] w-[min(340px,calc(100vw-24px))] flex-col gap-2 overflow-y-auto rounded-2xl border-white/10 bg-popover p-3 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between px-1 pb-1">
              <div>
                <p className="text-sm font-semibold">Video options</p>
                <p className="text-xs text-white/40">Camera and background</p>
              </div>
              <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full text-white/55 hover:bg-white/10 hover:text-white" onClick={() => setVideoSettingsOpen(false)} title="Close video options">
                <ChevronDown className="h-4 w-4" />
              </Button>
            </div>
            <div className="w-full">
              <Select value={selectedCameraValue} onValueChange={handleCameraSelect}>
                <SelectTrigger className="h-10 w-full rounded-xl border-white/10 bg-white/[0.06] text-white" title={selectedCameraLabel}>
                  <div className="flex min-w-0 items-center gap-2">
                    <VideoIcon className="w-4 h-4 text-white/70" />
                    <SelectValue placeholder="Select camera" />
                  </div>
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-slate-950 text-white">
                  {cameraDevices.length > 0 ? (
                    cameraDevices.map((device) => (
                      <SelectItem key={device.deviceId} value={device.deviceId}>
                        {device.label || `Camera ${device.deviceId.slice(0, 6)}`}
                      </SelectItem>
                    ))
                  ) : (
                    <div className="px-3 py-2 text-sm text-white/60">
                      No camera detected. Check browser site permissions.
                    </div>
                  )}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              size="lg"
              variant={backgroundMode === 'blur' ? 'default' : 'outline'}
              className="hidden"
              onClick={() => setBackgroundMode(backgroundMode === 'blur' ? 'none' : 'blur')}
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Blur background
            </Button>

            <Button
              type="button"
              size="lg"
              variant={isLowDataMode ? 'default' : 'outline'}
              className="hidden"
              onClick={async () => {
                setIsLowDataMode(!isLowDataMode);
                if (isCameraOn) {
                  await toggleCamera();
                }
              }}
              title="Lower video resolution to save bandwidth"
            >
              <Signal className="w-4 h-4 mr-2" />
              Low Data Mode
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="ghost" className="h-10 w-full justify-start rounded-xl px-3 text-white/75 hover:bg-white/10 hover:text-white">
                  <Sparkles className="mr-2 h-4 w-4" /> Backgrounds and effects
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" sideOffset={10}>
                <DropdownMenuLabel>Background</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={backgroundMode} onValueChange={handleBackgroundModeChange}>
                  <DropdownMenuRadioItem value="none">None</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="blur">Blur</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="image">Image</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => bgFileInputRef.current?.click()}>
                  <ImageIcon className="w-4 h-4" />
                  Set background image…
                </DropdownMenuItem>
                {backgroundImage ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setBackgroundImage(null);
                    }}
                  >
                    Clear background image
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>

          </PopoverContent>

        {(audioSettingsError || videoSettingsError || recordingError) ? (
          <div className="mx-auto mb-3 w-full max-w-4xl">
            {audioSettingsError ? (
              <div className="rounded-2xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-100">
                {audioSettingsError}
              </div>
            ) : null}
            {videoSettingsError ? (
              <div className="mt-2 rounded-2xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-100">
                {videoSettingsError}
              </div>
            ) : null}
            {recordingError ? (
              <div className="mt-2 rounded-2xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-100">
                {recordingError}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mx-auto flex min-w-0 w-full max-w-7xl flex-nowrap items-center justify-between gap-1 overflow-x-auto overflow-y-visible sm:justify-center sm:gap-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex shrink-0 items-center gap-1">
            <Popover open={audioSettingsOpen} onOpenChange={(open) => {
              setAudioSettingsOpen(open);
              if (open) setVideoSettingsOpen(false);
            }}>
              <PopoverAnchor asChild>
                <div className="flex items-center gap-0.5 rounded-full bg-white/[0.08] p-0.5">
              <Button
            onClick={toggleMicrophone}
            size="lg"
            variant={isMicOn ? 'default' : 'destructive'}
            className={isMicOn ? 'h-11 w-11 rounded-full bg-transparent px-0 text-white hover:bg-white/10' : 'h-11 w-11 rounded-full bg-red-600 px-0 hover:bg-red-500'}
            disabled={isMutedByHost}
            aria-label={isMicOn ? 'Mute microphone' : 'Unmute microphone'}
            title={selectedMicrophoneLabel}
              >
                {isMicOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </Button>
              <PopoverTrigger asChild>
                <Button
                onClick={() => {
                  setVideoSettingsOpen(false);
                }}
                size="lg"
                variant="outline"
                className="hidden h-11 w-11 rounded-full border-0 bg-transparent px-0 text-white/65 hover:bg-white/10 hover:text-white lg:flex"
                title={audioSettingsOpen ? 'Hide audio settings' : 'Show audio settings'}
                aria-label={audioSettingsOpen ? 'Hide audio settings' : 'Show audio settings'}
                aria-expanded={audioSettingsOpen}
              >
                {audioSettingsOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                </Button>
              </PopoverTrigger>
                </div>
              </PopoverAnchor>

              <PopoverContent
                side="top"
                align="start"
                sideOffset={10}
                role="dialog"
                aria-label="Audio settings"
                onPointerDownOutside={(event) => {
                  const target = event.target;
                  if (target instanceof Element && (target.closest('[data-slot="dropdown-menu-content"]') || target.closest('[data-slot="dropdown-menu-trigger"]'))) {
                    event.preventDefault();
                  }
                }}
                onFocusOutside={(event) => {
                  const target = event.target;
                  if (target instanceof Element && (target.closest('[data-slot="dropdown-menu-content"]') || target.closest('[data-slot="dropdown-menu-trigger"]'))) {
                    event.preventDefault();
                  }
                }}
                className="w-[min(390px,calc(100vw-24px))] max-h-[min(560px,calc(100dvh-96px))] overflow-y-auto rounded-2xl border-white/10 bg-popover p-2 shadow-2xl"
              >
                <div className="flex items-center justify-between px-3 py-2">
                  <div>
                    <p className="text-sm font-semibold">Audio</p>
                    <p className="text-xs text-muted-foreground">Choose your microphone and speaker</p>
                  </div>
                  <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full text-muted-foreground hover:bg-white/10 hover:text-foreground" onClick={() => setAudioSettingsOpen(false)} title="Close audio menu">
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </div>

                <div className="border-t border-border px-1 pt-2">
                  <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">Select a Microphone</p>
                  <div role="group" aria-label="Select a microphone" className="space-y-0.5">
                    {microphoneDevices.filter((device) => device.deviceId !== 'default').map((device) => {
                      const selected = selectedMicrophoneId === device.deviceId;
                      return (
                        <button key={device.deviceId} type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground" onClick={() => void handleMicrophoneSelect(device.deviceId)} title={device.label || 'Microphone'}>
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selected ? <Check className="h-4 w-4" /> : null}</span>
                          <Mic className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate">{device.label || `Microphone ${device.deviceId.slice(0, 6)}`}</span>
                        </button>
                      );
                    })}
                    <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground" onClick={() => void handleMicrophoneSelect('default')}>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selectedMicrophoneId === 'default' ? <Check className="h-4 w-4" /> : null}</span>
                      <Mic className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">Same as System</span>
                    </button>
                    {microphoneDevices.length === 0 ? <p className="px-2 py-2 text-xs text-muted-foreground">No microphone detected. Check browser permissions.</p> : null}
                  </div>
                </div>

                <div className="mt-2 border-t border-border px-1 pt-2">
                  <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">Select a Speaker</p>
                  <div role="group" aria-label="Select a speaker" className="space-y-0.5">
                    {speakerDevices.filter((device) => device.deviceId !== 'default').map((device) => {
                      const selected = selectedSpeakerId === device.deviceId;
                      return (
                        <button key={device.deviceId} type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground" onClick={() => void handleSpeakerSelect(device.deviceId)} title={device.label || 'Speaker'}>
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selected ? <Check className="h-4 w-4" /> : null}</span>
                          <Volume2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate">{device.label || `Speaker ${device.deviceId.slice(0, 6)}`}</span>
                        </button>
                      );
                    })}
                    <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground" onClick={() => void handleSpeakerSelect('default')}>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selectedSpeakerId === 'default' ? <Check className="h-4 w-4" /> : null}</span>
                      <Volume2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">Same as System</span>
                    </button>
                    {speakerDevices.length === 0 ? <p className="px-2 py-2 text-xs text-muted-foreground">Speaker selection is not available in this browser.</p> : null}
                  </div>
                </div>

                <div className="mt-2 border-t border-border pt-1">
                  <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground" onClick={() => setAudioSettingsOpen(false)} aria-label="Close audio settings">
                    <ChevronDown className="h-4 w-4" />
                    <span>Done</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>

        {isMutedByHost ? (
          <Button
            onClick={requestUnmute}
            size="lg"
            variant="outline"
            className="h-12 rounded-full border-white/10 bg-white/5 px-4 text-white/80 hover:bg-white/10 hover:text-white"
            disabled={unmuteRequested}
          >
            {unmuteRequested ? 'Requested' : 'Request to unmute'}
          </Button>
        ) : null}

            <PopoverAnchor asChild>
              <div className="flex items-center gap-0.5 rounded-full bg-white/[0.08] p-0.5">
              <Button
                onClick={toggleCamera}
                size="lg"
                variant={isCameraOn ? 'default' : 'destructive'}
                className={isCameraOn ? 'h-11 w-11 rounded-full bg-transparent px-0 text-white hover:bg-white/10' : 'h-11 w-11 rounded-full bg-red-600 px-0 hover:bg-red-500'}
                aria-label={isCameraOn ? 'Turn camera off' : 'Turn camera on'}
                title={selectedCameraLabel}
              >
                {isCameraOn ? <VideoIcon className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </Button>
              <PopoverTrigger asChild>
                <Button
                onClick={() => {
                  setAudioSettingsOpen(false);
                }}
                size="lg"
                variant="outline"
                className="hidden h-11 w-11 rounded-full border-0 bg-transparent px-0 text-white/65 hover:bg-white/10 hover:text-white lg:flex"
                title={videoSettingsOpen ? 'Hide video settings' : 'Show video settings'}
                aria-label={videoSettingsOpen ? 'Hide video settings' : 'Show video settings'}
                aria-expanded={videoSettingsOpen}
                >
                  {videoSettingsOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                </Button>
              </PopoverTrigger>
              </div>
            </PopoverAnchor>
          </div>

          <div className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-2">
            {isScreenSharing ? (
              <Button
                onClick={() => void toggleScreenShare(false)}
                size="lg"
                disabled={isScreenShareBusy}
                className="h-11 rounded-full bg-primary px-4 text-white hover:bg-primary/90"
                title="Stop presenting"
              >
                <Square className="mr-2 h-4 w-4" />
                <span className="hidden sm:inline">Stop sharing</span>
              </Button>
            ) : (
              <Button
                onClick={() => void toggleScreenShare(true)}
                size="lg"
                variant="outline"
                disabled={isScreenShareBusy}
                className="h-11 rounded-full border-0 bg-white/10 px-3 text-white/80 hover:bg-white/20 hover:text-white"
                title="Share screen or window"
              >
                <Share2 className="h-5 w-5" />
                <span className="ml-2 hidden sm:inline">Share</span>
              </Button>
            )}

            <Button
              onClick={isHandRaised ? lowerHand : raiseHand}
              size="lg"
              variant={isHandRaised ? 'default' : 'outline'}
              className={isHandRaised ? 'hidden h-11 w-11 rounded-full bg-amber-500 px-0 text-white hover:bg-amber-600 sm:flex' : 'hidden h-11 w-11 rounded-full border-0 bg-white/10 px-0 text-white/80 hover:bg-white/20 hover:text-white sm:flex'}
              title={isHandRaised ? 'Lower hand' : 'Raise hand'}
            >
              <Hand className="w-5 h-5" />
            </Button>

            <Button
              onClick={() => setActiveSidebarTab(activeSidebarTab === "chat" ? null : "chat")}
              aria-label={unreadChatCount ? `Chat, ${unreadChatCount} unread messages` : 'Chat'}
              title="Chat"
              style={{ position: 'relative', overflow: 'visible' }}
              size="lg"
              variant={(activeSidebarTab === "chat") ? 'default' : 'outline'}
              className={(activeSidebarTab === "chat") ? 'hidden h-11 w-11 rounded-full bg-primary px-0 hover:bg-primary/90 sm:flex' : 'hidden h-11 w-11 rounded-full border-0 bg-white/10 px-0 text-white/80 hover:bg-white/20 hover:text-white sm:flex'}
            >
              <MessageSquare className="w-5 h-5" />
              {unreadChatCount > 0 ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white shadow-sm ring-2 ring-slate-950">{unreadChatCount > 99 ? '99+' : unreadChatCount}</span> : null}
            </Button>

            <Button
              onClick={() => setActiveSidebarTab(activeSidebarTab === 'participants' ? null : 'participants')}
              size="lg"
              variant={activeSidebarTab === 'participants' ? 'default' : 'outline'}
              className={activeSidebarTab === 'participants' ? 'relative hidden h-11 w-11 rounded-full bg-primary px-0 hover:bg-primary/90 sm:flex' : 'relative hidden h-11 w-11 rounded-full border-0 bg-white/10 px-0 text-white/80 hover:bg-white/20 hover:text-white sm:flex'}
              title="Participants"
              aria-label={`Participants, ${participantCount} in meeting${waiting.total ? `, ${waiting.text}` : ''}`}
            >
              <Users className="h-5 w-5" />
              {waiting.total > 0 ? (
                <span aria-hidden="true" data-testid="participants-waiting-badge" className="absolute right-0.5 top-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white shadow-sm ring-2 ring-slate-950">{waiting.total > 99 ? '99+' : waiting.total}</span>
              ) : (
                <span aria-hidden="true" className="absolute right-0.5 top-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[10px] font-semibold text-slate-950 shadow-sm ring-2 ring-slate-950">{participantCount}</span>
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="lg" variant="outline" className="relative h-11 w-11 rounded-full border-0 bg-white/10 px-0 text-white/80 hover:bg-white/20 hover:text-white" title="More meeting options" aria-label={['More meeting options', waiting.total ? waiting.text : '', unreadChatCount ? `${unreadChatCount} unread chat messages` : ''].filter(Boolean).join(', ')}>
                  <MoreHorizontal className="h-5 w-5" />
                  {waiting.total > 0 || unreadChatCount > 0 ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white shadow-sm ring-2 ring-slate-950 sm:hidden">{(() => { const count = waiting.total || unreadChatCount; return count > 99 ? '99+' : count; })()}</span> : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" sideOffset={10} className="w-56">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Meeting {roomLabel}</DropdownMenuLabel>
                <DropdownMenuItem onSelect={copyRoomLink}><Copy className="h-4 w-4" /> Copy meeting link</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSoundSettingsOpen(true)}><Volume2 className="h-4 w-4" /> Notification sounds</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setHideSelf((current) => !current)}>
                  {hideSelf ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  {hideSelf ? 'Show my tile' : 'Hide my tile'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setMirrorSelfView((current) => !current)}>
                  <VideoIcon className="h-4 w-4" />
                  Mirror my video: {mirrorSelfView ? 'On' : 'Off'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIsLowDataMode(!isLowDataMode)}><Signal className="h-4 w-4" /> Low data mode: {isLowDataMode ? 'On' : 'Off'}</DropdownMenuItem>
                <DropdownMenuItem className="lg:hidden" onSelect={() => {
                  setVideoSettingsOpen(false);
                  // Allow Radix to finish dismissing the More menu before
                  // opening the parent Popover, otherwise the menu close is
                  // treated as an outside interaction and closes Audio too.
                  window.setTimeout(() => setAudioSettingsOpen(true), 50);
                }}><Mic className="h-4 w-4" /> Audio settings</DropdownMenuItem>
                <DropdownMenuItem className="lg:hidden" onSelect={() => {
                  setAudioSettingsOpen(false);
                  // Let the More menu finish its dismissal before opening the
                  // parent Popover; otherwise Radix treats the menu close as
                  // an outside interaction and immediately closes Video options.
                  window.setTimeout(() => setVideoSettingsOpen(true), 50);
                }}><VideoIcon className="h-4 w-4" /> Video options</DropdownMenuItem>
                <DropdownMenuItem className="lg:hidden" onSelect={isHandRaised ? lowerHand : raiseHand}><Hand className="h-4 w-4" /> {isHandRaised ? 'Lower hand' : 'Raise hand'}</DropdownMenuItem>
                <DropdownMenuItem className="lg:hidden" onSelect={() => setActiveSidebarTab('chat')}><MessageSquare className="h-4 w-4" /> Open chat {unreadChatCount > 0 ? `(${unreadChatCount > 99 ? '99+' : unreadChatCount} unread)` : ''}</DropdownMenuItem>
                <DropdownMenuItem className="lg:hidden" onSelect={() => setActiveSidebarTab('participants')}><Users className="h-4 w-4" /> Participants ({participantCount}){waiting.total ? <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[10px] font-semibold text-white">{waiting.total} waiting</span> : null}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void toggleFullscreen()}>
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Layout</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={effectiveLayoutMode}
                  onValueChange={(value) => chooseLayout(value as 'gallery' | 'spotlight' | 'sidebar')}
                >
                  <DropdownMenuRadioItem className="items-center gap-3 py-1.5" value="gallery" disabled={hostSpotlightActive && !isHost}>
                    <span aria-hidden="true" className="grid h-7 w-9 grid-cols-2 gap-0.5 rounded border border-current/30 p-0.5 opacity-80">
                      <span className="rounded-sm bg-current/45" /><span className="rounded-sm bg-current/25" />
                      <span className="rounded-sm bg-current/25" /><span className="rounded-sm bg-current/45" />
                    </span>
                    <span className="flex min-w-0 flex-col"><span>Gallery view</span><span className="text-[10px] text-muted-foreground">Show everyone in a grid</span></span>
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem className="items-center gap-3 py-1.5" value="spotlight" disabled={hostSpotlightActive && !isHost}>
                    <span aria-hidden="true" className="flex h-7 w-9 items-center justify-center rounded border border-current/30 p-1 opacity-80">
                      <span className="h-full w-full rounded-sm bg-current/40" />
                    </span>
                    <span className="flex min-w-0 flex-col"><span>Spotlight view</span><span className="text-[10px] text-muted-foreground">Focus one participant</span></span>
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem className="items-center gap-3 py-1.5" value="sidebar" disabled={hostSpotlightActive && !isHost}>
                    <span aria-hidden="true" className="flex h-7 w-9 gap-0.5 rounded border border-current/30 p-1 opacity-80">
                      <span className="h-full flex-1 rounded-sm bg-current/40" />
                      <span className="flex h-full w-2/5 flex-col gap-0.5"><span className="flex-1 rounded-sm bg-current/55" /><span className="flex-1 rounded-sm bg-current/25" /></span>
                    </span>
                    <span className="flex min-w-0 flex-col"><span>Sidebar view</span><span className="text-[10px] text-muted-foreground">Focus with side tiles</span></span>
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                {isModerator ? (
                  <>
                    <DropdownMenuSeparator className="lg:hidden" />
                    <DropdownMenuLabel className="lg:hidden">{isHost ? 'Host and recording' : 'Moderator controls'}</DropdownMenuLabel>
                    <DropdownMenuItem className="lg:hidden" onSelect={() => openModerationConfirm({ kind: 'mute-all' })}><MicOff className="h-4 w-4" /> Mute everyone…</DropdownMenuItem>
                    <DropdownMenuItem className="lg:hidden" onSelect={() => setActiveSidebarTab('participants')}><Users className="h-4 w-4" /> Manage participants</DropdownMenuItem>
                    {isHost ? (
                      <>
                        <DropdownMenuItem className="lg:hidden" onSelect={() => setMeetingLocked(!isMeetingLocked)}>
                          {isMeetingLocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                          {isMeetingLocked ? 'Unlock meeting' : 'Lock meeting'}
                        </DropdownMenuItem>
                        {(recordingStatus === 'idle' || recordingStatus === 'failed') ? <DropdownMenuItem className="lg:hidden" onSelect={startRecording}><Circle className="h-4 w-4 text-red-500" /> Start recording</DropdownMenuItem> : null}
                        {recordingStatus === 'recording' ? <DropdownMenuItem className="lg:hidden" onSelect={pauseRecording}><Pause className="h-4 w-4" /> Pause recording</DropdownMenuItem> : null}
                        {recordingStatus === 'paused' ? <DropdownMenuItem className="lg:hidden" onSelect={resumeRecording}><Play className="h-4 w-4" /> Resume recording</DropdownMenuItem> : null}
                        {['awaiting_recorder', 'recording', 'paused'].includes(recordingStatus) ? <DropdownMenuItem className="lg:hidden" onSelect={stopRecording}><Square className="h-4 w-4" /> Stop recording</DropdownMenuItem> : null}
                      </>
                    ) : null}
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled><Signal className="h-4 w-4" /> Network: {networkQuality}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {isModerator ? (
            <div className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="lg" variant="outline" className="hidden h-11 rounded-full border-0 bg-white/10 px-3 text-white/80 hover:bg-white/20 hover:text-white lg:flex" title="Host controls">
                    <Shield className="h-5 w-5" /><span className="ml-2 hidden lg:inline">{isHost ? 'Host' : 'Moderator'}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" sideOffset={10} className="w-56">
                   <DropdownMenuLabel>{isHost ? 'Host controls' : 'Moderator controls'}</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => openModerationConfirm({ kind: 'mute-all' })}><MicOff className="h-4 w-4" /> Mute everyone…</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setActiveSidebarTab('participants')}><Users className="h-4 w-4" /> Manage participants</DropdownMenuItem>
                   {isHost ? (
                     <DropdownMenuItem onSelect={() => setMeetingLocked(!isMeetingLocked)}>
                       {isMeetingLocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                       {isMeetingLocked ? 'Unlock meeting' : 'Lock meeting'}
                     </DropdownMenuItem>
                   ) : null}
                </DropdownMenuContent>
              </DropdownMenu>

               {isHost ? <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="lg" variant="outline" className={recordingStatus === 'recording' ? 'hidden h-11 rounded-full border-red-500/30 bg-red-500/10 px-3 text-red-200 hover:bg-red-500/20 lg:flex' : 'hidden h-11 rounded-full border-0 bg-white/10 px-3 text-white/80 hover:bg-white/20 hover:text-white lg:flex'} title="Recording controls">
                    <Circle className={`h-4 w-4 ${recordingStatus === 'recording' ? 'fill-red-500 text-red-500' : 'text-red-400'}`} />
                    <span className="ml-2 hidden lg:inline">{recordingStatus === 'recording' ? 'Recording' : 'Record'}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" sideOffset={10} className="w-52">
                  <DropdownMenuLabel>Recording</DropdownMenuLabel>
                  {recordingStatus === 'idle' || recordingStatus === 'failed' ? <DropdownMenuItem onSelect={startRecording}><Circle className="h-4 w-4 text-red-500" /> Start recording</DropdownMenuItem> : null}
                  {recordingStatus === 'recording' ? <DropdownMenuItem onSelect={pauseRecording}><Pause className="h-4 w-4" /> Pause recording</DropdownMenuItem> : null}
                  {recordingStatus === 'paused' ? <DropdownMenuItem onSelect={resumeRecording}><Play className="h-4 w-4" /> Resume recording</DropdownMenuItem> : null}
                  {['awaiting_recorder', 'recording', 'paused'].includes(recordingStatus) ? <DropdownMenuItem onSelect={stopRecording}><Square className="h-4 w-4" /> Stop recording</DropdownMenuItem> : null}
                  {recordingStatus === 'awaiting_recorder' || recordingStatus === 'stopping' ? <DropdownMenuItem disabled>{recordingStatus === 'stopping' ? 'Stopping…' : 'Starting recorder…'}</DropdownMenuItem> : null}
                </DropdownMenuContent>
               </DropdownMenu> : null}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="lg"
                    className="h-11 w-11 rounded-full bg-red-600 px-0 text-white shadow-[0_14px_28px_-18px_rgba(220,38,38,0.9)] hover:bg-red-500 sm:w-auto sm:px-4"
                    title="Leave options"
                  >
                    <PhoneOff className="h-5 w-5 sm:mr-2" />
                    <span className="hidden sm:inline">Leave</span>
                    <ChevronUp className="ml-2 hidden h-3.5 w-3.5 sm:block" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={10} className="w-64 rounded-xl p-2">
                  <DropdownMenuLabel className="px-2 py-2">
                    <span className="block text-sm font-semibold">Leave this meeting?</span>
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Choose what happens to everyone else.</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="rounded-lg p-3" onSelect={leaveRoom}>
                    <PhoneOff className="h-4 w-4" />
                    <div><p className="font-medium">Leave meeting</p><p className="text-xs text-muted-foreground">The meeting continues without you</p></div>
                  </DropdownMenuItem>
                   {isHost ? (
                     <DropdownMenuItem className="rounded-lg p-3 text-red-500 focus:text-red-500" onSelect={handleEndMeeting}>
                       <Square className="h-4 w-4" />
                       <div><p className="font-medium">End meeting for everyone</p><p className="text-xs text-muted-foreground">Disconnect all participants</p></div>
                     </DropdownMenuItem>
                   ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-2">
              <Button
                onClick={leaveRoom}
                size="lg"
                className="h-11 w-11 rounded-full bg-red-600 px-0 text-white shadow-[0_14px_28px_-18px_rgba(220,38,38,0.9)] hover:bg-red-500 sm:w-auto sm:px-4"
              >
                <PhoneOff className="h-5 w-5 sm:mr-2" />
                <span className="hidden sm:inline">Leave</span>
              </Button>
            </div>
          )}
        </div>
        </Popover>
      </div>

      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleBackgroundFile}
      />
      {recordingError ? (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-100">
          {recordingError}
        </div>
      ) : null}
    </div>
    </OverlayPortalContext.Provider>
    </MeetingMediaBoundary>
  );
}
