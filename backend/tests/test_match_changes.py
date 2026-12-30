import copy
import json

import pytest
from fastapi.testclient import TestClient

from backend.app import db, services
from backend.app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, 'DB_PATH', tmp_path / 'match-changes.db')
    with TestClient(app) as client:
        client.post('/api/auth/register', json={'name': 'Técnico', 'email': 'tecnico@example.com', 'password': 'teste-seguro-123'})
        yield client


def payload(match, side=0):
    team = match['home'] if side == 0 else match['away']
    field = match['frame']['fields'][side]
    return {'team_id': team['id'], 'expected_minute': match['minute'], 'formation': '4-4-2', 'mentality': 'Ofensiva', 'attack_strategy': 'Pelas pontas', 'defense_strategy': 'Bloco baixo', 'lineup': [next((p['id'] for p in field if p['slot'] == slot), None) for slot in range(11)], 'manual_control': True}


def test_changes_require_pause_preserve_history_and_affect_future(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    match = client.post('/api/matches/1/start').json()
    change = payload(match)
    assert client.post('/api/matches/1/changes', json=change).status_code == 409
    clock[0] += 12
    match = client.post('/api/matches/1/control', json={'action': 'pause'}).json()
    with db.connection() as conn:
        before = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()['simulation'])
    change = payload(match)
    team = match['home']
    played = set(team['lineup']) | {e['player_id'] for e in match['events'] if e['type'] == 'substitution' and e['team_id'] == team['id']}
    reserve = next(p for p in team['players'] if p['id'] not in played and p['position'] != 'GOL')
    slot = next(p['slot'] for p in match['frame']['fields'][0] if p['slot'] != 0)
    outgoing = change['lineup'][slot]
    change['lineup'][slot] = reserve['id']
    response = client.post('/api/matches/1/changes', json=change)
    assert response.status_code == 200, response.text
    updated = response.json()
    assert updated['paused'] == 1 and updated['minute'] == match['minute']
    assert updated['frame']['score'] == match['frame']['score']
    assert updated['home']['formation'] == '4-4-2'
    assert updated['home']['attack_strategy'] == 'Pelas pontas'
    assert reserve['id'] in {p['id'] for p in updated['frame']['fields'][0]}
    assert outgoing not in {p['id'] for p in updated['frame']['fields'][0]}
    assert any(e.get('manual') and e['player_id'] == reserve['id'] for e in updated['events'])
    with db.connection() as conn:
        after = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()['simulation'])
    assert after['frames'][:match['minute']] == before['frames'][:match['minute']]
    assert all(f['tactics'][0]['formation'] == '4-4-2' for f in after['frames'][match['minute']:])
    for event in after['events']:
        if event['type'] == 'substitution' and event['team_id'] == team['id'] and event['minute'] > match['minute']:
            assert any(e['type'] == 'injury' and e['player_id'] == event['out_id'] and e['minute'] == event['minute'] for e in after['events'])
    # A substituted player can never return, including after a reload.
    stale = payload(client.get('/api/matches/1').json())
    stale['lineup'][slot] = outgoing
    assert client.post('/api/matches/1/changes', json=stale).status_code == 422
    duplicate = copy.deepcopy(change)
    duplicate['lineup'][2] = duplicate['lineup'][1]
    assert client.post('/api/matches/1/changes', json=duplicate).status_code == 422
    client.post('/api/matches/1/control', json={'action': 'finish'})
    assert client.post('/api/matches/1/changes', json=change).status_code == 409


def test_penalties_have_preparation_and_longer_persistent_clock(client, monkeypatch):
    from backend.app.simulator import simulate
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    # Find a regulation draw. An aggregate now changes the coach's substitutions.
    for seed in range(42, 100):
        base = simulate(*teams, seed=seed)
        score = base['frames'][-1]['score']
        if score[0] == score[1]:
            break
    else:
        pytest.fail('No regulation draw found for the shootout clock fixture')
    result = simulate(*teams, seed=seed, knockout=True)
    assert result['shootout'] is not None
    ready = [e for e in result['events'] if e['type'] == 'shootout_ready']
    shots = [e for e in result['events'] if e['type'] in {'shootout_goal', 'shootout_miss'}]
    assert len(ready) == len(shots) >= 6
    for preparation, shot in zip(ready, shots):
        assert preparation['minute'] + 1 == shot['minute']
        frame = result['frames'][preparation['minute']]
        assert frame['tracking']['penalty']['converted'] is None
        assert 'shot_lane' not in frame['tracking']['penalty']
        assert 'keeper_lane' not in frame['tracking']['penalty']
        detail = result['frames'][shot['minute']]['tracking']['penalty']
        assert detail['taker_id'] == shot['player_id']
        assert detail['shot_height'] in ('low', 'mid', 'high')
        assert (detail['outcome'] == 'goal') == (shot['type'] == 'shootout_goal')
        if detail['outcome'] == 'save':
            assert detail['shot_lane'] == detail['keeper_lane']
        if detail['outcome'] == 'goal':
            assert detail['shot_lane'] != detail['keeper_lane']
        assert frame['playback_seconds'] >= 4.5
        assert result['frames'][shot['minute']]['playback_seconds'] >= 3.5
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    client.post('/api/matches/1/start')
    minute = ready[0]['minute']
    with db.connection(write=True) as conn:
        conn.execute('UPDATE matches SET simulation=?,duration=?,minute=?,elapsed=?,anchor=?,speed=1 WHERE id=1', (json.dumps(result), result['duration'], minute, minute, clock[0]))
    clock[0] += 0.5
    before = client.get('/api/matches/1').json()
    assert before['minute'] == minute
    assert not any('kick' in e for e in before['events'] if e['type'].startswith('shootout'))
    assert before['step_seconds'] >= 4.5
    clock[0] += before['step_seconds'] - .4
    after = client.get('/api/matches/1').json()
    assert after['minute'] == minute + 1
    assert after['events'][-1]['kick'] == after['frame']['tracking']['penalty']
    with db.connection(write=True) as conn:
        conn.execute('UPDATE matches SET minute=?,elapsed=?,anchor=?,speed=10 WHERE id=1', (minute, minute, clock[0]))
    clock[0] += before['step_seconds'] - .1
    assert client.get('/api/matches/1').json()['minute'] == minute
    clock[0] += 0.2
    assert client.get('/api/matches/1').json()['minute'] == minute + 1


def test_change_rejects_six_substitutions_and_replacing_an_expulsion(client):
    client.post('/api/matches/1/start')
    match = client.post('/api/matches/1/control', json={'action': 'pause'}).json()
    change = payload(match)
    reserves = [p['id'] for p in match['home']['players'] if p['id'] not in match['home']['lineup'] and p['position'] != 'GOL']
    change['lineup'][1:7] = reserves[:6]
    assert client.post('/api/matches/1/changes', json=change).status_code == 422
    with db.connection(write=True) as conn:
        sim = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()['simulation'])
        sim['frames'][match['minute']]['fields'][0].pop(1)
        conn.execute('UPDATE matches SET simulation=? WHERE id=1', (json.dumps(sim),))
    # The original eleven cannot be restored when only ten remain on the field.
    assert client.post('/api/matches/1/changes', json=payload(match)).status_code == 422


def test_actions_match_the_paths_and_full_pitch_teams(client):
    from backend.app.simulator import simulate
    from backend.app.tracking import distance
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    result = simulate(*teams, seed=42)
    types = set()
    for f in result['frames']:
        tracking = f['tracking']
        actions, route = tracking['actions'], tracking['path']
        if not actions:
            continue
        assert len(actions) == len(route) - 1
        for i, action in enumerate(actions):
            types.add(action['kind'])
            side = int(action['team_id'] == teams[1]['id'])
            own = {p['id'] for p in f['fields'][side]}
            assert action['distance'] == distance(route[i], route[i + 1])
            if action['kind'] == 'pass':
                assert action['from_id'] in own and action['to_id'] in own
                assert action['from_id'] != action['to_id']
                assert route[i + 1]['player_id'] == action['to_id']
                if i:
                    assert actions[i - 1]['to_id'] == action['from_id']
            if action['kind'] == 'save':
                assert action['to_id'] in {p['id'] for p in f['fields'][1-side] if p['slot'] == 0}
    assert {'pass', 'save', 'shot', 'tackle'} <= types


def test_batch_tactics_and_resume_are_atomic(client):
    client.post('/api/matches/1/start')
    match = client.post('/api/matches/1/control', json={'action': 'pause'}).json()
    changes = [payload(match, side) for side in range(2)]
    invalid = copy.deepcopy(changes)
    invalid[1]['lineup'][2] = invalid[1]['lineup'][1]
    url = '/api/matches/1/changes?resume=true'
    assert client.post(url, json=invalid).status_code == 422
    same = client.get('/api/matches/1').json()
    assert same['paused'] and same['events'] == match['events']
    updated = client.post(url, json=changes).json()
    assert not updated['paused']
    assert updated['home']['formation'] == updated['away']['formation'] == '4-4-2'
    assert updated['frame']['tracking'] == match['frame']['tracking']
    assert len([e for e in updated['events'] if e['type'] == 'tactical_change']) == 2
