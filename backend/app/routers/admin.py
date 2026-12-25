import csv
import io
import mimetypes
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from openpyxl import load_workbook
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from ..auth import (
    ROLE_ADMIN,
    ensure_can_control_match,
    ensure_can_control_season,
    hash_password,
    require_full_admin,
    require_matchday_access,
)
from ..config import UPLOAD_DIR
from ..database import get_db
from ..helpers import (
    cleanup_unused_uploads,
    compute_match_numbers,
    extract_upload_filename,
    format_title_case,
    get_knockout_loser_id,
    get_knockout_winner_id,
    get_match_with_relations,
    recalculate_match_score,
    serialize_global_player,
    serialize_match,
    serialize_team,
)
from ..models import (
    AdminUser,
    AppClient,
    Match,
    MatchEvent,
    Player,
    Season,
    Sponsor,
    TableAdjustment,
    Team,
    TeamPlayer,
    UploadedFile,
)
from ..schemas import (
    AdminUserCreate,
    AdminUserOut,
    AdminUserUpdate,
    AutoScheduleRequest,
    BulkImportResult,
    CarryOverTeamsRequest,
    ClientStatsOut,
    GenerateFinalRequest,
    GlobalPlayerCreate,
    GlobalPlayerOut,
    GlobalPlayerUpdate,
    MatchCreate,
    MatchEventCreate,
    MatchOut,
    MatchPhaseUpdate,
    MatchShootoutUpdate,
    MatchUpdate,
    PlayerCreate,
    PlayerOut,
    PlayerUpdate,
    SeasonCreate,
    SeasonOut,
    SeasonUpdate,
    SponsorCreate,
    SponsorOut,
    SponsorUpdate,
    TableAdjustmentCreate,
    TableAdjustmentOut,
    TeamAdminOut,
    TeamCreate,
    TeamUpdate,
)
from ..standings import compute_grouped_standings
from ..ws import manager

router = APIRouter(
    prefix="/api/v1/admin",
    tags=["admin"],
    dependencies=[Depends(require_full_admin)],
)

matchday_router = APIRouter(
    prefix="/api/v1/admin",
    tags=["matchday"],
    dependencies=[Depends(require_matchday_access)],
)

ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"}
VALID_POSITIONS = {"GK", "DEF", "MID", "FWD"}


async def _broadcast_update(
    event_name: str, season_id: Optional[int] = None, match_id: Optional[int] = None
) -> None:
    await manager.broadcast(
        {
            "type": event_name,
            "season_id": season_id,
            "match_id": match_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


def _normalize_phone(phone: Optional[str]) -> Optional[str]:
    if not phone:
        return None
    cleaned = str(phone).strip()
    if not cleaned:
        return None
    lowered = cleaned.lower()
    if lowered in {"-", "--", "---", "na", "n/a", "nil", "none", "null", "0"}:
        return None
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if digits and set(digits) == {"0"}:
        return None
    return cleaned


def _names_compatible(name_a: str, name_b: str) -> bool:
    a = " ".join(name_a.lower().split())
    b = " ".join(name_b.lower().split())
    if not a or not b:
        return False
    return a == b or a in b or b in a


def _normalize_position(raw: Optional[str]) -> str:
    if not raw:
        return "MID"
    cleaned = " ".join(str(raw).strip().upper().replace("-", " ").replace("_", " ").split())
    exact_map = {
        "GK": "GK",
        "GOALKEEPER": "GK",
        "GOAL KEEPER": "GK",
        "KEEPER": "GK",
        "GOALIE": "GK",
        "G": "GK",
        "DEF": "DEF",
        "DEFENDER": "DEF",
        "DEFENCE": "DEF",
        "DEFENSE": "DEF",
        "CB": "DEF",
        "LB": "DEF",
        "RB": "DEF",
        "FB": "DEF",
        "WB": "DEF",
        "SW": "DEF",
        "D": "DEF",
        "MID": "MID",
        "MIDFIELDER": "MID",
        "MIDFIELD": "MID",
        "CM": "MID",
        "CDM": "MID",
        "CAM": "MID",
        "LM": "MID",
        "RM": "MID",
        "MF": "MID",
        "M": "MID",
        "FWD": "FWD",
        "FORWARD": "FWD",
        "STRIKER": "FWD",
        "ATTACKER": "FWD",
        "ATTACK": "FWD",
        "ST": "FWD",
        "CF": "FWD",
        "LW": "FWD",
        "RW": "FWD",
        "WINGER": "FWD",
        "FW": "FWD",
        "F": "FWD",
    }
    if cleaned in exact_map:
        return exact_map[cleaned]
    if "GOAL" in cleaned or "KEEP" in cleaned:
        return "GK"
    if "FORW" in cleaned or "STRIK" in cleaned or "ATTACK" in cleaned or "WING" in cleaned:
        return "FWD"
    if "DEFEN" in cleaned:
        return "DEF"
    if "MID" in cleaned:
        return "MID"
    return "MID"


def _find_or_create_global_player(
    db: Session,
    name: str,
    house_name: str = "",
    phone: Optional[str] = None,
    default_position: str = "MID",
    match_name_only: bool = True,
) -> tuple[Player, bool]:
    """Return (player, created). Matches by phone+name, or name+house_name."""
    clean_name = format_title_case(name)[:120]
    clean_house = format_title_case(house_name)[:150]
    clean_phone = _normalize_phone(phone)
    if clean_phone:
        clean_phone = clean_phone[:40]
    pos = _normalize_position(default_position)

    existing: Optional[Player] = None
    if clean_phone:
        phone_matches = db.query(Player).filter(Player.phone == clean_phone).all()
        for pm in phone_matches:
            if _names_compatible(pm.name, clean_name):
                existing = pm
                break
    if not existing and clean_house:
        existing = (
            db.query(Player)
            .filter(
                func.lower(Player.name) == clean_name.lower(),
                func.lower(Player.house_name) == clean_house.lower(),
            )
            .first()
        )
    if not existing and match_name_only and not clean_phone and not clean_house:
        existing = (
            db.query(Player)
            .filter(func.lower(Player.name) == clean_name.lower(), Player.house_name == "")
            .first()
        )

    if existing:
        if clean_house and not existing.house_name:
            existing.house_name = clean_house
        if clean_phone and not existing.phone:
            existing.phone = clean_phone
        return existing, False

    player = Player(
        name=clean_name,
        house_name=clean_house,
        phone=clean_phone,
        default_position=pos,
    )
    db.add(player)
    db.flush()
    return player, True


def _assign_player_to_team(
    db: Session,
    season_id: int,
    team_id: int,
    player: Player,
    jersey_number: Optional[int] = None,
    position: Optional[str] = None,
) -> TeamPlayer:
    pos = _normalize_position(position or player.default_position or "MID")

    entry = (
        db.query(TeamPlayer)
        .filter(TeamPlayer.season_id == season_id, TeamPlayer.player_id == player.id)
        .first()
    )
    if entry:
        entry.team_id = team_id
        if jersey_number is not None:
            entry.jersey_number = jersey_number
        if position:
            entry.position = pos
    else:
        entry = TeamPlayer(
            season_id=season_id,
            team_id=team_id,
            player_id=player.id,
            jersey_number=jersey_number,
            position=pos,
        )
        db.add(entry)
    db.flush()
    return entry


def _copy_teams_between_seasons(
    db: Session,
    source_season_id: int,
    target_season_id: int,
    team_ids: Optional[List[int]] = None,
    include_players: bool = True,
) -> int:
    source_query = (
        db.query(Team)
        .options(joinedload(Team.roster_entries).joinedload(TeamPlayer.player))
        .filter(Team.season_id == source_season_id)
    )
    if team_ids:
        source_query = source_query.filter(Team.id.in_(team_ids))
    source_teams = source_query.all()

    existing_names = {
        t.name.strip().lower()
        for t in db.query(Team).filter(Team.season_id == target_season_id).all()
    }

    copied_count = 0
    for src in source_teams:
        if src.name.strip().lower() in existing_names:
            continue
        cloned_team = Team(
            season_id=target_season_id,
            name=src.name,
            short_name=src.short_name,
            manager_name=src.manager_name,
            manager_phone=src.manager_phone,
            logo_url=src.logo_url,
            primary_color=src.primary_color,
            group_name=src.group_name or "Group A",
        )
        db.add(cloned_team)
        db.flush()
        if include_players:
            for rp in src.roster_entries:
                if not rp.player:
                    continue
                _assign_player_to_team(
                    db,
                    season_id=target_season_id,
                    team_id=cloned_team.id,
                    player=rp.player,
                    jersey_number=rp.jersey_number,
                    position=rp.position,
                )
        existing_names.add(src.name.strip().lower())
        copied_count += 1
    return copied_count


# ---------- Live Users (Admin Only) ----------

@router.get("/live-users")
def get_live_users():
    return manager.get_online_stats()


@router.get("/app-stats", response_model=ClientStatsOut)
def get_app_stats(db: Session = Depends(get_db)):
    clients = db.query(AppClient).all()
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)

    installed_users = 0
    browser_only_users = 0
    active_today = 0
    installed_android = 0
    installed_ios = 0
    installed_desktop = 0
    browser_android = 0
    browser_ios = 0
    browser_desktop = 0

    for c in clients:
        last_seen = c.last_seen_at
        if last_seen is not None:
            if last_seen.tzinfo is None:
                last_seen = last_seen.replace(tzinfo=timezone.utc)
            if last_seen >= cutoff:
                active_today += 1

        if c.is_installed:
            installed_users += 1
            if c.platform == "android":
                installed_android += 1
            elif c.platform == "ios":
                installed_ios += 1
            elif c.platform == "desktop":
                installed_desktop += 1
        else:
            browser_only_users += 1
            if c.platform == "android":
                browser_android += 1
            elif c.platform == "ios":
                browser_ios += 1
            elif c.platform == "desktop":
                browser_desktop += 1

    return ClientStatsOut(
        total_unique_users=len(clients),
        installed_users=installed_users,
        browser_only_users=browser_only_users,
        active_today=active_today,
        installed_android=installed_android,
        installed_ios=installed_ios,
        installed_desktop=installed_desktop,
        browser_android=browser_android,
        browser_ios=browser_ios,
        browser_desktop=browser_desktop,
    )


# ---------- Users / Matchday Operators (Full Admin Only) ----------

@router.get("/users", response_model=List[AdminUserOut])
def list_users(db: Session = Depends(get_db)):
    return db.query(AdminUser).order_by(AdminUser.created_at.asc(), AdminUser.id.asc()).all()


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def create_user(payload: AdminUserCreate, db: Session = Depends(get_db)):
    clean_username = payload.username.strip()
    if len(clean_username) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters")
    existing = (
        db.query(AdminUser)
        .filter(func.lower(AdminUser.username) == clean_username.lower())
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")
    user = AdminUser(
        username=clean_username,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=payload.is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def update_user(
    user_id: int,
    payload: AdminUserUpdate,
    current_admin: AdminUser = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    user = db.query(AdminUser).filter(AdminUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    data = payload.model_dump(exclude_unset=True)
    if user.id == current_admin.id:
        if data.get("is_active") is False:
            raise HTTPException(status_code=400, detail="You cannot disable your own account")
        if "role" in data and data["role"] != ROLE_ADMIN:
            raise HTTPException(status_code=400, detail="You cannot remove admin role from your own account")
    if "password" in data and data["password"]:
        user.password_hash = hash_password(data["password"])
    if "role" in data and data["role"] is not None:
        user.role = data["role"]
    if "is_active" in data and data["is_active"] is not None:
        user.is_active = data["is_active"]
    db.commit()
    db.refresh(user)
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    current_admin: AdminUser = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    user = db.query(AdminUser).filter(AdminUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == current_admin.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    db.delete(user)
    db.commit()


# ---------- Uploads ----------

@router.post("/uploads")
async def upload_image(file: UploadFile = File(...), db: Session = Depends(get_db)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Allowed: png, jpg, jpeg, webp, svg, gif",
        )
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 5MB)")

    filename = f"{uuid.uuid4().hex}{ext}"

    # Also save to local UPLOAD_DIR for instant local filesystem cache
    try:
        dest = UPLOAD_DIR / filename
        with open(dest, "wb") as f:
            f.write(content)
    except Exception:
        pass

    # Save to database (Neon/Postgres) as persistent storage
    guessed_type, _ = mimetypes.guess_type(filename)
    content_type = file.content_type or guessed_type or "image/jpeg"
    file_record = UploadedFile(
        filename=filename,
        content_type=content_type,
        data=content,
    )
    db.add(file_record)
    db.commit()

    return {"url": f"/uploads/{filename}"}


# ---------- Seasons ----------

@router.post("/seasons", response_model=SeasonOut, status_code=status.HTTP_201_CREATED)
async def create_season(payload: SeasonCreate, db: Session = Depends(get_db)):
    if payload.is_active:
        db.query(Season).update({Season.is_active: False})
    season_data = payload.model_dump(exclude={"copy_from_season_id", "copy_players"})
    season = Season(**season_data)
    db.add(season)
    db.flush()

    if payload.copy_from_season_id:
        _copy_teams_between_seasons(
            db,
            source_season_id=payload.copy_from_season_id,
            target_season_id=season.id,
            include_players=payload.copy_players,
        )

    db.commit()
    db.refresh(season)
    await _broadcast_update("seasons_updated", season_id=season.id)
    return season


@router.post("/seasons/{season_id}/carry-over")
async def carry_over_teams(
    season_id: int,
    payload: CarryOverTeamsRequest,
    db: Session = Depends(get_db),
):
    target = db.query(Season).filter(Season.id == season_id).first()
    source = db.query(Season).filter(Season.id == payload.source_season_id).first()
    if not target or not source:
        raise HTTPException(status_code=404, detail="Source or target season not found")
    if target.id == source.id:
        raise HTTPException(status_code=400, detail="Source and target seasons must differ")

    copied_count = _copy_teams_between_seasons(
        db,
        source_season_id=source.id,
        target_season_id=target.id,
        team_ids=payload.team_ids,
        include_players=payload.include_players,
    )
    db.commit()
    await _broadcast_update("teams_updated", season_id=target.id)
    return {"copied_teams": copied_count, "target_season_id": target.id}


@router.patch("/seasons/{season_id}", response_model=SeasonOut)
async def update_season(season_id: int, payload: SeasonUpdate, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    old_logo = extract_upload_filename(season.logo_url)
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") is True:
        db.query(Season).filter(Season.id != season_id).update({Season.is_active: False})
    for k, v in data.items():
        setattr(season, k, v)
    if "logo_url" in data and old_logo:
        cleanup_unused_uploads(db, candidate_filenames=[old_logo])
    db.commit()
    db.refresh(season)
    await _broadcast_update("seasons_updated", season_id=season.id)
    return season


@router.delete("/seasons/{season_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_season(season_id: int, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    old_files = [
        fn
        for fn in (
            [extract_upload_filename(season.logo_url)]
            + [extract_upload_filename(t.logo_url) for t in season.teams]
            + [extract_upload_filename(sp.logo_url) for sp in season.sponsors]
        )
        if fn
    ]
    db.delete(season)
    if old_files:
        cleanup_unused_uploads(db, candidate_filenames=old_files)
    db.commit()
    await _broadcast_update("seasons_updated")


# ---------- Teams & Season Roster ----------

@router.get("/seasons/{season_id}/teams", response_model=List[TeamAdminOut])
def list_admin_teams(season_id: int, db: Session = Depends(get_db)):
    teams = (
        db.query(Team)
        .options(joinedload(Team.roster_entries).joinedload(TeamPlayer.player))
        .filter(Team.season_id == season_id)
        .order_by(Team.name.asc())
        .all()
    )
    return [serialize_team(db, t, include_private=True) for t in teams]


@router.post("/teams", response_model=TeamAdminOut, status_code=status.HTTP_201_CREATED)
async def create_team(payload: TeamCreate, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == payload.season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    team = Team(
        season_id=payload.season_id,
        name=format_title_case(payload.name),
        short_name=payload.short_name.strip().upper(),
        manager_name=format_title_case(payload.manager_name),
        manager_phone=payload.manager_phone.strip() if payload.manager_phone else None,
        logo_url=payload.logo_url,
        primary_color=payload.primary_color,
        group_name=payload.group_name.strip() or "Group A",
    )
    db.add(team)
    db.commit()
    team = (
        db.query(Team)
        .options(joinedload(Team.roster_entries).joinedload(TeamPlayer.player))
        .filter(Team.id == team.id)
        .first()
    )
    await _broadcast_update("teams_updated", season_id=team.season_id)
    return serialize_team(db, team, include_private=True)


@router.patch("/teams/{team_id}", response_model=TeamAdminOut)
async def update_team(team_id: int, payload: TeamUpdate, db: Session = Depends(get_db)):
    team = (
        db.query(Team)
        .options(joinedload(Team.roster_entries).joinedload(TeamPlayer.player))
        .filter(Team.id == team_id)
        .first()
    )
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    old_logo = extract_upload_filename(team.logo_url)
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        data["name"] = format_title_case(data["name"])
    if "manager_name" in data and data["manager_name"] is not None:
        data["manager_name"] = format_title_case(data["manager_name"])
    if "short_name" in data and data["short_name"]:
        data["short_name"] = data["short_name"].strip().upper()
    for k, v in data.items():
        setattr(team, k, v)
    if "logo_url" in data and old_logo:
        cleanup_unused_uploads(db, candidate_filenames=[old_logo])
    db.commit()
    db.refresh(team)
    await _broadcast_update("teams_updated", season_id=team.season_id)
    return serialize_team(db, team, include_private=True)


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_team(team_id: int, db: Session = Depends(get_db)):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    season_id = team.season_id
    old_logo = extract_upload_filename(team.logo_url)
    team_matches = (
        db.query(Match)
        .filter((Match.home_team_id == team_id) | (Match.away_team_id == team_id))
        .all()
    )
    for m in team_matches:
        db.delete(m)
    db.query(TableAdjustment).filter(TableAdjustment.team_id == team_id).delete(synchronize_session=False)
    db.flush()
    db.delete(team)
    if old_logo:
        cleanup_unused_uploads(db, candidate_filenames=[old_logo])
    db.commit()
    await _broadcast_update("teams_updated", season_id=season_id)


# ---------- Global Player Directory & Bulk Excel/CSV Import ----------

@router.get("/players", response_model=List[GlobalPlayerOut])
def list_global_players(
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(Player).options(
        joinedload(Player.season_assignments).joinedload(TeamPlayer.team),
        joinedload(Player.season_assignments).joinedload(TeamPlayer.season),
    )
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            func.lower(Player.name).like(term)
            | func.lower(Player.house_name).like(term)
            | func.lower(func.coalesce(Player.phone, "")).like(term)
        )
    players = query.order_by(Player.name.asc()).all()
    return [serialize_global_player(db, p) for p in players]


@router.post("/players", response_model=GlobalPlayerOut, status_code=status.HTTP_201_CREATED)
async def create_global_player(payload: GlobalPlayerCreate, db: Session = Depends(get_db)):
    player = Player(
        name=format_title_case(payload.name),
        house_name=format_title_case(payload.house_name),
        phone=_normalize_phone(payload.phone),
        default_position=payload.default_position,
    )
    db.add(player)
    db.commit()
    player = (
        db.query(Player)
        .options(
            joinedload(Player.season_assignments).joinedload(TeamPlayer.team),
            joinedload(Player.season_assignments).joinedload(TeamPlayer.season),
        )
        .filter(Player.id == player.id)
        .first()
    )
    return serialize_global_player(db, player)


@router.patch("/players/{player_id}/profile", response_model=GlobalPlayerOut)
async def update_global_player(
    player_id: int, payload: GlobalPlayerUpdate, db: Session = Depends(get_db)
):
    player = db.query(Player).filter(Player.id == player_id).first()
    if not player:
        raise HTTPException(status_code=404, detail="Player not found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        player.name = format_title_case(data["name"])
    if "house_name" in data and data["house_name"] is not None:
        player.house_name = format_title_case(data["house_name"])
    if "phone" in data:
        player.phone = _normalize_phone(data["phone"])
    if "default_position" in data and data["default_position"] is not None:
        player.default_position = data["default_position"]
    db.commit()
    player = (
        db.query(Player)
        .options(
            joinedload(Player.season_assignments).joinedload(TeamPlayer.team),
            joinedload(Player.season_assignments).joinedload(TeamPlayer.season),
        )
        .filter(Player.id == player.id)
        .first()
    )
    await _broadcast_update("teams_updated")
    return serialize_global_player(db, player)


@router.delete("/players/{player_id}/profile", status_code=status.HTTP_204_NO_CONTENT)
async def delete_global_player(player_id: int, db: Session = Depends(get_db)):
    player = db.query(Player).filter(Player.id == player_id).first()
    if not player:
        raise HTTPException(status_code=404, detail="Player not found")
    db.delete(player)
    db.commit()
    await _broadcast_update("teams_updated")


@router.post("/seasons/{season_id}/import-players", response_model=BulkImportResult)
async def import_players_spreadsheet(
    season_id: int,
    file: UploadFile = File(...),
    auto_create_teams: bool = Form(True),
    db: Session = Depends(get_db),
):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")

    filename = (file.filename or "").lower()
    raw_bytes = await file.read()
    rows_dicts: List[Dict[str, str]] = []

    if filename.endswith(".csv"):
        try:
            text_data = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            text_data = raw_bytes.decode("latin-1")
        reader = csv.DictReader(io.StringIO(text_data))
        for r in reader:
            row_map: Dict[str, str] = {}
            for k, v in r.items():
                if k is None:
                    continue
                val = ",".join(str(x) for x in v) if isinstance(v, list) else str(v or "")
                row_map[str(k).strip().lower()] = val.strip()
            rows_dicts.append(row_map)
    elif filename.endswith(".xlsx") or filename.endswith(".xlsm"):
        try:
            wb = load_workbook(filename=io.BytesIO(raw_bytes), data_only=True)
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Could not read Excel file. Please save as a valid .xlsx or .csv file ({exc})",
            )
        ws = wb.active
        if ws is None:
            raise HTTPException(status_code=400, detail="Excel workbook has no active sheet")
        iter_rows = list(ws.iter_rows(values_only=True))
        if not iter_rows:
            raise HTTPException(status_code=400, detail="Excel file is empty")
        headers = [str(h or "").strip().lower() for h in iter_rows[0]]
        for vals in iter_rows[1:]:
            row_map = {}
            for idx, h in enumerate(headers):
                if not h:
                    continue
                val = vals[idx] if idx < len(vals) else ""
                row_map[h] = "" if val is None else str(val).strip()
            rows_dicts.append(row_map)
    else:
        raise HTTPException(status_code=400, detail="Please upload a .csv or .xlsx file")

    def _norm_header(h: str) -> str:
        return (
            h.replace("_", "")
            .replace(" ", "")
            .replace(".", "")
            .replace("-", "")
            .replace("#", "")
        )

    def pick(row: Dict[str, str], keys: List[str]) -> str:
        for k in keys:
            if k in row and row[k]:
                return row[k]
            norm_k = _norm_header(k)
            for rk, rv in row.items():
                if _norm_header(rk) == norm_k and rv:
                    return rv
        return ""

    existing_teams = {
        " ".join(t.name.split()).lower(): t
        for t in db.query(Team).filter(Team.season_id == season_id).all()
    }

    created_players = 0
    updated_players = 0
    created_teams = 0
    assigned_count = 0
    skipped_rows = 0
    errors: List[str] = []

    for row_idx, row in enumerate(rows_dicts, start=2):
        player_name = pick(row, ["player_name", "name", "player"])
        if not player_name:
            skipped_rows += 1
            continue

        house_name = pick(row, ["house_name", "house", "address"])[:150]
        phone = pick(row, ["phone", "phone_number", "mobile", "contact"])
        team_name = pick(row, ["team_name", "team", "club"])[:120]
        group_name = (pick(row, ["group_name", "group"]) or "Group A")[:40]
        position = _normalize_position(pick(row, ["position", "pos"]))
        jersey_raw = pick(
            row,
            [
                "jersey_number",
                "jersey_no",
                "jersey",
                "j_no",
                "jno",
                "kit_number",
                "kit_no",
                "shirt_number",
                "shirt_no",
                "squad_number",
                "squad_no",
                "number",
                "no",
                "#",
            ],
        )
        jersey_number: Optional[int] = None
        if jersey_raw:
            try:
                num = int(float(jersey_raw))
                if 1 <= num <= 99:
                    jersey_number = num
            except ValueError:
                pass

        # Clean float-like phone numbers from Excel (e.g. 9876543210.0)
        if phone.endswith(".0") and phone[:-2].isdigit():
            phone = phone[:-2]
        phone = phone[:40]

        player, was_created = _find_or_create_global_player(
            db,
            name=player_name,
            house_name=house_name,
            phone=phone,
            default_position=position,
            match_name_only=False,
        )
        if was_created:
            created_players += 1
        else:
            updated_players += 1

        if team_name:
            t_key = " ".join(team_name.split()).lower()
            team = existing_teams.get(t_key)
            if not team:
                if auto_create_teams:
                    short_base = "".join(ch for ch in team_name.upper() if ch.isalnum())[:3] or "TM"
                    if len(short_base) < 2:
                        short_base = f"{short_base}F"
                    team = Team(
                        season_id=season_id,
                        name=format_title_case(team_name),
                        short_name=short_base,
                        manager_name="",
                        group_name=group_name,
                    )
                    db.add(team)
                    db.flush()
                    existing_teams[t_key] = team
                    created_teams += 1
                else:
                    errors.append(f"Row {row_idx}: Team '{team_name}' not found in season")
                    continue

            _assign_player_to_team(
                db,
                season_id=season_id,
                team_id=team.id,
                player=player,
                jersey_number=jersey_number,
                position=position,
            )
            assigned_count += 1

    db.commit()
    await _broadcast_update("teams_updated", season_id=season_id)
    return BulkImportResult(
        created_players=created_players,
        updated_players=updated_players,
        created_teams=created_teams,
        assigned_count=assigned_count,
        skipped_rows=skipped_rows,
        errors=errors,
    )


# ---------- Team Squad Assignment Endpoints ----------

@router.post("/teams/{team_id}/players", response_model=PlayerOut, status_code=status.HTTP_201_CREATED)
async def add_or_assign_player_to_team(
    team_id: int, payload: PlayerCreate, db: Session = Depends(get_db)
):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    if payload.player_id is not None:
        player = db.query(Player).filter(Player.id == payload.player_id).first()
        if not player:
            raise HTTPException(status_code=404, detail="Global player not found")
    elif payload.name and payload.name.strip():
        player, _ = _find_or_create_global_player(
            db,
            name=payload.name,
            house_name=payload.house_name,
            phone=payload.phone,
            default_position=payload.position,
        )
    else:
        raise HTTPException(status_code=400, detail="Provide either player_id or player name")

    entry = _assign_player_to_team(
        db,
        season_id=team.season_id,
        team_id=team.id,
        player=player,
        jersey_number=payload.jersey_number,
        position=payload.position,
    )
    db.commit()
    await _broadcast_update("teams_updated", season_id=team.season_id)
    return PlayerOut(
        id=player.id,
        team_id=team.id,
        season_id=team.season_id,
        name=player.name,
        house_name=player.house_name or "",
        jersey_number=entry.jersey_number,
        position=entry.position,
    )


@router.patch("/teams/{team_id}/players/{player_id}", response_model=PlayerOut)
async def update_team_player(
    team_id: int,
    player_id: int,
    payload: PlayerUpdate,
    db: Session = Depends(get_db),
):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    entry = (
        db.query(TeamPlayer)
        .options(joinedload(TeamPlayer.player))
        .filter(TeamPlayer.team_id == team_id, TeamPlayer.player_id == player_id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Player not assigned to this team")

    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        entry.player.name = format_title_case(data["name"])
    if "house_name" in data and data["house_name"] is not None:
        entry.player.house_name = format_title_case(data["house_name"])
    if "phone" in data:
        entry.player.phone = _normalize_phone(data["phone"])
    if "jersey_number" in data:
        entry.jersey_number = data["jersey_number"]
    if "position" in data and data["position"]:
        entry.position = data["position"]
    if "team_id" in data and data["team_id"] and data["team_id"] != team_id:
        new_team = (
            db.query(Team)
            .filter(Team.id == data["team_id"], Team.season_id == team.season_id)
            .first()
        )
        if not new_team:
            raise HTTPException(status_code=400, detail="Target team must be in the same season")
        entry.team_id = new_team.id

    db.commit()
    await _broadcast_update("teams_updated", season_id=team.season_id)
    return PlayerOut(
        id=entry.player.id,
        team_id=entry.team_id,
        season_id=entry.season_id,
        name=entry.player.name,
        house_name=entry.player.house_name or "",
        jersey_number=entry.jersey_number,
        position=entry.position,
    )


@router.delete("/teams/{team_id}/players/{player_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_player_from_team(
    team_id: int,
    player_id: int,
    db: Session = Depends(get_db),
):
    entry = (
        db.query(TeamPlayer)
        .filter(TeamPlayer.team_id == team_id, TeamPlayer.player_id == player_id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Player assignment not found")
    season_id = entry.season_id
    db.delete(entry)
    db.commit()
    await _broadcast_update("teams_updated", season_id=season_id)


# ---------- Matches & Live Match Console ----------

@router.post("/matches", response_model=MatchOut, status_code=status.HTTP_201_CREATED)
async def create_match(payload: MatchCreate, db: Session = Depends(get_db)):
    if payload.home_team_id == payload.away_team_id:
        raise HTTPException(status_code=400, detail="Home and away teams must be different")
    home = db.query(Team).filter(Team.id == payload.home_team_id, Team.season_id == payload.season_id).first()
    away = db.query(Team).filter(Team.id == payload.away_team_id, Team.season_id == payload.season_id).first()
    if not home or not away:
        raise HTTPException(status_code=400, detail="Both teams must belong to the selected season")

    time_tba = payload.time_tba or payload.kickoff_at is None
    kickoff_at = payload.kickoff_at
    if kickoff_at is None:
        latest = (
            db.query(Match)
            .filter(Match.season_id == payload.season_id)
            .order_by(Match.kickoff_at.desc())
            .first()
        )
        base_dt = latest.kickoff_at if latest else datetime.now(timezone.utc)
        if base_dt.tzinfo is None:
            base_dt = base_dt.replace(tzinfo=timezone.utc)
        kickoff_at = base_dt + timedelta(minutes=1)

    match = Match(
        season_id=payload.season_id,
        home_team_id=payload.home_team_id,
        away_team_id=payload.away_team_id,
        matchday=payload.matchday,
        stage=payload.stage,
        venue=payload.venue.strip() or "Focus Club Turf",
        kickoff_at=kickoff_at,
        time_tba=time_tba,
        notes=payload.notes,
        status="SCHEDULED",
    )
    db.add(match)
    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


def _round_robin_pairings(team_ids: List[int], double_round: bool = False) -> List[tuple[int, int]]:
    """Generate balanced round-robin home/away pairings for one group."""
    ids = list(team_ids)
    if len(ids) < 2:
        return []
    has_bye = len(ids) % 2 == 1
    if has_bye:
        ids.append(-1)
    n = len(ids)
    half = n // 2
    pairings: List[tuple[int, int]] = []
    rotating = ids[1:]
    fixed = ids[0]
    for r_idx in range(n - 1):
        arr = [fixed] + rotating
        for i in range(half):
            t1, t2 = arr[i], arr[n - 1 - i]
            if t1 == -1 or t2 == -1:
                continue
            if (r_idx + i) % 2 == 0:
                pairings.append((t1, t2))
            else:
                pairings.append((t2, t1))
        rotating = [rotating[-1]] + rotating[:-1]

    if double_round:
        pairings.extend([(away, home) for home, away in pairings])
    return pairings


def _schedule_alternating_max_gap(
    group_pairings: Dict[str, List[tuple[int, int]]],
) -> List[tuple[str, int, int, int]]:
    """
    Order matches into sets alternating across groups (e.g. Set 1: A, B; Set 2: A, B...)
    while maximizing the minimum gap between matches for every team.
    Returns list of (group_name, set_number, home_team_id, away_team_id).
    """
    group_names = sorted(k for k, v in group_pairings.items() if v)
    if not group_names:
        return []

    # Build deterministic alternating group sequence per set
    remaining_counts = {g: len(group_pairings[g]) for g in group_names}
    slot_specs: List[tuple[str, int]] = []  # (group_name, set_number)
    set_num = 1
    while any(remaining_counts[g] > 0 for g in group_names):
        added_in_set = False
        for g in group_names:
            if remaining_counts[g] > 0:
                slot_specs.append((g, set_num))
                remaining_counts[g] -= 1
                added_in_set = True
        if added_in_set:
            set_num += 1

    # Flatten all candidate matches indexed per group
    group_pools: Dict[str, List[tuple[int, int]]] = {
        g: list(group_pairings[g]) for g in group_names
    }

    # Beam search state: (neg_min_gap, neg_back_to_back_count, neg_total_gap, chosen_indices_per_group, last_slot_map, ordered_list)
    initial_chosen = {g: frozenset() for g in group_names}
    beam = [
        (
            0,      # back-to-back penalty count (lower is better)
            9999,   # worst min-gap seen (higher is better)
            0,      # sum of gaps (higher is better)
            initial_chosen,
            {},     # team_id -> last_slot_idx
            [],     # [(group_name, set_num, h, a)]
        )
    ]

    BEAM_WIDTH = 36
    for slot_idx, (g_name, s_num) in enumerate(slot_specs):
        pool = group_pools[g_name]
        next_beam = []
        seen_signatures = set()

        for b2b_cnt, min_gap_seen, sum_gap, chosen_map, last_slot, ordered in beam:
            used_set = chosen_map[g_name]
            candidates = []
            for m_idx, (h, a) in enumerate(pool):
                if m_idx in used_set:
                    continue
                gh = (slot_idx - last_slot[h]) if h in last_slot else 100
                ga = (slot_idx - last_slot[a]) if a in last_slot else 100
                mg = min(gh, ga)
                is_b2b = 1 if mg <= 1 else 0
                # Cap freshness bonus at len(pool)*len(group_names) so sum_gap stays balanced
                capped_sum = min(gh, 20) + min(ga, 20)
                candidates.append((is_b2b, -mg, -capped_sum, m_idx, h, a, mg, capped_sum))

            candidates.sort()
            # Explore top few diverse choices from this beam node
            for is_b2b, _, _, m_idx, h, a, mg, capped_sum in candidates[:4]:
                new_chosen = dict(chosen_map)
                new_chosen[g_name] = used_set | {m_idx}
                new_last = dict(last_slot)
                new_last[h] = slot_idx
                new_last[a] = slot_idx
                new_b2b = b2b_cnt + is_b2b
                new_min_gap = min(min_gap_seen, mg)
                new_sum = sum_gap + capped_sum

                # Deduplicate states with same remaining set and recent team slots
                sig = (
                    tuple((gn, new_chosen[gn]) for gn in group_names),
                    tuple(sorted((t, sl) for t, sl in new_last.items())),
                )
                if sig in seen_signatures:
                    continue
                seen_signatures.add(sig)

                next_beam.append(
                    (
                        new_b2b,
                        new_min_gap,
                        new_sum,
                        new_chosen,
                        new_last,
                        ordered + [(g_name, s_num, h, a)],
                    )
                )

        # Rank best states: fewest back-to-backs -> largest worst-case min gap -> highest total rest
        next_beam.sort(key=lambda st: (st[0], -st[1], -st[2]))
        beam = next_beam[:BEAM_WIDTH]

    return beam[0][5] if beam else []


@router.post("/seasons/{season_id}/generate-schedule", response_model=List[MatchOut])
async def generate_group_schedule(
    season_id: int,
    payload: AutoScheduleRequest,
    db: Session = Depends(get_db),
):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")

    teams = (
        db.query(Team)
        .filter(Team.season_id == season_id)
        .order_by(Team.group_name.asc(), Team.id.asc())
        .all()
    )
    grouped_teams: Dict[str, List[Team]] = {}
    for t in teams:
        g = t.group_name or "Group A"
        grouped_teams.setdefault(g, []).append(t)

    active_groups = {g: tlist for g, tlist in grouped_teams.items() if len(tlist) >= 2}
    if not active_groups:
        raise HTTPException(
            status_code=400,
            detail="Need at least one group with 2 or more teams to create a schedule",
        )

    existing_group_matches = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "GROUP")
        .all()
    )
    if existing_group_matches and not payload.replace_existing_group_matches:
        raise HTTPException(
            status_code=400,
            detail="Group stage matches already exist. Check 'Replace existing scheduled matches' to regenerate.",
        )

    existing_pairings = set()
    if payload.replace_existing_group_matches:
        for em in existing_group_matches:
            if em.status == "SCHEDULED":
                db.delete(em)
            else:
                pair_key = (min(em.home_team_id, em.away_team_id), max(em.home_team_id, em.away_team_id))
                existing_pairings.add(pair_key)
        db.flush()

    group_pairings: Dict[str, List[tuple[int, int]]] = {}
    for g_name, g_teams in sorted(active_groups.items()):
        pairs = _round_robin_pairings([t.id for t in g_teams], double_round=payload.double_round_robin)
        if existing_pairings and not payload.double_round_robin:
            pairs = [
                (h, a)
                for (h, a) in pairs
                if (min(h, a), max(h, a)) not in existing_pairings
            ]
        if pairs:
            group_pairings[g_name] = pairs

    ordered_slots = _schedule_alternating_max_gap(group_pairings)
    if not ordered_slots:
        raise HTTPException(status_code=400, detail="No new group matches to schedule")

    time_tba = payload.start_at is None
    base_dt = payload.start_at or datetime.now(timezone.utc)
    if base_dt.tzinfo is None:
        base_dt = base_dt.replace(tzinfo=timezone.utc)
    step_delta = timedelta(minutes=1) if time_tba else timedelta(minutes=payload.interval_minutes)

    created_ids: List[int] = []
    venue = payload.venue.strip() or "Focus Club Turf"
    for idx, (g_name, set_num, home_id, away_id) in enumerate(ordered_slots):
        match = Match(
            season_id=season_id,
            home_team_id=home_id,
            away_team_id=away_id,
            matchday=set_num,
            stage="GROUP",
            venue=venue,
            kickoff_at=base_dt + (step_delta * idx),
            time_tba=time_tba,
            notes=g_name,
            status="SCHEDULED",
        )
        db.add(match)
        db.flush()
        created_ids.append(match.id)

    db.commit()
    await _broadcast_update("match_updated", season_id=season_id)
    return [serialize_match(get_match_with_relations(db, mid), db) for mid in created_ids]


@matchday_router.post("/seasons/{season_id}/generate-semifinals", response_model=List[MatchOut])
async def generate_semifinals(
    season_id: int,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    ensure_can_control_season(user, season_id, db)

    existing_sf = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "SEMI_FINAL")
        .count()
    )
    if existing_sf >= 2:
        raise HTTPException(status_code=400, detail="Semi-Finals already scheduled for this season")

    group_matches = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "GROUP")
        .all()
    )
    if not group_matches:
        raise HTTPException(
            status_code=400,
            detail="No group stage matches found for this season",
        )
    incomplete = [m for m in group_matches if m.status != "FULL_TIME"]
    if incomplete:
        raise HTTPException(
            status_code=400,
            detail="All group stage matches must be Full Time before generating Semi-Finals",
        )

    groups = compute_grouped_standings(db, season_id)
    if len(groups) < 2 or len(groups[0].rows) < 2 or len(groups[1].rows) < 2:
        raise HTTPException(
            status_code=400,
            detail="Need at least 2 groups with 2 teams each to generate Semi-Finals",
        )

    g1, g2 = groups[0].rows, groups[1].rows
    latest = (
        db.query(Match)
        .filter(Match.season_id == season_id)
        .order_by(Match.kickoff_at.desc(), Match.id.desc())
        .first()
    )
    base_dt = latest.kickoff_at if latest else datetime.now(timezone.utc)
    if base_dt.tzinfo is None:
        base_dt = base_dt.replace(tzinfo=timezone.utc)
    max_md = db.query(Match).filter(Match.season_id == season_id).count() + 1

    sf1 = Match(
        season_id=season_id,
        home_team_id=g1[0].team_id,
        away_team_id=g2[1].team_id,
        matchday=max_md,
        stage="SEMI_FINAL",
        venue="Focus Club Turf",
        kickoff_at=base_dt + timedelta(hours=1),
        time_tba=bool(latest.time_tba) if latest else False,
        notes=f"{groups[0].group_name} #1 vs {groups[1].group_name} #2",
        status="SCHEDULED",
    )
    sf2 = Match(
        season_id=season_id,
        home_team_id=g2[0].team_id,
        away_team_id=g1[1].team_id,
        matchday=max_md + 1,
        stage="SEMI_FINAL",
        venue="Focus Club Turf",
        kickoff_at=base_dt + timedelta(hours=2),
        time_tba=bool(latest.time_tba) if latest else False,
        notes=f"{groups[1].group_name} #1 vs {groups[0].group_name} #2",
        status="SCHEDULED",
    )
    db.add_all([sf1, sf2])
    db.commit()
    nums = compute_match_numbers(db, season_id)
    await _broadcast_update("match_updated", season_id=season_id)
    return [
        serialize_match(get_match_with_relations(db, sf1.id), db, match_number=nums.get(sf1.id)),
        serialize_match(get_match_with_relations(db, sf2.id), db, match_number=nums.get(sf2.id)),
    ]


def _resolve_completed_semifinals(db: Session, season_id: int, target_label: str):
    sfs = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "SEMI_FINAL")
        .order_by(Match.kickoff_at.asc(), Match.id.asc())
        .all()
    )
    if len(sfs) < 2:
        raise HTTPException(
            status_code=400,
            detail=f"Both Semi-Final matches must be created before generating the {target_label}",
        )
    if any(sf.status != "FULL_TIME" for sf in sfs[:2]):
        raise HTTPException(
            status_code=400,
            detail=f"Both Semi-Final matches must be Full Time before generating the {target_label}",
        )

    winner_ids = [get_knockout_winner_id(sf) for sf in sfs[:2]]
    if any(w is None for w in winner_ids):
        raise HTTPException(
            status_code=400,
            detail=f"Please enter the penalty shootout result or select a toss winner for drawn Semi-Final match(es) before generating the {target_label}",
        )
    if winner_ids[0] == winner_ids[1]:
        raise HTTPException(
            status_code=400,
            detail="Both Semi-Final winners cannot be the same team",
        )
    loser_ids = [get_knockout_loser_id(sf) for sf in sfs[:2]]
    return sfs[:2], winner_ids, loser_ids


@matchday_router.post("/seasons/{season_id}/generate-final", response_model=MatchOut)
async def generate_final(
    season_id: int,
    payload: Optional[GenerateFinalRequest] = None,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    ensure_can_control_season(user, season_id, db)

    existing_final = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "FINAL")
        .count()
    )
    if existing_final >= 1:
        raise HTTPException(status_code=400, detail="Final match is already scheduled for this season")

    sfs, winner_ids, loser_ids = _resolve_completed_semifinals(db, season_id, "Final")
    include_third_place = payload.include_third_place if payload is not None else True

    latest = (
        db.query(Match)
        .filter(Match.season_id == season_id)
        .order_by(Match.kickoff_at.desc(), Match.id.desc())
        .first()
    )
    base_dt = latest.kickoff_at if latest else datetime.now(timezone.utc)
    if base_dt.tzinfo is None:
        base_dt = base_dt.replace(tzinfo=timezone.utc)
    max_md = db.query(Match).filter(Match.season_id == season_id).count() + 1

    created_third_place = False
    if include_third_place:
        existing_third_place = (
            db.query(Match)
            .filter(Match.season_id == season_id, Match.stage == "THIRD_PLACE")
            .count()
        )
        if (
            existing_third_place == 0
            and all(lid is not None for lid in loser_ids)
            and loser_ids[0] != loser_ids[1]
        ):
            third_place_match = Match(
                season_id=season_id,
                home_team_id=loser_ids[0],
                away_team_id=loser_ids[1],
                matchday=max_md,
                stage="THIRD_PLACE",
                venue=sfs[0].venue or "Focus Club Turf",
                kickoff_at=base_dt + timedelta(hours=1),
                time_tba=bool(latest.time_tba) if latest else False,
                notes="3rd Place Match",
                status="SCHEDULED",
            )
            db.add(third_place_match)
            created_third_place = True

    final_match = Match(
        season_id=season_id,
        home_team_id=winner_ids[0],
        away_team_id=winner_ids[1],
        matchday=max_md + (1 if created_third_place else 0),
        stage="FINAL",
        venue=sfs[0].venue or "Focus Club Turf",
        kickoff_at=base_dt + timedelta(hours=2 if created_third_place else 1),
        time_tba=bool(latest.time_tba) if latest else False,
        notes="Final",
        status="SCHEDULED",
    )
    db.add(final_match)
    db.commit()
    nums = compute_match_numbers(db, season_id)
    full_match = get_match_with_relations(db, final_match.id)
    await _broadcast_update("match_updated", season_id=season_id, match_id=final_match.id)
    return serialize_match(full_match, db, match_number=nums.get(final_match.id))


@matchday_router.post("/seasons/{season_id}/generate-third-place", response_model=MatchOut)
async def generate_third_place(
    season_id: int,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    ensure_can_control_season(user, season_id, db)

    existing_third_place = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "THIRD_PLACE")
        .count()
    )
    if existing_third_place >= 1:
        raise HTTPException(
            status_code=400, detail="3rd Place match is already scheduled for this season"
        )

    sfs, _, loser_ids = _resolve_completed_semifinals(db, season_id, "3rd Place match")
    if any(lid is None for lid in loser_ids) or loser_ids[0] == loser_ids[1]:
        raise HTTPException(
            status_code=400,
            detail="Both Semi-Final losers must be distinct teams before generating the 3rd Place match",
        )

    latest = (
        db.query(Match)
        .filter(Match.season_id == season_id)
        .order_by(Match.kickoff_at.desc(), Match.id.desc())
        .first()
    )
    base_dt = latest.kickoff_at if latest else datetime.now(timezone.utc)
    if base_dt.tzinfo is None:
        base_dt = base_dt.replace(tzinfo=timezone.utc)
    max_md = db.query(Match).filter(Match.season_id == season_id).count() + 1

    third_place_match = Match(
        season_id=season_id,
        home_team_id=loser_ids[0],
        away_team_id=loser_ids[1],
        matchday=max_md,
        stage="THIRD_PLACE",
        venue=sfs[0].venue or "Focus Club Turf",
        kickoff_at=base_dt + timedelta(hours=1),
        time_tba=bool(latest.time_tba) if latest else False,
        notes="3rd Place Match",
        status="SCHEDULED",
    )
    db.add(third_place_match)
    db.commit()
    nums = compute_match_numbers(db, season_id)
    full_match = get_match_with_relations(db, third_place_match.id)
    await _broadcast_update("match_updated", season_id=season_id, match_id=third_place_match.id)
    return serialize_match(full_match, db, match_number=nums.get(third_place_match.id))


@router.patch("/matches/{match_id}", response_model=MatchOut)
async def update_match(match_id: int, payload: MatchUpdate, db: Session = Depends(get_db)):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    data = payload.model_dump(exclude_unset=True)
    if "home_team_id" in data and data["home_team_id"] is not None:
        t = db.query(Team).filter(Team.id == data["home_team_id"], Team.season_id == match.season_id).first()
        if not t:
            raise HTTPException(status_code=400, detail="Home team must belong to this season")
    if "away_team_id" in data and data["away_team_id"] is not None:
        t = db.query(Team).filter(Team.id == data["away_team_id"], Team.season_id == match.season_id).first()
        if not t:
            raise HTTPException(status_code=400, detail="Away team must belong to this season")
    if "venue" in data and data["venue"] is not None:
        data["venue"] = data["venue"].strip() or "Focus Club Turf"
    for k, v in data.items():
        if k == "kickoff_at" and v is None:
            continue
        setattr(match, k, v)
    if match.home_team_id == match.away_team_id:
        raise HTTPException(status_code=400, detail="Home and away teams must be different")
    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@matchday_router.patch("/matches/{match_id}/phase", response_model=MatchOut)
async def update_match_phase(
    match_id: int,
    payload: MatchPhaseUpdate,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    ensure_can_control_match(user, match, db)

    match.status = payload.status
    if payload.status in {"FIRST_HALF", "SECOND_HALF"}:
        match.half_started_at = datetime.now(timezone.utc)
    elif payload.status in {"SCHEDULED", "FULL_TIME"}:
        match.half_started_at = None

    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@matchday_router.patch("/matches/{match_id}/shootout", response_model=MatchOut)
async def update_match_shootout(
    match_id: int,
    payload: MatchShootoutUpdate,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    ensure_can_control_match(user, match, db)

    if (match.stage or "GROUP") not in {"SEMI_FINAL", "THIRD_PLACE", "FINAL"}:
        raise HTTPException(
            status_code=400,
            detail="Penalty shootout is only available for knockout matches (Semi-Final, 3rd Place, and Final)",
        )
    if (payload.home_penalties > 0 or payload.away_penalties > 0) and match.home_score != match.away_score:
        raise HTTPException(
            status_code=400,
            detail="Penalty shootout can only be recorded when the match score is drawn",
        )

    toss_provided = "toss_winner_team_id" in payload.model_fields_set
    if toss_provided and payload.toss_winner_team_id is not None:
        if match.home_score != match.away_score or payload.home_penalties != payload.away_penalties:
            raise HTTPException(
                status_code=400,
                detail="Toss winner can only be selected when both regular score and shootout score are tied",
            )
        if payload.toss_winner_team_id not in (match.home_team_id, match.away_team_id):
            raise HTTPException(
                status_code=400,
                detail="Selected toss winner must be one of the teams in this match",
            )

    match.home_penalties = payload.home_penalties
    match.away_penalties = payload.away_penalties
    if payload.home_penalties != payload.away_penalties:
        match.toss_winner_team_id = None
    elif toss_provided:
        match.toss_winner_team_id = payload.toss_winner_team_id
    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@matchday_router.post("/matches/{match_id}/events", response_model=MatchOut, status_code=status.HTTP_201_CREATED)
async def add_match_event(
    match_id: int,
    payload: MatchEventCreate,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    ensure_can_control_match(user, match, db)
    if payload.team_id not in (match.home_team_id, match.away_team_id):
        raise HTTPException(status_code=400, detail="Team does not belong to this match")

    if payload.player_id is not None:
        roster_entry = (
            db.query(TeamPlayer)
            .filter(
                TeamPlayer.season_id == match.season_id,
                TeamPlayer.team_id == payload.team_id,
                TeamPlayer.player_id == payload.player_id,
            )
            .first()
        )
        if not roster_entry:
            raise HTTPException(status_code=400, detail="Player does not belong to the selected team")

    half = payload.half or ("SECOND_HALF" if match.status == "SECOND_HALF" else "FIRST_HALF")

    if match.status == "SCHEDULED":
        match.status = "FIRST_HALF"
        match.half_started_at = datetime.now(timezone.utc)

    event = MatchEvent(
        match_id=match.id,
        team_id=payload.team_id,
        player_id=payload.player_id,
        event_type=payload.event_type,
        half=half,
        minute=payload.minute,
    )
    db.add(event)
    db.flush()
    recalculate_match_score(db, match)
    db.commit()

    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@matchday_router.delete("/events/{event_id}", response_model=MatchOut)
async def delete_match_event(
    event_id: int,
    user: AdminUser = Depends(require_matchday_access),
    db: Session = Depends(get_db),
):
    event = db.query(MatchEvent).filter(MatchEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    match = db.query(Match).filter(Match.id == event.match_id).first()
    ensure_can_control_match(user, match, db)
    db.delete(event)
    db.flush()
    recalculate_match_score(db, match)
    db.commit()

    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@router.delete("/matches/{match_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_match(match_id: int, db: Session = Depends(get_db)):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    season_id = match.season_id
    db.delete(match)
    db.commit()
    await _broadcast_update("match_updated", season_id=season_id, match_id=match_id)


# ---------- Sponsors ----------

@router.get("/sponsors", response_model=List[SponsorOut])
def list_all_sponsors(season_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    query = db.query(Sponsor)
    if season_id is not None:
        query = query.filter((Sponsor.season_id == season_id) | (Sponsor.season_id.is_(None)))
    return query.order_by(Sponsor.display_order.asc(), Sponsor.id.asc()).all()


@router.post("/sponsors", response_model=SponsorOut, status_code=status.HTTP_201_CREATED)
async def create_sponsor(payload: SponsorCreate, db: Session = Depends(get_db)):
    sponsor = Sponsor(**payload.model_dump())
    db.add(sponsor)
    db.commit()
    db.refresh(sponsor)
    await _broadcast_update("sponsors_updated", season_id=sponsor.season_id)
    return sponsor


@router.patch("/sponsors/{sponsor_id}", response_model=SponsorOut)
async def update_sponsor(sponsor_id: int, payload: SponsorUpdate, db: Session = Depends(get_db)):
    sponsor = db.query(Sponsor).filter(Sponsor.id == sponsor_id).first()
    if not sponsor:
        raise HTTPException(status_code=404, detail="Sponsor not found")
    old_logo = extract_upload_filename(sponsor.logo_url)
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(sponsor, k, v)
    if "logo_url" in data and old_logo:
        cleanup_unused_uploads(db, candidate_filenames=[old_logo])
    db.commit()
    db.refresh(sponsor)
    await _broadcast_update("sponsors_updated", season_id=sponsor.season_id)
    return sponsor


@router.delete("/sponsors/{sponsor_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_sponsor(sponsor_id: int, db: Session = Depends(get_db)):
    sponsor = db.query(Sponsor).filter(Sponsor.id == sponsor_id).first()
    if not sponsor:
        raise HTTPException(status_code=404, detail="Sponsor not found")
    season_id = sponsor.season_id
    old_logo = extract_upload_filename(sponsor.logo_url)
    db.delete(sponsor)
    if old_logo:
        cleanup_unused_uploads(db, candidate_filenames=[old_logo])
    db.commit()
    await _broadcast_update("sponsors_updated", season_id=season_id)


# ---------- Table Adjustments ----------

@router.get("/seasons/{season_id}/adjustments", response_model=List[TableAdjustmentOut])
def list_adjustments(season_id: int, db: Session = Depends(get_db)):
    items = (
        db.query(TableAdjustment)
        .options(joinedload(TableAdjustment.team))
        .filter(TableAdjustment.season_id == season_id)
        .order_by(TableAdjustment.id.desc())
        .all()
    )
    return [
        TableAdjustmentOut(
            id=item.id,
            season_id=item.season_id,
            team_id=item.team_id,
            team_name=item.team.name if item.team else "",
            points_delta=item.points_delta,
            reason=item.reason,
            created_at=item.created_at,
        )
        for item in items
    ]


@router.post("/adjustments", response_model=TableAdjustmentOut, status_code=status.HTTP_201_CREATED)
async def create_adjustment(payload: TableAdjustmentCreate, db: Session = Depends(get_db)):
    team = db.query(Team).filter(Team.id == payload.team_id, Team.season_id == payload.season_id).first()
    if not team:
        raise HTTPException(status_code=400, detail="Team does not belong to season")
    adj = TableAdjustment(**payload.model_dump())
    db.add(adj)
    db.commit()
    db.refresh(adj)
    await _broadcast_update("standings_updated", season_id=payload.season_id)
    return TableAdjustmentOut(
        id=adj.id,
        season_id=adj.season_id,
        team_id=adj.team_id,
        team_name=team.name,
        points_delta=adj.points_delta,
        reason=adj.reason,
        created_at=adj.created_at,
    )


@router.delete("/adjustments/{adjustment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_adjustment(adjustment_id: int, db: Session = Depends(get_db)):
    adj = db.query(TableAdjustment).filter(TableAdjustment.id == adjustment_id).first()
    if not adj:
        raise HTTPException(status_code=404, detail="Adjustment not found")
    season_id = adj.season_id
    db.delete(adj)
    db.commit()
    await _broadcast_update("standings_updated", season_id=season_id)
