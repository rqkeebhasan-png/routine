# Appwrite Backend Integration Architecture (Phase 2 Blueprint)

> **Status:** **Provisioned & Integrated** (`routine_db` with 6 TablesDB tables, 59 columns, 8 indexes, 3 Web Platforms, row-level owner permissions, and offline-first client sync).

---

## 1. Deployment Topology

```mermaid
flowchart LR
    U["Student Browser / Mobile"] -->|HTTPS| GHP["GitHub Pages (Static SPA)\nrqkeebhasan-png.github.io/routine"]
    U <-->|Offline-first Cache| LS["LocalStorageAdapter\n(Active in Phase 1)"]
    U <-->|"Appwrite Web SDK (Phase 2)\nAuth + Databases + Realtime"| AW["Appwrite Cloud (Singapore)\nsgp.cloud.appwrite.io/v1"]
    AW --> DB[("Database: routine_db\n6 Collections")]
    AW --> AUTH["Appwrite Auth\nEmail/Password + Anonymous"]
    AW --> FN["Appwrite Functions (Optional)\nDaily Summary / Web Push"]
```

### Registered Project Identifiers (Public Client Config Only)
- **API Endpoint:** `https://sgp.cloud.appwrite.io/v1`
- **Project ID:** `6b3799fd0001bf6e8164`
- **Target Database ID:** `routine_db`
- **GitHub Repository:** `https://github.com/rqkeebhasan-png/routine`
- **GitHub Pages Origin:** `https://rqkeebhasan-png.github.io`

---

## 2. Security Model

1. **Zero Secret Keys in Frontend**
   - `VITE_APPWRITE_ENDPOINT` and `VITE_APPWRITE_PROJECT_ID` are **public** client identifiers — safe inside a GitHub Pages static bundle.
   - Appwrite **API Keys** (server keys with `databases.*`, `users.*`, etc.) must **never** be committed to the repository, placed in `VITE_*` variables, or bundled into `dist/`.
   - If server-side automation is added later (e.g., scheduled daily reminders), API keys live solely inside Appwrite Function runtime environment variables.
2. **CORS / Web Platform Whitelist**
   - Register two Web Platforms in the Appwrite Console under `Settings -> Platforms`:
     - `rqkeebhasan-png.github.io` (Production GitHub Pages)
     - `localhost` (Local Vite development)
3. **Document-Level Isolation (Least Privilege)**
   - Enable **Document Security** on every collection in `routine_db`.
   - Disable anonymous collection-wide read access (`Role.any()`).
   - Every created document sets explicit owner permissions:
     - `Permission.read(Role.user(userId))`
     - `Permission.update(Role.user(userId))`
     - `Permission.delete(Role.user(userId))`
   - Collection-level create permission: `Role.users()` (verified session required).

---

## 3. Authentication Flow

Recommended **Frictionless Student Auth** flow:

1. **Guest First (Local-First):** Users can immediately use the Fixed Timer with zero login wall (Phase 1 behavior preserved).
2. **Optional Sign-In / Sync Banner:** When the user enables Cloud Sync in Settings:
   - **Email + Password** sign-up/login (primary)
   - **Magic URL** passwordless sign-in (optional convenience for mobile)
   - **Anonymous Session → Account Upgrade** (optional, letting mobile users sync temporarily before binding an email)
3. **One-Click First-Login Upload:** On first successful authentication, upload existing `localStorage` data via the `DataAdapter.exportBackup()` contract so zero study logs, topics, or recall notes are lost.

---

## 4. Database Schema (`routine_db`)

Every collection maps 1:1 to the TypeScript interfaces already defined in `src/types/index.ts`.

### 4.1 `user_settings`
Document ID: `userId` (1 document per user)

| Attribute | Type | Size / Enum | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `language` | enum | `en`, `bn` | Yes | `en` |
| `numerals` | enum | `latn`, `beng` | Yes | `latn` |
| `theme` | enum | `dark`, `light` | Yes | `dark` |
| `timezoneLock` | enum | `Asia/Dhaka`, `local` | Yes | `Asia/Dhaka` |
| `soundEnabled` | boolean | — | Yes | `true` |
| `chimeStyle` | enum | `bell`, `wood`, `soft` | Yes | `bell` |
| `soundVolume` | double | `0.0` – `1.0` | Yes | `0.55` |
| `notificationsEnabled` | boolean | — | Yes | `false` |
| `examRecoveryStartMinutes` | integer | `600` – `1200` | Yes | `900` |
| `examRecoveryDurationMinutes` | integer | `240` – `300` | Yes | `270` |
| `autoCheckIn` | boolean | — | Yes | `false` |
| `wakeLockEnabled` | boolean | — | Yes | `false` |
| `updatedAt` | datetime | — | Yes | — |

Index: `idx_userId` (unique, key: `userId`)

---

### 4.2 `study_sessions`
Tracks every checked-in fixed block and manual offline session.

| Attribute | Type | Size / Enum | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `clientId` | string | 64 | Yes | — |
| `dateKey` | string | 10 (`YYYY-MM-DD`) | Yes | — |
| `blockId` | enum | `morning`, `midday`, `afternoon`, `evening`, `recall`, `exam`, `recovery` | Yes | — |
| `subject` | enum | `CHE`, `EEE`, `PHY`, `MAT`, `CIT`, `RECALL`, `EXAM`, `LAB` | Yes | — |
| `plannedMinutes` | integer | — | Yes | — |
| `focusedSeconds` | integer | — | Yes | `0` |
| `missedSeconds` | integer | — | Yes | `0` |
| `cyclesCompleted` | integer | — | Yes | `0` |
| `checkedInAt` | datetime | — | Yes | — |
| `lastUpdatedAt` | datetime | — | Yes | — |
| `completed` | boolean | — | Yes | `false` |
| `status` | enum | `active`, `paused`, `completed` | Yes | `active` |
| `pauseReason` | string | 120 | No | null |

Indexes:
- `idx_user_date` (key: `userId`, `dateKey`)
- `idx_user_block` (unique: `userId`, `dateKey`, `blockId`)

---

### 4.3 `topic_progress`
Stores completion state for built-in PDF syllabus topics AND user-added custom topics.

| Attribute | Type | Size / Enum | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `topicId` | string | 80 | Yes | — |
| `subject` | enum | `CHE`, `EEE`, `PHY`, `MAT`, `CIT`, `RECALL`, `LAB` | Yes | — |
| `title` | string | 240 | No | null (used for custom topics) |
| `isCustom` | boolean | — | Yes | `false` |
| `completed` | boolean | — | Yes | `false` |
| `completedAt` | datetime | — | No | null |
| `updatedAt` | datetime | — | Yes | — |

Index: `idx_user_topic` (unique: `userId`, `topicId`)

---

### 4.4 `recall_notes`
Stores the `9:30–10:00 PM` Active Recall formulas, mistakes, and concepts.

| Attribute | Type | Size / Enum | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `clientId` | string | 64 | Yes | — |
| `subject` | enum | `CHE`, `EEE`, `PHY`, `MAT`, `CIT` | Yes | — |
| `kind` | enum | `formula`, `mistake`, `concept` | Yes | `formula` |
| `prompt` | string | 500 | Yes | — |
| `answer` | string | 4000 | No | `""` |
| `dateKey` | string | 10 | Yes | — |
| `mastered` | boolean | — | Yes | `false` |
| `createdAt` | datetime | — | Yes | — |
| `updatedAt` | datetime | — | Yes | — |

Indexes:
- `idx_user_subject` (key: `userId`, `subject`)
- `idx_user_mastered` (key: `userId`, `mastered`)

---

### 4.5 `daily_rules`
Daily checklist for the 4 golden rules from the study plan.

| Attribute | Type | Size | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `dateKey` | string | 10 (`YYYY-MM-DD`) | Yes | — |
| `pastQuestions` | boolean | — | Yes | `false` |
| `closedBook` | boolean | — | Yes | `false` |
| `pomodoroPhone` | boolean | — | Yes | `false` |
| `sleep7h` | boolean | — | Yes | `false` |
| `updatedAt` | datetime | — | Yes | — |

Index: `idx_user_date` (unique: `userId`, `dateKey`)

---

### 4.6 `exam_offsets`
Per-exam-day post-exam recovery block schedule overrides.

| Attribute | Type | Size | Required | Default |
|---|---|---|---|---|
| `userId` | string | 64 | Yes | — |
| `dateKey` | string | 10 (`YYYY-MM-DD`) | Yes | — |
| `recoveryStartMinutes` | integer | — | Yes | `900` |
| `recoveryDurationMinutes` | integer | — | Yes | `270` |
| `updatedAt` | datetime | — | Yes | — |

Index: `idx_user_date` (unique: `userId`, `dateKey`)

---

## 5. Offline-First Sync Strategy

The frontend already defines the `DataAdapter` interface (`src/services/storage/DataAdapter.ts`). Phase 2 adds `AppwriteSyncAdapter` wrapping `LocalStorageAdapter`:

1. **Instant Local Writes:** Every UI mutation writes to `localStorage` immediately (zero latency, works offline during power/network cuts).
2. **Background Sync Queue:** Dirty records (`syncStatus: 'pending'`) are flushed to Appwrite every 15 seconds while online (and immediately on `window.online` or `visibilitychange` events).
3. **Conflict Resolution:** Last-Write-Wins (LWW) using ISO `updatedAt` / `lastUpdatedAt` timestamps; for `study_sessions`, take `Math.max(focusedSeconds)` across devices to avoid ever losing logged study time!
4. **Live Multi-Device Sync (Optional):** Subscribe to Appwrite Realtime channel `databases.routine_db.collections.*.documents` so checking in on a laptop updates a phone desk-display in real time.

---

## 6. Optional Server-Side Functions (Phase 2+)

| Function | Trigger | Purpose |
|---|---|---|
| `daily-summary-cron` | Schedule `30 16 * * *` (22:30 BST) | Aggregates daily 10h adherence & emails/pushes recap before 23:00 sleep |
| `export-weekly-report` | HTTP (Authenticated JWT) | Generates a clean JSON/Markdown weekly exam-readiness report |

---

## 7. Phase 2 Rollout Steps (When Ready)

1. Install `appwrite` Web SDK (`npm install appwrite`).
2. Add GitHub Pages origin (`https://rqkeebhasan-png.github.io`) & `localhost` under Appwrite Console Web Platforms.
3. Provision `routine_db` and the 6 collections + indexes + permissions above (via Appwrite MCP or Appwrite CLI).
4. Implement `src/services/storage/AppwriteSyncAdapter.ts` and `src/components/AuthModal.tsx`.
5. Flip `VITE_ENABLE_APPWRITE_SYNC=true` in `.github/workflows/deploy.yml` after testing locally.
6. Verify cross-device auth, owner-only document isolation, offline queue recovery, and production GitHub Pages build.
