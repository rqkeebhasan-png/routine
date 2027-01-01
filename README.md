# PSTU CSE 1st Semester Final — Fixed Timer

A wall-clock anchored **Fixed Timer Web Application** built for **PSTU CSE (Session 2025–26)** following the exact 10-hour daily exam study routine (`exam_study_plan_bangla (1).pdf`).

- **Live Repo:** https://github.com/rqkeebhasan-png/routine
- **Deployment Target:** GitHub Pages (`https://rqkeebhasan-png.github.io/routine/`)
- **Backend Architecture:** Appwrite Cloud (Phase 2 Blueprint in [`docs/APPWRITE_ARCHITECTURE.md`](docs/APPWRITE_ARCHITECTURE.md))

---

## Key Features

- **Wall-Clock Anchored Fixed Timer:** Automatically tracks the real clock (`Asia/Dhaka` BST by default, configurable to local time) across every fixed block:
  - `7:00–10:00 AM` — Primary subject, hard topics (`3 × 50m/10m`)
  - `10:30 AM–1:00 PM` — Primary subject (`50m/10m + 50m/10m + 30m`)
  - `2:30–5:00 PM` — Secondary subject / exact daily allocation split
  - `7:00–9:00 PM` — Tertiary subject or remainder (`2 × 50m/10m`)
  - `9:30–10:00 PM` — Active Recall (formulas & mistakes without looking)
  - `11:00 PM` — Fixed sleep target (≥7 hours)
- **Check-In & Accountability:** Tracks your locked focus seconds vs late/missed seconds inside each fixed block, while the wall clock keeps ticking.
- **Exam Day Special Mode:** Automatically switches on **Jan 4, 10, 14, 18, and 25, 2027** to morning exam countdown + post-exam rest + configurable 4–5h recovery block for the next subject.
- **Complete Exam Hub:** Live countdowns for all **5 Theory Exams** (10:00 AM) and **6 Practical/Oral Exams** (Group C, likely 2:00–4:00 PM) with notice board verification reminder.
- **Bilingual (`EN` / `বাংলা`):** Live toggle for English and Bangla labels, plus Western (`123`) and Bengali (`১২৩`) numerals.
- **Active Recall Notebook:** Quiz mode (answers hidden until clicked) for the nightly `9:30–10:00 PM` recall window.
- **Progress & Analytics:** Per-subject hours vs plan target, daily 10h adherence SVG chart, offline session logger, and JSON backup export/import.
- **Focus Zen Mode & Web Audio Chimes:** Full-screen distraction-free desk clock with Screen Wake Lock support and synthesized offline chimes (bell, woodblock, soft pulse).
- **Time Preview Simulator:** Preview any date, focus round, 10m break, recall block, sleep window, or exam day in read-only mode without polluting real session logs.

---

## Local Development

```bash
npm install
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest timer engine integrity tests
npm run build       # Production static bundle in dist/
npm run preview     # Preview built dist/ locally
```

---

## GitHub Pages Deployment

The project is pre-configured for zero-friction GitHub Pages deployment:
- `vite.config.ts` uses `base: './'` (safe on `/routine/` subpath and custom domains)
- Hash-based routing (`#/`, `#/schedule`, `#/exams`, `#/recall`, `#/analytics`, `#/settings`) prevents 404 errors on refresh
- `public/.nojekyll` disables Jekyll processing
- `.github/workflows/deploy.yml` runs `typecheck`, `test`, `build`, and deploys `dist/` on every push to `main`

To enable Pages on GitHub:
1. Push this repo to `https://github.com/rqkeebhasan-png/routine` (`main` branch).
2. In GitHub **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.

---

## Backend Integration (Appwrite Cloud Sync — Live)

- **Endpoint:** `https://sgp.cloud.appwrite.io/v1` (public client config only; zero secret keys in frontend)
- **Project ID:** `6b3799fd0001bf6e8164`
- **Database:** `routine_db` (Appwrite v30 `TablesDB`, 6 tables with owner-only row security)
- **Sync Model:** Offline-first `LocalStorage` cache + instant background sync when signed in via Email/Password Auth (Settings → Appwrite Cloud Sync). Guest mode remains fully usable with zero forced login wall.

See [`docs/APPWRITE_ARCHITECTURE.md`](docs/APPWRITE_ARCHITECTURE.md) for the complete database schema, permissions, and architecture details.
