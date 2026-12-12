# QalaCheck — Technical Specification (MVP v1.0)

## 1. Overview
QalaCheck is a CivicTech / PropTech web platform for monitoring courtyard infrastructure quality (playgrounds, walkways, landscaping) and contractor warranty obligations in Astana (pilot districts: Yessil and Nura; reference case: 76 Respublika Ave, Saryarka).

- **Mobile PWA (`/`):** Resident-facing map, QR entry (`/z/[short_code]`), duplicate check, fast defect reporting, timeline, and seasonal "Before / After" comparison.
- **Desktop Web (`/hoa`):** HOA / Property Management dashboard for issue moderation, courtyard zone polygon editing, acceptance act registry, and one-click A4 PDF warranty claim generation.

## 2. Core Functional Requirements

### 2.1 Mobile PWA (Resident)
1. **Interactive WebGL Map:** MapLibre GL JS with muted OSM vector tiles, native clustering (`clusterMaxZoom: 16`), category filters (`playground`, `path`, `landscaping`), search by residential complex/address, floating QR scan CTA.
2. **QR & Manual Code Entry:** Direct URL `/z/ESIL-042` opens the zone sheet immediately. Built-in camera QR scanner includes a flashlight toggle (`torch`) and manual code input fallback for icy winter signs.
3. **3-State Bottom Sheet (Zone Card):**
   - Decoupled defect status and warranty status.
   - Warranty progress bar with `< 60 days` warning state.
   - When `acceptance_date` is missing: displays *"Гарантия неизвестна"* / *"Кепілдік мерзімі белгісіз"* + button to copy a pre-formatted request message for the HOA WhatsApp chat.
4. **3-Step Defect Report Flow:**
   - Step 1: Duplicate check — query open issues within `15m` radius; allow attaching a photo to an existing issue.
   - Step 2: 1 mandatory defect photo (+ optional overview photo), client-side WebP compression (`thumb` 320px, `full` 1600px), EXIF/GPS timestamp overlay, and Laplacian blur check (Quality Gate warning).
   - Step 3: Short description and submit (queues in IndexedDB via Dexie.js when offline).
5. **Issue Timeline & Seasonal Control:** Audit log of all status changes with reviewer attribution + interactive "Before / After" image comparison slider.

### 2.2 Desktop Dashboard (HOA / Management Company)
1. **Issue Triage:** Filter by status/zone; actions: Confirm Defect, Request Wider Photo, Mark In Progress, Mark Resolved, Merge Duplicates.
2. **Courtyard Zone Editor:** Draw/edit GeoJSON polygons for distinct zones within a single courtyard (e.g., playground vs. walkways) using Terra Draw + satellite toggle (Esri World Imagery). Generate printable QR sign (PDF/SVG).
3. **Acceptance Acts & Warranties:** Upload PDF scans, set contractor name, acceptance date, warranty duration (months), and contract clause reference.
4. **Official A4 PDF Claim Generator:** Auto-populates HOA details, contractor, contract clause, acceptance date, and GPS-stamped photos into an A4 PDF ready for download or WhatsApp sharing.

## 3. Non-Functional Targets
- **LCP (QR page load on 4G):** `< 1.8s`
- **Map Frame Rate:** `60 FPS` (frame budget `<= 16ms`)
- **Viewport API Latency:** `< 150ms` via PostGIS GiST index
- **Accessibility:** WCAG AA contrast (`>= 4.5:1`), touch targets `>= 44x44px`
- **Localization:** Full `ru` and `kk` support via `next-intl`
- **Anti-Spam:** Cloudflare Turnstile + rate limit (`5 reports / hour / device`)
