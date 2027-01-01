import json

import pytest

from backend.app import db, services
from backend.app.broadcast import GOAL_SCENE_SECONDS, MIN_SCENE_SECONDS
from backend.app.football_geometry import carry_target, lane_clearance, metres, pass_value
from backend.tests.test_soccerls import client
from backend.app.simulator import simulate


def test_standard_pace_fits_every_pass_and_run_into_one_second():
    from backend.app.broadcast import time_scene
    frame = {'tracking': {'event_type': 'passing',
        'path': [{'x': 30, 'y': 50}, {'x': 50, 'y': 50}, {'x': 60, 'y': 50}],
        'actions': [{'kind': 'pass', 'duration': .1}, {'kind': 'carry', 'duration': .1}],
        'player_paths': {'runner': [{'x': 40, 'y': 50}, {'x': 60, 'y': 50}, {'x': 70, 'y': 50}]}}}
    time_scene(frame)
    first, second = frame['tracking']['actions']
    assert 0 < first['duration'] < 1
    assert 0 < second['duration'] < 1
    assert frame['playback_seconds'] == 1
    assert frame['playback_seconds'] == pytest.approx(first['duration'] + second['duration'])


def test_balanced_pace_shortens_waits_more_than_passes_and_finishes_and_is_stable():
    import copy
    from backend.app.broadcast import time_scene
    frame = {'tracking': {'event_type': 'passing', 'actions': [
        {'kind': 'hold', 'duration': 2}, {'kind': 'pass', 'duration': 2},
        {'kind': 'shot', 'duration': 2}], 'player_paths': {}}}
    time_scene(frame)
    hold, passing, shot = frame['tracking']['actions']
    assert 0 < hold['duration'] < passing['duration'] < shot['duration'] < 1
    assert frame['playback_seconds'] == 1
    timed = copy.deepcopy(frame)
    for _ in range(5):
        time_scene(frame)
        assert frame == timed


@pytest.mark.parametrize('speed', [1, 2, 5, 10])
def test_legacy_speed_and_duration_cannot_rush_the_standard_broadcast(speed):
    match = {'duration_seconds': 360, 'speed': speed}
    assert services.frame_seconds(match, {'tracking': {'event_type': 'goal'}}) == GOAL_SCENE_SECONDS
    for stage, seconds in [('intro', 4.5), ('setup', 4.5), ('result', 3.5)]:
        assert services.frame_seconds(match, {'tracking': {'penalty': {'stage': stage, 'shootout': True}}}) == seconds


def test_standard_clock_preserves_the_scene_when_paused_and_reloaded(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    view = client.post('/api/matches/1/start').json()
    assert view['step_seconds'] >= MIN_SCENE_SECONDS and view['speed'] == 1
    # Isolate clock behaviour from randomly generated sporting events.
    with db.connection(write=True) as conn:
        simulation = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()[0])
        for frame in simulation['frames'][:10]:
            frame['tracking'] = {'event_type': 'passing', 'path': [{'x': 50, 'y': 50}] * 2,
                                 'actions': [{'kind': 'hold', 'duration': 2, 'natural_duration': 5}], 'player_paths': {}}
        conn.execute('UPDATE matches SET simulation=? WHERE id=1', (json.dumps(simulation),))
    scene_seconds = services.frame_seconds({}, simulation['frames'][0])
    clock[0] += scene_seconds * 1.5
    view = client.post('/api/matches/1/control', json={'action': 'pause'}).json()
    assert view['minute'] == 1 and view['frame_progress'] == pytest.approx(.5)
    clock[0] += 40
    assert client.get('/api/matches/1').json()['frame_progress'] == pytest.approx(.5)
    assert client.post('/api/matches/1/control', json={'action': 'duration', 'duration_seconds': 600}).status_code == 422
    assert client.post('/api/matches/1/control', json={'action': 'speed', 'speed': 10}).status_code == 422
    client.post('/api/matches/1/control', json={'action': 'resume'})
    clock[0] += scene_seconds * .55
    view = client.get('/api/matches/1').json()
    assert view['minute'] == 2
    assert view['step_seconds'] == pytest.approx(scene_seconds)
    assert view['speed'] == 1


def test_history_recovers_every_missed_scene_without_revealing_the_future(client, monkeypatch):
    clock = [services.time.time()]
    monkeypatch.setattr(services.time, 'time', lambda: clock[0])
    client.post('/api/matches/1/start')
    with db.connection(write=True) as conn:
        conn.execute('UPDATE matches SET elapsed=18, minute=18, paused=1 WHERE id=1')
    view = client.get('/api/matches/1?after_minute=2').json()
    assert [frame['minute'] for frame in view['tracking_frames']] == list(range(3, 19))
    for frame in view['tracking_frames']:
        assert 'score' in frame and 'stats' in frame and 'step_seconds' in frame
        assert frame['step_seconds'] >= sum(action['duration'] for action in frame['tracking']['actions']) - .001
    assert all(event['minute'] <= 18 for event in view['events'])


def test_pass_avoids_an_interceptor_and_can_recycle_under_pressure():
    ball = {'x': 50, 'y': 50}
    forward = {'x': 67, 'y': 50}
    support = {'x': 40, 'y': 64}
    opponents = [{'x': 58, 'y': 50}, {'x': 52, 'y': 52}]
    assert lane_clearance(ball, forward, opponents) == 0
    assert pass_value(ball, forward, opponents, 1, 'Equilibrado') is None
    assert pass_value(ball, support, opponents, 1, 'Posse de bola') is not None
    # Mirror the pitch: neither attacking direction has an advantage.
    mirror = lambda p: {'x': 100-p['x'], 'y': p['y']}
    assert pass_value(mirror(ball), mirror(support), list(map(mirror, opponents)), -1, 'Posse de bola') == pytest.approx(pass_value(ball, support, opponents, 1, 'Posse de bola'))


def test_dribble_seeks_space_away_from_the_defender():
    point = carry_target({'x': 50, 'y': 50}, [{'x': 56, 'y': 50}], 1)
    assert point['x'] > 50
    assert point['y'] != 50


def test_ball_carrier_is_present_when_dribbling_passing_and_shooting(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    checked = 0
    for seed in (4, 11, 42):
        for frame in simulate(*teams, seed=seed)['frames']:
            tracking = frame['tracking']
            if tracking['event_type'] == 'offside':
                continue
            for index, action in enumerate(tracking['actions']):
                if action['kind'] not in {'carry', 'pass', 'cross', 'goal', 'shot', 'save'}:
                    continue
                source = action.get('from_id')
                if source:
                    assert metres(tracking['player_paths'][source][index], tracking['path'][index]) <= 3
                    checked += 1
    assert checked > 80


@pytest.mark.parametrize('style', ['Equilibrado', 'Posse de bola', 'Contra-ataque', 'Pelas pontas', 'Bolas longas'])
def test_open_play_has_one_action_per_minute_for_every_attacking_style(client, style):
    from backend.tests.test_natural_play import scene
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    for team in teams:
        team['attack_strategy'] = style
    game = scene(teams, [], count=30)
    assert [frame['minute'] for frame in game['frames']] == list(range(30))
    for frame in game['frames'][1:]:
        assert len(frame['tracking']['actions']) == 1
        assert len(frame['tracking']['path']) == 2
        assert frame['playback_seconds'] >= MIN_SCENE_SECONDS


def test_shooter_support_run_does_not_repeat_waits_or_lose_ball_continuity(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    waiting = 0
    for seed in (4, 11, 42):
        for frame in simulate(*teams, seed=seed)['frames']:
            actions = frame['tracking']['actions']
            support_runs = [action for action in actions if action['label'] == 'Portador protege a bola e espera o apoio']
            assert len(support_runs) <= 1
            waiting += len(support_runs)
    assert waiting > 0


def test_existing_match_adopts_compact_scenes_without_changing_results_or_pause(client):
    from backend.app.tracking import TRACKING_VERSION
    client.post('/api/matches/1/start')
    with db.connection(write=True) as conn:
        original = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()[0])
        original['tracking_version'] = TRACKING_VERSION - 1
        conn.execute('UPDATE matches SET simulation=?, elapsed=12.25, minute=12, paused=1 WHERE id=1', (json.dumps(original),))
    view = client.get('/api/matches/1').json()
    assert view['minute'] == 12 and view['paused'] == 1
    assert view['frame_progress'] == pytest.approx(.25)
    with db.connection() as conn:
        upgraded = json.loads(conn.execute('SELECT simulation FROM matches WHERE id=1').fetchone()[0])
    assert upgraded['tracking_version'] == TRACKING_VERSION
    assert upgraded['events'] == original['events']
    assert [frame['score'] for frame in upgraded['frames']] == [frame['score'] for frame in original['frames']]
    assert upgraded['frames'][-1]['stats'] == original['frames'][-1]['stats']
    reloaded = client.get('/api/matches/1').json()
    assert reloaded['step_seconds'] == view['step_seconds']
    assert reloaded['frame_progress'] == view['frame_progress']


@pytest.mark.parametrize('shootout', [False, True])
@pytest.mark.parametrize('stage', ['intro', 'setup', 'result'])
def test_penalties_retain_slow_timing_even_when_regular_play_is_accelerated(monkeypatch, shootout, stage):
    import copy
    from backend.app import broadcast
    frame = {'tracking': {
        'event_type': 'goal' if stage == 'result' else 'penalty',
        'penalty': {'stage': stage, 'shootout': shootout},
        'actions': [{'kind': 'hold', 'duration': 2}, {'kind': 'pass', 'duration': 2}, {'kind': 'shot', 'duration': 2}],
    }}
    before = broadcast.scene_timing(frame)
    assert before[0] == [.76, 1.34, 1.64]
    assert before[1] >= (4.5 if stage in {'intro', 'setup'} else 3.5 if shootout else 5.5)
    for setting in ('PLAY_PACE', 'RESET_PACE', 'HOLD_PACE', 'FINISH_PACE', 'MAX_SCENE_SECONDS'):
        monkeypatch.setattr(broadcast, setting, .01)
    assert broadcast.scene_timing(frame) == before
    broadcast.time_scene(frame)
    timed = copy.deepcopy(frame)
    broadcast.time_scene(frame)
    assert frame == timed


def test_long_open_play_is_compact_and_repeated_timing_preserves_all_segments():
    import copy
    from backend.app.broadcast import MAX_SCENE_SECONDS, time_scene
    frame = {'tracking': {'event_type': 'goal', 'actions': [
        {'kind': 'carry', 'duration': 12}, {'kind': 'pass', 'duration': 8},
        {'kind': 'shot', 'duration': 4}, {'kind': 'center_reset', 'duration': 10}],
    }}
    time_scene(frame)
    assert frame['playback_seconds'] == MAX_SCENE_SECONDS
    assert len(frame['tracking']['actions']) == 4
    assert sum(action['duration'] for action in frame['tracking']['actions']) == pytest.approx(MAX_SCENE_SECONDS)
    timed = copy.deepcopy(frame)
    time_scene(frame)
    assert frame == timed


@pytest.mark.parametrize('outcome', ['goal', 'penalty_miss'])
def test_box_contact_is_fast_and_the_full_penalty_camera_holds_the_same_minute(outcome):
    import copy
    from backend.app.broadcast import time_scene
    frame = {'tracking': {
        'event_type': outcome,
        'penalty': {'stage': 'result', 'shootout': False},
        'actions': [
            {'kind': 'carry', 'duration': 20},
            {'kind': 'foul', 'duration': 8},
            {'kind': 'hold', 'duration': 1},
        ],
    }}
    time_scene(frame)
    actions = frame['tracking']['actions']
    assert sum(a['duration'] for a in actions[:2]) == pytest.approx(1)
    assert actions[2]['duration'] == 5.5
    assert frame['playback_seconds'] == 6.5
    timed = copy.deepcopy(frame)
    time_scene(frame)
    assert frame == timed
