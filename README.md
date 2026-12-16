# Focus Football League — Focus Kaithakkund (Season 5)

Tournament management web application & live spectator portal for **Focus Kaithakkund's Focus Football League**, built with **FastAPI** and **React (Vite + Tailwind CSS + PWA)**.

## Features
- **Public Spectator Portal**:
  - Today's matches & live scores with automatic WebSocket updates
  - Live match phase indicator (`Scheduled`, `1st Half`, `Half Time`, `2nd Half`, `Full Time`)
  - Goal scorers & Yellow/Red card timeline per match
  - Top Scorers widget on the Home page & Golden Boot leaderboard
  - Real-time Point Table with automatic tie-breaker:
    **Points → Goal Difference (GD) → Goals Scored (GF) → Card Points (Yellow = -1, Red = -3) → Total Number of Cards**
  - Teams & Squad rosters (managers + player stats)
  - Official Sponsors showcase at top of Home & footer
  - Installable Mobile Web App (PWA) for Android & iOS
- **Club Admin Console (`/admin` via direct link)**:
  - Hidden from public navigation; open `/admin` or `/admin/login` directly
  - Pitch-side Live Match Console (one-tap half transitions, `+ Goal` with scorer selection, `+ Yellow/Red Card`, and `Undo`)
  - Season-wise management (`Season 5` active, create `Season 6+` with **Carry Over Teams & Squads** from previous season)
  - Team, Manager & Player squad management (plus 1-click import from previous season)
  - Sponsor management (logo upload + name + tagline)
  - Optional manual Point Table adjustments

## Running Locally

### 1. Backend (FastAPI)
```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```
Default Admin Login (at `http://localhost:5173/admin`):
- **Username**: `admin`
- **Password**: `focus2026` (override via `ADMIN_USERNAME` and `ADMIN_PASSWORD` env vars)

### 2. Frontend (React + Vite)
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173`.

## Deploying to Render + PostgreSQL

This repository includes a ready-to-use `render.yaml` Blueprint:
1. Push this repo to your GitHub account.
2. On [Render](https://render.com), click **New + → Blueprint**, select this repo, and Render will automatically create:
   - **PostgreSQL Database** (`focus-league-db`)
   - **Web Service** (`focus-football-league`) that builds the React frontend (`frontend/dist`) and serves both the FastAPI API + WebSocket + React app from one URL.
3. Update `ADMIN_PASSWORD` in Render's Environment Variables for production security.

## Running Backend Tests
```bash
cd backend
.venv/bin/pytest -v
```
