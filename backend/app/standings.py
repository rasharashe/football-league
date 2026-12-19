from typing import Dict, List, Optional
from sqlalchemy.orm import Session, joinedload

from .helpers import format_title_case
from .models import Match, TableAdjustment, Team
from .schemas import GroupStandingsOut, StandingsRow

ACTIVE_OR_FINISHED_STATUSES = {"FIRST_HALF", "HALF_TIME", "SECOND_HALF", "FULL_TIME"}
LIVE_STATUSES = {"FIRST_HALF", "HALF_TIME", "SECOND_HALF"}


def compute_standings(
    db: Session,
    season_id: int,
    group_name: Optional[str] = None,
) -> List[StandingsRow]:
    team_query = db.query(Team).filter(Team.season_id == season_id)
    if group_name is not None:
        team_query = team_query.filter(Team.group_name == group_name)
    teams: List[Team] = team_query.order_by(Team.name.asc()).all()
    if not teams:
        return []

    stats: Dict[int, dict] = {
        t.id: {
            "team_id": t.id,
            "team_name": format_title_case(t.name),
            "short_name": t.short_name,
            "group_name": t.group_name or "Group A",
            "logo_url": t.logo_url,
            "primary_color": t.primary_color,
            "played": 0,
            "won": 0,
            "drawn": 0,
            "lost": 0,
            "goals_for": 0,
            "goals_against": 0,
            "goal_difference": 0,
            "yellow_cards": 0,
            "red_cards": 0,
            "card_points": 0,
            "total_cards": 0,
            "points_adjustment": 0,
            "points": 0,
            "is_playing_live": False,
        }
        for t in teams
    }

    # Only GROUP stage matches count toward Group Point Tables
    matches: List[Match] = (
        db.query(Match)
        .options(joinedload(Match.events))
        .filter(
            Match.season_id == season_id,
            Match.stage == "GROUP",
            Match.status.in_(ACTIVE_OR_FINISHED_STATUSES),
        )
        .all()
    )

    for m in matches:
        home_in = m.home_team_id in stats
        away_in = m.away_team_id in stats
        if not (home_in or away_in):
            continue

        if home_in and away_in:
            home = stats[m.home_team_id]
            away = stats[m.away_team_id]

            if m.status in LIVE_STATUSES:
                home["is_playing_live"] = True
                away["is_playing_live"] = True

            home["played"] += 1
            away["played"] += 1
            home["goals_for"] += m.home_score
            home["goals_against"] += m.away_score
            away["goals_for"] += m.away_score
            away["goals_against"] += m.home_score

            if m.home_score > m.away_score:
                home["won"] += 1
                home["points"] += 3
                away["lost"] += 1
            elif m.away_score > m.home_score:
                away["won"] += 1
                away["points"] += 3
                home["lost"] += 1
            else:
                home["drawn"] += 1
                away["drawn"] += 1
                home["points"] += 1
                away["points"] += 1

        for ev in m.events:
            if ev.team_id not in stats:
                continue
            if ev.event_type == "YELLOW_CARD":
                stats[ev.team_id]["yellow_cards"] += 1
            elif ev.event_type == "RED_CARD":
                stats[ev.team_id]["red_cards"] += 1

    adjustments: List[TableAdjustment] = (
        db.query(TableAdjustment)
        .filter(TableAdjustment.season_id == season_id)
        .all()
    )
    for adj in adjustments:
        if adj.team_id in stats:
            stats[adj.team_id]["points_adjustment"] += adj.points_delta
            stats[adj.team_id]["points"] += adj.points_delta

    for row in stats.values():
        row["goal_difference"] = row["goals_for"] - row["goals_against"]
        row["total_cards"] = row["yellow_cards"] + row["red_cards"]
        row["card_points"] = -(row["yellow_cards"] * 1 + row["red_cards"] * 3)

    ordered = sorted(
        stats.values(),
        key=lambda r: (
            -r["points"],
            -r["goal_difference"],
            -r["goals_for"],
            -r["card_points"],
            r["total_cards"],
            r["red_cards"],
            r["team_name"].lower(),
        ),
    )

    rows: List[StandingsRow] = []
    for idx, item in enumerate(ordered):
        note = None
        peers = [p for p in ordered if p["points"] == item["points"] and p["team_id"] != item["team_id"]]
        if peers:
            if any(p["goal_difference"] != item["goal_difference"] for p in peers):
                gd_sign = "+" if item["goal_difference"] > 0 else ""
                note = f"GD ({gd_sign}{item['goal_difference']})"
            elif any(p["goals_for"] != item["goals_for"] for p in peers):
                note = f"GF ({item['goals_for']})"
            elif any(p["card_points"] != item["card_points"] for p in peers):
                note = f"Card Pts ({item['card_points']})"
            elif any(p["total_cards"] != item["total_cards"] for p in peers):
                note = f"Cards ({item['total_cards']})"

        rows.append(
            StandingsRow(
                position=idx + 1,
                qualifies_semifinal=(idx < 2),
                tie_breaker_note=note,
                **item,
            )
        )

    return rows


def compute_grouped_standings(db: Session, season_id: int) -> List[GroupStandingsOut]:
    teams = (
        db.query(Team.group_name)
        .filter(Team.season_id == season_id)
        .distinct()
        .all()
    )
    group_names = sorted({(row[0] or "Group A") for row in teams})
    return [
        GroupStandingsOut(
            group_name=gname,
            rows=compute_standings(db, season_id, group_name=gname),
        )
        for gname in group_names
    ]
