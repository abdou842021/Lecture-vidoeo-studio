# Studio Craft → Lecture Video Studio: media-player parity

Source: `abdouhamadouch/-` (Studio Craft)  
Target: `abdou842021/Lecture-vidoeo-studio`

This is a behavior-level migration. Telegram/Pyrogram/PyTgCalls infrastructure is not copied into the Next.js/Remotion application.

## Source behavior and target mapping

| Studio Craft behavior | Target adaptation | Status |
|---|---|---|
| `/play` audio and `/video` video modes | Existing scene types and attached audio/video assets in the editor | Existing target capability |
| Per-chat playback queue | Ordered scene timeline acts as the lesson playback queue | Existing target capability |
| Current track and next-track status | Current scene timecode plus scene position and next-scene title in the playback bar | Added |
| Pause / resume | Synced lesson preview play/pause control | Existing target capability |
| Back / forward by 10 seconds | Controls seek the current scene's narration/audio by 10 seconds in either direction | Added |
| Next track | Previous/next scene controls move through the ordered lesson queue | Added |
| Stop and clear queue | Stop preview, reset elapsed time, and return to the first scene; the editable lesson scenes are preserved | Added (adapted safely) |
| Reply to Telegram media and download it | Upload/attach media to a scene using the target editor's existing media inputs/library | Existing target capability |
| Deliver audio/video files in private Telegram chats | Export the finished MP4 and use the target download endpoint; scene assets remain attached to the project | Existing target capability |
| Bilingual command aliases and inline Telegram buttons | Accessible editor controls with action labels/tooltips; no Telegram command parser is introduced into the browser app | Adapted to target UX |
| Group-call join/leave and live PyTgCalls streaming | No direct equivalent in an educational video editor; the target renders and previews lesson media rather than joining Telegram calls | Not applicable |
| yt-dlp extraction and Telegram-specific upload limits | Keep the target's supported media providers, upload validation, and export pipeline; do not add Telegram-specific credentials or downloader runtime | Not copied |

## Implementation

- `app/page.tsx`: previous/next scene, ±10-second seek, stop/reset, and current/next queue status in the synchronized playback bar.
- Source-only call lifecycle and Telegram account/session credentials remain outside the target application.
- The source repository is unchanged.

## Verification

GitHub Actions build and end-to-end video/audio checks are running against the latest migration branch commit. Do not mark the migration complete until both checks pass and a rendered MP4 is inspected.
