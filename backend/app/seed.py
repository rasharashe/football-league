from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from .auth import hash_password
from .config import DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME
from .helpers import recalculate_match_score
from .models import AdminUser, Match, MatchEvent, Player, Season, Sponsor, Team


def seed_initial_data(db: Session) -> None:
    # Ensure default admin user exists
    admin = db.query(AdminUser).filter(AdminUser.username == DEFAULT_ADMIN_USERNAME).first()
    if not admin:
        admin = AdminUser(
            username=DEFAULT_ADMIN_USERNAME,
            password_hash=hash_password(DEFAULT_ADMIN_PASSWORD),
            role="ADMIN",
        )
        db.add(admin)
        db.flush()

    # Only seed league data if no seasons exist yet
    if db.query(Season).count() > 0:
        db.commit()
        return

    season5 = Season(
        name="Season 5",
        league_name="Focus Football League",
        club_name="Focus Kaithakkund",
        logo_url=None,
        is_active=True,
    )
    db.add(season5)
    db.flush()

    teams_spec = [
        {
            "name": "Focus Strikers FC",
            "short_name": "FSF",
            "manager_name": "Rashid K",
            "manager_phone": "+91 98765 11001",
            "primary_color": "#10b981",
            "players": [
                ("Arjun Menon", 1, "GK"),
                ("Faisal Ali", 4, "DEF"),
                ("Nikhil Raj", 6, "MID"),
                ("Salman P", 7, "FWD"),
                ("Jishnu V", 9, "FWD"),
                ("Anas KT", 10, "MID"),
            ],
        },
        {
            "name": "Malabar United",
            "short_name": "MAL",
            "manager_name": "Shameer M",
            "manager_phone": "+91 98765 11002",
            "primary_color": "#3b82f6",
            "players": [
                ("Riyas T", 1, "GK"),
                ("Afsal C", 3, "DEF"),
                ("Vishnu S", 8, "MID"),
                ("Adil Rahman", 11, "FWD"),
                ("Suhail K", 10, "FWD"),
                ("Deepak N", 5, "DEF"),
            ],
        },
        {
            "name": "Green Valley Rovers",
            "short_name": "GVR",
            "manager_name": "Haris Babu",
            "manager_phone": "+91 98765 11003",
            "primary_color": "#22c55e",
            "players": [
                ("Midhun P", 1, "GK"),
                ("Shafeeq A", 2, "DEF"),
                ("Roshan M", 7, "MID"),
                ("Niyas K", 9, "FWD"),
                ("Akhil Das", 14, "FWD"),
                ("Farhan V", 6, "MID"),
            ],
        },
        {
            "name": "Coastal Eagles",
            "short_name": "CEG",
            "manager_name": "Sajith Kumar",
            "manager_phone": "+91 98765 11004",
            "primary_color": "#f59e0b",
            "players": [
                ("Junaid M", 1, "GK"),
                ("Pranav K", 4, "DEF"),
                ("Sabir Ali", 8, "MID"),
                ("Ameen P", 10, "FWD"),
                ("Rahul C", 17, "FWD"),
                ("Bilal S", 5, "DEF"),
            ],
        },
    ]

    created_teams = []
    for spec in teams_spec:
        team = Team(
            season_id=season5.id,
            name=spec["name"],
            short_name=spec["short_name"],
            manager_name=spec["manager_name"],
            manager_phone=spec["manager_phone"],
            primary_color=spec["primary_color"],
        )
        db.add(team)
        db.flush()
        players = []
        for pname, jersey, pos in spec["players"]:
            pl = Player(team_id=team.id, name=pname, jersey_number=jersey, position=pos)
            db.add(pl)
            players.append(pl)
        db.flush()
        created_teams.append((team, players))

    now = datetime.now(timezone.utc)

    # Match 1: Completed earlier today (Focus Strikers 2 - 1 Malabar United)
    m1 = Match(
        season_id=season5.id,
        home_team_id=created_teams[0][0].id,
        away_team_id=created_teams[1][0].id,
        matchday=1,
        venue="Focus Club Turf",
        kickoff_at=now - timedelta(hours=3),
        status="FULL_TIME",
    )
    db.add(m1)
    db.flush()
    db.add_all(
        [
            MatchEvent(match_id=m1.id, team_id=created_teams[0][0].id, player_id=created_teams[0][1][4].id, event_type="GOAL", half="FIRST_HALF", minute=18),
            MatchEvent(match_id=m1.id, team_id=created_teams[1][0].id, player_id=created_teams[1][1][3].id, event_type="GOAL", half="FIRST_HALF", minute=34),
            MatchEvent(match_id=m1.id, team_id=created_teams[1][0].id, player_id=created_teams[1][1][1].id, event_type="YELLOW_CARD", half="SECOND_HALF", minute=52),
            MatchEvent(match_id=m1.id, team_id=created_teams[0][0].id, player_id=created_teams[0][1][3].id, event_type="GOAL", half="SECOND_HALF", minute=67),
        ]
    )
    db.flush()
    recalculate_match_score(db, m1)

    # Match 2: LIVE right now in 2nd Half (Green Valley Rovers 1 - 1 Coastal Eagles)
    m2 = Match(
        season_id=season5.id,
        home_team_id=created_teams[2][0].id,
        away_team_id=created_teams[3][0].id,
        matchday=1,
        venue="Focus Club Turf",
        kickoff_at=now - timedelta(minutes=55),
        status="SECOND_HALF",
        half_started_at=now - timedelta(minutes=12),
    )
    db.add(m2)
    db.flush()
    db.add_all(
        [
            MatchEvent(match_id=m2.id, team_id=created_teams[2][0].id, player_id=created_teams[2][1][3].id, event_type="GOAL", half="FIRST_HALF", minute=14),
            MatchEvent(match_id=m2.id, team_id=created_teams[2][0].id, player_id=created_teams[2][1][1].id, event_type="YELLOW_CARD", half="FIRST_HALF", minute=29),
            MatchEvent(match_id=m2.id, team_id=created_teams[3][0].id, player_id=created_teams[3][1][3].id, event_type="GOAL", half="SECOND_HALF", minute=48),
        ]
    )
    db.flush()
    recalculate_match_score(db, m2)

    # Match 3: Upcoming later today
    m3 = Match(
        season_id=season5.id,
        home_team_id=created_teams[0][0].id,
        away_team_id=created_teams[2][0].id,
        matchday=2,
        venue="Focus Club Turf",
        kickoff_at=now + timedelta(hours=2),
        status="SCHEDULED",
    )
    db.add(m3)

    # Sample Sponsors (editable/deletable from Admin)
    db.add_all(
        [
            Sponsor(
                season_id=season5.id,
                name="Focus Sports Hub",
                tagline="Official Title Partner",
                logo_url=None,
                display_order=1,
                is_active=True,
            ),
            Sponsor(
                season_id=season5.id,
                name="Malabar Fresh Bakers",
                tagline="Matchday Refreshments",
                logo_url=None,
                display_order=2,
                is_active=True,
            ),
            Sponsor(
                season_id=season5.id,
                name="Greenline Builders",
                tagline="Tournament Kit Partner",
                logo_url=None,
                display_order=3,
                is_active=True,
            ),
        ]
    )

    db.commit()
