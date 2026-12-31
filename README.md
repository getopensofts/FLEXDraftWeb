# FLEXDrafts Web PWA (`flexdraft.pages.dev`)

Responsive Progressive Web App for **iPhone, Android, Tablet, and Desktop**, built with feature and visual parity with the Android **FLEXDrafts** app (`getopensofts/FLEXDraft` — completely separate and untouched).

## Architecture: Hybrid Storage & Security

- **Authentication (Cloudflare D1 via Pages Functions):**
  - Every user signs up with a unique username (3–32 chars, case-insensitive), their full name (prefilled as author on exports), and password (min 6 chars).
  - Passwords are hashed server-side using **PBKDF2-SHA256 (100,000 iterations)** with a unique random salt and timing-safe comparison.
  - Sessions use random SHA-256–hashed tokens stored in D1 with `HttpOnly; SameSite=Lax; Secure` cookies.
- **Automatic Private Cloud Sync (Cloudflare D1 + R2):**
  - Scripts, shot metadata, canvas node positions, cast/location notes, and tags sync to **Cloudflare D1**.
  - Storyboard sketches, gallery images, and cast photos are **automatically compressed on-device** (WebP, max 1024px, `<= 200 KB` target, strict `500 KB` cap) and synced privately via `/api/media` to **Cloudflare R2** (`user-media/<userId>/...`) with SHA-256 deduplication, 50 MB/user quota, 8.5 GB global safety cap, and automatic orphan cleanup.
  - Copies are cached locally on device (IndexedDB + optional desktop `FLEXDraft-Media` folder) for instant offline access.

## Features (100% Parity)

- **Write:** Color-coded editor across Light, Dark, and Sepia themes; bold uppercase centered character cues; balanced centered *italic* dialogue; right-aligned shots/transitions; auto-title-case & bold character mentions; smart Enter progression; undo/redo; tagging; copy with tags; colored Screenplay PDF export.
- **Board:** Responsive grid, automatic Sync Scenes (scene headings in Write create linked panels automatically, just like the APK; manual button catches up), `+ Panel`, reorder, HTML5 sketchpad (pen, eraser, stroke width, undo, clear, save PNG to local media), local gallery/camera upload, shot/movement/duration/done/notes, fullscreen Animatic player, Storyboard PDF export.
- **Shots:** Expandable shot breakdown + Shots PDF export.
- **Stats:** One scrollable page of de-duplicated statistics in five sections — **Production snapshot** tiles, **Runtime & pacing**, **Script** (element breakdown, dialogue by character, locations, character appearances), **Storyboard & camera** (progress, shot types, camera movements) and **Shots** (coverage, shots by location/scene, characters under shots) — with a single full-page PDF export.
- **Project details editing:** New Project asks for **Project name, Author, Genre and Team**; edit them any time via the pencil button on a project card or workspace top bar (also editor format and aspect ratio), so older projects can gain their credits.
- **Screenplay (Node Canvas):** DaVinci Resolve–style open dotted canvas right before Kit; pinch/wheel zoom, pan, free node positioning, drag-onto-card sequence swap keeping arrows wired, minimal card face (`#` + Shot + Location), tap for full details modal.
- **Kit:** Cast & Locations manager (local photos + Table Read voice picker); characters and locations written in the script are added automatically under Characters / Locations (case-insensitive, no duplicates, existing photos/notes preserved). Breakdown report, browser TTS Table Read, and Export/Import hub (`.pdf`, `.fdx`, `.txt`, `.flexdraft`, `FLEXDraft-Media.zip`).
- **Settings:** Theme, font size slider with live Courier Prime preview, dedicated local media folder picker, Account & Cloud Sync status, Full Backup/Restore `.zip`.

## Local Development

```bash
npm install
npm run dev
npm run build
```

## 1-Time Cloudflare Setup (`https://flexdraft.pages.dev`)

1. **Create D1 Database & apply schema:**
   ```bash
   npx wrangler d1 create flexdraft-db
   # Copy the returned database_id into wrangler.toml (replace REPLACE_WITH_YOUR_D1_DATABASE_ID)
   npx wrangler d1 execute flexdraft-db --remote --file=./schema.sql
   ```
2. **Create Cloudflare Pages project named `flexdraft`** (gives you `https://flexdraft.pages.dev`):
   - Connect `getopensofts/FLEXDraftWeb`, OR let GitHub Actions deploy via Wrangler.
   - Bind D1 database `flexdraft-db` to variable name **`DB`** in Pages → Settings → Functions → D1 database bindings.
3. **Add GitHub Repository Secret** (`Settings → Secrets and variables → Actions` in `getopensofts/FLEXDraftWeb`):
   - **`CLOUDFLARE_API_TOKEN`** (with **R2 Edit** and **Cloudflare Pages Edit** + **Account Read** permissions).
   - *(Optional)* **`CLOUDFLARE_ACCOUNT_ID`** (auto-discovered if omitted).
4. **Push to `main` (or trigger Actions → Run workflow):**
   - Uploads built static app to **`r2://getopensofts/Free Web Application/FLEXDraftWeb/`**.
   - Deploys `dist/` + `functions/` to **`https://flexdraft.pages.dev`**.

*(Note: Until D1 is bound, the web app still boots cleanly in local device mode with full editing, storyboarding, node canvas, and local exports.)*

## Credits

FLEXDrafts · GetOpenSofts
