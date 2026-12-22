import copy
import json
import sqlite3
from pathlib import Path

import pytest

from backend.app import db, services
from backend.app.migrations import upgrade
from backend.app.ratings import rate_players
from backend.app.simulator import simulate
from backend.tests.test_soccerls import client


def create(client, **kwargs):
    payload = {"name": "Copa das Possibilidades", "team_ids": [1, 2, 3, 4], "injuries_enabled": False, **kwargs}
    response = client.post("/api/leagues", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def finish_next(client, league):
    mid = league["next_match_id"]
    started = client.post(f"/api/matches/{mid}/start")
    assert started.status_code == 200, started.text
    result = client.post(f"/api/matches/{mid}/control", json={"action": "finish"})
    assert result.status_code == 200, result.text
    return client.get(f'/api/leagues/{league["id"]}').json(), result.json()


@pytest.mark.parametrize("format,expected", [("league", 12), ("knockout", 3), ("groups_knockout", 5)])
def test_complete_formats_generate_fixtures_and_honors_once(client, format, expected):
    league = create(client, format=format)
    game_ids = set()
    while league["next_match_id"]:
        assert league["next_match_id"] not in game_ids
        game_ids.add(league["next_match_id"])
        league, match = finish_next(client, league)
        assert match["player_ratings"]
        assert all(1 <= p["rating"] <= 10 for p in match["player_ratings"])
        if match["stage"] == "knockout":
            assert match["winner_id"] in [match["home_id"], match["away_id"]]
    assert len(game_ids) == expected == league["finished_matches"] == league["total_matches"]
    assert league["status"] == "finished"
    assert league["honors"]["champion"]["id"] != league["honors"]["runner_up"]["id"]
    for _ in range(2):
        hall = client.get("/api/hall").json()
        assert len([entry for entry in hall if entry["id"] == league["id"]]) == 1
        current = client.get(f'/api/leagues/{league["id"]}').json()
        assert len(current["matches"]) == expected
    assert sum(p["motm"] for p in league["players"]) == expected
    assert sum(p["goals"] for p in league["players"]) == league["total_goals"]
    assert all(p["average_rating"] > 0 for p in league["players"] if p["appearances"])


def test_new_editions_preserve_old_results_and_start_fresh(client):
    first = create(client, format="knockout", primary_color="#dd8844", secondary_color="#39223b", scope="Continental", continent="Europa")
    while first["next_match_id"]:
        first, _ = finish_next(client, first)
    original = copy.deepcopy(first)
    second = create(client, competition_id=first["competition_id"], name=first["name"], format="groups_knockout", yellow_limit=5)
    assert second["edition"] == 2
    assert second["competition_id"] == first["competition_id"]
    assert second["discipline"] == [] and second["finished_matches"] == 0 and second["honors"] is None
    assert client.get(f'/api/leagues/{first["id"]}').json()["matches"] == original["matches"]
    hall = client.get(f'/api/hall?competition_id={first["competition_id"]}').json()
    assert len(hall) == 1 and hall[0]["edition"] == 1
    assert hall[0]["primary_color"] == "#638cff"
    assert hall[0]["secondary_color"] == "#101d53"
    assert hall[0]["continent"] == "Europa"


def test_custom_cards_and_injuries_have_distinct_recovery_rules(client):
    league = create(client, team_ids=[1,2], double_round=True, yellow_limit=2, red_suspension=3, injury_min_rounds=2, injury_max_rounds=4)
    players = client.get("/api/bootstrap").json()["teams"][0]["players"]
    mid = league["matches"][0]["id"]
    def event(kind, index, **extra):
        return {"type": kind, "minute": 20, "team_id": 1, "player_id": players[index]["id"], "player_name": players[index]["name"], **extra}
    events = [event("yellow",1),event("yellow",1),event("red",2),event("injury",3,rounds_out=3)]
    with db.connection(write=True) as conn:
        conn.execute("UPDATE matches SET status='finished', events=? WHERE id=?", (json.dumps(events),mid))
        states = {p["player_id"]:p for p in services.discipline(conn, league["id"], target_round=2)}
        assert states[players[1]["id"]]["games"] == 1
        assert states[players[2]["id"]]["games"] == 3
        assert states[players[3]["id"]]["injury_rounds"] == 3
        assert states[players[3]["id"]]["return_round"] == 5
        game = conn.execute("SELECT * FROM matches WHERE league_id=? AND status='scheduled'", (league["id"],)).fetchone()
        eligible = services.match_teams(conn, dict(game))
        team = next(t for t in eligible if t["id"] == 1)
        for index in (1,2,3): assert players[index]["id"] not in team["lineup"]
        recovered = {p["player_id"]:p for p in services.discipline(conn, league["id"], target_round=5)}
        assert recovered[players[3]["id"]]["injury_rounds"] == 0
        assert recovered[players[2]["id"]]["games"] == 3  # Skipping rounds does not serve a suspension.


def test_availability_is_separated_by_edition(client):
    league = create(client)
    status = client.get("/api/teams/1/availability").json()
    assert len(status) == 2
    edition = next(e for e in status if e["league_id"] == league["id"])
    assert all(p["available"] for p in edition["players"])
    assert len(client.get(f'/api/teams/1/availability?league_id={league["id"]}').json()) == 1


def test_shootout_is_separate_from_goals_and_revealed_incrementally(client):
    teams = client.get("/api/bootstrap").json()["teams"][:2]
    result = next(simulate(*teams, seed=seed, knockout=True, rules={"injuries_enabled":False}) for seed in range(100) if simulate(*teams, seed=seed, knockout=True, rules={"injuries_enabled":False})["shootout"])
    assert result["shootout"][0] != result["shootout"][1]
    assert len(result["frames"]) == result["duration"] + 1
    assert sum(result["frames"][-1]["score"]) == sum(e["type"] == "goal" for e in result["events"])
    start = next(e["minute"] for e in result["events"] if e["type"] == "shootout_start")
    assert all("shootout" not in frame for frame in result["frames"][:start])
    assert result["events"][-1]["type"] == "fulltime"
    assert sum(p["goals"] for p in result["player_ratings"]) == sum(result["frames"][-1]["score"])


def test_ratings_use_only_played_minutes_and_actions(client):
    teams = client.get("/api/bootstrap").json()["teams"][:2]
    scorer, unused = teams[0]["players"][9], teams[0]["players"][20]
    events = [{"minute":70,"type":"goal","team_id":teams[0]["id"],"player_id":scorer["id"]}]
    early = rate_players(teams, events, 20, [0,0])
    late = rate_players(teams, events, 90, [1,0])
    assert all(p["id"] != unused["id"] for p in late)
    assert next(p for p in late if p["id"] == scorer["id"])["rating"] > next(p for p in early if p["id"] == scorer["id"])["rating"]


def test_strategies_influence_possession_fatigue_and_shots(client):
    home, away = client.get("/api/bootstrap").json()["teams"][:2]
    baseline = simulate(home, away, seed=42, rules={"injuries_enabled":False})
    home = {**home, "attack_strategy":"Posse de bola", "defense_strategy":"Pressão alta"}
    pressure = simulate(home, away, seed=42, rules={"injuries_enabled":False})
    assert pressure["frames"][-1]["stats"][0]["possession"] > baseline["frames"][-1]["stats"][0]["possession"]
    assert pressure["frames"][40]["fields"][0][0]["energy"] < baseline["frames"][40]["fields"][0][0]["energy"]


@pytest.mark.parametrize("changes", [{"format":"knockout","team_ids":[1,2,3]},{"format":"groups_knockout","group_count":3},{"yellow_limit":0},{"injury_min_rounds":4,"injury_max_rounds":2},{"primary_color":"bad"},{"logo":"data:image/png;base64,AAAA"}])
def test_competition_validation(client, changes):
    response = client.post("/api/leagues", json={"name":"Liga inválida", "team_ids":[1,2,3,4], **changes})
    assert response.status_code == 422


def test_national_league_accepts_only_teams_from_its_country(client):
    team = next(item for item in client.get("/api/bootstrap").json()["teams"] if item["id"] == 1)
    assert client.put("/api/teams/1", json={**team, "country": "Argentina"}).status_code == 200
    blocked = client.post("/api/leagues", json={"name": "Liga nacional", "team_ids": [1, 2], "scope": "Nacional", "country": "Brasil"})
    assert blocked.status_code == 422
    allowed = client.post("/api/leagues", json={"name": "Copa aberta", "team_ids": [1, 2], "scope": "Internacional", "country": "Brasil"})
    assert allowed.status_code == 201, allowed.text
    assert client.put("/api/teams/1", json=team).status_code == 200


def test_settings_keep_standard_colors_and_protect_rules(client):
    league = create(client)
    response = client.put(f'/api/leagues/{league["id"]}',json={**league,"primary_color":"#ff4466"})
    assert response.status_code == 200
    assert response.json()["primary_color"] == "#638cff"
    assert client.post(f'/api/matches/{league["next_match_id"]}/start').status_code == 200
    response = client.put(f'/api/leagues/{league["id"]}',json={**league,"yellow_limit":6})
    assert response.status_code == 409


def test_migration_is_repeatable_and_preserves_legacy_teams(client):
    with db.connection(write=True) as conn:
        before = conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0]
        upgrade(conn); upgrade(conn)
        assert conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0] == before
        assert conn.execute("SELECT COUNT(*) FROM competitions").fetchone()[0] == 1
        assert json.loads(conn.execute("SELECT data FROM teams WHERE id=1").fetchone()[0])["country"] == "Brasil"


def test_legacy_schema_is_upgraded_without_losing_results(client):
    team = client.get("/api/bootstrap").json()["teams"][0]
    for field in ("country", "attack_strategy", "defense_strategy"):
        team.pop(field)
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript("CREATE TABLE teams(id INTEGER PRIMARY KEY, name TEXT, data TEXT); CREATE TABLE leagues(id INTEGER PRIMARY KEY, name TEXT, double_round INTEGER); CREATE TABLE league_teams(league_id INTEGER, team_id INTEGER); CREATE TABLE matches(id INTEGER PRIMARY KEY, home_score INTEGER, away_score INTEGER);")
    conn.execute("INSERT INTO teams VALUES (1, 'Aurora FC', ?)", (json.dumps(team),))
    conn.execute("INSERT INTO leagues VALUES (7, 'Liga antiga', 1)")
    conn.execute("INSERT INTO matches VALUES (77, 3, 1)")
    upgrade(conn)
    upgrade(conn)
    assert tuple(conn.execute("SELECT id, home_score, away_score FROM matches").fetchone()) == (77,3,1)
    league = conn.execute("SELECT * FROM leagues").fetchone()
    assert league["edition"] == 1 and league["competition_id"]
    assert json.loads(league["settings"])["format"] == "league"
    assert json.loads(conn.execute("SELECT data FROM teams").fetchone()[0])["country"] == "Brasil"
    conn.close()


def test_multiple_qualifiers_cross_groups_and_progress_to_a_single_champion(client):
    template = client.get("/api/bootstrap").json()["teams"][0]
    ids = [1,2,3,4]
    for index in range(4):
        clone = copy.deepcopy(template)
        clone["name"] = f"Clube extra {index}"
        mapping = {p['id']: f'extra-{index}-{p["id"]}' for p in clone['players']}
        for player in clone['players']:
            player['id'] = mapping[player['id']]
        clone['lineup'] = [mapping[pid] if pid else None for pid in clone['lineup']]
        response = client.post("/api/teams", json=clone)
        assert response.status_code == 201
        ids.append(response.json()["id"])
    league = create(client, format="groups_knockout", team_ids=ids, double_round=False, group_count=2, advance_per_group=2)
    assert league["total_matches"] == 15
    while not league["bracket"]:
        league, _ = finish_next(client, league)
    ranked = {group["name"]: [row["team_id"] for row in group["standings"][:2]] for group in league["groups"]}
    pairs = [{m["home_id"],m["away_id"]} for m in league["bracket"][0]["matches"]]
    assert {ranked["A"][0],ranked["B"][1]} in pairs
    assert {ranked["A"][1],ranked["B"][0]} in pairs
    tables_before = league["groups"]
    while league["next_match_id"]:
        league, _ = finish_next(client, league)
    assert league["groups"] == tables_before
    assert league["honors"] and league["finished_matches"] == 15
