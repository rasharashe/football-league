from typing import Dict, List
from sqlalchemy.orm import Session, joinedload

from .models import Match, MatchEvent, Player, Team
from .schemas import MatchEventOut, MatchOut, PlayerOut, TeamAdminOut, TeamPublicOut, TeamSummaryOut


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


def serialize_match(match: Match) -> MatchOut:
    event_list: List[MatchEventOut] = []
    for ev in sorted(match.events, key=lambda e: (e.minute or 0, e.id)):
        event_list.append(
            MatchEventOut(
                id=ev.id,
                match_id=ev.match_id,
                team_id=ev.team_id,
                team_short_name=ev.team.short_name if ev.team else None,
                player_id=ev.player_id,
                player_name=ev.player.name if ev.player else None,
                player_jersey=ev.player.jersey_number if ev.player else None,
                event_type=ev.event_type,
                half=ev.half,
                minute=ev.minute,
                created_at=ev.created_at,
            )
        )
    return MatchOut(
        id=match.id,
        season_id=match.season_id,
        home_team=TeamSummaryOut.model_validate(match.home_team),
        away_team=TeamSummaryOut.model_validate(match.away_team),
        matchday=match.matchday,
        stage=match.stage or "GROUP",
        venue=match.venue,
        kickoff_at=match.kickoff_at,
        status=match.status,
        home_score=match.home_score,
        away_score=match.away_score,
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
    players_out: List[PlayerOut] = []
    for p in sorted(team.players, key=lambda pl: (pl.jersey_number is None, pl.jersey_number or 999, pl.name)):
        ps = stats.get(p.id, {"goals": 0, "yellow_cards": 0, "red_cards": 0})
        players_out.append(
            PlayerOut(
                id=p.id,
                team_id=p.team_id,
                name=p.name,
                jersey_number=p.jersey_number,
                position=p.position,
                goals=ps["goals"],
                yellow_cards=ps["yellow_cards"],
                red_cards=ps["red_cards"],
            )
        )
    if include_private:
        return TeamAdminOut(
            id=team.id,
            season_id=team.season_id,
            name=team.name,
            short_name=team.short_name,
            manager_name=team.manager_name,
            manager_phone=team.manager_phone,
            logo_url=team.logo_url,
            primary_color=team.primary_color,
            group_name=team.group_name or "Group A",
            players=players_out,
        )
    return TeamPublicOut(
        id=team.id,
        season_id=team.season_id,
        name=team.name,
        short_name=team.short_name,
        manager_name=team.manager_name,
        logo_url=team.logo_url,
        primary_color=team.primary_color,
        group_name=team.group_name or "Group A",
        players=players_out,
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
