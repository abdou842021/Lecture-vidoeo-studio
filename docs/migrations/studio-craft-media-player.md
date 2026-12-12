# Studio Craft → Lecture Video Studio: functional migration audit

Source repository: `abdouhamadouch/-`  
Target repository: `abdou842021/Lecture-vidoeo-studio`

This migration translates behavior into the target's Next.js/Remotion editor. It does not copy the Telegram bot runtime, account sessions, or deployment secrets into a browser video editor.

## Source-to-target feature mapping

| Source feature | Target implementation or disposition |
|---|---|
| English/Arabic aliases; optional slash and bot-name suffix | Translated into accessible editor controls and keyboard shortcuts. A Telegram text-command parser is not added to the web app. |
| `/play`, `/video`, search phrase or URL | Target scene media types, file attachment, and stock-media search provide the equivalent media-input workflow. The target does not run Telegram's yt-dlp download bot. |
| Per-chat queue, current track, next track | Ordered lesson scenes are the playback queue; playback bar displays current scene index and next scene. |
| Pause and resume | Synchronized lesson preview toggles play/pause. |
| Back/forward by 10 seconds | Playback-bar controls and keyboard shortcuts seek the current narration by ten seconds. |
| Next item and automatic end-of-track advance | Previous/next scene controls; audio-ended and scene-duration handlers advance the synchronized lesson. |
| Stop and leave group call | Stop resets playback to the first scene and zero elapsed time. Leaving a Telegram call has no browser-editor equivalent. Lesson scenes are preserved. |
| Reply to an audio/video message | Attach/upload media to a target scene or select it from the editor media library. Telegram message-reply ingestion is not applicable. |
| Private-chat media delivery | Target exports and downloads the finished MP4; Telegram's send-audio/send-video workflow is not copied. |
| Inline Telegram callback buttons | Replaced by accessible playback controls and keyboard shortcuts. |
| Pending bare command completed by the user's next message | Not needed in a web editor; each action receives its media/file input directly. |
| Per-room concurrency lock and stream-end suppression | Not needed for the single-editor playback state; browser media events and React state govern transitions. |
| Temporary download cleanup and old status-message cleanup | Target manages browser object URLs and render/media assets through its own lifecycle. |
| Bilingual error messages and duration formatting | Target uses editor notices and its own duration/timecode formatting. |
| Health endpoint and Render session-start delay | Target already has its own Next.js deployment and health/render endpoints. Telegram session startup is not imported. |
| Telegram API ID/hash, bot token, assistant session string | Explicitly excluded. These credentials must never be copied into the target app or committed to Git. |

## Playback keyboard controls added

- `Space` or `K`: play/pause synchronized lesson preview.
- `J`: seek backward 10 seconds.
- `L`: seek forward 10 seconds.
- `[`: previous scene.
- `]`: next scene.
- `X`: stop and return to the first scene.
- Existing editor shortcuts remain in place; text inputs, textareas, selects, and content-editable fields are excluded from global shortcuts.

## Target-side capabilities reused

- Existing scene image/video/audio attachments and media library.
- Synchronized narration preview and automatic scene progression.
- MP4 rendering/export and download routes.
- Scene ordering, timeline editing, and project backup/import.
- Existing TTS and media search providers.

## Verification and outstanding boundary

The playback bar, seek/navigation/stop controls, and keyboard shortcuts are committed on the migration branch. The build and end-to-end video/audio workflows passed for the prior migration head `65d12fb3770bea85f3604a2660d0248f91314e29`. The latest keyboard-shortcut commit must pass its own CI run before this migration is considered verified.

Telegram-specific live group-call behavior is intentionally not reproduced: it is not a video-editor function. No source credentials or private sessions were transferred.
