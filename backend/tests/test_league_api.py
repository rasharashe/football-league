from datetime import datetime, timezone
import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Point database to a temp file before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_initial_data  # noqa: E402

engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False}, future=True)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def get_admin_headers(client: TestClient):
    res = client.post("/api/v1/auth/login", json={"username": "admin", "password": "focus2026"})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_seeded_season_five_and_public_privacy(client: TestClient):
    res = client.get("/api/v1/seasons/active")
    assert res.status_code == 200
    season = res.json()
    assert season["name"] == "Season 5"
    assert season["league_name"] == "Focus Football League"

    # Group-stage Season 5 has 6 teams: 3 in Group A, 3 in Group B
    teams_res = client.get(f"/api/v1/seasons/{season['id']}/teams")
    assert teams_res.status_code == 200
    teams = teams_res.json()
    assert len(teams) == 6
    for t in teams:
        assert "manager_phone" not in t
        assert t["manager_name"] != ""
        assert len(t["players"]) >= 5

    grouped = client.get(f"/api/v1/seasons/{season['id']}/standings/grouped").json()
    assert [g["group_name"] for g in grouped] == ["Group A", "Group B"]
    assert len(grouped[0]["rows"]) == 3
    assert len(grouped[1]["rows"]) == 3
    assert grouped[0]["rows"][0]["qualifies_semifinal"] is True
    assert grouped[0]["rows"][1]["qualifies_semifinal"] is True
    assert grouped[0]["rows"][2]["qualifies_semifinal"] is False


def test_live_match_phases_goals_cards_and_undo(client: TestClient):
    headers = get_admin_headers(client)
    season = client.get("/api/v1/seasons/active").json()

    # Create a clean new season to isolate match test
    s_res = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={"name": "Season 6", "league_name": "Focus Football League", "club_name": "Focus Club", "is_active": False},
    )
    assert s_res.status_code == 201
    s6_id = s_res.json()["id"]

    t1 = client.post(
        "/api/v1/admin/teams",
        headers=headers,
        json={"season_id": s6_id, "name": "Alpha FC", "short_name": "ALP", "manager_name": "Manager A", "manager_phone": "99999"},
    ).json()
    t2 = client.post(
        "/api/v1/admin/teams",
        headers=headers,
        json={"season_id": s6_id, "name": "Beta FC", "short_name": "BET", "manager_name": "Manager B"},
    ).json()

    p1 = client.post(f"/api/v1/admin/teams/{t1['id']}/players", headers=headers, json={"name": "Scorer One", "jersey_number": 9, "position": "FWD"}).json()
    p2 = client.post(f"/api/v1/admin/teams/{t2['id']}/players", headers=headers, json={"name": "Defender Two", "jersey_number": 4, "position": "DEF"}).json()

    m = client.post(
        "/api/v1/admin/matches",
        headers=headers,
        json={
            "season_id": s6_id,
            "home_team_id": t1["id"],
            "away_team_id": t2["id"],
            "matchday": 1,
            "venue": "Main Pitch",
            "kickoff_at": datetime.now(timezone.utc).isoformat(),
        },
    ).json()
    assert m["status"] == "SCHEDULED"

    # Start 1st Half
    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "FIRST_HALF"}).json()
    assert m["status"] == "FIRST_HALF"

    # Add Goal in 1st Half
    m = client.post(
        f"/api/v1/admin/matches/{m['id']}/events",
        headers=headers,
        json={"team_id": t1["id"], "player_id": p1["id"], "event_type": "GOAL", "minute": 12},
    ).json()
    assert m["home_score"] == 1
    assert m["away_score"] == 0
    assert m["events"][0]["half"] == "FIRST_HALF"
    assert m["events"][0]["player_name"] == "Scorer One"

    # Live goal updates main standings immediately!
    standings = client.get(f"/api/v1/seasons/{s6_id}/standings").json()
    assert standings[0]["team_id"] == t1["id"]
    assert standings[0]["points"] == 3
    assert standings[0]["is_playing_live"] is True

    # Half Time -> Second Half
    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "HALF_TIME"}).json()
    assert m["status"] == "HALF_TIME"
    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "SECOND_HALF"}).json()
    assert m["status"] == "SECOND_HALF"

    # Add Yellow Card in 2nd Half
    m = client.post(
        f"/api/v1/admin/matches/{m['id']}/events",
        headers=headers,
        json={"team_id": t2["id"], "player_id": p2["id"], "event_type": "YELLOW_CARD", "minute": 55},
    ).json()
    assert len(m["events"]) == 2
    assert m["events"][1]["half"] == "SECOND_HALF"

    # Undo goal event and verify score goes back to 0-0
    goal_event_id = m["events"][0]["id"]
    m = client.delete(f"/api/v1/admin/events/{goal_event_id}", headers=headers).json()
    assert m["home_score"] == 0
    assert m["away_score"] == 0

    # Mark Full Time
    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "FULL_TIME"}).json()
    assert m["status"] == "FULL_TIME"


def test_standings_card_tie_breaker_count(client: TestClient):
    headers = get_admin_headers(client)
    s6_id = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={"name": "Tiebreaker Season", "league_name": "Focus Football League", "club_name": "Focus Club", "is_active": False},
    ).json()["id"]

    # Create 6 teams: A beats D (2-1), B beats E (2-1), C beats F (2-1).
    # A, B, C all have 3 pts, GD +1, GF 2.
    # Card Points (Yellow = -1, Red = -3):
    # - Team B: 1 Red Card -> card_points = -3, total_cards = 1
    # - Team C: 3 Yellow Cards -> card_points = -3, total_cards = 3
    # - Team A: 2 Yellow Cards -> card_points = -2, total_cards = 2
    # Expected order: Team A (-2) > Team B (-3, 1 card) > Team C (-3, 3 cards)
    teams = {}
    for code in ["A", "B", "C", "D", "E", "F"]:
        t = client.post(
            "/api/v1/admin/teams",
            headers=headers,
            json={"season_id": s6_id, "name": f"Team {code}", "short_name": f"T{code}1", "manager_name": "Mgr"},
        ).json()
        p = client.post(f"/api/v1/admin/teams/{t['id']}/players", headers=headers, json={"name": f"Player {code}", "jersey_number": 10, "position": "FWD"}).json()
        teams[code] = (t, p)

    now_iso = datetime.now(timezone.utc).isoformat()
    m1 = client.post("/api/v1/admin/matches", headers=headers, json={"season_id": s6_id, "home_team_id": teams["A"][0]["id"], "away_team_id": teams["D"][0]["id"], "matchday": 1, "venue": "Turf", "kickoff_at": now_iso}).json()
    m2 = client.post("/api/v1/admin/matches", headers=headers, json={"season_id": s6_id, "home_team_id": teams["B"][0]["id"], "away_team_id": teams["E"][0]["id"], "matchday": 1, "venue": "Turf", "kickoff_at": now_iso}).json()
    m3 = client.post("/api/v1/admin/matches", headers=headers, json={"season_id": s6_id, "home_team_id": teams["C"][0]["id"], "away_team_id": teams["F"][0]["id"], "matchday": 1, "venue": "Turf", "kickoff_at": now_iso}).json()

    for match, winner, loser in [(m1, "A", "D"), (m2, "B", "E"), (m3, "C", "F")]:
        client.post(f"/api/v1/admin/matches/{match['id']}/events", headers=headers, json={"team_id": teams[winner][0]["id"], "player_id": teams[winner][1]["id"], "event_type": "GOAL", "minute": 10})
        client.post(f"/api/v1/admin/matches/{match['id']}/events", headers=headers, json={"team_id": teams[winner][0]["id"], "player_id": teams[winner][1]["id"], "event_type": "GOAL", "minute": 20})
        client.post(f"/api/v1/admin/matches/{match['id']}/events", headers=headers, json={"team_id": teams[loser][0]["id"], "player_id": teams[loser][1]["id"], "event_type": "GOAL", "minute": 30})
        client.patch(f"/api/v1/admin/matches/{match['id']}/phase", headers=headers, json={"status": "FULL_TIME"})

    # Team A: 2 Yellow (-2)
    client.post(f"/api/v1/admin/matches/{m1['id']}/events", headers=headers, json={"team_id": teams["A"][0]["id"], "player_id": teams["A"][1]["id"], "event_type": "YELLOW_CARD", "minute": 40})
    client.post(f"/api/v1/admin/matches/{m1['id']}/events", headers=headers, json={"team_id": teams["A"][0]["id"], "player_id": teams["A"][1]["id"], "event_type": "YELLOW_CARD", "minute": 45})
    # Team B: 1 Red (-3, 1 card)
    client.post(f"/api/v1/admin/matches/{m2['id']}/events", headers=headers, json={"team_id": teams["B"][0]["id"], "player_id": teams["B"][1]["id"], "event_type": "RED_CARD", "minute": 50})
    # Team C: 3 Yellow (-3, 3 cards)
    for m in [41, 42, 43]:
        client.post(f"/api/v1/admin/matches/{m3['id']}/events", headers=headers, json={"team_id": teams["C"][0]["id"], "player_id": teams["C"][1]["id"], "event_type": "YELLOW_CARD", "minute": m})

    standings = client.get(f"/api/v1/seasons/{s6_id}/standings").json()
    assert standings[0]["team_name"] == "Team A"
    assert standings[0]["card_points"] == -2
    assert standings[1]["team_name"] == "Team B"
    assert standings[1]["card_points"] == -3
    assert standings[1]["total_cards"] == 1
    assert standings[2]["team_name"] == "Team C"
    assert standings[2]["card_points"] == -3
    assert standings[2]["total_cards"] == 3


def test_season_team_carry_over(client: TestClient):
    headers = get_admin_headers(client)
    s5 = client.get("/api/v1/seasons/active").json()
    s5_teams = client.get(f"/api/v1/seasons/{s5['id']}/teams").json()
    assert len(s5_teams) == 6

    # Create Season 6 carrying over teams & players from Season 5
    s6 = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={
            "name": "Season 6",
            "league_name": "Focus Football League",
            "club_name": "Focus Club",
            "is_active": False,
            "copy_from_season_id": s5["id"],
            "copy_players": True,
        },
    ).json()
    s6_teams = client.get(f"/api/v1/seasons/{s6['id']}/teams").json()
    assert len(s6_teams) == 6
    assert len(s6_teams[0]["players"]) == len(s5_teams[0]["players"])

    # Calling carry-over again should safely skip already existing team names
    res = client.post(
        f"/api/v1/admin/seasons/{s6['id']}/carry-over",
        headers=headers,
        json={"source_season_id": s5["id"], "include_players": True},
    )
    assert res.status_code == 200
    assert res.json()["copied_teams"] == 0


def test_generate_semifinals_and_knockout_does_not_change_group_points(client: TestClient):
    headers = get_admin_headers(client)
    s5 = client.get("/api/v1/seasons/active").json()
    before_grouped = client.get(f"/api/v1/seasons/{s5['id']}/standings/grouped").json()

    sf_res = client.post(f"/api/v1/admin/seasons/{s5['id']}/generate-semifinals", headers=headers)
    assert sf_res.status_code == 200
    sfs = sf_res.json()
    assert len(sfs) == 2
    assert sfs[0]["stage"] == "SEMI_FINAL"

    # Record a goal in Semi-Final 1 and verify Group A / Group B standings remain unchanged
    sf1 = sfs[0]
    home_team = client.get(f"/api/v1/teams/{sf1['home_team']['id']}").json()
    client.post(
        f"/api/v1/admin/matches/{sf1['id']}/events",
        headers=headers,
        json={
            "team_id": sf1["home_team"]["id"],
            "player_id": home_team["players"][0]["id"],
            "event_type": "GOAL",
            "minute": 15,
        },
    )
    after_grouped = client.get(f"/api/v1/seasons/{s5['id']}/standings/grouped").json()
    assert before_grouped == after_grouped


def test_sponsor_management(client: TestClient):
    headers = get_admin_headers(client)
    season = client.get("/api/v1/seasons/active").json()
    sp = client.post(
        "/api/v1/admin/sponsors",
        headers=headers,
        json={"season_id": season["id"], "name": "Apex Cafe", "tagline": "Coffee Partner", "display_order": 0, "is_active": True},
    )
    assert sp.status_code == 201
    pub_sponsors = client.get(f"/api/v1/seasons/{season['id']}/sponsors").json()
    assert any(s["name"] == "Apex Cafe" for s in pub_sponsors)
