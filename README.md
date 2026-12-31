# FLEXDrafts Web PWA (`flexdraft.pages.dev`)

Responsive Progressive Web App for **iPhone, Android, Tablet, and Desktop**, built with feature and visual parity with the Android **FLEXDrafts** app (`getopensofts/FLEXDraft` — completely separate and untouched).

## Architecture: Hybrid Storage & Security

- **Authentication (Cloudflare D1 via Pages Functions):**
  - Every user signs up with a unique username (3–32 chars, case-insensitive) and password (min 6 chars).
  - Passwords are hashed server-side using **PBKDF2-SHA256 (100,000 iterations)** with a unique random salt and timing-safe comparison.
  - Sessions use random SHA-256–hashed tokens stored in D1 with `HttpOnly; SameSite=Lax; Secure` cookies.
- **Strictly Text-Only on Cloudflare D1:**
  - Only projects, script elements, shot/panel metadata (`image_ref` filename key only), canvas node positions, cast/location notes, and tags are stored in Cloudflare.
  - Base64 / `data:` image payloads are explicitly rejected server-side.
- **Images & Sketches Strictly Local on Device:**
  - All storyboard sketches, gallery images, and cast/location photos stay strictly inside the user's phone or PC:
    - Cached locally in **IndexedDB** for instant rendering offline.
    - On desktop browsers (Chrome/Edge), users can link a dedicated **`FLEXDraft-Media`** folder on their PC via Settings.
    - On iPhone/Android/Desktop, users can export/import **`FLEXDraft-Media.zip`** anytime.

## Features (100% Parity)

- **Write:** Color-coded editor across Light, Dark, and Sepia themes; bold uppercase centered character cues; balanced centered *italic* dialogue; right-aligned shots/transitions; auto-title-case & bold character mentions; smart Enter progression; undo/redo; tagging; copy with tags; colored Screenplay PDF export.
- **Board:** Responsive grid, Sync Scenes, `+ Panel`, reorder, HTML5 sketchpad (pen, eraser, stroke width, undo, clear, save PNG to local media), local gallery/camera upload, shot/movement/duration/done/notes, fullscreen Animatic player, Storyboard PDF export.
- **Shots:** Expandable shot breakdown + Shots PDF export.
- **Stats:** Overview, Script (color-coded breakdown + expandable Character Mentions), pure Storyboard stats, Shots stats, PDF exports.
- **Screenplay (Node Canvas):** DaVinci Resolve–style open dotted canvas right before Kit; pinch/wheel zoom, pan, free node positioning, drag-onto-card sequence swap keeping arrows wired, minimal card face (`#` + Shot + Location), tap for full details modal.
- **Kit:** Cast & Locations manager (local photos + Table Read voice picker), Breakdown report, browser TTS Table Read, and Export/Import hub (`.pdf`, `.fdx`, `.txt`, `.flexdraft`, `FLEXDraft-Media.zip`).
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

Created by MOHIT BHAGAT · GetOpenSofts
