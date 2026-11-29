# Make the meeting toolbar responsive without clipping

Written against: commit unavailable

## Implementation status

- **Implemented locally:** responsive overflow-safe toolbar, `lg` priority breakpoint, and More-menu access for Host/Recording actions.
- **Validated locally:** typecheck, targeted ESLint, meeting UI tests, and production build.
- **Still required:** real-browser viewport acceptance at 375px, 768px, 900px, 1024px, 1280px, and fullscreen after deployment.

## Evidence chain

- Surface: `app/room/[roomId]/page.tsx`, approved meeting route, bottom control bar
- Problem: the shell uses `overflow-hidden` while the toolbar forces a single non-wrapping row; at tablet and small desktop widths the combined device, meeting, host, recording, and leave groups can exceed the available width and clip controls.
- Design evidence: the user-provided meeting screenshots show crowded/clipped lower controls at narrower widths; the toolbar owner is `app/room/[roomId]/page.tsx:2215` and the meeting root clips overflow at `app/room/[roomId]/page.tsx:980`.
- Owner: `app/room/[roomId]/page.tsx` owns toolbar grouping and the existing More, Host, and Recording menus.
- Scope and affected surfaces: desktop, tablet, mobile, fullscreen, moderator controls, recording controls, audio/video settings, and leave/end-meeting controls.
- Uncertainty: exact breakpoint should be validated against the supported viewport matrix; the existing `lg` breakpoint is the intended label visibility boundary.

## Design decision

Use a responsive priority model in the existing single-row toolbar: microphone, camera, share, chat, participants, More, and Leave remain primary; Host and Recording become icon/labeled controls only at `lg` and above and remain available from the existing More menu below `lg`. Add an overflow-safe row fallback so controls remain reachable rather than being clipped.

## Reuse

- Existing `Button` variants, `DropdownMenu`, Host controls menu, Recording controls menu, and More menu.
- Existing responsive label utilities (`sm:inline`, `lg:inline`) and dark meeting toolbar tokens.
- Exemplar: current primary toolbar groups and the existing mobile More-menu entries in `app/room/[roomId]/page.tsx`.

## Changes

1. `app/room/[roomId]/page.tsx`
   - Change: make the toolbar row `min-w-0` and overflow-safe while preserving its bottom-fixed visual position and group separators.
   - Change: move Host and Recording triggers to `hidden lg:flex`; expose their existing menu actions from `More` at every viewport below `lg` rather than only the smallest mobile breakpoint.
   - Change: keep primary controls reachable as icon buttons at narrow widths and prevent labels from forcing width expansion.
   - Preserve: host-only authorization, end-meeting versus leave behavior, recording consent flow, audio/video device menus, unread badges, and the current dark visual identity.
   - Verify: no control is clipped at tablet width; all moved actions remain available through More; desktop keeps the current labeled Host/Record presentation; fullscreen keeps the toolbar inside the fullscreen root.

## Scope

- Inherit: all approved meeting states for hosts, co-hosts, moderators, guests, recording idle/active/paused states, and unread chat/participant badges.
- Verify: 375px, 640px, 768px, 900px, 1024px, 1280px, and fullscreen.
- Exclude: meeting media behavior, socket events, microphone/camera logic, menu authorization, and unrelated dashboard navigation.

## Validation

- Product: every primary control remains directly usable; secondary host/recording actions remain discoverable in More; no action disappears because of viewport width.
- Interface: inspect narrow tablet and desktop states with long device names, active recording, unread chat badge, participant count, and host controls enabled.
- System: reuse existing menu owners; confirm there is no second Host or Recording action implementation with divergent authorization.
- Repository: `pnpm.cmd typecheck` → pass; `pnpm.cmd exec eslint app/room/[roomId]/page.tsx` → pass; `pnpm.cmd build` → pass.

## Stop conditions

- Stop if the toolbar has been extracted into a different component or if a breakpoint/token contract elsewhere governs these controls.
- Stop if moving Host/Recording to More changes authorization or recording consent behavior; only presentation ownership should change.

## Design documentation

- After acceptance and validation: record the responsive toolbar priority model in the meeting UI section of `docs/BUG_FIXING_MILESTONES.md`; do not mark the responsive issue complete until real-browser viewport checks pass.
