# HarmonAI Download Manager — Development Status

## Completed Modules

### Phase 1 & 2: Visual Identity & UI
- Integrated official HarmonAI brand logo (`/public/assets/aistudio/harmonai-logo_c8d85d88.jpg`) and dark-luxury visual system inspired by `harmonai-design-reference_8e004a50.webp`.
- Built full dashboard, sidebar navigation (11 views), Download Cards, Link Grabber, Queue Manager, Categories, Scheduler, Settings (5 tabs), Download Details modal, and About dialog.

### Phase 3 & 4: Real Download Engine, Link Grabber & Queue
- Implemented real HTTP/HTTPS probing (`HEAD` + `Range: bytes=0-0` fallback), redirect chain resolution, and multi-segment Range downloads (`server/engine.ts` + `src-tauri/src/download/mod.rs`).
- Added single-stream fallback, pause/resume from byte offsets, bandwidth throttling, automatic retry handling, and SHA-256 verification.
- Implemented queue processor with concurrency limits, priority levels, and drag-and-drop reordering.

### Phase 5, 6 & 7: Floating Monitor, Clipboard & SQLite Persistence
- Built independent draggable Floating Download Monitor (`src/widgets/FloatingMonitor.tsx`) with Compact/Expanded modes, opacity slider, position persistence, and standalone `?widget=1` window support.
- Implemented `node:sqlite` (`server/db.ts`) and `rusqlite` (`src-tauri/src/database/mod.rs`) schemas with migrations, settings persistence, schedules, notifications, and interrupted download recovery.
- Added configurable clipboard link detection with explicit browser permission handling.

### Phase 8: Automated Testing
- Created `tests/engine.test.ts` testing SSRF validation, path traversal protection, redirects, Range segmented downloads, SHA-256 integrity, single-stream fallback, pause/resume, automatic retries, and SQLite recovery.

## Environment Notes
- In this Linux web preview environment (`x86_64` without `rustc`/Windows WebView2), the live full-stack Node.js + Express + SQLite + React application runs directly on port 3000 (`npm run dev`), while the complete Tauri 2 + Rust desktop source (`src-tauri/`) is ready for `npx tauri build` on Windows 10/11 x64.
