import json

from backend.app import auth, db, services
from backend.tests.test_soccerls import client


PASSWORD = "senha-teste-123"


def make_league(client, **changes):
    response = client.post('/api/leagues', json={"name": "Liga compartilhada", "team_ids": [1, 2, 3, 4], **changes})
    assert response.status_code == 201, response.text
    return response.json()


def test_visitors_can_read_everything_but_cannot_mutate(client):
    client.post('/api/auth/logout')
    for path in ['/api/bootstrap', '/api/leagues/1', '/api/matches/1', '/api/hall', '/api/live-matches', '/api/teams/1/availability']:
        response = client.get(path)
        assert response.status_code == 200, response.text
    for method, path in [('post', '/api/leagues'), ('put', '/api/leagues/1'), ('delete', '/api/leagues/1'), ('delete', '/api/competitions/1'), ('post', '/api/teams'), ('put', '/api/teams/1'), ('delete', '/api/teams/1'), ('post', '/api/matches/1/start'), ('post', '/api/matches/1/control')]:
        assert getattr(client, method)(path).status_code == 401
    assert client.get('/api/matches/1').json()['status'] == 'scheduled'
    assert client.get('/api/auth/me').json() == {"user": None}


def test_login_sessions_password_storage_and_logout(client):
    token = client.cookies.get(auth.COOKIE)
    with db.connection() as conn:
        stored = conn.execute('SELECT password_hash FROM users').fetchone()[0]
        session = conn.execute('SELECT token_hash FROM sessions').fetchone()[0]
    assert PASSWORD not in stored and auth.verify_password(PASSWORD, stored)
    assert not auth.verify_password('outra-senha', stored)
    assert session == auth.token_hash(token) and token not in session
    assert client.post('/api/auth/logout').status_code == 204
    client.cookies.set(auth.COOKIE, token)
    assert client.get('/api/auth/me').json()['user'] is None
    client.cookies.clear()
    assert client.post('/api/auth/login', json={"email": "teste@example.com", "password": "senha-errada"}).status_code == 401
    response = client.post('/api/auth/login', json={"email": " TESTE@example.com ", "password": PASSWORD})
    assert response.status_code == 200, response.text
    assert set(response.json()['user']) == {'id', 'name', 'email'}
    assert 'httponly' in response.headers['set-cookie'].lower()
    assert 'samesite=strict' in response.headers['set-cookie'].lower()
    assert client.get('/api/auth/me').json()['user']['email'] == 'teste@example.com'
    with db.connection(write=True) as conn:
        conn.execute('UPDATE sessions SET expires_at=0')
    assert client.post('/api/matches/1/start').status_code == 401


def test_registration_duplicate_validation_and_untrusted_origin(client):
    payload = {"name": "Outro usuário", "email": "teste@example.com", "password": PASSWORD}
    assert client.post('/api/auth/register', json=payload).status_code == 409
    for changes in [{"email": "invalid"}, {"password": "123"}, {"name": "  "}]:
        assert client.post('/api/auth/register', json={**payload, **changes}).status_code == 422
    response = client.post('/api/matches/1/start', headers={"Origin": "https://outro-site.example"})
    assert response.status_code == 403
    assert client.get('/api/matches/1').json()['status'] == 'scheduled'


def test_login_attempts_are_limited(client):
    for _ in range(11):
        assert client.post('/api/auth/login', json={"email": "teste@example.com", "password": "incorreta-123"}).status_code == 401
    assert client.post('/api/auth/login', json={"email": "teste@example.com", "password": PASSWORD}).status_code == 429


def test_another_account_can_edit_simulate_and_delete_shared_league(client):
    league = make_league(client)
    client.post('/api/auth/logout')
    assert client.post('/api/auth/register', json={"name": "Outra pessoa", "email": "outro@example.com", "password": PASSWORD}).status_code == 201
    response = client.put(f'/api/leagues/{league["id"]}', json={**league, "name": "Liga editada por outra conta"})
    assert response.status_code == 200, response.text
    assert client.post(f'/api/matches/{league["next_match_id"]}/start').status_code == 200
    response = client.request('DELETE', f'/api/leagues/{league["id"]}', json={"confirm_name": "Liga editada por outra conta"})
    assert response.status_code == 204, response.text
    assert client.get(f'/api/leagues/{league["id"]}').status_code == 404
    assert len(client.get('/api/bootstrap').json()['teams']) == 4


def test_prestart_edits_rebuild_calendar_and_started_edition_locks_rules(client):
    league = make_league(client)
    response = client.put(f'/api/leagues/{league["id"]}', json={**league, "team_ids": [1, 2], "double_round": False, "yellow_limit": 5})
    assert response.status_code == 200, response.text
    edited = response.json()
    assert edited['total_matches'] == 1 and edited['yellow_limit'] == 5
    assert set(edited['team_ids']) == {1, 2}
    assert client.post(f'/api/matches/{edited["next_match_id"]}/start').status_code == 200
    assert client.put(f'/api/leagues/{league["id"]}', json={**edited, "format": "knockout"}).status_code == 409
    assert client.put(f'/api/leagues/{league["id"]}', json={**edited, "team_ids": [1, 2, 3, 4]}).status_code == 409
    assert client.put(f'/api/leagues/{league["id"]}', json={**edited, "name": "Identidade nova", "country": "Argentina"}).status_code == 422
    assert client.put(f'/api/leagues/{league["id"]}', json={**edited, "name": "Identidade nova"}).status_code == 200
    assert client.get(f'/api/leagues/{league["id"]}').json()['matches'][0]['status'] == 'live'


def test_invalid_edit_rolls_back_calendar(client):
    league = make_league(client)
    ids = [m['id'] for m in league['matches']]
    response = client.put(f'/api/leagues/{league["id"]}', json={**league, "team_ids": [1, 999], "format": "knockout"})
    assert response.status_code == 404
    assert [m['id'] for m in client.get(f'/api/leagues/{league["id"]}').json()['matches']] == ids


def test_delete_edition_requires_confirmation_and_preserves_other_editions(client):
    league = make_league(client)
    second = make_league(client, competition_id=league['competition_id'])
    endpoint = f'/api/leagues/{league["id"]}'
    assert client.delete(endpoint).status_code == 422
    assert client.request('DELETE', endpoint, json={"confirm_name": "outro campeonato"}).status_code == 409
    assert client.get(endpoint).status_code == 200
    assert client.request('DELETE', endpoint, json={"confirm_name": league['name']}).status_code == 204
    assert client.get(f'/api/leagues/{second["id"]}').status_code == 200
    assert len(client.get('/api/bootstrap').json()['teams']) == 4
    with db.connection() as conn:
        assert not conn.execute('SELECT 1 FROM matches WHERE league_id=?', (league['id'],)).fetchone()
        assert not conn.execute('SELECT 1 FROM league_teams WHERE league_id=?', (league['id'],)).fetchone()
        assert not conn.execute('PRAGMA foreign_key_check').fetchall()


def test_delete_entire_championship_requires_confirmation_and_removes_hall(client):
    league = make_league(client)
    second = make_league(client, competition_id=league['competition_id'])
    with db.connection(write=True) as conn:
        conn.execute('UPDATE leagues SET honors=? WHERE id=?', (json.dumps({"champion": {"id": 1, "name": "Aurora"}}), league['id']))
    endpoint = f'/api/competitions/{league["competition_id"]}'
    assert client.delete(endpoint).status_code == 422
    assert client.request('DELETE', endpoint, json={"confirm_name": "errado"}).status_code == 409
    assert client.get(f'/api/leagues/{league["id"]}').status_code == 200
    assert client.request('DELETE', endpoint, json={"confirm_name": league['name']}).status_code == 204
    assert client.get(f'/api/leagues/{second["id"]}').status_code == 404
    data = client.get('/api/bootstrap').json()
    assert len(data['teams']) == 4 and len(data['leagues']) == 1
    assert client.get('/api/hall').json() == []


def test_compact_live_score_uses_current_frame_and_hides_future_results(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    league = make_league(client)
    mid = league['next_match_id']
    assert client.get('/api/live-matches').json() == []
    started = client.post(f'/api/matches/{mid}/start').json()
    live = client.get('/api/live-matches').json()[0]
    assert live['minute'] == 0 and live['home_score'] == live['away_score'] == 0
    assert live['shootout'] is None
    assert 'events' not in live and 'simulation' not in live and 'players' not in live['home']
    clock[0] += 35
    live = client.get('/api/live-matches').json()[0]
    game = client.get(f'/api/matches/{mid}').json()
    assert live['minute'] == game['minute']
    # With no goal/penalty highlight, 35 real seconds are exactly 35 minutes.
    assert 1 <= live['minute'] <= 35
    assert [live['home_score'], live['away_score']] == game['frame']['score']
    assert client.post(f'/api/matches/{mid}/control', json={"action": "pause"}).status_code == 200
    clock[0] += 20
    assert client.get('/api/live-matches').json()[0]['minute'] == game['minute']
    client.post(f'/api/matches/{mid}/control', json={"action": "finish"})
    assert client.get('/api/live-matches').json() == []
