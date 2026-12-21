import copy
import itertools
import json
from collections import Counter

import pytest
from fastapi.testclient import TestClient

from backend.app import db, services
from backend.app.constants import FORMATIONS
from backend.app.main import app
from backend.app.schemas import Team
from backend.app.simulator import calendar, eligible_team, simulate


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.db")
    with TestClient(app) as test_client:
        response = test_client.post('/api/auth/register', json={"name": "Teste", "email": "teste@example.com", "password": "senha-teste-123"})
        assert response.status_code == 201, response.text
        yield test_client


@pytest.mark.parametrize("count", [2, 3, 4, 5, 6, 7, 8, 9, 11, 16, 20, 39, 40])
@pytest.mark.parametrize("double", [False, True])
def test_round_robin_has_every_pair_and_no_double_booking(count, double):
    rounds = calendar(list(range(1, count + 1)), double)
    assert len(rounds) == (count - 1 if count % 2 == 0 else count) * (2 if double else 1)
    pairs = Counter()
    directed = Counter()
    for games in rounds:
        participants = list(itertools.chain.from_iterable(games))
        assert len(participants) == len(set(participants))
        for home, away in games:
            assert home != away
            pairs[tuple(sorted((home, away)))] += 1
            directed[(home, away)] += 1
    assert len(pairs) == count * (count - 1) // 2
    assert set(pairs.values()) == {2 if double else 1}
    if double:
        assert set(directed.values()) == {1}


def test_demo_is_ready_and_seeding_is_idempotent(client):
    data = client.get("/api/bootstrap").json()
    assert len(data["teams"]) == 4
    assert len(data["leagues"]) == 1
    for team in data["teams"]:
        assert len(team["players"]) == 23
        assert len(set(team["lineup"])) == 11
        assert sum(p["captain"] for p in team["players"]) == 1
        assert sorted(p["penalty_order"] for p in team["players"] if p["penalty_order"]) == [1, 2, 3]
        assert not team["ready_error"]
    from backend.app.seed import seed_database
    with db.connection(write=True) as conn:
        seed_database(conn)
    assert len(client.get("/api/bootstrap").json()["teams"]) == 4


def test_fatigue_is_match_specific_monotonic_and_ignores_legacy_stamina(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    original = simulate(*teams, seed=735)
    assert simulate(*teams, seed=735) == original
    other = simulate(*teams, seed=736)
    for team in teams:
        for player in team['players']:
            player['stamina'] = 1
    assert simulate(*teams, seed=735) == original
    for team in teams:
        for player in team['players']:
            player['stamina'] = 99
    assert simulate(*teams, seed=735) == original
    assert original['frames'][40]['fields'] != other['frames'][40]['fields']
    energies = [p['energy'] for p in original['frames'][40]['fields'][0] if p['slot'] != 0]
    assert len(set(energies)) > 1
    for side in range(2):
        previous = {}
        for frame in original['frames']:
            for entry in frame['fields'][side]:
                assert 45 <= entry['energy'] <= 100
                if entry['id'] in previous:
                    assert entry['energy'] <= previous[entry['id']]
                else:
                    assert entry['energy'] == 100
                previous[entry['id']] = entry['energy']
    response = client.put('/api/teams/1', json=teams[0])
    assert response.status_code == 200
    assert all('stamina' not in p for p in response.json()['players'])


def test_tracking_respects_active_players_events_and_does_not_leak_future(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    simulation = simulate(*teams, seed=42)
    for frame in simulation['frames']:
        tracking = frame['tracking']
        assert tracking['possession_team_id'] in {teams[0]['id'], teams[1]['id']}
        for field in frame['fields']:
            assert len({p['id'] for p in field}) == len(field)
            for player in field:
                assert 0 <= player['x'] <= 100 and 0 <= player['y'] <= 100
        if tracking['carrier_id']:
            side = 0 if tracking['possession_team_id'] == teams[0]['id'] else 1
            assert tracking['carrier_id'] in {p['id'] for p in frame['fields'][side]}
        assert tracking['ball'] == tracking['path'][-1]
        assert all(0 <= p['x'] <= 100 and 0 <= p['y'] <= 100 for p in tracking['path'])
        if tracking['event_type'] == 'goal':
            assert tracking['ball']['x'] in {0, 100}
            assert any(e['type'] == 'goal' and e['minute'] == frame['minute'] for e in simulation['events'])
    started = client.post('/api/matches/1/start').json()
    assert all(f['minute'] <= started['minute'] for f in started['tracking_frames'])
    paused = client.post('/api/matches/1/control', json={'action': 'pause'}).json()
    assert client.get('/api/matches/1').json()['frame']['tracking'] == paused['frame']['tracking']
    # Existing saved matches gain tracking without changing their results.
    with db.connection(write=True) as conn:
        row = conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()
        old = json.loads(row['simulation'])
        original_score = old['frames'][-1]['score']
        for frame in old['frames']:
            frame.pop('tracking', None)
        conn.execute('UPDATE matches SET simulation=? WHERE id=1', (json.dumps(old),))
    restored = client.get('/api/matches/1').json()
    assert 'tracking' in restored['frame']
    assert all(f['minute'] <= restored['minute'] for f in restored['tracking_frames'])
    with db.connection() as conn:
        saved = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()['simulation'])
        assert saved['frames'][-1]['score'] == original_score
        assert 'tracking' in saved['frames'][0]


def test_team_kits_persist_and_validate(client):
    payload = {"name": "Uniformes FC", "short_name": "UFC",
               "home_kit": {"design": "sash", "primary": "#e52939", "secondary": "#182342", "accent": "#ffcc00"},
               "away_kit": {"design": "stripes", "primary": "#ffffff", "secondary": "#1255cc", "accent": "#14213d"}}
    response = client.post('/api/teams', json=payload)
    assert response.status_code == 201, response.text
    team_id = response.json()['id']
    saved = next(t for t in client.get('/api/bootstrap').json()['teams'] if t['id'] == team_id)
    assert saved['home_kit'] == payload['home_kit']
    assert saved['away_kit'] == payload['away_kit']
    payload['away_kit']['design'] = 'chevron'
    assert client.put(f'/api/teams/{team_id}', json=payload).json()['away_kit']['design'] == 'chevron'
    payload['home_kit']['primary'] = 'invalid'
    assert client.put(f'/api/teams/{team_id}', json=payload).status_code == 422
    payload['home_kit']['primary'] = '#e52939'
    payload['home_kit']['design'] = 'unknown'
    assert client.put(f'/api/teams/{team_id}', json=payload).status_code == 422


def test_simulation_tracks_eligible_players_and_conserves_stats(client):
    teams = client.get("/api/bootstrap").json()["teams"]
    substitutions = reds = goals = 0
    for seed in range(70):
        simulation = simulate(teams[0], teams[1], seed=seed)
        assert len(simulation["frames"]) == simulation["duration"] + 1
        assert simulation["events"][-1]["type"] == "fulltime"
        active = [set(t["lineup"]) for t in teams[:2]]
        used = [set(ids) for ids in active]
        for event in simulation["events"]:
            if event["team_id"] is None:
                continue
            side = 0 if event["team_id"] == teams[0]["id"] else 1
            if event["type"] == "substitution":
                substitutions += 1
                assert event["out_id"] in active[side]
                assert event["player_id"] not in used[side]
                active[side].remove(event["out_id"])
                active[side].add(event["player_id"])
                used[side].add(event["player_id"])
            elif event["type"] == "red":
                reds += 1
                active[side].remove(event["player_id"])
            elif event["type"] == "goal":
                goals += 1
                assert event["player_id"] in active[side]
                if event.get("assist_id"):
                    assert event["assist_id"] in active[side]
                    assert event["assist_id"] != event["player_id"]
        final = simulation["frames"][-1]
        assert sum(final["score"]) == sum(e["type"] == "goal" for e in simulation["events"])
        assert sum(s["possession"] for s in final["stats"]) == 100
        for side, stats in enumerate(final["stats"]):
            assert stats["substitutions"] <= 5
            assert stats["shots"] >= stats["on_target"] >= final["score"][side]
            assert len({p["id"] for p in final["fields"][side]}) == len(final["fields"][side])
    assert substitutions > 200 and goals > 70 and reds > 0


def test_scoring_distribution_keeps_matches_tighter(client, monkeypatch):
    from backend.app import tracking
    # Tracking only renders the outcome and has its own independent RNG.
    monkeypatch.setattr(tracking, 'add_tracking', lambda result, *args, **kwargs: result)
    teams = client.get('/api/bootstrap').json()['teams']
    totals = []
    shots = []
    for seed in range(400):
        home = teams[seed % 4]
        away = teams[(seed % 4 + 1 + seed // 4 % 3) % 4]
        result = simulate(home, away, seed=seed)
        frame = result['frames'][-1]
        totals.append(sum(frame['score']))
        shots.append(sum(s['shots'] for s in frame['stats']))
    # Keep the combined score near two and a half goals without imposing a cap per match.
    assert 2.3 < sum(totals) / len(totals) < 2.7
    assert sum(g >= 6 for g in totals) / len(totals) < .04
    assert 20 < sum(shots) / len(shots) < 33
    assert 0 in totals and max(totals) >= 6


def test_better_squads_win_more_but_underdogs_can_win(client):
    teams = client.get("/api/bootstrap").json()["teams"][:2]
    for player in teams[0]["players"]:
        player["ability"] = 90
    for player in teams[1]["players"]:
        player["ability"] = 55
    strong_wins = weak_wins = 0
    goals_by_position = Counter()
    for seed in range(160):
        home, away = teams if seed % 2 else teams[::-1]
        result = simulate(home, away, seed=seed)
        score = result["frames"][-1]["score"]
        strong, weak = score if home["id"] == teams[0]["id"] else score[::-1]
        strong_wins += strong > weak
        weak_wins += weak > strong
        roster = {p["id"]: p for team in teams for p in team["players"]}
        for event in result["events"]:
            if event["type"] == "goal":
                goals_by_position[roster[event["player_id"]]["position"]] += 1
    assert strong_wins > 2 * weak_wins
    assert weak_wins > 0
    assert goals_by_position["ATA"] > goals_by_position["ZAG"]
    assert goals_by_position["GOL"] == 0


def test_validation_roster_captains_numbers_logos_and_goalkeeper(client):
    team = client.get("/api/bootstrap").json()["teams"][0]
    for change in ["captain", "number", "penalty", "goalkeeper", "logo", "lineup", "ability"]:
        invalid = copy.deepcopy(team)
        if change == "captain": invalid["players"][0]["captain"] = True
        elif change == "number": invalid["players"][0]["number"] = invalid["players"][1]["number"]
        elif change == "penalty": invalid["players"][0]["penalty_order"] = 1
        elif change == "goalkeeper": invalid["lineup"][0], invalid["lineup"][1] = invalid["lineup"][1], invalid["lineup"][0]
        elif change == "logo": invalid["logo"] = "data:image/png;base64,SGVsbG8="
        elif change == "lineup": invalid["lineup"][2] = invalid["lineup"][1]
        elif change == "ability": invalid["players"][0]["ability"] = 100
        response = client.put(f'/api/teams/{team["id"]}', json=invalid)
        assert response.status_code == 422, change
    too_many = copy.deepcopy(team)
    too_many["players"] = [dict(team["players"][0], id=f"p-{i}", number=i + 1) for i in range(51)]
    assert client.post("/api/teams", json=too_many).status_code == 422


def test_league_creation_requires_ready_unique_teams(client):
    draft = client.post("/api/teams", json={"name": "Time em preparação", "short_name": "TMP"})
    assert draft.status_code == 201
    assert client.post("/api/leagues", json={"name": "Liga teste", "team_ids": [1, draft.json()["id"]]}).status_code == 422
    assert client.post("/api/leagues", json={"name": "Liga teste", "team_ids": [1, 1]}).status_code == 422
    response = client.post("/api/leagues", json={"name": "Liga ímpar", "team_ids": [1, 2, 3], "double_round": True})
    assert response.status_code == 201
    assert response.json()["total_rounds"] == 6
    assert response.json()["total_matches"] == 6


def test_clock_pause_resume_reload_speed_and_hidden_future(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, "time", lambda: clock[0])
    league = client.get("/api/leagues/1").json()
    mid = league["next_match_id"]
    started = client.post(f"/api/matches/{mid}/start").json()
    assert started["minute"] == 0 and started["status"] == "live"
    assert all(e["minute"] == 0 for e in started["events"])
    assert "simulation" not in started and "snapshot" not in started
    # Isolate the regulation clock from intentionally longer penalty scenes.
    with db.connection(write=True) as conn:
        simulation = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=?', (mid,)).fetchone()['simulation'])
        for frame in simulation['frames']:
            frame['playback_seconds'] = 2
            frame.get('tracking', {}).pop('penalty', None)
            frame.pop('shootout', None)
        conn.execute('UPDATE matches SET simulation=? WHERE id=?', (json.dumps(simulation), mid))
    clock[0] += 17
    reloaded = client.get(f"/api/matches/{mid}").json()
    assert reloaded["minute"] == 8
    paused = client.post(f"/api/matches/{mid}/control", json={"action": "pause"}).json()
    assert paused["paused"]
    clock[0] += 30
    assert client.get(f"/api/matches/{mid}").json()["minute"] == 8
    client.post(f"/api/matches/{mid}/control", json={"action": "speed", "speed": 5})
    client.post(f"/api/matches/{mid}/control", json={"action": "resume"})
    clock[0] += 4
    assert client.get(f"/api/matches/{mid}").json()["minute"] == 18
    # Start is idempotent, and cannot reveal or regenerate the future.
    assert client.post(f"/api/matches/{mid}/start").json()["minute"] == 18
    result = client.post(f"/api/matches/{mid}/control", json={"action": "finish"}).json()
    assert result["status"] == "finished"
    assert result == client.get(f"/api/matches/{mid}").json()
    assert client.get("/api/leagues/1").json()["finished_matches"] == 1


def test_complete_championship_and_persistent_history(client):
    initial = client.get("/api/leagues/1").json()
    assert client.post(f'/api/matches/{initial["matches"][1]["id"]}/start').status_code == 409
    for match in initial["matches"]:
        started = client.post(f'/api/matches/{match["id"]}/start')
        assert started.status_code == 200, started.text
        result = client.post(f'/api/matches/{match["id"]}/control', json={"action": "finish"})
        assert result.status_code == 200
    league = client.get("/api/leagues/1").json()
    assert league["status"] == "finished"
    assert league["next_match_id"] is None
    assert league["finished_matches"] == league["total_matches"] == 12
    assert all(row["played"] == 6 for row in league["standings"])
    assert sum(row["gf"] for row in league["standings"]) == league["total_goals"]
    assert sum(row["gd"] for row in league["standings"]) == 0
    assert sum(p["goals"] for p in league["players"]) == league["total_goals"]
    repeated = client.get("/api/leagues/1").json()
    assert repeated["standings"] == league["standings"]
    assert client.delete("/api/teams/1").status_code == 409


def test_suspensions_are_served_and_replacements_are_eligible(client):
    teams = client.get("/api/bootstrap").json()["teams"]
    starter = teams[0]["lineup"][2]
    keeper = teams[0]["lineup"][0]
    adjusted = eligible_team(teams[0], {starter, keeper})
    assert starter not in adjusted["lineup"] and keeper not in adjusted["lineup"]
    goalie = next(p for p in adjusted["players"] if p["id"] == adjusted["lineup"][0])
    assert goalie["position"] == "GOL"
    assert len(set(adjusted["lineup"])) == 11
    # Fixed disciplinary history: suspended now, eligible after next team match.
    with db.connection(write=True) as conn:
        matches = conn.execute("SELECT * FROM matches WHERE home_id=1 OR away_id=1 ORDER BY round, id").fetchall()
        event = {"type": "red", "team_id": 1, "player_id": starter, "player_name": "Capitão", "minute": 30}
        conn.execute("UPDATE matches SET status='finished', events=? WHERE id=?", (json.dumps([event]), matches[0]["id"]))
        assert next(p for p in services.discipline(conn, 1) if p["player_id"] == starter)["games"] == 1
        conn.execute("UPDATE matches SET status='finished', events=? WHERE id=?", (json.dumps([]), matches[1]["id"]))
        assert next(p for p in services.discipline(conn, 1) if p["player_id"] == starter)["games"] == 0


def test_no_edits_during_live_match_and_logo_is_persisted(client):
    import base64
    import io
    from PIL import Image
    team = client.get("/api/bootstrap").json()["teams"][0]
    content = io.BytesIO()
    Image.new("RGB", (10, 10), "green").save(content, format="PNG")
    team["logo"] = "data:image/png;base64," + base64.b64encode(content.getvalue()).decode()
    assert client.put("/api/teams/1", json=team).status_code == 200
    assert client.get("/api/bootstrap").json()["teams"][0]["logo"] == team["logo"]
    client.post("/api/matches/1/start")
    assert client.put("/api/teams/1", json=team).status_code == 409
