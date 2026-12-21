# FastAPI Architecture & Feature Implementation Guide
### *A Practical Blueprint for Django Developers*

This guide explains in detail how the **Focus Football League** application is designed, architected, and implemented using **FastAPI, SQLAlchemy, Pydantic, and WebSockets**. 

If you are a **Django developer**, this document is your bridge. It maps every unfamiliar FastAPI pattern (Dependency Injection, declarative SQLAlchemy sessions, Pydantic schemas, native ASGI WebSockets) to concepts you already know in Django (Django ORM, DRF Serializers, ViewSets, Middleware, Django Channels), while walking you step-by-step through how each feature in this codebase works under the hood so you can build similar production applications yourself.

---

## Table of Contents
1. [The Django Developer's Rosetta Stone (FastAPI vs. Django)](#1-the-django-developers-rosetta-stone)
2. [Project Architecture & File Layout](#2-project-architecture--file-layout)
3. [Database & ORM Deep-Dive: SQLAlchemy vs. Django ORM](#3-database--orm-deep-dive)
4. [How Each Main Feature is Implemented](#4-how-each-main-feature-is-implemented)
   - [Feature 1: Multi-Season Architecture & 1-Click Season Carry-Over](#feature-1-multi-season-architecture--1-click-season-carry-over)
   - [Feature 2: Global Player Registry & Season Rosters (Through-Table Pattern)](#feature-2-global-player-registry--season-rosters)
   - [Feature 3: Pitch-Side Live Match Console & Scoring State Machine](#feature-3-pitch-side-live-match-console--scoring-state-machine)
   - [Feature 4: Automated Round-Robin Fixture & Knockout Generator](#feature-4-automated-round-robin-fixture--knockout-generator)
   - [Feature 5: Real-Time Standings & Multi-Tier Tie-Breaker Engine](#feature-5-real-time-standings--multi-tier-tie-breaker-engine)
   - [Feature 6: Real-Time WebSockets & Spectator Presence Engine](#feature-6-real-time-websockets--spectator-presence-engine)
   - [Feature 7: Authentication & Route Protection via Dependency Injection](#feature-7-authentication--route-protection-via-dependency-injection)
   - [Feature 8: Dual-Mode Media Storage & Orphan Asset Cleanup](#feature-8-dual-mode-media-storage--orphan-asset-cleanup)
   - [Feature 9: Full-Stack SPA Serving & Production Deployment](#feature-9-full-stack-spa-serving--production-deployment)
5. [Step-by-Step Blueprint: Building Your Own App in FastAPI from Scratch](#5-step-by-step-blueprint-building-your-own-app-from-scratch)

---

## 1. The Django Developer's Rosetta Stone

Django is a **"batteries-included"** framework: it provides its own ORM, Admin site, Auth system, Form validation, Migration engine, and Template system out of the box.

FastAPI is an **ASGI microframework**: it focuses exclusively on routing, request validation, response serialization, OpenAPI generation, and asynchronous performance. In FastAPI projects, developers compose best-in-class libraries:
- **FastAPI** for routing, parameter parsing, and WebSockets.
- **Pydantic** for data validation, serialization, and settings (replaces DRF Serializers & Django Forms).
- **SQLAlchemy** for database modeling and queries (replaces Django ORM).
- **Dependency Injection (`Depends`)** for auth, database session lifecycle, and permissions (replaces Django Middleware and decorators).

### Conceptual Comparison Matrix

| Concept | Django / Django REST Framework (DRF) | This FastAPI Project |
| :--- | :--- | :--- |
| **Settings / Config** | `settings.py` (`django-environ`) | `backend/app/config.py` (`pydantic-settings`) |
| **Database Models** | `models.Model` subclasses | `backend/app/models.py` (SQLAlchemy `Base`) |
| **Database Migrations** | `python manage.py makemigrations` / `migrate` | `backend/app/migrations.py` (Custom dynamic SQLite/PG schema synchronizer) |
| **Serializers / Validation**| `serializers.ModelSerializer` | `backend/app/schemas.py` (`pydantic.BaseModel`) |
| **Routing / Views** | `urls.py` + `views.py` or DRF `ViewSet` | `backend/app/routers/` + `@router.get()`, `@router.post()` |
| **Request User / Auth** | `request.user` + `@login_required` / `IsAuthenticated` | `Depends(get_current_admin)` in `backend/app/auth.py` |
| **Database Sessions** | Implicit per-thread connection managed by Django | Explicit generator `get_db()` yielding `Session` |
| **Admin Console** | Auto-generated `django.contrib.admin` | Dedicated pitch-side API routes (`routers/admin.py`) + React admin UI |
| **Real-time / WebSockets**| `django-channels` + Redis Channel Layer | `backend/app/ws.py` (`ConnectionManager` on native ASGI WebSocket) |
| **Static / Media Files** | `django.contrib.staticfiles` + `MEDIA_URL` | `FastAPI.mount("/uploads", StaticFiles(...))` in `main.py` |
| **Application Lifecycle**| `AppConfig.ready()` | `@asynccontextmanager def lifespan(app: FastAPI)` |

---

## 2. Project Architecture & File Layout

```
focus_league/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py          # App entrypoint, lifespan, CORS, static mounts & SPA fallback
│   │   ├── config.py        # Environment variables & Pydantic settings
│   │   ├── database.py      # SQLAlchemy engine, SessionLocal factory, get_db dependency
│   │   ├── models.py        # SQLAlchemy ORM database models (9 entities)
│   │   ├── schemas.py       # Pydantic request & response schemas (DTOs)
│   │   ├── auth.py          # Password hashing (bcrypt), JWT generation, Depends(get_current_admin)
│   │   ├── helpers.py       # Score recalculation, serialization, upload cleanup
│   │   ├── standings.py     # Standings calculation & multi-tier tie-breaking engine
│   │   ├── ws.py            # WebSocket ConnectionManager & spectator presence counter
│   │   ├── migrations.py    # Lightweight auto-migrations for SQLite/PostgreSQL
│   │   ├── seed.py          # Initial database seed (Season 5, teams, matches, admin user)
│   │   └── routers/
│   │       ├── __init__.py
│   │       ├── auth.py      # /api/v1/auth/login, /me
│   │       ├── public.py    # Read-only spectator endpoints (matches, standings, teams)
│   │       └── admin.py     # Pitch-side match console, team/player CRUD, schedule generator
│   ├── tests/               # Pytest integration tests
│   ├── uploads/             # Media storage for logos
│   └── requirements.txt
├── frontend/                # React (Vite + Tailwind CSS + PWA)
└── render.yaml              # Production deployment blueprint
```

---

## 3. Database & ORM Deep-Dive

### 3.1 Session Lifecycle: `get_db` vs. Django Request/Response
In Django, database connections are managed automatically behind the scenes for each HTTP request.

In FastAPI with SQLAlchemy, sessions are managed explicitly using **Python generators and Dependency Injection**:

```python
# backend/app/database.py
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db       # Handed to the router endpoint
    finally:
        db.close()     # Guaranteed clean up when the HTTP request finishes
```

In any router endpoint, requesting a database connection is as simple as:
```python
@router.get("/teams")
def list_teams(db: Session = Depends(get_db)):
    return db.query(Team).all()
```
*Django equivalence:* Think of `Depends(get_db)` as an invisible middleware that injects `request.db` and closes it when the view returns.

### 3.2 SQLAlchemy Query API vs. Django QuerySet

| Operation | Django ORM | SQLAlchemy (in this codebase) |
| :--- | :--- | :--- |
| **Get by Primary Key** | `Team.objects.get(id=1)` | `db.query(Team).filter(Team.id == 1).first()` |
| **Filter condition** | `Team.objects.filter(season_id=5)` | `db.query(Team).filter(Team.season_id == 5).all()` |
| **Eager Loading (JOIN)**| `Match.objects.select_related('home_team')` | `db.query(Match).options(joinedload(Match.home_team))` |
| **Insert / Create** | `team = Team.objects.create(name="Blasters")` | `team = Team(name="Blasters"); db.add(team); db.commit(); db.refresh(team)` |
| **Delete** | `match.delete()` | `db.delete(match); db.commit()` |
| **Atomic Transactions** | `with transaction.atomic():` | Handled across the `db: Session` unit of work; commit on success, `db.rollback()` on error |

---

## 4. How Each Main Feature is Implemented

---

### Feature 1: Multi-Season Architecture & 1-Click Season Carry-Over

#### Business Requirement
A tournament league runs season after season (`Season 5`, `Season 6`). Only one season is "Active" at a time for public spectators, but admins can manage any season. When starting a new season, admins shouldn't re-type all teams and squad rosters; they need a 1-click **Carry Over** feature to clone teams, managers, and players into the new season.

#### Database Design (`models.py`)
```
Season (id, name, is_active, league_name, club_name, logo_url)
  ├── Teams (season_id -> FK to Season)
  ├── Matches (season_id -> FK to Season)
  ├── Sponsors (season_id -> FK to Season)
  └── TeamPlayers (season_id -> FK to Season)
```

#### How 1-Click Carry-Over is Implemented (`backend/app/routers/admin.py`)
Endpoint: `POST /api/v1/admin/seasons/{season_id}/carry-over`

```python
# 1. Fetch source season and destination season
source_season = db.query(Season).filter(Season.id == payload.source_season_id).first()
target_season = db.query(Season).filter(Season.id == season_id).first()

# 2. Iterate source teams and clone them into target season
for old_team in source_season.teams:
    new_team = Team(
        season_id=target_season.id,
        name=old_team.name,
        short_name=old_team.short_name,
        manager_name=old_team.manager_name,
        manager_phone=old_team.manager_phone,
        logo_url=old_team.logo_url,
        primary_color=old_team.primary_color,
        group_name=old_team.group_name,
    )
    db.add(new_team)
    db.flush() # Generates new_team.id without committing transaction yet

    # 3. If payload.copy_players is True, clone the TeamPlayer roster links:
    if payload.copy_players:
        for old_roster in old_team.roster_entries:
            new_roster = TeamPlayer(
                season_id=target_season.id,
                team_id=new_team.id,
                player_id=old_roster.player_id, # Reuses same global player!
                jersey_number=old_roster.jersey_number,
                position=old_roster.position,
            )
            db.add(new_roster)

# 4. Commit all cloned teams and rosters in a single atomic transaction
db.commit()
```

*Django mental model:* This is identical to a custom Django service function wrapping multiple model instantiations in `with transaction.atomic():`. Notice the reuse of `player_id`: individual human players are global entities, while their assignment to a team is season-specific.

---

### Feature 2: Global Player Registry & Season Rosters

#### The Architecture: Global Directory vs. Season Roster
A player (e.g. "Mohammed Rashad") plays in Season 4 for Team A, but in Season 5 might play for Team B or wear a different jersey number.
- `Player`: Represents the human person (name, house name, phone, default position). Independent of seasons.
- `TeamPlayer`: An explicit **through-table** (junction table) linking `Player` $\leftrightarrow$ `Team` $\leftrightarrow$ `Season`.

```python
# backend/app/models.py
class TeamPlayer(Base):
    __tablename__ = "team_players"
    __table_args__ = (
        UniqueConstraint("season_id", "player_id", name="uq_season_player"),
    )

    id = Column(Integer, primary_key=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False)
    team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    player_id = Column(Integer, ForeignKey("players.id", ondelete="CASCADE"), nullable=False)
    jersey_number = Column(Integer, nullable=True)
    position = Column(String(20), nullable=False, default="MID")
```

> [!NOTE]
> In Django, this is equivalent to:
> ```python
> class Team(models.Model):
>     players = models.ManyToManyField('Player', through='TeamPlayer')
> ```
> The `UniqueConstraint("season_id", "player_id")` ensures a player cannot be registered in more than one team in the same season!

#### Bulk Excel (`.xlsx`) & CSV Import
Admins can upload an Excel sheet with player names, phones, house names, and jersey numbers.
Located at: `backend/app/routers/admin.py` -> `import_players_to_season()`:
1. Detects file type (`.xlsx` via `openpyxl.load_workbook` or `.csv` via Python's standard `csv.reader`).
2. Normalizes phone numbers (`_normalize_phone()` strips spaces, formatting characters, and invalid values like `N/A`).
3. Performs duplicate matching: searches `db.query(Player)` by phone or exact name. If found, links the existing player to `TeamPlayer`; if not found, creates a new `Player` and then links it.

---

### Feature 3: Pitch-Side Live Match Console & Scoring State Machine

#### The Match State Machine
Football matches transition through strict sequential phases:
```
SCHEDULED  ──>  FIRST_HALF  ──>  HALF_TIME  ──>  SECOND_HALF  ──>  FULL_TIME
```
- When `FIRST_HALF` or `SECOND_HALF` is triggered, `half_started_at = utc_now()` is saved.
- Public spectator screens use `half_started_at` to render an active ticking clock in the browser!

#### The Pitch-Side Event System (`MatchEvent`)
Whenever an admin taps `+ Goal` or `+ Card`:
- A record is created in `match_events`:
  - `event_type`: `"GOAL"`, `"OWN_GOAL"`, `"YELLOW_CARD"`, `"RED_CARD"`
  - `match_id`, `team_id`, `player_id`, `half`, `minute`

#### Derived Scores & The "Undo" Feature
Many amateur systems store score as integers on `matches` and increment them (`home_score += 1`). But what if the admin taps the wrong button and needs to **Undo**?

In this project, score is treated as **derived state**:
```python
# backend/app/helpers.py
def recalculate_match_score(db: Session, match: Match) -> None:
    events = db.query(MatchEvent).filter(MatchEvent.match_id == match.id).all()
    home_score = 0
    away_score = 0
    for ev in events:
        if ev.event_type == "GOAL":
            if ev.team_id == match.home_team_id:
                home_score += 1
            elif ev.team_id == match.away_team_id:
                away_score += 1
        elif ev.event_type == "OWN_GOAL":
            # Own goal awarded to opponent
            if ev.team_id == match.home_team_id:
                away_score += 1
            elif ev.team_id == match.away_team_id:
                home_score += 1
    match.home_score = home_score
    match.away_score = away_score
```

**Why this is brilliant:**
When an admin clicks "Undo Event" (`DELETE /api/v1/admin/events/{event_id}`):
1. `db.delete(event)` removes the event record.
2. `recalculate_match_score(db, match)` recomputes the score from the remaining events.
3. `await _broadcast_update(...)` pushes the corrected score to all spectator phones instantly via WebSockets!

*Django mental model:* In Django, you might implement this with `post_save` and `post_delete` signals on `MatchEvent`, or better yet, a dedicated `MatchService.recalculate_score(match)`.

---

### Feature 4: Automated Round-Robin Fixture & Knockout Generator

Located in `backend/app/routers/admin.py`: `generate_group_schedule()` and `generate_semifinal_matches()`.

#### 1. Round-Robin Pairing Algorithm (The Berger Circle Method)
For each group of teams (e.g. 4 teams: A, B, C, D):
```python
def _round_robin_pairings(team_ids: List[int], double_round: bool = False) -> List[tuple[int, int]]:
    # If odd number of teams, add a dummy bye
    # Rotates teams in a circle while keeping one team fixed:
    # Round 1: (A vs D), (B vs C)
    # Round 2: (A vs C), (D vs B)
    # ...
```

#### 2. Maximum Gap Alternating Match Scheduler
Tournament grounds often have only one pitch. If Group A has a match and Team 1 plays, you cannot schedule Team 1 to play immediately in the next slot.

`_schedule_alternating_max_gap(group_pairings)`:
- Interleaves matches between different groups (e.g. Group A Match 1 $\rightarrow$ Group B Match 1 $\rightarrow$ Group A Match 2).
- Calculates the rest duration for each team and picks the pairing that maximizes the gap since either team last played!

#### 3. Automatic Semi-Finals Generator
Endpoint: `POST /api/v1/admin/seasons/{season_id}/generate-semifinals`
- Calls `compute_grouped_standings(db, season_id)` to evaluate the final standings.
- Takes:
  - Match 1: **Winner Group A** vs. **Runner-up Group B**
  - Match 2: **Winner Group B** vs. **Runner-up Group A**
- Inserts new `Match` records with `stage="SEMI_FINAL"` ready for the knockout phase.

---

### Feature 5: Real-Time Standings & Multi-Tier Tie-Breaker Engine

Located in `backend/app/standings.py`.

In football leagues, teams frequently end up with equal points. How does the system determine 1st vs 2nd place?

#### The Tie-Breaking Hierarchy
The tournament rules dictate:
1. **Total Points** (3 for win, 1 for draw, 0 for loss + manual adjustments)
2. **Goal Difference (GD)** ($\text{Goals For} - \text{Goals Against}$)
3. **Goals Scored (GF)** (Higher is better)
4. **Fair Play / Card Points** (Yellow = $-1$, Red = $-3$. Higher/less negative is better)
5. **Total Number of Cards** (Fewer is better)
6. **Red Cards Count** (Fewer is better)
7. **Team Name Alphabetical**

#### Implementation with Python Multi-Attribute Tuples
Instead of complex multi-pass SQL queries, `standings.py`:
1. Fetches all active or completed matches (`Match.status.in_(ACTIVE_OR_FINISHED_STATUSES)`).
2. Accumulates stats in an in-memory dictionary.
3. Sorts all team records using Python's native tuple comparison:

```python
# backend/app/standings.py (lines 120-131)
ordered = sorted(
    stats.values(),
    key=lambda r: (
        -r["points"],          # Descending (higher first)
        -r["goal_difference"], # Descending
        -r["goals_for"],        # Descending
        -r["card_points"],      # Descending (less negative first)
        r["total_cards"],       # Ascending (fewer first)
        r["red_cards"],         # Ascending (fewer first)
        r["team_name"].lower(), # Ascending (A-Z)
    ),
)
```

#### Explaining the Tie to Spectators
The engine doesn't just rank them; it explains **why** one team is ranked above another:
```python
# Checks if tied with any peer on points:
if any(p["goal_difference"] != item["goal_difference"] for p in peers):
    note = f"GD ({gd_sign}{item['goal_difference']})"
elif any(p["goals_for"] != item["goals_for"] for p in peers):
    note = f"GF ({item['goals_for']})"
elif any(p["card_points"] != item["card_points"] for p in peers):
    note = f"Card Pts ({item['card_points']})"
```
Spectators see `GD (+3)` or `Card Pts (-2)` right next to the team on the leaderboard!

---

### Feature 6: Real-Time WebSockets & Spectator Presence Engine

Located in `backend/app/ws.py`.

Spectators watching live matches expect scores to update instantly without refreshing the browser.

#### The `ConnectionManager` Architecture
```python
# backend/app/ws.py
class ConnectionManager:
    def __init__(self):
        self.active_connections: Set[WebSocket] = set()
        self.connection_clients: Dict[WebSocket, str] = {}
        self.admin_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket, client_id: str, is_admin: bool):
        await websocket.accept()
        self.active_connections.add(websocket)
        self.connection_clients[websocket] = client_id
        if is_admin:
            self.admin_connections.add(websocket)
        await self.broadcast_online_stats()

    async def broadcast(self, message: dict):
        payload = json.dumps(message, default=str)
        for conn in list(self.active_connections):
            try:
                await conn.send_text(payload)
            except Exception:
                self.active_connections.discard(conn)
```

#### How Live Broadcasts are Triggered
Whenever an admin updates a match or adds a goal in `routers/admin.py`:
```python
await manager.broadcast({
    "type": "match_score_updated",
    "match_id": match.id,
    "season_id": match.season_id,
    "timestamp": datetime.now(timezone.utc).isoformat(),
})
```
Connected React frontend clients receive this event and automatically trigger a fast React Query background refetch!

#### Unique Viewer Presence (Admin Feature)
Admins have a live pill in their header showing "👥 142 online".
- The server deduplicates multiple tabs from the same device using a unique `client_id` header or fingerprint.
- Viewer count updates are broadcast **only** to `self.admin_connections`, keeping spectator bandwidth completely clean.

*Django mental model:* In Django, you would use **Django Channels** with an `AsyncWebsocketConsumer` and a Redis channel layer (`channel_layer.group_send`). In FastAPI, for a single server, an in-process `ConnectionManager` gives the same result with zero external dependencies (no Redis required!).

---

### Feature 7: Authentication & Route Protection via Dependency Injection

Located in `backend/app/auth.py` and `backend/app/routers/auth.py`.

FastAPI has no built-in `django.contrib.auth`. Instead, authentication is implemented cleanly using:
1. **Password Hashing**: `passlib.context.CryptContext(schemes=["bcrypt"])`
2. **Tokens**: Stateless signed JSON Web Tokens (`PyJWT`) containing `sub: username` and `exp: expiration_time`.
3. **Route Guard**: The `get_current_admin` dependency.

```python
# backend/app/auth.py
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")

def get_current_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        username: str = payload.get("sub")
    except InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

    user = db.query(AdminUser).filter(AdminUser.username == username).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user
```

#### Protecting Entire Routers
To protect every single endpoint in `admin.py`:
```python
# backend/app/routers/admin.py
router = APIRouter(
    prefix="/api/v1/admin",
    tags=["admin"],
    dependencies=[Depends(get_current_admin)], # All routes require valid admin JWT!
)
```
*Django mental model:* This is the FastAPI equivalent of setting `permission_classes = [IsAdminUser]` on an entire DRF ViewSet or applying a login decorator across a URL conf.

---

### Feature 8: Dual-Mode Media Storage & Orphan Asset Cleanup

#### Dual-Mode Storage (Disk + DB Binary)
When deploying on serverless platforms or free cloud tiers (like Render or Heroku), disk storage is **ephemeral** (files disappear when the container restarts).

To solve this, the application implements dual-mode storage:
1. Files are saved to `backend/uploads/` on disk for high-speed static delivery.
2. Simultaneously, file bytes are saved into the `uploaded_files` database table (`data = Column(LargeBinary)`)!
3. If a container restarts and a requested file is missing from disk, FastAPI pulls the binary from PostgreSQL, restores it to disk, and serves it seamlessly!

#### Automatic Orphan File Garbage Collection
When admins replace a team logo, old image files shouldn't accumulate and bloat storage.
`helpers.py -> cleanup_unused_uploads()`:
- Queries all currently active `logo_url` fields across `Season`, `Team`, and `Sponsor`.
- Compares against filenames on disk and in `uploaded_files`.
- Automatically deletes unreferenced files from both disk and database!

---

### Feature 9: Full-Stack SPA Serving & Production Deployment

Located in `backend/app/main.py`.

Instead of running two separate production servers (one for Node/React and one for Python/FastAPI), this project packages the entire app into a **single unified web service**:

```python
# backend/app/main.py
# 1. Mount static API uploads
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# 2. Mount compiled React frontend assets
app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

# 3. SPA Catch-All Route (Client-Side Routing)
@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    # If the user navigates directly to /admin/matches or /standings,
    # serve React's index.html so React Router takes over!
    index_file = FRONTEND_DIST / "index.html"
    return FileResponse(index_file)
```

In `render.yaml`, a single build command builds the Vite frontend and starts Uvicorn:
```yaml
buildCommand: "cd frontend && npm install && npm run build && cd ../backend && pip install -r requirements.txt"
startCommand: "cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT"
```

---

## 5. Step-by-Step Blueprint: Building Your Own App in FastAPI from Scratch

Follow this exact battle-tested recipe when starting any new production application in FastAPI:

### Step 1: Environment & Settings
Create `config.py` using `pydantic-settings`. Define typed environment variables with defaults:
```python
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./app.db"
    JWT_SECRET: str = "supersecretkey"
    CORS_ORIGINS: list[str] = ["*"]

    class Config:
        env_file = ".env"

settings = Settings()
```

### Step 2: Database Connection & Session Factory
Create `database.py`. Set up SQLAlchemy `engine`, `SessionLocal`, and the `get_db()` dependency generator.

### Step 3: Define Models
Create `models.py`. Inherit from `Base`. Use explicit foreign keys, indexes, and cascades:
```python
class Post(Base):
    __tablename__ = "posts"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
```

### Step 4: Define Request & Response Schemas
Create `schemas.py`. Never expose raw SQLAlchemy models directly to API consumers. Define clear Pydantic schemas:
```python
from pydantic import BaseModel

class PostCreate(BaseModel):
    title: str

class PostOut(BaseModel):
    id: int
    title: str
    class Config:
        from_attributes = True # Allows Pydantic to read SQLAlchemy model attributes
```

### Step 5: Implement Authentication & Dependencies
Create `auth.py`. Define password hashing functions, token generation, and the `get_current_user` dependency.

### Step 6: Create Modular Routers
Group endpoints by domain into `routers/`:
```python
router = APIRouter(prefix="/posts", tags=["posts"])

@router.get("/", response_model=list[PostOut])
def get_posts(db: Session = Depends(get_db)):
    return db.query(Post).all()
```

### Step 7: Add Real-Time Capabilities (If Needed)
Add `ws.py` with a `ConnectionManager`. Inject `manager.broadcast()` calls inside your router endpoints whenever data mutations occur.

### Step 8: Wire Everything in `main.py`
Assemble the application using FastAPI lifespan events, register CORS middleware, include your routers, and mount static directories.

---

## Summary Cheat Sheet

| When you want to... | In Django you write... | In this FastAPI project you write... |
| :--- | :--- | :--- |
| Protect an endpoint | `@login_required` or `permission_classes = [IsAdmin]` | `user: AdminUser = Depends(get_current_admin)` |
| Validate input JSON | Django Form or DRF `Serializer(data=request.data)` | Type annotation in route: `payload: TeamCreate` |
| Serialize output | `Serializer(instance).data` | Route response model: `@router.get(..., response_model=TeamOut)` |
| Run raw database unit | `with transaction.atomic():` | `db: Session = Depends(get_db)` + `db.commit()` |
| Eager-load relations | `.select_related('team')` / `.prefetch_related('events')` | `.options(joinedload(Match.home_team))` |
| Broadcast to clients | `channel_layer.group_send("live", {...})` | `await manager.broadcast({...})` |
| Handle App Startup | `AppConfig.ready()` | `@asynccontextmanager async def lifespan(app: FastAPI)` |

You now have the full architectural picture of how this production application works! Keep this guide as a reference for any future FastAPI or tournament management system you build.
