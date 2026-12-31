---
description: Keep FLEXDrafts Android APK and FLEXDraftWeb PWA intelligently in sync for all feature, UI, layout, and data-model changes.
---

# FLEXDrafts Dual-Platform Parity Rule

Whenever any change is requested to **functionality, layout, UI, colors, themes, exports, data models, or sync**, always evaluate and update **both** companion repositories together:

- **Android APK:** `getopensofts/FLEXDraft` (`/home/antigravity/getopensofts/FLEXDraft`)
- **Web PWA + API:** `getopensofts/FLEXDraftWeb` (`/home/antigravity/getopensofts/FLEXDraftWeb`, live at `https://flexdraft.pages.dev`)

## Smart Adaptation (Do Not Blindly Copy)
- Adapt each change idiomatically to its platform so it feels native on **iPhone, Android, tablet, and desktop**:
  - **Android:** Jetpack Compose / Material 3, Room DB (add a `Migration` for schema changes), Hilt, `Bitmap` WebP compression, system `DownloadManager`.
  - **Web:** React + TypeScript + Vite, responsive CSS (mobile bottom nav `< 900px`, desktop sidebar rail `>= 900px`), IndexedDB + optional desktop `FLEXDraft-Media` folder, HTML5 `<canvas>` WebP compression, Cloudflare Pages Functions (D1 + R2).
- If a change is genuinely **platform-only** (for example, Android `DownloadManager` / `AndroidManifest.xml` or Web `sw.js` / `manifest.webmanifest`), skip the irrelevant repo and explicitly state why.

## Shared Contract & Guardrails
- **Auth & Sync Contract:** Keep `username`/`password` auth compatible with both `HttpOnly` cookies (Web) and `Authorization: Bearer <token>` (Android). Keep enum names, JSON payloads, `updatedAt` last-write-wins merge logic, and `imageRef` keys (`storyboard/<projectId>/<file>` and `images/<projectId>/<file>`) matching 1:1 with `schema.sql`.
- **Author Credit Contract:** Never hard-code a developer name in exports, footers, watermarks, share text or the app title. `projects.authorName` (plus the optional `genre` / `team` credits) is the only credit printed. Ask for the user's **full name** when they create an account, and for **Author / Genre / Team** alongside the project name when starting a project. Rows whose `authorName` is still the legacy `"Created by MOHIT BHAGAT"` must be treated as empty (or swapped for the signed-in user's name) on both platforms.
- **Stats & Project Details Parity:** Keep Stats as a single scrollable page divided into **Production snapshot · Runtime & pacing · Script · Storyboard & camera · Shots** with every value shown once (no repeated numbers or sub-tabs), exporting the whole page as one PDF report. Users must be able to edit existing project details (title, format, aspect ratio, author, genre, team) from home cards and the workspace top bar on both platforms.
- **Script Sync Contract:** Keep both platforms matching: new scene headings auto-create linked storyboard panels (manual Sync Scenes is only a catch-up button; deleting a panel must not immediately recreate it), and every CHARACTER cue / SCENE_HEADING location is auto-added to Kit under Characters / Locations (case-insensitive, no duplicates, never clobber user-entered notes/photos/voice).
- **Media Storage Limits:** Auto-compress images and sketches on-device before upload (WebP, max 1024px, `<= 200 KB` target, `500 KB` hard server cap). Keep R2 media strictly private under `user-media/<userId>/...` via `/api/media` with SHA-256 deduplication, 50 MB/user quota, 8.5 GB global safety cap, and automatic orphan cleanup.
- **Play Protect Safety (Android):** Never add `REQUEST_INSTALL_PACKAGES` to `AndroidManifest.xml`; keep in-app update notifications handing downloads to Android's system `DownloadManager`.
- **Persistent Signing (Android):** Never alter signing keystore configuration or CI secrets; let CI auto-bump `versionName`/`versionCode`.
- **App Styling & PDF Parity:** Keep distinct element colors across Light/Dark/Sepia themes, bold uppercase centered character cues, balanced centered italic dialogue, auto-title-case bold character mentions in Action/Dialogue, and matching Screenplay PDF export.

## Verification Before Finishing
- **Web (`FLEXDraftWeb`):** Run `npm run build` and TypeScript-check `functions/` before pushing; confirm `deploy.yml` passes and `https://flexdraft.pages.dev/api/health` reports healthy when API/backend files change.
- **Android (`FLEXDraft`):** Push and watch `build-apk.yml` until green, pull the CI version-bump commit, and confirm the signed APK uploaded cleanly to R2.
- Check whether the companion repository is cloned in the workspace before editing; if only one repo is mounted, flag the required mirror change explicitly.
