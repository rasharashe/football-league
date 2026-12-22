from typing import Dict, Iterable, List, Optional, Set, Tuple
from sqlalchemy.orm import Session, joinedload

from .config import UPLOAD_DIR
from .models import Match, MatchEvent, Player, Season, Sponsor, Team, TeamPlayer, UploadedFile
from .schemas import (
    GlobalPlayerOut,
    MatchEventOut,
    MatchOut,
    PlayerAdminOut,
    PlayerAssignmentSummary,
    PlayerOut,
    TeamAdminOut,
    TeamPublicOut,
    TeamSummaryOut,
)


def format_title_case(value: Optional[str]) -> str:
    if not value:
        return ""
    words = str(value).strip().split()
    if not words:
        return ""
    all_upper = len(words) > 1 and all(w.isupper() for w in words)
    out: List[str] = []
    for w in words:
        if not all_upper and len(w) <= 3 and w.isupper():
            out.append(w)
        else:
            out.append(w[:1].upper() + w[1:].lower())
    return " ".join(out)


def get_knockout_winner_id(match: Match) -> Optional[int]:
    """Return winning team ID for a knockout match (or None if tied / not resolved)."""
    if match.home_score > match.away_score:
        return match.home_team_id
    if match.away_score > match.home_score:
        return match.away_team_id
    home_pen = int(getattr(match, "home_penalties", 0) or 0)
    away_pen = int(getattr(match, "away_penalties", 0) or 0)
    if home_pen > away_pen:
        return match.home_team_id
    if away_pen > home_pen:
        return match.away_team_id
    toss_id = getattr(match, "toss_winner_team_id", None)
    if toss_id in (match.home_team_id, match.away_team_id):
        return toss_id
    return None


def get_knockout_loser_id(match: Match) -> Optional[int]:
    """Return losing team ID for a knockout match (or None if tied / not resolved)."""
    winner_id = get_knockout_winner_id(match)
    if winner_id is None:
        return None
    if winner_id == match.home_team_id:
        return match.away_team_id
    if winner_id == match.away_team_id:
        return match.home_team_id
    return None


def compute_match_numbers(db: Session, season_id: int) -> Dict[int, int]:
    """Return mapping of match_id -> sequential tournament Match # (1, 2, 3, ...)."""
    rows = (
        db.query(Match.id)
        .filter(Match.season_id == season_id)
        .order_by(Match.kickoff_at.asc(), Match.id.asc())
        .all()
    )
    return {row[0]: idx for idx, row in enumerate(rows, start=1)}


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
            if ev.team_id == match.home_team_id:
                away_score += 1
            elif ev.team_id == match.away_team_id:
                home_score += 1
    match.home_score = home_score
    match.away_score = away_score
    # Clear stale penalty shootout / toss result if regular score is no longer tied
    if home_score != away_score:
        match.home_penalties = 0
        match.away_penalties = 0
        match.toss_winner_team_id = None


def extract_upload_filename(url: Optional[str]) -> Optional[str]:
    if not url:
        return None
    cleaned = url.strip()
    if "/uploads/" not in cleaned:
        return None
    filename = cleaned.split("/uploads/")[-1].split("?", 1)[0].split("#", 1)[0].strip()
    return filename or None


def cleanup_unused_uploads(
    db: Session,
    keep_filename: Optional[str] = None,
    candidate_filenames: Optional[Iterable[str]] = None,
) -> int:
    """Deletes uploaded files from DB & disk that are no longer referenced by any team, season, or sponsor.

    Always flushes pending ORM changes first (SessionLocal uses autoflush=False) so newly assigned
    logo_url values are preserved and deleted entities' URLs are released.
    When candidate_filenames is provided, only those filenames are checked for removal so in-progress
    uploads from other forms are never deleted prematurely.
    """
    db.flush()

    candidates: Optional[Set[str]] = None
    if candidate_filenames is not None:
        candidates = {fn for fn in candidate_filenames if fn}
        if not candidates:
            return 0

    active_urls: Set[str] = set()
    for (url,) in db.query(Team.logo_url).filter(Team.logo_url.isnot(None)).all():
        if url:
            active_urls.add(url.strip())
    for (url,) in db.query(Season.logo_url).filter(Season.logo_url.isnot(None)).all():
        if url:
            active_urls.add(url.strip())
    for (url,) in db.query(Sponsor.logo_url).filter(Sponsor.logo_url.isnot(None)).all():
        if url:
            active_urls.add(url.strip())

    active_filenames: Set[str] = set()
    for u in active_urls:
        fn = extract_upload_filename(u)
        if fn:
            active_filenames.add(fn)
    if keep_filename:
        active_filenames.add(keep_filename)

    query = db.query(UploadedFile)
    if candidates is not None:
        removable = candidates - active_filenames
        if not removable:
            return 0
        query = query.filter(UploadedFile.filename.in_(removable))
    elif active_filenames:
        query = query.filter(~UploadedFile.filename.in_(active_filenames))

    unused_files = query.all()
    deleted_count = 0
    for f in unused_files:
        db.delete(f)
        deleted_count += 1
        # Also remove from disk cache if present
        try:
            local_p = UPLOAD_DIR / f.filename
            if local_p.is_file():
                local_p.unlink()
        except Exception:
            pass

    return deleted_count


def serialize_match(
    match: Match,
    db: Optional[Session] = None,
    match_number: Optional[int] = None,
) -> MatchOut:
    jersey_map: Dict[Tuple[int, int], Optional[int]] = {}
    resolved_number = match_number
    if db is not None:
        roster_rows = (
            db.query(TeamPlayer.team_id, TeamPlayer.player_id, TeamPlayer.jersey_number)
            .filter(TeamPlayer.season_id == match.season_id)
            .all()
        )
        jersey_map = {(t_id, p_id): j for t_id, p_id, j in roster_rows}
        if resolved_number is None:
            resolved_number = compute_match_numbers(db, match.season_id).get(match.id)

    home_pen = int(getattr(match, "home_penalties", 0) or 0)
    away_pen = int(getattr(match, "away_penalties", 0) or 0)
    toss_winner_team_id = getattr(match, "toss_winner_team_id", None)
    stage = match.stage or "GROUP"
    winner_team_id = None
    if match.status == "FULL_TIME" and stage in {"SEMI_FINAL", "THIRD_PLACE", "FINAL"}:
        winner_team_id = get_knockout_winner_id(match)

    event_list: List[MatchEventOut] = []
    for ev in sorted(match.events, key=lambda e: (e.minute or 0, e.id)):
        jersey = jersey_map.get((ev.team_id, ev.player_id)) if ev.player_id else None
        event_list.append(
            MatchEventOut(
                id=ev.id,
                match_id=ev.match_id,
                team_id=ev.team_id,
                team_short_name=ev.team.short_name if ev.team else None,
                player_id=ev.player_id,
                player_name=format_title_case(ev.player.name) if ev.player else None,
                player_jersey=jersey,
                event_type=ev.event_type,
                half=ev.half,
                minute=ev.minute,
                created_at=ev.created_at,
            )
        )
    return MatchOut(
        id=match.id,
        season_id=match.season_id,
        match_number=resolved_number,
        home_team=TeamSummaryOut.model_validate(
            {
                "id": match.home_team.id,
                "season_id": match.home_team.season_id,
                "name": format_title_case(match.home_team.name),
                "short_name": match.home_team.short_name,
                "manager_name": format_title_case(match.home_team.manager_name),
                "logo_url": match.home_team.logo_url,
                "primary_color": match.home_team.primary_color,
                "group_name": match.home_team.group_name or "Group A",
            }
        ),
        away_team=TeamSummaryOut.model_validate(
            {
                "id": match.away_team.id,
                "season_id": match.away_team.season_id,
                "name": format_title_case(match.away_team.name),
                "short_name": match.away_team.short_name,
                "manager_name": format_title_case(match.away_team.manager_name),
                "logo_url": match.away_team.logo_url,
                "primary_color": match.away_team.primary_color,
                "group_name": match.away_team.group_name or "Group A",
            }
        ),
        matchday=match.matchday,
        stage=stage,
        venue=match.venue,
        kickoff_at=match.kickoff_at,
        time_tba=bool(getattr(match, "time_tba", False)),
        status=match.status,
        home_score=match.home_score,
        away_score=match.away_score,
        home_penalties=home_pen,
        away_penalties=away_pen,
        toss_winner_team_id=toss_winner_team_id,
        winner_team_id=winner_team_id,
        half_started_at=match.half_started_at,
        notes=match.notes,
        events=event_list,
    )


def _player_stats_map(db: Session, season_id: int) -> Dict[int, Dict[str, int]]:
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
    return stats


def serialize_team(db: Session, team: Team, include_private: bool = False):
    stats = _player_stats_map(db, team.season_id)
    entries = sorted(
        team.roster_entries,
        key=lambda rp: (
            rp.jersey_number is None,
            rp.jersey_number or 999,
            rp.player.name if rp.player else "",
        ),
    )

    if include_private:
        admin_players: List[PlayerAdminOut] = []
        for rp in entries:
            if not rp.player:
                continue
            ps = stats.get(rp.player.id, {"goals": 0, "yellow_cards": 0, "red_cards": 0})
            admin_players.append(
                PlayerAdminOut(
                    id=rp.player.id,
                    team_id=team.id,
                    season_id=team.season_id,
                    name=format_title_case(rp.player.name),
                    house_name=format_title_case(rp.player.house_name or ""),
                    phone=rp.player.phone,
                    jersey_number=rp.jersey_number,
                    position=rp.position,
                    goals=ps["goals"],
                    yellow_cards=ps["yellow_cards"],
                    red_cards=ps["red_cards"],
                )
            )
        return TeamAdminOut(
            id=team.id,
            season_id=team.season_id,
            name=format_title_case(team.name),
            short_name=team.short_name,
            manager_name=format_title_case(team.manager_name),
            manager_phone=team.manager_phone,
            logo_url=team.logo_url,
            primary_color=team.primary_color,
            group_name=team.group_name or "Group A",
            players=admin_players,
        )

    pub_players: List[PlayerOut] = []
    for rp in entries:
        if not rp.player:
            continue
        ps = stats.get(rp.player.id, {"goals": 0, "yellow_cards": 0, "red_cards": 0})
        pub_players.append(
            PlayerOut(
                id=rp.player.id,
                team_id=team.id,
                season_id=team.season_id,
                name=format_title_case(rp.player.name),
                house_name=format_title_case(rp.player.house_name or ""),
                jersey_number=rp.jersey_number,
                position=rp.position,
                goals=ps["goals"],
                yellow_cards=ps["yellow_cards"],
                red_cards=ps["red_cards"],
            )
        )
    return TeamPublicOut(
        id=team.id,
        season_id=team.season_id,
        name=format_title_case(team.name),
        short_name=team.short_name,
        manager_name=format_title_case(team.manager_name),
        logo_url=team.logo_url,
        primary_color=team.primary_color,
        group_name=team.group_name or "Group A",
        players=pub_players,
    )


def serialize_global_player(db: Session, player: Player) -> GlobalPlayerOut:
    # Build per-season stats and team assignment history
    assignments: List[PlayerAssignmentSummary] = []
    sorted_entries = sorted(
        player.season_assignments,
        key=lambda rp: rp.season_id,
        reverse=True,
    )
    for rp in sorted_entries:
        stats = _player_stats_map(db, rp.season_id).get(
            player.id, {"goals": 0, "yellow_cards": 0, "red_cards": 0}
        )
        assignments.append(
            PlayerAssignmentSummary(
                season_id=rp.season_id,
                season_name=rp.season.name if rp.season else f"Season {rp.season_id}",
                team_id=rp.team_id,
                team_name=format_title_case(rp.team.name) if rp.team else "",
                short_name=rp.team.short_name if rp.team else "",
                jersey_number=rp.jersey_number,
                position=rp.position,
                goals=stats["goals"],
                yellow_cards=stats["yellow_cards"],
                red_cards=stats["red_cards"],
            )
        )

    return GlobalPlayerOut(
        id=player.id,
        name=format_title_case(player.name),
        house_name=format_title_case(player.house_name or ""),
        phone=player.phone,
        default_position=player.default_position or "MID",
        created_at=player.created_at,
        assignments=assignments,
    )


def get_match_with_relations(db: Session, match_id: int) -> Match:
    return (
        db.query(Match)
        .options(
            joinedload(Match.home_team),
            joinedload(Match.away_team),
            joinedload(Match.events).joinedload(MatchEvent.player),
            joinedload(Match.events).joinedload(MatchEvent.team),
        )
        .filter(Match.id == match_id)
        .first()
    )
