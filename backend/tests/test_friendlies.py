import copy
import json

import pytest

from backend.app import db
from backend.app.migrations import upgrade
from backend.tests.test_soccerls import client


def friendly_payload(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    return {side: {'team_id': team['id'], **{key: team[key] for key in ('formation', 'lineup', 'mentality', 'attack_strategy', 'defense_strategy')}} for side, team in zip(('home', 'away'), teams)}


def test_friendly_uses_temporary_lineups_and_leaves_competitions_unchanged(client):
    before = client.get('/api/bootstrap').json()
    league_id = before['leagues'][0]['id']
    league_before = client.get(f'/api/leagues/{league_id}').json()
    payload = friendly_payload(client)
    home = before['teams'][0]
    reserve = next(p for p in home['players'] if p['position'] != 'GOL' and p['id'] not in home['lineup'])
    payload['home']['lineup'][1] = reserve['id']
    payload['home']['formation'] = '4-4-2'
    payload['home']['mentality'] = 'Ofensiva'
    response = client.post('/api/friendlies', json=payload)
    assert response.status_code == 201, response.text
    match = response.json()
    assert match['status'] == 'live'
    assert match['stage'] == 'friendly'
    assert match['stage_label'] == 'Amistoso'
    assert match['home']['lineup'] == payload['home']['lineup']
    assert match['home']['formation'] == '4-4-2'
    assert match['home']['mentality'] == 'Ofensiva'
    assert match['away']['lineup'] == payload['away']['lineup']
    assert client.get(f'/api/leagues/{match["league_id"]}').status_code == 404
    assert any(game['id'] == match['id'] for game in client.get('/api/live-matches').json())
    paused = client.post(f'/api/matches/{match["id"]}/control', json={'action': 'pause'})
    assert paused.status_code == 200
    assert paused.json()['paused'] == 1
    finished = client.post(f'/api/matches/{match["id"]}/control', json={'action': 'finish'})
    assert finished.status_code == 200, finished.text
    assert finished.json()['status'] == 'finished'
    assert finished.json()['shootout_home'] is None
    assert not any(event['type'] == 'injury' for event in finished.json()['events'])
    assert client.get('/api/bootstrap').json() == before
    assert client.get(f'/api/leagues/{league_id}').json() == league_before
    assert client.get('/api/hall').json() == []
    history = client.get('/api/friendlies').json()
    assert len(history) == 1
    assert history[0]['id'] == match['id']
    assert history[0]['status'] == 'finished'
    # Reopening an upgraded database must never turn friendlies into competitions.
    with db.connection(write=True) as conn:
        upgrade(conn)
        upgrade(conn)
        container = conn.execute('SELECT * FROM leagues WHERE id=?', (match['league_id'],)).fetchone()
        assert container['competition_id'] is None
        assert container['honors'] is None
        assert conn.execute('SELECT COUNT(*) FROM competitions').fetchone()[0] == 1
        assert not conn.execute('SELECT 1 FROM league_teams WHERE league_id=?', (match['league_id'],)).fetchone()
    assert client.get('/api/bootstrap').json() == before


@pytest.mark.parametrize('invalid', ['same_team', 'missing_team', 'duplicate', 'outsider', 'goalkeeper', 'formation', 'missing_slot'])
def test_invalid_friendly_is_atomic(client, invalid):
    payload = friendly_payload(client)
    if invalid == 'same_team':
        payload['away'] = copy.deepcopy(payload['home'])
    elif invalid == 'missing_team':
        payload['away']['team_id'] = 999999
    elif invalid == 'duplicate':
        payload['home']['lineup'][1] = payload['home']['lineup'][2]
    elif invalid == 'outsider':
        payload['home']['lineup'][1] = payload['away']['lineup'][1]
    elif invalid == 'goalkeeper':
        payload['home']['lineup'][0], payload['home']['lineup'][1] = payload['home']['lineup'][1], payload['home']['lineup'][0]
    elif invalid == 'formation':
        payload['home']['formation'] = '1-1-9'
    else:
        payload['home']['lineup'].pop()
    response = client.post('/api/friendlies', json=payload)
    assert response.status_code == (404 if invalid == 'missing_team' else 422), response.text
    assert client.get('/api/friendlies').json() == []
    with db.connection() as conn:
        assert not conn.execute('SELECT 1 FROM leagues WHERE is_friendly=1').fetchone()


def test_guests_can_consult_but_cannot_start_friendlies(client):
    payload = friendly_payload(client)
    client.post('/api/auth/logout')
    assert client.get('/api/friendlies').status_code == 200
    assert client.post('/api/friendlies', json=payload).status_code == 401


def test_friendly_cannot_use_same_athlete_for_both_teams(client):
    payload = friendly_payload(client)
    with db.connection(write=True) as conn:
        team = json.loads(conn.execute('SELECT data FROM teams WHERE id=?', (payload['away']['team_id'],)).fetchone()[0])
        team['players'][-1]['id'] = payload['home']['lineup'][1]
        conn.execute('UPDATE teams SET data=? WHERE id=?', (json.dumps(team), payload['away']['team_id']))
    response = client.post('/api/friendlies', json=payload)
    assert response.status_code == 422
    assert 'atletas em mais de uma equipe' in response.json()['detail']
    assert client.get('/api/friendlies').json() == []
