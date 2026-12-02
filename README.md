# HarmonAI Download Manager

**Download Smarter. Take Control.**

A local-first desktop download manager combining segmented HTTP/HTTPS transfer acceleration, intelligent Link Grabbing, priority queue scheduling, SQLite persistence with crash recovery, and an independent Floating Download Monitor.

## Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Vite.
- **Full-Stack Engine (`server.ts`, `server/`)**: Node.js 22 (`node:sqlite` + `http`/`https` multi-segment Range engine + Express + SSE live telemetry) for immediate local/container execution on port `3000`.
- **Native Windows Desktop (`src-tauri/`)**: Tauri 2.x + Rust (`tokio`, `reqwest`, `rusqlite`, `sha2`, `tauri-plugin-clipboard-manager`, `tauri-plugin-notification`, system tray, and dedicated `floating-monitor` secondary window) for Windows 10/11 x64 packaging (`.exe` NSIS / `.msi`).

## Key Capabilities

- **Segmented HTTP/HTTPS Engine**: Multi-connection `Range: bytes=start-end` downloading with automatic single-stream fallback, real-time speed/ETA calculation, bandwidth throttling (`KB/s`), automatic transient retries, and SHA-256 completion verification.
- **URL Analyzer & Link Grabber**: Batch URL extraction from pasted text, redirect chain resolution, `Content-Disposition` filename detection, duplicate flagging, package grouping, and category mapping.
- **Queue & Scheduler**: Priority ordering (`high` / `normal` / `low`), drag-and-drop queue reordering, configurable concurrency limits, and daily/weekday automated start/pause schedules persisted in SQLite.
- **Floating Download Monitor**: Independent draggable monitor supporting Compact & Expanded modes, opacity slider, always-on-top pin, and live Pause/Resume controls (`?widget=1` standalone route for Tauri secondary window).
- **Security**: Local-only operation with zero telemetry or cloud accounts, SSRF protection (blocks loopback/private/metadata IPs across redirect hops), filename sanitization (including Windows reserved device names), and strict destination directory confinement.

## Running Locally (Web / Full-Stack Runtime)

```bash
npm install
npm run dev
```

Run automated engine & database tests:

```bash
npm test
```

## Building the Windows Desktop Installer (Tauri 2)

Prerequisites on Windows 10/11 x64:
- Node.js 22+
- Rust Toolchain (`rustup` stable MSVC)
- Microsoft Edge WebView2 Runtime
- Visual Studio C++ Build Tools

Build command:

```bash
npm install
npx tauri build
```

Installers will be generated under `src-tauri/target/release/bundle/nsis/` (`.exe`) and `src-tauri/target/release/bundle/msi/` (`.msi`).
