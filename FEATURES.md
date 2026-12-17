# TSMeet Features

A complete inventory of what TSMeet does today. Anything not listed here is not
implemented — this file is not a roadmap.

For *how to use* these features, read the [User Guide](docs/USER_GUIDE.md).
For *how they work*, read [ARCHITECTURE.md](ARCHITECTURE.md).

Legend: **Available** — shipped and covered by the default stack ·
**Optional** — requires a Docker profile or extra configuration ·
**Rollback only** — exists for controlled fallback, not normal use.

---

## Meeting experience

| Feature | Status | Notes |
|---|---|---|
| Camera and microphone preview before joining | Available | Choose devices before entering |
| Consistent TSMeet branding | Implemented | Shared camera/chat/T logo on public/auth/workspace screens; SVG/ICO favicons, Apple touch and maskable launcher assets, web manifest and social-link image. Manifest metadata does not provide offline support |
| Safari capture preferences | Implemented; device retest pending | Pre-join capture uses explicit buttons; joining and page reload restore room/user-scoped camera and microphone choices; host approval requires a participant tap to unmute. Lost microphone tracks require a fresh tap; pending unmute is reversed if host mute or leave invalidates it |
| Input/output device selection | Available | Microphone, camera, and speaker pickers |
| Gallery layout | Available | Grid of participants |
| Active-speaker layout | Available | Current speaker on stage; stage video shows the full camera frame (letterboxed, not cropped) |
| Pinned participant | Available | Pinning switches to spotlight automatically; other tiles stay hidden until Gallery or Sidebar view is selected |
| Host-controlled spotlight | Implemented; production/reconnect retest pending | Host can spotlight a participant for everyone in Spotlight or Sidebar mode, switch back to Gallery, and attendees follow the shared focus |
| Meeting-shell fullscreen | Implemented; production/device retest pending | Fullscreen includes toolbar and scoped popup portals in gallery/focus views. With no side panel open, the toolbar and stage buttons overlay the video and hide after 3 s without input (pointer, touch or key brings them back); they stay visible while a menu, popover or dialog is open, while hovered, or while a toolbar control has keyboard focus |
| SDK remote track rendering | Implemented; real-media retest pending | Existing LiveKit Room reused with VideoTrack and one RoomAudioRenderer; local preview remains custom |
| Hide your own tile | Available | Local only; others still see you |
| Self-view mirroring | Available | Off by default; More menu toggle. Affects only your own preview, never the video others receive; not persisted across joins |
| Screen sharing | Implemented; browser/device retest pending | Tab, window, or entire screen with local presenter preview and browser-stop state sync. When a remote participant starts sharing, viewers switch automatically to the shared screen on stage with participant videos in the sidebar, unless the host has set a spotlight/sidebar layout. Pin, unpin or a layout choice dismisses it for that viewer until a new share starts; the view returns to the previous layout when sharing ends. The presenter is not switched to their own screen |
| Screen share with system audio | Implemented; browser-dependent | Direct share action delegates audio on/off choice to the browser dialog |
| Virtual background blur and image | Implemented; real-device retest pending | LiveKit local-camera processor on browsers that support the required video APIs; image upload, None reset, camera replacement and reconnect handling. The chosen effect and image are remembered per user in this browser (localStorage) and re-applied after a page reload or in the next meeting; uploads are downscaled to at most 1280 px JPEG so they fit browser storage. Unsupported browsers show an error. MediaPipe WASM is served from this origin (copied from `node_modules` at dev/build time); the segmentation model still loads from Google storage |
| Adaptive video quality | Available | Reacts to measured network conditions. Uplink tiers cap the camera's simulcast layers on the sender (good ≤360p@24, poor ≤180p@15, critical ≤180p@10) without restarting the camera or a background effect; dynacast still decides which layers are sent |
| VP9 SVC with VP8 compatibility fallback | Implemented; real-device/server retest pending | VP9 is selected only when the publishing browser advertises support; LiveKit uses VP8 compatibility fallback otherwise. Codec-regression policy avoids sending both codecs to every subscriber |
| Low-data mode | Available | For constrained connections; applies the poor-tier send caps. If a meeting was joined in low-data mode (180p capture), turning it off restarts the camera once to recover 720p |
| In-meeting chat | Implemented; production/device retest pending | Room-scoped Socket.IO server echo with admitted sender identity, acknowledgement/error feedback and bounded live history; no offline replay or persistent history |
| Chat unread indicators and message bubbles | Implemented; browser retest pending | Incoming messages count while chat is closed/backgrounded; focused visible chat clears count; own messages align right, others left; badge displays 99+ above 99 |
| Hand raising | Available | With host visibility |
| Meeting notification sounds | Implemented; audible device retest pending | 12 original self-hosted stereo WAV chimes for join/leave, waiting requests, unread chat, moderator hand alerts, recording transitions, reconnect and meeting end. More menu includes on/off, volume, join/leave toggle and individual sound previews. Gesture-gated playback, cooldowns, large-room suppression and synthesized fallback; no external audio service. Preview: `/sounds/preview.html` |
| Participant status indicators | Available | Zoom-style participant list shows avatar, name/role, mute, camera, hand, host/co-host badges, pin and moderation actions |
| Media-independent participant roster | Implemented; device retest pending | Approved signaling participants appear even before SFU connection; matching media identities are deduplicated. After a server roster snapshot, stale media cannot add departed/removed attendees back to the count |
| Network quality indicator | Available | Shown in the meeting header |
| Responsive mobile layout | Available | Verified down to 320 px |

<p align="center">
  <img src="docs/images/share-options.png" alt="Share menu with screen or window sharing, with or without system audio" width="620">
</p>

---

## Host and participant controls

| Feature | Status | Who can use it |
|---|---|---|
| Waiting room with admit / deny | Available | Host; co-hosts are authorized to admit/deny, but join requests are currently delivered only to the host. A banner above the toolbar (desktop and mobile) shows the newest request with Admit/Deny, a red count badge appears on Participants (and on More below 640 px), and a screen-reader status announces arrivals; none depends on notification sounds. Request cards show the time the request was first seen instead of a connection id |
| Admit all | Available | Host, co-host |
| Request to join again after denial | Available | Participant |
| Mute one participant | Available | Host, co-host |
| Mute all | Available | Host, co-host; asks for confirmation. Muted participants must request to unmute, and the host approves |
| Stop a participant's video | Available | Host, co-host |
| Remove a participant | Available | Host, co-host; asks for confirmation. A removed participant who rejoins waits for admission again |
| Request to unmute, with approval | Available | Participant asks, host decides from the banner or participants panel |
| Lock meeting | Available | Host |
| Promote / demote co-host | Available | Host |
| Transfer host | Available | Host; asks for confirmation (the previous host becomes a co-host) |
| End meeting for everyone | Available | Host |
| Automatic host failover on disconnect | Available | Creator reclaims host on rejoin |
| Searchable participant panel | Available | Everyone |
| Copy meeting link | Available | Everyone; room and dashboard copy actions confirm success with a toast, and on failure show the link for manual copy |
| Audit log of moderation actions | Available | Written server-side |

<p align="center">
  <img src="docs/images/participants-panel.png" alt="Participants panel with search, invite, mute, and pin controls" width="620">
</p>

---

## Accounts, rooms, and access

| Feature | Status | Notes |
|---|---|---|
| Registration and sign-in | Available | New passwords are limited to 72 UTF-8 bytes before bcrypt hashing; legacy hashes remain usable until individually reset |
| Session-aware public navigation | Implemented; production retest pending | Verified account cookies show Dashboard/Sign out on home and route meeting CTAs to dashboard. Signed-in accounts are redirected away from login/register without rendering their forms; room-scoped guests can still create/sign into an account. Loading/outage states offer checking/retry instead of assuming logout; focus/back and session-change events recheck the cookie |
| Protected dashboard | Available | Meetings, calendars, recordings |
| Room creation with title and description | Available | — |
| Optional room password | Available | Explicitly enable “Require meeting password” on the dashboard; separate new-password autocomplete hint; new passwords are limited to 72 UTF-8 bytes before bcrypt hashing and checked at join; the hash is excluded from room details and lists |
| Guest join via shareable link | Available | No account; token bound to that one room |
| Meeting history | Available | Rooms you created |
| Participant limit | Available | `MAX_PARTICIPANTS`, default 50 |

---

## Scheduling and booking

| Feature | Status | Notes |
|---|---|---|
| Weekly availability per calendar | Available | Per-weekday time ranges |
| Slot duration, interval, and buffer | Available | Configurable per calendar |
| Booking window and daily slot limit | Available | Limits how far ahead and how many |
| Holidays | Available | Full-day or partial blocks |
| Disabled slots | Available | One-off blocked ranges with a reason |
| Personal calendars | Available | One booking per slot |
| Personal meeting link | Available | Stable share URL for a reusable personal booking page |
| Event calendars | Available | Capacity per slot |
| Round-robin calendars | Available | Assignment across team members |
| Per-member availability in round robin | Available | Slot offered only if a member is free |
| Public booking page | Available | Shareable by slug |
| Embeddable booking widget | Available | `/embed/<slug>` |
| Custom booking form fields | Available | Defined per calendar |
| Confirmation message with variables | Available | e.g. `{{bookerName}}` |
| Reminder offsets | Available | Returned with the booking |
| Booking cancellation | Available | Calendar owner |
| Overbooking protection | Available | Per-calendar advisory lock in MySQL |
| Meeting link per booking | Available | `/meetings/<bookingId>` |
| Recurring bookings | Available | Daily or weekly series, bounded by the calendar owner (2–12 occurrences) |

---

## Recording

| Feature | Status | Notes |
|---|---|---|
| Server-side composite recording | Optional | LiveKit Egress; `recording` Docker profile |
| Consent confirmation before start | Available | Enforced by the API, not just the UI |
| Pause and resume | Optional | Each resume opens a new segment |
| Recording status visible to participants | Available | Broadcast over Socket.IO |
| Auto-record prompt from a calendar | Available | Prompts the host; never silent |
| Private recording archive | Optional | Owner-only listing |
| Short-lived presigned download URLs | Optional | Bucket stays private |
| Per-segment download for paused recordings | Optional | Each part is individually retrievable |
| Recording lifecycle safety | Optional | Start is idempotent per room; stale pause/resume/stop commands are rejected; Egress segments need a file result before completion |
| Recording deletion | Optional | Removes rows, objects, and local files |
| Storage quota enforcement | Optional | `507` when exhausted |
| Session recovery after backend restart | Available | Unfinished sessions rehydrated at startup |
| Retention configuration | Optional | `RECORDING_RETENTION_DAYS`, default 30 |
| Guest identity cleanup | Available | `GUEST_RETENTION_DAYS`, default 7 |

Recording is **off by default** because compositing is CPU-intensive. Enable it
per [docs/OPTIONAL_DOCKER_PROFILES.md](docs/OPTIONAL_DOCKER_PROFILES.md).

---

## Infrastructure and security

| Feature | Status | Notes |
|---|---|---|
| Self-hosted LiveKit SFU | Available | No LiveKit Cloud or paid media API |
| LiveKit UDP mux on `7882/udp` | Available | TCP fallback on `7881/tcp` |
| Embedded TURN | Optional | `3478/udp`, `5349/tcp` when enabled |
| Legacy WebRTC mesh | Rollback only | `MAX_MESH_PARTICIPANTS`, default 8 |
| HttpOnly session cookie | Available | Not readable from JavaScript |
| Cookie-based identity recovery | Implemented; device retest pending | Meeting/dashboard/calendar identity is verified through `/api/auth/session`; guest entry preserves a valid account cookie |
| Same-origin Next.js API proxy | Available | Keeps the cookie same-origin |
| Server-derived meeting roles | Available | Clients cannot claim host |
| Five-minute LiveKit join tokens | Available | Issued only after waiting-room approval |
| DTLS-SRTP media encryption | Available | WebRTC in transit |
| Helmet security headers | Available | — |
| Rate limiting | Available | Auth and public APIs |
| CORS restricted to `FRONTEND_URL` | Available | — |
| Signed LiveKit webhooks | Available | Idempotent via `livekit_webhook_events` |
| Parameterised SQL throughout | Available | — |
| Prometheus metrics | Optional | `/metrics`; keep it private |
| Grafana, Loki, Promtail dashboards | Optional | `observability` Docker profile |
| Automated TLS renewal timer | Available | systemd timer with LiveKit reload hook |

---

## Verified limits

| Limit | Value | Basis |
|---|---|---|
| Participants per room, verified | **20** | Measured on an 8-vCPU node: 38.1 Mbps, 0% loss |
| Participants per room, configured cap | 50 | `MAX_PARTICIPANTS` — a ceiling, not a tested guarantee |
| Mesh rollback rooms | 8 | `MAX_MESH_PARTICIPANTS` |
| Backend replicas | 1 | Live room state is in process memory |
| Visible remote video tiles | 9 desktop / 4 mobile | Layout policy |

The 50-participant test did not pass on the reference node. Size hardware from
[docs/CAPACITY_AND_SCALING.md](docs/CAPACITY_AND_SCALING.md), not from the
configured ceiling.

---

## Not implemented

Stated plainly so nobody plans around them:

- Email delivery of booking confirmations and reminders (the API returns reminder
  schedules; sending is not wired up)
- Rescheduling an existing booking (`allowRescheduling` is accepted but the flow
  is not built)
- Breakout rooms, live captions, transcription
- Multiple backend replicas / horizontal API scaling
- Splitting one meeting across several SFU nodes
