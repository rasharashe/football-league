from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..helpers import get_match_with_relations, serialize_match, serialize_team
from ..models import Match, MatchEvent, Player, Season, Sponsor, Team
from ..schemas import (
    GroupStandingsOut,
    MatchOut,
    SeasonOut,
    SponsorOut,
    StandingsRow,
    TeamPublicOut,
    TopScorerRow,
)
from ..standings import compute_grouped_standings, compute_standings

router = APIRouter(prefix="/api/v1", tags=["public"])


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/seasons", response_model=List[SeasonOut])
def list_seasons(db: Session = Depends(get_db)):
    return db.query(Season).order_by(Season.id.desc()).all()


@router.get("/seasons/active", response_model=SeasonOut)
def get_active_season(db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.is_active.is_(True)).order_by(Season.id.desc()).first()
    if not season:
        season = db.query(Season).order_by(Season.id.desc()).first()
    if not season:
        raise HTTPException(status_code=404, detail="No seasons configured")
    return season


@router.get("/seasons/{season_id}/matches", response_model=List[MatchOut])
def list_season_matches(
    season_id: int,
    status: Optional[str] = Query(None),
    today: bool = Query(False),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Match)
        .options(
            joinedload(Match.home_team),
            joinedload(Match.away_team),
            joinedload(Match.events).joinedload(MatchEvent.player),
            joinedload(Match.events).joinedload(MatchEvent.team),
        )
        .filter(Match.season_id == season_id)
    )
    if status:
        query = query.filter(Match.status == status)

    matches = query.order_by(Match.kickoff_at.asc(), Match.id.asc()).all()

    if today:
        now_local = datetime.now().date()
        filtered = []
        for m in matches:
            ko = m.kickoff_at
            if ko.tzinfo is not None:
                ko_date = ko.astimezone().date()
            else:
                ko_date = ko.date()
            if ko_date == now_local or m.status in {"FIRST_HALF", "HALF_TIME", "SECOND_HALF"}:
                filtered.append(m)
        matches = filtered

    return [serialize_match(m) for m in matches]


@router.get("/matches/{match_id}", response_model=MatchOut)
def get_match(match_id: int, db: Session = Depends(get_db)):
    match = get_match_with_relations(db, match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    return serialize_match(match)


@router.get("/seasons/{season_id}/standings", response_model=List[StandingsRow])
def get_season_standings(season_id: int, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    return compute_standings(db, season_id)


@router.get("/seasons/{season_id}/standings/grouped", response_model=List[GroupStandingsOut])
def get_season_grouped_standings(season_id: int, db: Session = Depends(get_db)):
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    return compute_grouped_standings(db, season_id)


@router.get("/seasons/{season_id}/teams", response_model=List[TeamPublicOut])
def list_season_teams(season_id: int, db: Session = Depends(get_db)):
    teams = (
        db.query(Team)
        .options(joinedload(Team.players))
        .filter(Team.season_id == season_id)
        .order_by(Team.name.asc())
        .all()
    )
    return [serialize_team(db, t, include_private=False) for t in teams]


@router.get("/teams/{team_id}", response_model=TeamPublicOut)
def get_team(team_id: int, db: Session = Depends(get_db)):
    team = (
        db.query(Team)
        .options(joinedload(Team.players))
        .filter(Team.id == team_id)
        .first()
    )
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    return serialize_team(db, team, include_private=False)


@router.get("/seasons/{season_id}/top-scorers", response_model=List[TopScorerRow])
def get_top_scorers(season_id: int, db: Session = Depends(get_db)):
    players = (
        db.query(Player)
        .join(Team, Player.team_id == Team.id)
        .options(joinedload(Player.team))
        .filter(Team.season_id == season_id)
        .all()
    )
    events = (
        db.query(MatchEvent)
        .join(Match, MatchEvent.match_id == Match.id)
        .filter(Match.season_id == season_id, MatchEvent.player_id.isnot(None))
        .all()
    )
    stats: Dict[int, Dict[str, int]] = {}
    for ev in events:
        if ev.player_id not in stats:
            stats[ev.player_id] = {"goals": 0, "yellow_cards": 0, "red_cards": 0}
        if ev.event_type == "GOAL":
            stats[ev.player_id]["goals"] += 1
        elif ev.event_type == "YELLOW_CARD":
            stats[ev.player_id]["yellow_cards"] += 1
        elif ev.event_type == "RED_CARD":
            stats[ev.player_id]["red_cards"] += 1

    rows: List[TopScorerRow] = []
    for p in players:
        st = stats.get(p.id)
        if not st:
            continue
        if st["goals"] == 0 and st["yellow_cards"] == 0 and st["red_cards"] == 0:
            continue
        rows.append(
            TopScorerRow(
                player_id=p.id,
                player_name=p.name,
                jersey_number=p.jersey_number,
                position=p.position,
                team_id=p.team.id,
                team_name=p.team.name,
                short_name=p.team.short_name,
                primary_color=p.team.primary_color,
                goals=st["goals"],
                yellow_cards=st["yellow_cards"],
                red_cards=st["red_cards"],
            )
        )
    rows.sort(key=lambda r: (-r.goals, r.yellow_cards + r.red_cards, r.player_name.lower()))
    return rows


@router.get("/seasons/{season_id}/sponsors", response_model=List[SponsorOut])
def list_season_sponsors(season_id: int, db: Session = Depends(get_db)):
    return (
        db.query(Sponsor)
        .filter(
            Sponsor.is_active.is_(True),
            or_(Sponsor.season_id == season_id, Sponsor.season_id.is_(None)),
        )
        .order_by(Sponsor.display_order.asc(), Sponsor.id.asc())
        .all()
    )
