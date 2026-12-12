# AGENTS.md — QalaCheck Engineering & Design Rules

You are working on **QalaCheck**, a CivicTech / PropTech platform for monitoring courtyard quality, playground defects, and contractor warranties in Astana, Kazakhstan (pilot districts: Yessil and Nura).

Read this file completely before writing or modifying any code.

---

## 1. Core Architecture & Tech Stack (Non-Negotiable)
- **Framework:** Next.js 15 (App Router), TypeScript (strict mode), Tailwind CSS.
- **Map Engine:** **MapLibre GL JS** (`maplibre-gl`) with vector OSM tiles (OpenFreeMap or MapTiler Positron-style muted basemap).
  - **STRICT PROHIBITION:** Do NOT install or use Leaflet, Google Maps, or HTML/DOM markers (`new maplibregl.Marker()`).
  - All pins, clusters, and courtyard zone polygons MUST be rendered via native **WebGL layers** (`symbol`, `circle`, `fill`, `line`) from GeoJSON sources with `cluster: true, clusterMaxZoom: 16`.
- **Zone Editor (Desktop HOA only):** Terra Draw (`terra-draw` + `terra-draw-maplibre-gl-adapter`) with optional Esri World Imagery satellite toggle.
- **Database & Backend:** Supabase (PostgreSQL 16 + PostGIS + Auth + Storage + Row Level Security).
- **Offline & PWA:** Serwist (Service Worker) + Dexie.js (IndexedDB) for offline photo/report drafts.
- **PDF Generation:** `@react-pdf/renderer` for official A4 contractor warranty claims.
- **Localization:** `next-intl` supporting Russian (`ru`, default) and Kazakh (`kk`).

---

## 2. Product & UX Rules (Design Freeze v4.0)
Reference tokens are frozen in `design-freeze/v4.0/tokens.json`. Never invent arbitrary colors, gradients, or glassmorphism.

### Role Separation
- **Mobile PWA (`/` and `/z/[short_code]`):** Exclusively for residents. Do NOT add an HOA admin toggle or admin controls to the resident mobile UI.
- **Desktop HOA Dashboard (`/hoa/*`):** Separate desktop-first layout (`min-width: 1024px` optimized) for HOA managers: issue triage, zone polygon editor, warranty contract registry, and A4 PDF claim generator.

### Visual & Accessibility Rules (WCAG AA)
- Aesthetic: **Civic Editorial** — clean surfaces, `1px solid #E5E2DC` borders, no heavy drop shadows, no neon/rainbow badges.
- Typography: `Inter` (or `Manrope`) for UI copy; `JetBrains Mono` with `font-variant-numeric: tabular-nums` for warranty dates, contract numbers, GPS stamps, and zone codes (`ESIL-042`).
- Minimum contrast ratio: **4.5:1** (`#4E5752` for secondary text, `#636D68` for muted metadata on `#F7F5F0` canvas).
- Kazakh text resilience: Status badges (`Поломка` + `Гарантия`) MUST stack vertically or wrap cleanly without ellipsis truncation on long Kazakh strings (e.g., *"Кепілдік мерзімі белгісіз"*).

### Domain Logic Rules
- **Decoupled Statuses:** Defect confirmation (`submitted` | `confirmed` | `in_progress` | `resolved`) and warranty status (`active` | `expiring_soon` | `expired` | `unknown`) are strictly independent. A resident can always report a defect even when `acceptance_date IS NULL`.
- **Map Pin Semantics:**
  - Pin fill color = **defect status ONLY** (Terracotta `#C84332` = open/submitted, Ochre `#9A6314` = in progress/confirmed, Pine `#1E6B4B` = resolved).
  - Missing warranty act = small `?` badge indicator on the pin corner, never a conflicting pin color.
- **Warranty Progress Bar:** Show remaining warranty timeline; switch accent to warning ochre when `< 60 days` remain.
- **Short Street Flow (Astana winter ergonomics):**
  1. Check nearby open issues within `15m` (PostGIS `ST_DWithin`) to prevent duplicates.
  2. Require **1 mandatory photo** (overview photo is optional). If entered via `/z/[short_code]`, skip manual map pin placement.
  3. Run client-side WebP compression (`thumb`: 320px, `full`: 1600px) and Laplacian variance blur check (Quality Gate warning if blurry).

---

## 3. Map Performance Rules (60 FPS Target)
- Never fetch all Astana issues at once. Fetch strictly by visible viewport (`bbox`: `minLng, minLat, maxLng, maxLat`) on `moveend` with a `200ms` debounce via PostGIS RPC `get_issues_in_bbox`.
- Keep vector basemap muted (hide commercial POIs like cafes/shops) so courtyard zones and defect pins remain visually dominant.

---

## 4. Security & Data Hygiene
- Enforce Supabase RLS on all tables: public read for courtyards/zones/issues/photos; authenticated `hoa_manager` write access scoped strictly to their assigned `courtyard_id`.
- Validate uploaded file MIME types (`image/webp`, `image/jpeg`, `application/pdf`) and sizes (photos <= 5MB raw / <= 500KB compressed; PDFs <= 15MB).

---

## 5. Verification Checklist Before Finishing Any Task
Before declaring a task complete, always run:
1. `npm run typecheck` (or `npx tsc --noEmit`) — zero TypeScript errors.
2. `npm run lint` — zero ESLint errors.
3. `npm run build` — clean production Next.js build.
4. Verify both `ru` and `kk` translations exist for every new UI string.
