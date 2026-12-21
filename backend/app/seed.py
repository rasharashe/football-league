from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from .auth import hash_password
from .config import DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME
from .helpers import recalculate_match_score
from .models import AdminUser, Match, MatchEvent, Player, Season, Sponsor, Team, TeamPlayer


def seed_initial_data(db: Session) -> None:
    """Provision only the environment-configured admin user. No dummy tournament data."""
    admin = db.query(AdminUser).filter(AdminUser.username == DEFAULT_ADMIN_USERNAME).first()
    if not admin:
        admin = AdminUser(
            username=DEFAULT_ADMIN_USERNAME,
            password_hash=hash_password(DEFAULT_ADMIN_PASSWORD),
            role="ADMIN",
            is_active=True,
        )
        db.add(admin)
    else:
        # Keep password synced with environment config on startup
        admin.password_hash = hash_password(DEFAULT_ADMIN_PASSWORD)
        admin.role = "ADMIN"
        admin.is_active = True
    db.commit()


def seed_demo_data(db: Session) -> None:
    """Test-only helper to populate Season 5 fixtures/teams/players for automated tests."""
    seed_initial_data(db)

    if db.query(Season).count() > 0:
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
        # Group A
        {
            "name": "Focus Strikers FC",
            "short_name": "FSF",
            "group_name": "Group A",
            "manager_name": "Rashid K",
            "manager_phone": "+91 98765 11001",
            "primary_color": "#097379",
            "players": [
                ("Arjun Menon", "Puthiyaveetil", "+91 98765 20001", 1, "GK"),
                ("Faisal Ali", "Kallayi House", "+91 98765 20002", 4, "DEF"),
                ("Nikhil Raj", "Thazhe Veedu", "+91 98765 20003", 6, "MID"),
                ("Salman P", "Puthan Purayil", "+91 98765 20004", 7, "FWD"),
                ("Jishnu V", "Valiyaveedu", "+91 98765 20005", 9, "FWD"),
                ("Anas KT", "Karimbil House", "+91 98765 20006", 10, "MID"),
            ],
        },
        {
            "name": "Malabar United",
            "short_name": "MAL",
            "group_name": "Group A",
            "manager_name": "Shameer M",
            "manager_phone": "+91 98765 11002",
            "primary_color": "#3b82f6",
            "players": [
                ("Riyas T", "Thoppil House", "+91 98765 20007", 1, "GK"),
                ("Afsal C", "Cherakkal", "+91 98765 20008", 3, "DEF"),
                ("Vishnu S", "Sree Nilayam", "+91 98765 20009", 8, "MID"),
                ("Adil Rahman", "Manzil House", "+91 98765 20010", 11, "FWD"),
                ("Suhail K", "Kunnath House", "+91 98765 20011", 10, "FWD"),
                ("Deepak N", "Nambiar Veedu", "+91 98765 20012", 5, "DEF"),
            ],
        },
        {
            "name": "Kaithakkund Warriors",
            "short_name": "KWR",
            "group_name": "Group A",
            "manager_name": "Naufal P",
            "manager_phone": "+91 98765 11005",
            "primary_color": "#8b5cf6",
            "players": [
                ("Sanoop K", "Kalarikkal", "+91 98765 20013", 1, "GK"),
                ("Irshad M", "Mootha Purayil", "+91 98765 20014", 2, "DEF"),
                ("Ashik V", "Vellora House", "+91 98765 20015", 8, "MID"),
                ("Shibin T", "Thekkeveedu", "+91 98765 20016", 9, "FWD"),
                ("Ramees P", "Puthukkudi", "+91 98765 20017", 11, "FWD"),
            ],
        },
        # Group B
        {
            "name": "Green Valley Rovers",
            "short_name": "GVR",
            "group_name": "Group B",
            "manager_name": "Haris Babu",
            "manager_phone": "+91 98765 11003",
            "primary_color": "#22c55e",
            "players": [
                ("Midhun P", "Poyil House", "+91 98765 20018", 1, "GK"),
                ("Shafeeq A", "Alakkal", "+91 98765 20019", 2, "DEF"),
                ("Roshan M", "Meethal House", "+91 98765 20020", 7, "MID"),
                ("Niyas K", "Koroth House", "+91 98765 20021", 9, "FWD"),
                ("Akhil Das", "Devaki Nilayam", "+91 98765 20022", 14, "FWD"),
                ("Farhan V", "Vayalil", "+91 98765 20023", 6, "MID"),
            ],
        },
        {
            "name": "Coastal Eagles",
            "short_name": "CEG",
            "group_name": "Group B",
            "manager_name": "Sajith Kumar",
            "manager_phone": "+91 98765 11004",
            "primary_color": "#f59e0b",
            "players": [
                ("Junaid M", "Makkada House", "+91 98765 20024", 1, "GK"),
                ("Pranav K", "Kizhakkeveedu", "+91 98765 20025", 4, "DEF"),
                ("Sabir Ali", "Safa Manzil", "+91 98765 20026", 8, "MID"),
                ("Ameen P", "Pallikkara", "+91 98765 20027", 10, "FWD"),
                ("Rahul C", "Choolakkal", "+91 98765 20028", 17, "FWD"),
                ("Bilal S", "Sulaiman House", "+91 98765 20029", 5, "DEF"),
            ],
        },
        {
            "name": "Town Blazers FC",
            "short_name": "TBF",
            "group_name": "Group B",
            "manager_name": "Jaseem V",
            "manager_phone": "+91 98765 11006",
            "primary_color": "#ec4899",
            "players": [
                ("Hisham A", "Azad Manzil", "+91 98765 20030", 1, "GK"),
                ("Sreeraj M", "Mankavu", "+91 98765 20031", 5, "DEF"),
                ("Muhsin K", "Kottappuram", "+91 98765 20032", 7, "MID"),
                ("Ziyad N", "Noor Mahal", "+91 98765 20033", 9, "FWD"),
                ("Vineeth R", "Raghava Vilas", "+91 98765 20034", 12, "FWD"),
            ],
        },
    ]

    created_teams = []
    for spec in teams_spec:
        team = Team(
            season_id=season5.id,
            name=spec["name"],
            short_name=spec["short_name"],
            group_name=spec["group_name"],
            manager_name=spec["manager_name"],
            manager_phone=spec["manager_phone"],
            primary_color=spec["primary_color"],
        )
        db.add(team)
        db.flush()
        players = []
        for pname, house, phone, jersey, pos in spec["players"]:
            pl = Player(name=pname, house_name=house, phone=phone, default_position=pos)
            db.add(pl)
            db.flush()
            db.add(
                TeamPlayer(
                    season_id=season5.id,
                    team_id=team.id,
                    player_id=pl.id,
                    jersey_number=jersey,
                    position=pos,
                )
            )
            players.append(pl)
        db.flush()
        created_teams.append((team, players))

    now = datetime.now(timezone.utc)

    m1 = Match(
        season_id=season5.id,
        home_team_id=created_teams[0][0].id,
        away_team_id=created_teams[1][0].id,
        matchday=1,
        stage="GROUP",
        venue="Focus Club Turf",
        kickoff_at=now - timedelta(hours=2),
        status="FULL_TIME",
    )
    db.add(m1)
    db.flush()
    db.add_all(
        [
            MatchEvent(match_id=m1.id, team_id=created_teams[0][0].id, player_id=created_teams[0][1][4].id, event_type="GOAL", half="FIRST_HALF", minute=12),
            MatchEvent(match_id=m1.id, team_id=created_teams[1][0].id, player_id=created_teams[1][1][3].id, event_type="GOAL", half="FIRST_HALF", minute=22),
            MatchEvent(match_id=m1.id, team_id=created_teams[0][0].id, player_id=created_teams[0][1][3].id, event_type="GOAL", half="FIRST_HALF", minute=29),
            MatchEvent(match_id=m1.id, team_id=created_teams[1][0].id, player_id=created_teams[1][1][1].id, event_type="YELLOW_CARD", half="SECOND_HALF", minute=41),
            MatchEvent(match_id=m1.id, team_id=created_teams[1][0].id, player_id=created_teams[1][1][4].id, event_type="GOAL", half="SECOND_HALF", minute=53),
            MatchEvent(match_id=m1.id, team_id=created_teams[0][0].id, player_id=created_teams[0][1][5].id, event_type="GOAL", half="SECOND_HALF", minute=64),
        ]
    )
    db.flush()
    recalculate_match_score(db, m1)

    m2 = Match(
        season_id=season5.id,
        home_team_id=created_teams[3][0].id,
        away_team_id=created_teams[4][0].id,
        matchday=1,
        stage="GROUP",
        venue="Focus Club Turf",
        kickoff_at=now - timedelta(minutes=55),
        status="SECOND_HALF",
        half_started_at=now - timedelta(minutes=12),
    )
    db.add(m2)
    db.flush()
    db.add_all(
        [
            MatchEvent(match_id=m2.id, team_id=created_teams[3][0].id, player_id=created_teams[3][1][3].id, event_type="GOAL", half="FIRST_HALF", minute=14),
            MatchEvent(match_id=m2.id, team_id=created_teams[3][0].id, player_id=created_teams[3][1][1].id, event_type="YELLOW_CARD", half="FIRST_HALF", minute=29),
            MatchEvent(match_id=m2.id, team_id=created_teams[4][0].id, player_id=created_teams[4][1][3].id, event_type="GOAL", half="SECOND_HALF", minute=48),
        ]
    )
    db.flush()
    recalculate_match_score(db, m2)

    m3 = Match(
        season_id=season5.id,
        home_team_id=created_teams[0][0].id,
        away_team_id=created_teams[2][0].id,
        matchday=2,
        stage="GROUP",
        venue="Focus Club Turf",
        kickoff_at=now + timedelta(hours=1),
        status="SCHEDULED",
    )
    m4 = Match(
        season_id=season5.id,
        home_team_id=created_teams[4][0].id,
        away_team_id=created_teams[5][0].id,
        matchday=2,
        stage="GROUP",
        venue="Focus Club Turf",
        kickoff_at=now + timedelta(hours=2),
        status="SCHEDULED",
    )
    db.add_all([m3, m4])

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
