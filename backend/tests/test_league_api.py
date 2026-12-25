from datetime import datetime, timezone
import io
import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Point database to a temp file before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.migrations import run_startup_migrations  # noqa: E402
from app.seed import seed_demo_data, seed_initial_data  # noqa: E402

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
    run_startup_migrations(engine)
    db = TestingSessionLocal()
    try:
        seed_demo_data(db)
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

    teams_res = client.get(f"/api/v1/seasons/{season['id']}/teams")
    assert teams_res.status_code == 200
    teams = teams_res.json()
    assert len(teams) == 6
    for t in teams:
        assert "manager_phone" not in t
        assert t["manager_name"] != ""
        assert len(t["players"]) >= 5
        for p in t["players"]:
            assert "phone" not in p
            assert p["house_name"] != ""

    grouped = client.get(f"/api/v1/seasons/{season['id']}/standings/grouped").json()
    assert [g["group_name"] for g in grouped] == ["Group A", "Group B"]
    assert len(grouped[0]["rows"]) == 3
    assert len(grouped[1]["rows"]) == 3
    assert grouped[0]["rows"][0]["qualifies_semifinal"] is True
    assert grouped[0]["rows"][1]["qualifies_semifinal"] is True
    assert grouped[0]["rows"][2]["qualifies_semifinal"] is False


def test_live_match_phases_goals_cards_and_undo(client: TestClient):
    headers = get_admin_headers(client)

    s_res = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={"name": "Season 6", "league_name": "Focus Football League", "club_name": "Focus Kaithakkund", "is_active": False},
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

    p1 = client.post(
        f"/api/v1/admin/teams/{t1['id']}/players",
        headers=headers,
        json={"name": "Scorer One", "house_name": "Alpha House", "phone": "90001", "jersey_number": 9, "position": "FWD"},
    ).json()
    p2 = client.post(
        f"/api/v1/admin/teams/{t2['id']}/players",
        headers=headers,
        json={"name": "Defender Two", "house_name": "Beta House", "phone": "90002", "jersey_number": 4, "position": "DEF"},
    ).json()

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

    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "FIRST_HALF"}).json()
    assert m["status"] == "FIRST_HALF"

    m = client.post(
        f"/api/v1/admin/matches/{m['id']}/events",
        headers=headers,
        json={"team_id": t1["id"], "player_id": p1["id"], "event_type": "GOAL", "minute": 12},
    ).json()
    assert m["home_score"] == 1
    assert m["away_score"] == 0
    assert m["events"][0]["half"] == "FIRST_HALF"
    assert m["events"][0]["player_name"] == "Scorer One"

    standings = client.get(f"/api/v1/seasons/{s6_id}/standings").json()
    assert standings[0]["team_id"] == t1["id"]
    assert standings[0]["points"] == 3
    assert standings[0]["is_playing_live"] is True

    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "HALF_TIME"}).json()
    m = client.patch(f"/api/v1/admin/matches/{m['id']}/phase", headers=headers, json={"status": "SECOND_HALF"}).json()

    m = client.post(
        f"/api/v1/admin/matches/{m['id']}/events",
        headers=headers,
        json={"team_id": t2["id"], "player_id": p2["id"], "event_type": "YELLOW_CARD", "minute": 55},
    ).json()
    assert len(m["events"]) == 2
    assert m["events"][1]["half"] == "SECOND_HALF"

    goal_event_id = m["events"][0]["id"]
    m = client.delete(f"/api/v1/admin/events/{goal_event_id}", headers=headers).json()
    assert m["home_score"] == 0
    assert m["away_score"] == 0


def test_global_player_switch_teams_across_seasons(client: TestClient):
    headers = get_admin_headers(client)

    # Create independent global player Rashad
    rashad = client.post(
        "/api/v1/admin/players",
        headers=headers,
        json={"name": "Rashad", "house_name": "Kallayi House", "phone": "9876543210", "default_position": "FWD"},
    ).json()
    assert rashad["name"] == "Rashad"
    assert rashad["house_name"] == "Kallayi House"

    # Season A & Team A1 + Opponent A2
    s_a = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Season Test A", "is_active": False}).json()
    t_a1 = client.post("/api/v1/admin/teams", headers=headers, json={"season_id": s_a["id"], "name": "Team Red", "short_name": "RED", "manager_name": "M1"}).json()
    t_a2 = client.post("/api/v1/admin/teams", headers=headers, json={"season_id": s_a["id"], "name": "Team Blue", "short_name": "BLU", "manager_name": "M2"}).json()

    client.post(f"/api/v1/admin/teams/{t_a1['id']}/players", headers=headers, json={"player_id": rashad["id"], "jersey_number": 9, "position": "FWD"})
    m_a = client.post(
        "/api/v1/admin/matches",
        headers=headers,
        json={"season_id": s_a["id"], "home_team_id": t_a1["id"], "away_team_id": t_a2["id"], "matchday": 1, "venue": "Turf", "kickoff_at": datetime.now(timezone.utc).isoformat()},
    ).json()
    client.post(f"/api/v1/admin/matches/{m_a['id']}/events", headers=headers, json={"team_id": t_a1["id"], "player_id": rashad["id"], "event_type": "GOAL", "minute": 10})
    client.post(f"/api/v1/admin/matches/{m_a['id']}/events", headers=headers, json={"team_id": t_a1["id"], "player_id": rashad["id"], "event_type": "GOAL", "minute": 25})

    # Season B: Rashad switches to Team Green and scores 1 goal
    s_b = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Season Test B", "is_active": False}).json()
    t_b1 = client.post("/api/v1/admin/teams", headers=headers, json={"season_id": s_b["id"], "name": "Team Green", "short_name": "GRN", "manager_name": "M3"}).json()
    t_b2 = client.post("/api/v1/admin/teams", headers=headers, json={"season_id": s_b["id"], "name": "Team Gold", "short_name": "GLD", "manager_name": "M4"}).json()

    client.post(f"/api/v1/admin/teams/{t_b1['id']}/players", headers=headers, json={"player_id": rashad["id"], "jersey_number": 10, "position": "MID"})
    m_b = client.post(
        "/api/v1/admin/matches",
        headers=headers,
        json={"season_id": s_b["id"], "home_team_id": t_b1["id"], "away_team_id": t_b2["id"], "matchday": 1, "venue": "Turf", "kickoff_at": datetime.now(timezone.utc).isoformat()},
    ).json()
    client.post(f"/api/v1/admin/matches/{m_b['id']}/events", headers=headers, json={"team_id": t_b1["id"], "player_id": rashad["id"], "event_type": "GOAL", "minute": 40})

    # Check global player history shows both seasons with separate teams & goals!
    all_players = client.get("/api/v1/admin/players?search=Rashad", headers=headers).json()
    assert len(all_players) == 1
    history = all_players[0]["assignments"]
    assert len(history) == 2
    by_season = {h["season_id"]: h for h in history}
    assert by_season[s_a["id"]]["team_name"] == "Team Red"
    assert by_season[s_a["id"]]["goals"] == 2
    assert by_season[s_b["id"]]["team_name"] == "Team Green"
    assert by_season[s_b["id"]]["goals"] == 1

    # Check season-scoped top scorers
    sc_a = client.get(f"/api/v1/seasons/{s_a['id']}/top-scorers").json()
    assert sc_a[0]["team_name"] == "Team Red" and sc_a[0]["goals"] == 2
    sc_b = client.get(f"/api/v1/seasons/{s_b['id']}/top-scorers").json()
    assert sc_b[0]["team_name"] == "Team Green" and sc_b[0]["goals"] == 1


def test_csv_and_excel_bulk_player_import(client: TestClient):
    headers = get_admin_headers(client)
    s = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Import Season", "is_active": False}).json()

    # 1. CSV upload creating global players + auto-creating teams + assigning
    csv_content = (
        "player_name,house_name,phone,team_name,jersey_number,position,group_name\n"
        "Shameer PK,Valiya Veedu,9800011111,Kaithakkund Stars,10,FWD,Group A\n"
        "Bilal K,Kunnath,9800022222,Kaithakkund Stars,4,DEF,Group A\n"
        "Niyas M,Meethal,,River United,9,FWD,Group B\n"
    )
    res_csv = client.post(
        f"/api/v1/admin/seasons/{s['id']}/import-players",
        headers=headers,
        files={"file": ("players.csv", csv_content.encode("utf-8"), "text/csv")},
        data={"auto_create_teams": "true"},
    )
    assert res_csv.status_code == 200
    summary_csv = res_csv.json()
    assert summary_csv["created_players"] == 3
    assert summary_csv["created_teams"] == 2
    assert summary_csv["assigned_count"] == 3

    # 2. Excel (.xlsx) upload into another season reusing Shameer PK by phone (no duplicate player!)
    s2 = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Import Season 2", "is_active": False}).json()
    wb = Workbook()
    ws = wb.active
    ws.append(["Player Name", "House Name", "Phone", "Team Name", "Jersey", "Position"])
    ws.append(["Shameer PK", "Valiya Veedu", "9800011111", "New Rovers", 7, "MID"])
    ws.append(["Salman T", "Thoppil", "9800033333", "New Rovers", 11, "FWD"])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)
    xlsx_buf.seek(0)

    res_xlsx = client.post(
        f"/api/v1/admin/seasons/{s2['id']}/import-players",
        headers=headers,
        files={"file": ("players.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"auto_create_teams": "true"},
    )
    assert res_xlsx.status_code == 200
    summary_xlsx = res_xlsx.json()
    assert summary_xlsx["updated_players"] == 1  # Shameer PK matched by phone
    assert summary_xlsx["created_players"] == 1  # Salman T newly created
    assert summary_xlsx["assigned_count"] == 2

    shameer = client.get("/api/v1/admin/players?search=9800011111", headers=headers).json()
    assert len(shameer) == 1
    assert len(shameer[0]["assignments"]) == 2


def test_standings_card_tie_breaker_count(client: TestClient):
    headers = get_admin_headers(client)
    s6_id = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={"name": "Tiebreaker Season", "league_name": "Focus Football League", "club_name": "Focus Kaithakkund", "is_active": False},
    ).json()["id"]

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

    client.post(f"/api/v1/admin/matches/{m1['id']}/events", headers=headers, json={"team_id": teams["A"][0]["id"], "player_id": teams["A"][1]["id"], "event_type": "YELLOW_CARD", "minute": 40})
    client.post(f"/api/v1/admin/matches/{m1['id']}/events", headers=headers, json={"team_id": teams["A"][0]["id"], "player_id": teams["A"][1]["id"], "event_type": "YELLOW_CARD", "minute": 45})
    client.post(f"/api/v1/admin/matches/{m2['id']}/events", headers=headers, json={"team_id": teams["B"][0]["id"], "player_id": teams["B"][1]["id"], "event_type": "RED_CARD", "minute": 50})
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

    s6 = client.post(
        "/api/v1/admin/seasons",
        headers=headers,
        json={
            "name": "Season 6",
            "league_name": "Focus Football League",
            "club_name": "Focus Kaithakkund",
            "is_active": False,
            "copy_from_season_id": s5["id"],
            "copy_players": True,
        },
    ).json()
    s6_teams = client.get(f"/api/v1/seasons/{s6['id']}/teams").json()
    assert len(s6_teams) == 6
    assert len(s6_teams[0]["players"]) == len(s5_teams[0]["players"])


def test_generate_semifinals_and_knockout_does_not_change_group_points(client: TestClient):
    headers = get_admin_headers(client)
    s5 = client.get("/api/v1/seasons/active").json()

    # Blocked before all group matches are Full Time
    blocked_res = client.post(f"/api/v1/admin/seasons/{s5['id']}/generate-semifinals", headers=headers)
    assert blocked_res.status_code == 400

    # Mark all remaining group matches FULL_TIME
    group_matches = client.get(f"/api/v1/seasons/{s5['id']}/matches").json()
    assert [m["match_number"] for m in group_matches] == [1, 2, 3, 4]
    for m in group_matches:
        if m["status"] != "FULL_TIME":
            assert (
                client.patch(
                    f"/api/v1/admin/matches/{m['id']}/phase",
                    headers=headers,
                    json={"status": "FULL_TIME"},
                ).status_code
                == 200
            )

    before_grouped = client.get(f"/api/v1/seasons/{s5['id']}/standings/grouped").json()

    sf_res = client.post(f"/api/v1/admin/seasons/{s5['id']}/generate-semifinals", headers=headers)
    assert sf_res.status_code == 200
    sfs = sf_res.json()
    assert len(sfs) == 2
    assert sfs[0]["stage"] == "SEMI_FINAL"
    assert [sf["match_number"] for sf in sfs] == [5, 6]

    # Duplicate generation blocked
    assert client.post(f"/api/v1/admin/seasons/{s5['id']}/generate-semifinals", headers=headers).status_code == 400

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


def test_fresh_db_has_no_dummy_data_and_health_head_works(client: TestClient):
    # Reset DB cleanly using seed_initial_data only (as in real app startup)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    run_startup_migrations(engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

    assert client.head("/api/v1/health").status_code == 200
    assert client.get("/api/v1/health").json() == {"status": "ok"}
    assert client.get("/api/v1/seasons").json() == []
    headers = get_admin_headers(client)
    assert client.get("/api/v1/admin/players", headers=headers).json() == []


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


def test_excel_position_full_names_and_edits(client: TestClient):
    headers = get_admin_headers(client)
    s = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Fresh Season", "is_active": False}).json()

    wb = Workbook()
    ws = wb.active
    ws.append(["Player Name", "House Name", "Phone", "Team Name", "Jersey", "Position", "Group"])
    ws.append(["Rashad F", "Veedu 1", "9900011111", "Tigers", 9, "Forward", "Group A"])
    ws.append(["Midhun M", "Veedu 2", "9900022222", "Tigers", 8, "Midfielder", "Group A"])
    ws.append(["Salman D", "Veedu 3", "9900033333", "Tigers", 4, "Defender", "Group A"])
    ws.append(["Arjun G", "Veedu 4", "9900044444", "Tigers", 1, "Goalkeeper", "Group A"])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    imp = client.post(
        f"/api/v1/admin/seasons/{s['id']}/import-players",
        headers=headers,
        files={"file": ("roster.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"auto_create_teams": "true"},
    )
    assert imp.status_code == 200

    teams = client.get(f"/api/v1/admin/seasons/{s['id']}/teams", headers=headers).json()
    assert len(teams) == 1
    tigers = teams[0]
    pos_by_name = {p["name"]: p["position"] for p in tigers["players"]}
    assert pos_by_name["Rashad F"] == "FWD"
    assert pos_by_name["Midhun M"] == "MID"
    assert pos_by_name["Salman D"] == "DEF"
    assert pos_by_name["Arjun G"] == "GK"

    # Edit team manager & global player profile
    updated_team = client.patch(
        f"/api/v1/admin/teams/{tigers['id']}",
        headers=headers,
        json={"manager_name": "Coach Kareem", "manager_phone": "9888877777"},
    ).json()
    assert updated_team["manager_name"] == "Coach Kareem"
    assert updated_team["manager_phone"] == "9888877777"

    rashad_id = tigers["players"][0]["id"]
    upd_gp = client.patch(
        f"/api/v1/admin/players/{rashad_id}/profile",
        headers=headers,
        json={"house_name": "Updated House"},
    ).json()
    assert upd_gp["house_name"] == "Updated House"


def test_auto_group_schedule_alternating_max_gap_and_edit_match(client: TestClient):
    headers = get_admin_headers(client)
    s = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Sched Season", "is_active": False}).json()

    # 3 teams in Group A, 3 teams in Group B
    for idx, (g, name) in enumerate([
        ("Group A", "A1"), ("Group A", "A2"), ("Group A", "A3"),
        ("Group B", "B1"), ("Group B", "B2"), ("Group B", "B3"),
    ]):
        client.post(
            "/api/v1/admin/teams",
            headers=headers,
            json={"season_id": s["id"], "name": f"Team {name}", "short_name": f"T{name}", "group_name": g, "manager_name": "M"},
        )

    gen = client.post(
        f"/api/v1/admin/seasons/{s['id']}/generate-schedule",
        headers=headers,
        json={"venue": "Focus Turf", "double_round_robin": False, "replace_existing_group_matches": False},
    )
    assert gen.status_code == 200
    scheduled = gen.json()
    assert len(scheduled) == 6
    assert all(m["time_tba"] is True for m in scheduled)

    # Alternates Group A and Group B across 3 sets (1 per group per set)
    assert [m["home_team"]["group_name"] for m in scheduled] == [
        "Group A", "Group B", "Group A", "Group B", "Group A", "Group B"
    ]
    assert [m["matchday"] for m in scheduled] == [1, 1, 2, 2, 3, 3]

    # Verify zero back-to-back matches for any team (every team gap >= 2 slots)
    last_slot = {}
    for slot_idx, m in enumerate(scheduled):
        for tid in (m["home_team"]["id"], m["away_team"]["id"]):
            if tid in last_slot:
                assert (slot_idx - last_slot[tid]) >= 2
            last_slot[tid] = slot_idx

    # Edit first scheduled match (change venue & set kickoff time)
    edited = client.patch(
        f"/api/v1/admin/matches/{scheduled[0]['id']}",
        headers=headers,
        json={"venue": "Main Stadium", "time_tba": False, "kickoff_at": datetime.now(timezone.utc).isoformat()},
    )
    assert edited.status_code == 200
    assert edited.json()["venue"] == "Main Stadium"
    assert edited.json()["time_tba"] is False


def test_delete_team_cascades_matches_and_csv_team_isolation_title_case_jersey(client: TestClient):
    headers = get_admin_headers(client)
    s = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Clean Season", "is_active": False}).json()

    # 1. CSV import with shared phone, placeholder '-', common names without house/phone, and 'Jersey No.' header
    csv_content = (
        "Player Name,House Name,Phone,Team Name,Jersey No.,Position\n"
        "muhammed rashad,kallayi house,9876500001,focus strikers fc,10,Forward\n"
        "shahin k,kallayi house,9876500001,malabar united,7,Midfielder\n"
        "salman,,-,focus strikers fc,9,FWD\n"
        "salman,,0,malabar united,11,FWD\n"
    )
    imp = client.post(
        f"/api/v1/admin/seasons/{s['id']}/import-players",
        headers=headers,
        files={"file": ("roster.csv", csv_content.encode("utf-8"), "text/csv")},
        data={"auto_create_teams": "true"},
    )
    assert imp.status_code == 200
    assert imp.json()["created_players"] == 4

    teams = client.get(f"/api/v1/seasons/{s['id']}/teams").json()
    by_name = {t["name"]: t for t in teams}
    assert "Focus Strikers Fc" in by_name
    assert "Malabar United" in by_name
    assert len(by_name["Focus Strikers Fc"]["players"]) == 2
    assert len(by_name["Malabar United"]["players"]) == 2

    rashad = next(p for p in by_name["Focus Strikers Fc"]["players"] if p["name"] == "Muhammed Rashad")
    assert rashad["house_name"] == "Kallayi House"
    assert rashad["jersey_number"] == 10

    shahin = next(p for p in by_name["Malabar United"]["players"] if p["name"] == "Shahin K")
    assert shahin["jersey_number"] == 7

    # 2. Schedule a match between them, then delete one team -> list_season_matches must NOT crash!
    t1_id = by_name["Focus Strikers Fc"]["id"]
    t2_id = by_name["Malabar United"]["id"]
    m = client.post(
        "/api/v1/admin/matches",
        headers=headers,
        json={"season_id": s["id"], "home_team_id": t1_id, "away_team_id": t2_id, "matchday": 1, "venue": "Turf"},
    )
    assert m.status_code == 201

    del_res = client.delete(f"/api/v1/admin/teams/{t1_id}", headers=headers)
    assert del_res.status_code == 204

    matches_after = client.get(f"/api/v1/seasons/{s['id']}/matches")
    assert matches_after.status_code == 200
    assert matches_after.json() == []


def test_file_upload_stored_in_db_and_cleaned_up(client: TestClient):
    from app.models import UploadedFile

    headers = get_admin_headers(client)
    fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"

    # 1. Upload file
    upload_res = client.post(
        "/api/v1/admin/uploads",
        headers=headers,
        files={"file": ("test_logo.png", fake_png, "image/png")},
    )
    assert upload_res.status_code == 200
    file_url = upload_res.json()["url"]
    assert file_url.startswith("/uploads/")
    file_name = file_url.split("/uploads/")[-1]

    # Confirm row exists in uploaded_files table
    db = TestingSessionLocal()
    try:
        row = db.query(UploadedFile).filter(UploadedFile.filename == file_name).first()
        assert row is not None
        assert row.data == fake_png
    finally:
        db.close()

    # 2. Serve uploaded file via GET /uploads/{filename}
    serve_res = client.get(file_url)
    assert serve_res.status_code == 200
    assert serve_res.content == fake_png

    # 3. Create season and team using this logo
    s = client.post("/api/v1/admin/seasons", headers=headers, json={"name": "Season Logo Test"}).json()
    t = client.post(
        "/api/v1/admin/teams",
        headers=headers,
        json={"season_id": s["id"], "name": "Logo FC", "short_name": "LFC", "logo_url": file_url},
    ).json()
    assert t["logo_url"] == file_url

    # 4. Upload a second file (replacement) and a third file (in-progress upload in another form)
    upload_res2 = client.post(
        "/api/v1/admin/uploads",
        headers=headers,
        files={"file": ("test_logo_2.png", fake_png, "image/png")},
    )
    assert upload_res2.status_code == 200
    new_url = upload_res2.json()["url"]

    pending_res = client.post(
        "/api/v1/admin/uploads",
        headers=headers,
        files={"file": ("pending_logo.png", fake_png, "image/png")},
    )
    assert pending_res.status_code == 200
    pending_url = pending_res.json()["url"]

    patch_res = client.patch(
        f"/api/v1/admin/teams/{t['id']}",
        headers=headers,
        json={"logo_url": new_url},
    )
    assert patch_res.status_code == 200

    # The old file should now be cleaned up (404), new file MUST remain (200),
    # and the unrelated in-progress upload must NOT be wiped (200)
    assert client.get(file_url).status_code == 404
    assert client.get(new_url).status_code == 200
    assert client.get(pending_url).status_code == 200

    new_name = new_url.split("/uploads/")[-1]
    pending_name = pending_url.split("/uploads/")[-1]
    db = TestingSessionLocal()
    try:
        assert db.query(UploadedFile).filter(UploadedFile.filename == file_name).first() is None
        assert db.query(UploadedFile).filter(UploadedFile.filename == new_name).first() is not None
    finally:
        db.close()

    # Clean up test files written to disk cache
    from app.config import UPLOAD_DIR
    for fn in (file_name, new_name, pending_name):
        p = UPLOAD_DIR / fn
        if p.is_file():
            p.unlink()


def test_live_users_count_is_admin_only(client: TestClient):
    # Unauthenticated request must be rejected
    unauth = client.get("/api/v1/admin/live-users")
    assert unauth.status_code == 401

    headers = get_admin_headers(client)
    token = headers["Authorization"].split(" ", 1)[1]

    # Admin sees 0 online initially
    stats0 = client.get("/api/v1/admin/live-users", headers=headers)
    assert stats0.status_code == 200
    assert stats0.json() == {"online_users": 0, "active_connections": 0}

    with client.websocket_connect(f"/ws/live?client_id=admin-1&token={token}") as ws_admin:
        msg = ws_admin.receive_json()
        assert msg["type"] == "online_users"
        assert msg["online_users"] == 1
        assert msg["active_connections"] == 1

        # Public visitor connects (two tabs with same client_id)
        with client.websocket_connect("/ws/live?client_id=user-1"):
            msg2 = ws_admin.receive_json()
            assert msg2 == {"type": "online_users", "online_users": 2, "active_connections": 2}

            with client.websocket_connect("/ws/live?client_id=user-1"):
                msg3 = ws_admin.receive_json()
                assert msg3 == {"type": "online_users", "online_users": 2, "active_connections": 3}

                res = client.get("/api/v1/admin/live-users", headers=headers)
                assert res.status_code == 200
                assert res.json() == {"online_users": 2, "active_connections": 3}

            msg4 = ws_admin.receive_json()
            assert msg4 == {"type": "online_users", "online_users": 2, "active_connections": 2}

        msg5 = ws_admin.receive_json()
        assert msg5 == {"type": "online_users", "online_users": 1, "active_connections": 1}

    # Back to 0 after all disconnect
    stats_end = client.get("/api/v1/admin/live-users", headers=headers)
    assert stats_end.status_code == 200
    assert stats_end.json() == {"online_users": 0, "active_connections": 0}


def test_matchday_operator_permissions_and_active_season_scope(client: TestClient):
    admin_headers = get_admin_headers(client)

    # Active season matches
    active_season = client.get("/api/v1/seasons/active").json()
    active_matches = client.get(f"/api/v1/seasons/{active_season['id']}/matches").json()
    active_match = active_matches[0]
    active_match_id = active_match["id"]

    # Create an inactive season + team + match
    inactive_season = client.post(
        "/api/v1/admin/seasons",
        headers=admin_headers,
        json={"name": "Old Season", "league_name": "Focus Football League", "club_name": "Focus", "is_active": False},
    ).json()
    t1 = client.post(
        "/api/v1/admin/teams",
        headers=admin_headers,
        json={"season_id": inactive_season["id"], "name": "Old A", "short_name": "OLA", "group_name": "Group A"},
    ).json()
    t2 = client.post(
        "/api/v1/admin/teams",
        headers=admin_headers,
        json={"season_id": inactive_season["id"], "name": "Old B", "short_name": "OLB", "group_name": "Group A"},
    ).json()
    inactive_match = client.post(
        "/api/v1/admin/matches",
        headers=admin_headers,
        json={
            "season_id": inactive_season["id"],
            "home_team_id": t1["id"],
            "away_team_id": t2["id"],
            "matchday": 1,
            "venue": "Old Turf",
        },
    ).json()

    # Admin creates a MATCHDAY user
    created = client.post(
        "/api/v1/admin/users",
        headers=admin_headers,
        json={"username": "matchday1", "password": "secret123", "role": "MATCHDAY"},
    )
    assert created.status_code == 201
    user_data = created.json()
    assert user_data["username"] == "matchday1"
    assert user_data["role"] == "MATCHDAY"
    assert user_data["is_active"] is True
    assert "password_hash" not in user_data

    # Admin list users never exposes password_hash
    users_list = client.get("/api/v1/admin/users", headers=admin_headers)
    assert users_list.status_code == 200
    assert any(u["username"] == "matchday1" for u in users_list.json())
    assert all("password_hash" not in u for u in users_list.json())

    # Duplicate username rejected (case-insensitive)
    dup = client.post(
        "/api/v1/admin/users",
        headers=admin_headers,
        json={"username": "Matchday1", "password": "secret123", "role": "MATCHDAY"},
    )
    assert dup.status_code == 400

    # Matchday user logs in
    login_res = client.post("/api/v1/auth/login", json={"username": "matchday1", "password": "secret123"})
    assert login_res.status_code == 200
    assert login_res.json()["role"] == "MATCHDAY"
    md_token = login_res.json()["access_token"]
    md_headers = {"Authorization": f"Bearer {md_token}"}

    # /auth/me reports MATCHDAY
    me_res = client.get("/api/v1/auth/me", headers=md_headers)
    assert me_res.status_code == 200
    assert me_res.json()["role"] == "MATCHDAY"
    assert me_res.json()["is_active"] is True

    # ALLOWED: control active season match (phase, event, undo)
    phase_res = client.patch(
        f"/api/v1/admin/matches/{active_match_id}/phase",
        headers=md_headers,
        json={"status": "FIRST_HALF"},
    )
    assert phase_res.status_code == 200
    assert phase_res.json()["status"] == "FIRST_HALF"

    ev_res = client.post(
        f"/api/v1/admin/matches/{active_match_id}/events",
        headers=md_headers,
        json={
            "team_id": active_match["home_team"]["id"],
            "event_type": "GOAL",
            "minute": 11,
        },
    )
    assert ev_res.status_code == 201
    added_event_id = ev_res.json()["events"][-1]["id"]

    undo_res = client.delete(f"/api/v1/admin/events/{added_event_id}", headers=md_headers)
    assert undo_res.status_code == 200

    # BLOCKED: control inactive season match
    assert (
        client.patch(
            f"/api/v1/admin/matches/{inactive_match['id']}/phase",
            headers=md_headers,
            json={"status": "FIRST_HALF"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/matches/{inactive_match['id']}/events",
            headers=md_headers,
            json={"team_id": t1["id"], "event_type": "GOAL", "minute": 5},
        ).status_code
        == 403
    )

    # BLOCKED: all non-matchday admin routes return 403
    assert client.get("/api/v1/admin/users", headers=md_headers).status_code == 403
    assert client.get("/api/v1/admin/live-users", headers=md_headers).status_code == 403
    assert client.get("/api/v1/admin/players", headers=md_headers).status_code == 403
    assert client.get(f"/api/v1/admin/seasons/{active_season['id']}/teams", headers=md_headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/admin/matches/{active_match_id}",
            headers=md_headers,
            json={"venue": "Hacked Turf"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/admin/matches/{active_match_id}", headers=md_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/admin/teams",
            headers=md_headers,
            json={"season_id": active_season["id"], "name": "Rogue FC", "short_name": "RGF"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/admin/sponsors",
            headers=md_headers,
            json={"name": "Rogue Sponsor"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/admin/adjustments",
            headers=md_headers,
            json={"season_id": active_season["id"], "team_id": active_match["home_team"]["id"], "points_delta": 3},
        ).status_code
        == 403
    )

    # Admin disables matchday user -> login & existing token immediately blocked
    disable_res = client.patch(
        f"/api/v1/admin/users/{user_data['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert disable_res.status_code == 200
    assert disable_res.json()["is_active"] is False

    assert client.post("/api/v1/auth/login", json={"username": "matchday1", "password": "secret123"}).status_code == 403
    assert (
        client.patch(
            f"/api/v1/admin/matches/{active_match_id}/phase",
            headers=md_headers,
            json={"status": "HALF_TIME"},
        ).status_code
        == 403
    )

    # Admin re-enables and resets password
    assert (
        client.patch(
            f"/api/v1/admin/users/{user_data['id']}",
            headers=admin_headers,
            json={"is_active": True, "password": "newpassword1"},
        ).status_code
        == 200
    )
    assert client.post("/api/v1/auth/login", json={"username": "matchday1", "password": "secret123"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"username": "matchday1", "password": "newpassword1"}).status_code == 200

    # Admin self-lockout protection
    admin_me = client.get("/api/v1/auth/me", headers=admin_headers).json()
    assert (
        client.patch(f"/api/v1/admin/users/{admin_me['id']}", headers=admin_headers, json={"is_active": False}).status_code
        == 400
    )
    assert (
        client.patch(f"/api/v1/admin/users/{admin_me['id']}", headers=admin_headers, json={"role": "MATCHDAY"}).status_code
        == 400
    )
    assert client.delete(f"/api/v1/admin/users/{admin_me['id']}", headers=admin_headers).status_code == 400

    # Admin deletes matchday user
    assert client.delete(f"/api/v1/admin/users/{user_data['id']}", headers=admin_headers).status_code == 204
    assert client.post("/api/v1/auth/login", json={"username": "matchday1", "password": "newpassword1"}).status_code == 401


def test_knockout_flow_shootout_and_matchday_operator_progression(client: TestClient):
    admin_headers = get_admin_headers(client)
    active_season = client.get("/api/v1/seasons/active").json()

    # Create inactive season so we can verify MATCHDAY cannot generate knockouts for it
    inactive_season = client.post(
        "/api/v1/admin/seasons",
        headers=admin_headers,
        json={"name": "Old Cup", "league_name": "Focus", "club_name": "Focus", "is_active": False},
    ).json()

    # Create MATCHDAY operator
    client.post(
        "/api/v1/admin/users",
        headers=admin_headers,
        json={"username": "operator_ko", "password": "pass1234", "role": "MATCHDAY"},
    )
    md_token = client.post(
        "/api/v1/auth/login", json={"username": "operator_ko", "password": "pass1234"}
    ).json()["access_token"]
    md_headers = {"Authorization": f"Bearer {md_token}"}

    # MATCHDAY blocked on inactive season knockout generation
    assert (
        client.post(
            f"/api/v1/admin/seasons/{inactive_season['id']}/generate-semifinals",
            headers=md_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/seasons/{inactive_season['id']}/generate-final",
            headers=md_headers,
        ).status_code
        == 403
    )

    # Shootout blocked on GROUP match
    group_matches = client.get(f"/api/v1/seasons/{active_season['id']}/matches").json()
    assert (
        client.patch(
            f"/api/v1/admin/matches/{group_matches[0]['id']}/shootout",
            headers=md_headers,
            json={"home_penalties": 3, "away_penalties": 2},
        ).status_code
        == 400
    )

    # Finish all group matches using MATCHDAY operator
    for m in group_matches:
        if m["status"] != "FULL_TIME":
            assert (
                client.patch(
                    f"/api/v1/admin/matches/{m['id']}/phase",
                    headers=md_headers,
                    json={"status": "FULL_TIME"},
                ).status_code
                == 200
            )

    # MATCHDAY operator generates Semi-Finals
    sf_res = client.post(
        f"/api/v1/admin/seasons/{active_season['id']}/generate-semifinals",
        headers=md_headers,
    )
    assert sf_res.status_code == 200
    sf1, sf2 = sf_res.json()
    assert [sf1["match_number"], sf2["match_number"]] == [5, 6]

    # SF1 ends 1-0 (home wins in regular time)
    client.post(
        f"/api/v1/admin/matches/{sf1['id']}/events",
        headers=md_headers,
        json={"team_id": sf1["home_team"]["id"], "event_type": "GOAL", "minute": 20},
    )
    # Shootout rejected when score is not drawn
    assert (
        client.patch(
            f"/api/v1/admin/matches/{sf1['id']}/shootout",
            headers=md_headers,
            json={"home_penalties": 1, "away_penalties": 0},
        ).status_code
        == 400
    )
    sf1_ft = client.patch(
        f"/api/v1/admin/matches/{sf1['id']}/phase",
        headers=md_headers,
        json={"status": "FULL_TIME"},
    ).json()
    assert sf1_ft["winner_team_id"] == sf1["home_team"]["id"]

    # SF2 ends 0-0 (draw) -> cannot generate Final yet
    sf2_ft = client.patch(
        f"/api/v1/admin/matches/{sf2['id']}/phase",
        headers=md_headers,
        json={"status": "FULL_TIME"},
    ).json()
    assert sf2_ft["winner_team_id"] is None
    assert (
        client.post(
            f"/api/v1/admin/seasons/{active_season['id']}/generate-final",
            headers=md_headers,
        ).status_code
        == 400
    )

    # Tied shootout (5-5) still blocks Final until winner is chosen by toss or shootout
    tied_so = client.patch(
        f"/api/v1/admin/matches/{sf2['id']}/shootout",
        headers=md_headers,
        json={"home_penalties": 5, "away_penalties": 5},
    ).json()
    assert tied_so["winner_team_id"] is None
    assert (
        client.post(
            f"/api/v1/admin/seasons/{active_season['id']}/generate-final",
            headers=md_headers,
        ).status_code
        == 400
    )

    # Toss winner must be one of the two teams in the match
    assert (
        client.patch(
            f"/api/v1/admin/matches/{sf2['id']}/shootout",
            headers=md_headers,
            json={"home_penalties": 5, "away_penalties": 5, "toss_winner_team_id": 999999},
        ).status_code
        == 400
    )

    # Select toss winner while score & shootout are tied (5-5) -> resolves winner
    toss_decided = client.patch(
        f"/api/v1/admin/matches/{sf2['id']}/shootout",
        headers=md_headers,
        json={
            "home_penalties": 5,
            "away_penalties": 5,
            "toss_winner_team_id": sf2["home_team"]["id"],
        },
    ).json()
    assert toss_decided["toss_winner_team_id"] == sf2["home_team"]["id"]
    assert toss_decided["winner_team_id"] == sf2["home_team"]["id"]

    # Advancing shootout to non-tied (5-6) automatically clears toss winner
    sf2_decided = client.patch(
        f"/api/v1/admin/matches/{sf2['id']}/shootout",
        headers=md_headers,
        json={"home_penalties": 5, "away_penalties": 6},
    ).json()
    assert sf2_decided["home_penalties"] == 5
    assert sf2_decided["away_penalties"] == 6
    assert sf2_decided["toss_winner_team_id"] is None
    assert sf2_decided["winner_team_id"] == sf2["away_team"]["id"]

    # Cannot pick toss winner when shootout is not tied (5-6)
    assert (
        client.patch(
            f"/api/v1/admin/matches/{sf2['id']}/shootout",
            headers=md_headers,
            json={
                "home_penalties": 5,
                "away_penalties": 6,
                "toss_winner_team_id": sf2["home_team"]["id"],
            },
        ).status_code
        == 400
    )

    # Generate Final succeeds for MATCHDAY operator and creates 3rd Place (#7) + Final (#8) by default
    final_res = client.post(
        f"/api/v1/admin/seasons/{active_season['id']}/generate-final",
        headers=md_headers,
    )
    assert final_res.status_code == 200
    final_match = final_res.json()
    assert final_match["stage"] == "FINAL"
    assert final_match["match_number"] == 8
    assert final_match["home_team"]["id"] == sf1["home_team"]["id"]
    assert final_match["away_team"]["id"] == sf2["away_team"]["id"]

    all_matches = client.get(f"/api/v1/seasons/{active_season['id']}/matches").json()
    third_place_matches = [m for m in all_matches if m["stage"] == "THIRD_PLACE"]
    assert len(third_place_matches) == 1
    tp_match = third_place_matches[0]
    assert tp_match["match_number"] == 7
    assert tp_match["home_team"]["id"] == sf1["away_team"]["id"]
    assert tp_match["away_team"]["id"] == sf2["home_team"]["id"]

    # Penalty shootout is supported on 3rd Place match too
    tp_so = client.patch(
        f"/api/v1/admin/matches/{tp_match['id']}/shootout",
        headers=md_headers,
        json={"home_penalties": 4, "away_penalties": 3},
    )
    assert tp_so.status_code == 200
    assert tp_so.json()["home_penalties"] == 4

    # Duplicate Final and duplicate 3rd Place generation blocked
    assert (
        client.post(
            f"/api/v1/admin/seasons/{active_season['id']}/generate-final",
            headers=md_headers,
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/v1/admin/seasons/{active_season['id']}/generate-third-place",
            headers=md_headers,
        ).status_code
        == 400
    )

    # If Admin deletes both Final and 3rd Place, generating Final with include_third_place=False creates only Final (#7)
    assert client.delete(f"/api/v1/admin/matches/{final_match['id']}", headers=admin_headers).status_code == 204
    assert client.delete(f"/api/v1/admin/matches/{tp_match['id']}", headers=admin_headers).status_code == 204
    final_only_res = client.post(
        f"/api/v1/admin/seasons/{active_season['id']}/generate-final",
        headers=md_headers,
        json={"include_third_place": False},
    )
    assert final_only_res.status_code == 200
    assert final_only_res.json()["match_number"] == 7
    assert (
        len([m for m in client.get(f"/api/v1/seasons/{active_season['id']}/matches").json() if m["stage"] == "THIRD_PLACE"])
        == 0
    )

    # 3rd Place match can also be generated separately afterwards
    tp_only_res = client.post(
        f"/api/v1/admin/seasons/{active_season['id']}/generate-third-place",
        headers=md_headers,
    )
    assert tp_only_res.status_code == 200
    assert tp_only_res.json()["stage"] == "THIRD_PLACE"
    assert tp_only_res.json()["home_team"]["id"] == sf1["away_team"]["id"]
    assert tp_only_res.json()["away_team"]["id"] == sf2["home_team"]["id"]

    # Matchday controller is locked out of GROUP matches (since Semi-Finals exist) and SEMI_FINAL matches (since Final/3rd Place exist)
    group_match = [
        m
        for m in client.get(f"/api/v1/seasons/{active_season['id']}/matches").json()
        if m["stage"] == "GROUP"
    ][0]
    assert (
        client.patch(
            f"/api/v1/admin/matches/{group_match['id']}/phase",
            headers=md_headers,
            json={"status": "HALF_TIME"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/matches/{group_match['id']}/events",
            headers=md_headers,
            json={"team_id": group_match["home_team"]["id"], "event_type": "GOAL", "minute": 10},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/matches/{sf2['id']}/events",
            headers=md_headers,
            json={"team_id": sf2["home_team"]["id"], "event_type": "GOAL", "minute": 90},
        ).status_code
        == 403
    )

    # Main admin can still edit locked matches; late goal in a drawn shootout match resets stale penalties to 0-0
    ev = client.post(
        f"/api/v1/admin/matches/{sf2['id']}/events",
        headers=admin_headers,
        json={"team_id": sf2["home_team"]["id"], "event_type": "GOAL", "minute": 90},
    ).json()
    assert ev["home_penalties"] == 0
    assert ev["away_penalties"] == 0
    assert ev["winner_team_id"] == sf2["home_team"]["id"]

    # Main admin can delete a season (matchday controller cannot)
    assert (
        client.delete(
            f"/api/v1/admin/seasons/{inactive_season['id']}", headers=md_headers
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/admin/seasons/{inactive_season['id']}", headers=admin_headers
        ).status_code
        == 204
    )
    season_ids = [s["id"] for s in client.get("/api/v1/seasons").json()]
    assert inactive_season["id"] not in season_ids


def test_telemetry_ping_and_admin_app_stats(client):
    admin_headers = get_admin_headers(client)
    # Requires admin auth
    assert client.get("/api/v1/admin/app-stats").status_code == 401

    # Browser visit from Android
    res1 = client.post(
        "/api/v1/telemetry/ping",
        json={"client_id": "dev-android-1", "mode": "browser", "platform": "android", "event": "visit"},
    )
    assert res1.status_code == 200

    # Same Android device installs the app
    res2 = client.post(
        "/api/v1/telemetry/ping",
        json={"client_id": "dev-android-1", "mode": "installed", "platform": "android", "event": "installed"},
    )
    assert res2.status_code == 200

    # Browser visit from iOS
    res3 = client.post(
        "/api/v1/telemetry/ping",
        json={"client_id": "dev-ios-1", "mode": "browser", "platform": "ios", "event": "visit"},
    )
    assert res3.status_code == 200

    # Installed visit from iOS Home Screen
    res4 = client.post(
        "/api/v1/telemetry/ping",
        json={"client_id": "dev-ios-pwa-1", "mode": "installed", "platform": "ios", "event": "visit"},
    )
    assert res4.status_code == 200

    stats = client.get("/api/v1/admin/app-stats", headers=admin_headers)
    assert stats.status_code == 200
    data = stats.json()
    assert data["total_unique_users"] == 3
    assert data["installed_users"] == 2
    assert data["browser_only_users"] == 1
    assert data["active_today"] == 3
    assert data["installed_android"] == 1
    assert data["installed_ios"] == 1
    assert data["browser_ios"] == 1
