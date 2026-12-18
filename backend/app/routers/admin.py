import csv
import io
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from openpyxl import load_workbook
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from ..auth import get_current_admin
from ..config import UPLOAD_DIR
from ..database import get_db
from ..helpers import (
    get_match_with_relations,
    recalculate_match_score,
    serialize_global_player,
    serialize_match,
    serialize_team,
)
from ..models import (
    Match,
    MatchEvent,
    Player,
    Season,
    Sponsor,
    TableAdjustment,
    Team,
    TeamPlayer,
)
from ..schemas import (
    BulkImportResult,
    CarryOverTeamsRequest,
    GlobalPlayerCreate,
    GlobalPlayerOut,
    GlobalPlayerUpdate,
    MatchCreate,
    MatchEventCreate,
    MatchOut,
    MatchPhaseUpdate,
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
    dependencies=[Depends(get_current_admin)],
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
    return cleaned or None


def _find_or_create_global_player(
    db: Session,
    name: str,
    house_name: str = "",
    phone: Optional[str] = None,
    default_position: str = "MID",
) -> tuple[Player, bool]:
    """Return (player, created). Matches by phone first, then name+house_name."""
    clean_name = name.strip()
    clean_house = house_name.strip()
    clean_phone = _normalize_phone(phone)
    pos = default_position.upper() if default_position and default_position.upper() in VALID_POSITIONS else "MID"

    existing: Optional[Player] = None
    if clean_phone:
        existing = db.query(Player).filter(Player.phone == clean_phone).first()
    if not existing and clean_house:
        existing = (
            db.query(Player)
            .filter(
                func.lower(Player.name) == clean_name.lower(),
                func.lower(Player.house_name) == clean_house.lower(),
            )
            .first()
        )
    if not existing and not clean_phone and not clean_house:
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
    pos = (position or player.default_position or "MID").upper()
    if pos not in VALID_POSITIONS:
        pos = "MID"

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


# ---------- Uploads ----------

@router.post("/uploads")
async def upload_image(file: UploadFile = File(...)):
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
    dest = UPLOAD_DIR / filename
    with open(dest, "wb") as f:
        f.write(content)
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
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") is True:
        db.query(Season).filter(Season.id != season_id).update({Season.is_active: False})
    for k, v in data.items():
        setattr(season, k, v)
    db.commit()
    db.refresh(season)
    await _broadcast_update("seasons_updated", season_id=season.id)
    return season


@router.delete("/seasons/{season_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_season(season_id: int, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    db.delete(season)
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
        name=payload.name.strip(),
        short_name=payload.short_name.strip().upper(),
        manager_name=payload.manager_name.strip(),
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
    data = payload.model_dump(exclude_unset=True)
    if "short_name" in data and data["short_name"]:
        data["short_name"] = data["short_name"].strip().upper()
    for k, v in data.items():
        setattr(team, k, v)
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
    db.delete(team)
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
        name=payload.name.strip(),
        house_name=payload.house_name.strip(),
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
        player.name = data["name"].strip()
    if "house_name" in data and data["house_name"] is not None:
        player.house_name = data["house_name"].strip()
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
            rows_dicts.append({str(k or "").strip().lower(): str(v or "").strip() for k, v in r.items()})
    elif filename.endswith(".xlsx") or filename.endswith(".xlsm"):
        wb = load_workbook(filename=io.BytesIO(raw_bytes), data_only=True)
        ws = wb.active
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

    def pick(row: Dict[str, str], keys: List[str]) -> str:
        for k in keys:
            if k in row and row[k]:
                return row[k]
            # Also match with spaces/underscores normalized
            norm_k = k.replace("_", "").replace(" ", "")
            for rk, rv in row.items():
                if rk.replace("_", "").replace(" ", "") == norm_k and rv:
                    return rv
        return ""

    existing_teams = {
        t.name.strip().lower(): t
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

        house_name = pick(row, ["house_name", "house", "address"])
        phone = pick(row, ["phone", "phone_number", "mobile", "contact"])
        team_name = pick(row, ["team_name", "team", "club"])
        group_name = pick(row, ["group_name", "group"]) or "Group A"
        pos_raw = pick(row, ["position", "pos"]).upper()
        position = pos_raw if pos_raw in VALID_POSITIONS else "MID"
        jersey_raw = pick(row, ["jersey_number", "jersey", "number", "no", "#"])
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

        player, was_created = _find_or_create_global_player(
            db,
            name=player_name,
            house_name=house_name,
            phone=phone,
            default_position=position,
        )
        if was_created:
            created_players += 1
        else:
            updated_players += 1

        if team_name:
            t_key = team_name.strip().lower()
            team = existing_teams.get(t_key)
            if not team:
                if auto_create_teams:
                    short_base = "".join(ch for ch in team_name.upper() if ch.isalnum())[:3] or "TM"
                    team = Team(
                        season_id=season_id,
                        name=team_name.strip(),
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
        entry.player.name = data["name"].strip()
    if "house_name" in data and data["house_name"] is not None:
        entry.player.house_name = data["house_name"].strip()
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

    match = Match(
        season_id=payload.season_id,
        home_team_id=payload.home_team_id,
        away_team_id=payload.away_team_id,
        matchday=payload.matchday,
        stage=payload.stage,
        venue=payload.venue.strip(),
        kickoff_at=payload.kickoff_at,
        notes=payload.notes,
        status="SCHEDULED",
    )
    db.add(match)
    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@router.post("/seasons/{season_id}/generate-semifinals", response_model=List[MatchOut])
async def generate_semifinals(season_id: int, db: Session = Depends(get_db)):
    groups = compute_grouped_standings(db, season_id)
    if len(groups) < 2 or len(groups[0].rows) < 2 or len(groups[1].rows) < 2:
        raise HTTPException(
            status_code=400,
            detail="Need at least 2 groups with 2 teams each to generate Semi-Finals",
        )
    existing_sf = (
        db.query(Match)
        .filter(Match.season_id == season_id, Match.stage == "SEMI_FINAL")
        .count()
    )
    if existing_sf >= 2:
        raise HTTPException(status_code=400, detail="Semi-Finals already scheduled for this season")

    g1, g2 = groups[0].rows, groups[1].rows
    now = datetime.now(timezone.utc)
    max_md = db.query(Match).filter(Match.season_id == season_id).count() + 1

    sf1 = Match(
        season_id=season_id,
        home_team_id=g1[0].team_id,
        away_team_id=g2[1].team_id,
        matchday=max_md,
        stage="SEMI_FINAL",
        venue="Focus Club Turf",
        kickoff_at=now + timedelta(hours=1),
        notes=f"{groups[0].group_name} #1 vs {groups[1].group_name} #2",
        status="SCHEDULED",
    )
    sf2 = Match(
        season_id=season_id,
        home_team_id=g2[0].team_id,
        away_team_id=g1[1].team_id,
        matchday=max_md,
        stage="SEMI_FINAL",
        venue="Focus Club Turf",
        kickoff_at=now + timedelta(hours=2),
        notes=f"{groups[1].group_name} #1 vs {groups[0].group_name} #2",
        status="SCHEDULED",
    )
    db.add_all([sf1, sf2])
    db.commit()
    await _broadcast_update("match_updated", season_id=season_id)
    return [
        serialize_match(get_match_with_relations(db, sf1.id), db),
        serialize_match(get_match_with_relations(db, sf2.id), db),
    ]


@router.patch("/matches/{match_id}", response_model=MatchOut)
async def update_match(match_id: int, payload: MatchUpdate, db: Session = Depends(get_db)):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(match, k, v)
    if match.home_team_id == match.away_team_id:
        raise HTTPException(status_code=400, detail="Home and away teams must be different")
    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@router.patch("/matches/{match_id}/phase", response_model=MatchOut)
async def update_match_phase(match_id: int, payload: MatchPhaseUpdate, db: Session = Depends(get_db)):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")

    match.status = payload.status
    if payload.status in {"FIRST_HALF", "SECOND_HALF"}:
        match.half_started_at = datetime.now(timezone.utc)
    elif payload.status in {"SCHEDULED", "FULL_TIME"}:
        match.half_started_at = None

    db.commit()
    full_match = get_match_with_relations(db, match.id)
    await _broadcast_update("match_updated", season_id=match.season_id, match_id=match.id)
    return serialize_match(full_match, db)


@router.post("/matches/{match_id}/events", response_model=MatchOut, status_code=status.HTTP_201_CREATED)
async def add_match_event(match_id: int, payload: MatchEventCreate, db: Session = Depends(get_db)):
    match = db.query(Match).filter(Match.id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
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


@router.delete("/events/{event_id}", response_model=MatchOut)
async def delete_match_event(event_id: int, db: Session = Depends(get_db)):
    event = db.query(MatchEvent).filter(MatchEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    match = db.query(Match).filter(Match.id == event.match_id).first()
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
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(sponsor, k, v)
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
    db.delete(sponsor)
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
