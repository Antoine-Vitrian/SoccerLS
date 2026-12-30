import copy
import json

from backend.app import db, services
from backend.app.broadcast import MIN_SCENE_SECONDS
from backend.app.simulator import simulate
from backend.tests.test_soccerls import client


def test_added_time_is_played_before_halftime_and_survives_resume(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    result = simulate(*teams, seed=735)
    added = result['first_half_added']
    assert 1 <= added <= 4
    halftime = 45 + added
    milestones = [(e['minute'], e['type']) for e in result['events']]
    assert (45, 'added_time') in milestones
    assert (halftime, 'halftime') in milestones
    assert (halftime + 1, 'kickoff') in milestones
    assert (90 + added, 'added_time') in milestones
    assert (result['duration'], 'fulltime') in milestones
    assert len(result['frames']) == result['duration'] + 1
    assert result['frames'][halftime]['fields'][0][0]['x'] < 50
    assert result['frames'][halftime + 1]['fields'][0][0]['x'] > 50
    assert all(
        f['playback_seconds'] >= MIN_SCENE_SECONDS
        for f in result['frames']
        if not f['tracking'].get('penalty')
    )
    minute = 46
    history = copy.deepcopy(result['frames'][:minute + 1])
    past_events = [e for e in result['events'] if e['minute'] <= minute]
    resumed = simulate(*teams, seed=101, resume={
        'minute': minute, 'frames': history, 'events': past_events,
        'regular_duration': result['regular_duration'], 'first_half_added': added,
    })
    assert resumed['first_half_added'] == added
    assert resumed['frames'][:minute + 1] == history
    assert sum(e['type'] == 'halftime' for e in resumed['events']) == 1
    assert sum(e['type'] == 'added_time' and e.get('period') == 1 for e in resumed['events']) == 1


def test_standard_clock_completes_each_scene_even_with_legacy_playback_metadata(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    started = client.post('/api/matches/1/start').json()
    assert started['step_seconds'] >= MIN_SCENE_SECONDS
    with db.connection(write=True) as conn:
        simulation = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()[0])
        for frame in simulation['frames'][:6]:
            frame['playback_seconds'] = .01
        conn.execute('UPDATE matches SET simulation=? WHERE id=1', (json.dumps(simulation),))
    first = services.frame_seconds({}, simulation['frames'][0])
    clock[0] += first * .99
    assert client.get('/api/matches/1').json()['minute'] == 0
    clock[0] += first * .02
    assert client.get('/api/matches/1').json()['minute'] == 1
    clock[0] += sum(services.frame_seconds({}, frame) for frame in simulation['frames'][1:4])
    view = client.get('/api/matches/1').json()
    assert view['minute'] == 4
    assert all(e['minute'] <= 4 for e in view['events'])
    assert view['first_half_added'] == simulation['first_half_added']
