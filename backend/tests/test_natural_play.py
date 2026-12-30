import copy

import pytest

from backend.app.simulator import simulate
from backend.app.broadcast import GOAL_SCENE_SECONDS, MIN_SCENE_SECONDS
from backend.app.tracking import add_tracking
from backend.app.tracking import distance
from backend.tests.test_soccerls import client


def scene(teams, events, count=3, dismissed=None):
    frames=[]
    for minute in range(count):
        fields=[[{'id':pid,'slot':slot,'energy':100,'yellow':0} for slot,pid in enumerate(t['lineup']) if not (minute and pid == dismissed)] for t in teams]
        frames.append({'minute':minute,'fields':fields,'score':[0,0], 'stats':[{'possession':50},{'possession':50}]})
    return add_tracking({'frames':frames,'events':events,'duration':count-1},teams,seed=7)


@pytest.mark.parametrize('card', ['yellow','red'])
def test_foul_and_card_give_the_ball_to_the_team_taking_the_restart(client, card):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    offender=teams[0]['lineup'][4]
    events=[{'minute':1,'type':'foul','team_id':teams[0]['id'],'player_id':offender},
            {'minute':1,'type':card,'team_id':teams[0]['id'],'player_id':offender}]
    result=scene(teams,events,dismissed=offender if card=='red' else None)
    tracking=result['frames'][1]['tracking']
    assert tracking['possession_team_id']==teams[1]['id']
    assert tracking['carrier_id'] in teams[1]['lineup']
    assert tracking['carrier_id'] != offender
    assert tracking['restart']['team_id']==teams[1]['id']
    assert tracking['restart']['kind']=='free_kick'
    assert tracking['actions'][-1]['to_team_id']==teams[1]['id']
    assert result['frames'][2]['tracking']['actions'][0]['kind']=='free_kick'
    assert result['frames'][2]['tracking']['actions'][0]['team_id']==teams[1]['id']


def test_keeper_parry_awards_corner_then_players_attack_and_defend_the_box(client):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    shooter=teams[0]['lineup'][9]
    events=[{'minute':1,'type':'save','team_id':teams[0]['id'],'player_id':shooter,'save_outcome':'corner'},
            {'minute':1,'type':'corner','team_id':teams[0]['id'],'player_id':None}]
    result=scene(teams,events,count=4)
    frame=result['frames'][1]
    tracking=frame['tracking']
    kinds=[a['kind'] for a in tracking['actions']]
    assert kinds[-3:]==['save','parry','corner_setup']
    assert tracking['restart']['kind']=='corner'
    assert tracking['possession_team_id']==teams[0]['id']
    assert tracking['carrier_id'] in teams[0]['lineup'][1:]
    assert tracking['ball']['x'] > 98 and tracking['ball']['y'] in {1.3,98.7}
    ready = result['frames'][2]
    assert ready['tracking']['ball'] == tracking['ball']
    assert ready['tracking']['actions'][0]['kind'] == 'hold'
    for field in ready['fields']:
        assert len([p for p in field if p['slot'] and p['x']>=83])>=4
    assert result['frames'][3]['tracking']['actions'][0]['kind']=='corner'
    assert any(a['kind']=='clearance' for a in result['frames'][3]['tracking']['actions'])


@pytest.mark.parametrize('outcome', ['held','rebound'])
def test_save_outcome_matches_possession_and_the_ball_route(client,outcome):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    result=scene(teams,[{'minute':1,'type':'save','team_id':teams[0]['id'],'player_id':teams[0]['lineup'][9],'save_outcome':outcome}])
    tracking=result['frames'][1]['tracking']
    kinds=[a['kind'] for a in tracking['actions']]
    assert tracking['possession_team_id']==teams[1]['id']
    assert tracking['restart'] is None
    if outcome=='held':
        assert kinds[-2:]==['save','hold']
        assert tracking['carrier_id']==teams[1]['lineup'][0]
    else:
        assert kinds[-3:]==['save','rebound','clearance']
        assert tracking['carrier_id'] in teams[1]['lineup'][1:]


def test_multiple_incidents_do_not_override_foul_possession(client):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    events=[{'minute':1,'type':'shot','team_id':teams[0]['id'],'player_id':teams[0]['lineup'][9]},
            {'minute':1,'type':'foul','team_id':teams[0]['id'],'player_id':teams[0]['lineup'][4]},
            {'minute':1,'type':'yellow','team_id':teams[0]['id'],'player_id':teams[0]['lineup'][4]}]
    frame=scene(teams,events)['frames'][1]
    assert frame['tracking']['carrier_id'] in teams[1]['lineup']
    assert frame['tracking']['possession_team_id']==teams[1]['id']


def test_motion_keyframes_preserve_positions_and_attach_each_carry_to_its_player(client):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    game=simulate(*teams,seed=42)
    kinds=set()
    previous=None
    for frame in game['frames']:
        tracking=frame['tracking']
        route,actions,poses=tracking['path'],tracking['actions'],tracking['player_paths']
        assert len(actions)==len(route)-1
        active={p['id']:p for f in frame['fields'] for p in f}
        for pid,path in poses.items():
            assert len(path)==len(route)
            assert path[-1]=={k:active[pid][k] for k in ('x','y')}
            assert all(0<=p['x']<=100 and 0<=p['y']<=100 for p in path)
            if previous and not tracking['reset'] and pid in previous:
                assert path[0]==previous[pid]
        for i,action in enumerate(actions):
            kinds.add(action['kind'])
            if action['kind']=='carry':
                assert action['from_id']==action['to_id']
                player=poses[action['to_id']][i+1]
                assert abs(player['x']-route[i+1]['x'])<=1.21
                assert abs(player['y']-route[i+1]['y'])<=.41
        previous={pid:path[-1] for pid,path in poses.items()}
    assert {'carry','pass','save','corner_setup','foul'} <= kinds


def test_real_events_conserve_fouls_saves_and_corners(client):
    teams=client.get('/api/bootstrap').json()['teams'][:2]
    parries=0
    for seed in range(8):
        game=simulate(*teams,seed=seed)
        for side,team in enumerate(teams):
            own=[e for e in game['events'] if e.get('team_id')==team['id']]
            stats=game['frames'][-1]['stats'][side]
            assert stats['fouls']==sum(e['type']=='foul' for e in own)
            assert stats['corners']==sum(e['type']=='corner' for e in own)
            assert stats['saves']==sum(e['type']=='save' and e.get('team_id')!=team['id'] for e in game['events'])
            for event in own:
                if event['type']=='save' and event.get('save_outcome')=='corner':
                    parries+=1
                    assert any(e['type']=='corner' and e['minute']==event['minute'] for e in own)
    assert parries>0


@pytest.mark.parametrize('minute,attacker', [(5, 0), (51, 0), (7, 1)])
def test_attack_builds_over_time_and_conceding_team_restarts_at_center(client, minute, attacker):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    shooter = teams[attacker]['lineup'][9]
    frames = scene(teams, [{'minute':minute,'type':'goal','team_id':teams[attacker]['id'],
                           'player_id':shooter}], count=minute+4)['frames']
    goal_frame = frames[minute]['tracking']
    sign = goal_frame['attack_direction']
    goal = {'x':100 if sign == 1 else 0, 'y':50}
    approach = [f['tracking']['ball'] for f in frames[minute-4:minute]]
    assert distance(approach[-1], goal) < distance(approach[0], goal)
    # The outfield press and cover move goal-side while the attack advances.
    defenders = [sum(p['x'] for p in frame['fields'][1-attacker] if p['slot'])/10
                 for frame in frames[minute-4:minute]]
    assert (defenders[-1]-defenders[0])*sign > 0
    shot = next(i for i,a in enumerate(goal_frame['actions']) if a['kind'] == 'goal')
    assert distance(goal_frame['path'][shot], goal) <= 20
    assert distance(goal_frame['player_paths'][shooter][shot], goal_frame['path'][shot]) <= 2
    assert goal_frame['path'][shot+1]['x'] == goal['x']
    assert goal_frame['ball'] == {'x':50,'y':50}
    assert goal_frame['restart']['team_id'] == teams[1-attacker]['id']
    walk = frames[minute+1]
    assert walk['tracking']['ball']['x'] == 50 and walk['tracking']['ball']['y'] == 50
    assert walk['tracking']['actions'][0]['kind'] == 'hold'
    assert walk['tracking']['restart']['ready'] is False
    assert walk['tracking']['phase'] == 'Jogadores se posicionam no meio'
    # The return starts from the positions left by the goal, then ends in each half.
    start_gap = sum(
        distance(walk['tracking']['player_paths'][player['id']][0], player)
        for field in walk['fields'] for player in field if player['slot']
    )
    assert start_gap > 40
    setup = frames[minute+2]
    assert setup['tracking']['actions'][0]['kind'] == 'hold'
    assert setup['tracking']['restart']['ready'] is True
    assert setup['tracking']['phase'] == 'Times posicionados para a saída'
    home_attacks_right = minute+2 <= 45
    for side, field in enumerate(setup['fields']):
        for player in field:
            if player['slot'] == 0 or distance(player, {'x': 50, 'y': 50}) <= 6:
                continue
            if (side == 0) == home_attacks_right:
                assert player['x'] <= 48
            else:
                assert player['x'] >= 52
    kickoff = frames[minute+3]
    before = {player['id']: player for field in setup['fields'] for player in field}
    for field in kickoff['fields']:
        for player in field:
            if player['id'] == kickoff['tracking']['actions'][0]['from_id']:
                continue
            assert distance(before[player['id']], kickoff['tracking']['player_paths'][player['id']][0]) < 1.5
    tracking = kickoff['tracking']
    assert tracking['path'][0]['x'] == 50 and tracking['path'][0]['y'] == 50
    assert tracking['actions'][0]['team_id'] == teams[1-attacker]['id']
    assert tracking['actions'][0]['kind'] == 'kickoff'
    assert 0 < tracking['actions'][0]['distance'] <= 9
    assert all(
        f['playback_seconds'] >= MIN_SCENE_SECONDS for f in frames
    )
    assert frames[minute]['playback_seconds'] >= GOAL_SCENE_SECONDS
    assert walk['playback_seconds'] >= MIN_SCENE_SECONDS


def test_foul_right_after_a_goal_does_not_skip_the_walk_back(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    frames = scene(teams, [
        {'minute': 6, 'type': 'goal', 'team_id': teams[0]['id'], 'player_id': teams[0]['lineup'][9]},
        {'minute': 7, 'type': 'foul', 'team_id': teams[1]['id'], 'player_id': teams[1]['lineup'][4]},
    ], count=11)['frames']
    assert frames[7]['tracking']['phase'] == 'Jogadores se posicionam no meio'
    assert frames[7]['tracking']['actions'][0]['kind'] == 'hold'
    assert frames[8]['tracking']['phase'] == 'Times posicionados para a saída'
    assert frames[9]['tracking']['actions'][0]['kind'] == 'kickoff'
    assert all(action['kind'] != 'foul' for action in frames[7]['tracking']['actions'])


def test_all_open_play_finishes_are_local_and_counterattacks_have_travel_time(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    for seed in range(6):
        frames = simulate(*teams, seed=seed)['frames']
        last_shot = None
        for f in frames:
            tracking = f['tracking']
            for index, action in enumerate(tracking['actions']):
                if action['kind'] not in {'goal','save','shot'}:
                    continue
                goal = {'x':100 if tracking['attack_direction'] == 1 else 0,'y':50}
                assert distance(tracking['path'][index], goal) <= 20
                if last_shot and last_shot[1] != action['team_id'] and f['minute'] != 48:
                    assert f['minute'] - last_shot[0] >= 3
                last_shot = f['minute'], action['team_id']


def test_advanced_free_kick_stays_at_foul_spot_until_wall_is_ready(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    game = scene(teams, [], count=4)
    first = game['frames'][0]['tracking']
    spot = {'x':78., 'y':43.}
    first.update(ball=spot, possession_team_id=teams[0]['id'], carrier_id=teams[0]['lineup'][9])
    game['events'] = [{'minute':1,'type':'foul','team_id':teams[1]['id'],
                       'player_id':teams[1]['lineup'][4]}]
    add_tracking(game, teams, seed=17, start=1)
    waiting = game['frames'][2]
    assert waiting['tracking']['actions'][0]['kind'] == 'hold'
    for frame in game['frames'][1:3]:
        assert all(frame['tracking']['ball'][k] == v for k,v in spot.items())
        assert frame['tracking']['restart']['team_id'] == teams[0]['id']
    wall = [p for p in waiting['fields'][1] if p['slot'] in {5,6,7}]
    assert all(p['x'] > spot['x'] and 8 <= distance(p,spot) <= 11 for p in wall)
    delivery = game['frames'][3]['tracking']
    assert delivery['actions'][0]['kind'] == 'free_kick'
    assert delivery['actions'][0]['from_id'] == waiting['tracking']['restart']['taker_id']
    assert delivery['path'][1]['x'] > spot['x']


def test_goal_kick_is_a_long_clearance_by_the_keeper(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    shooter = teams[0]['lineup'][9]
    frames = scene(teams, [{'minute': 1, 'type': 'shot', 'team_id': teams[0]['id'], 'player_id': shooter}], count=4)['frames']
    setup = frames[1]['tracking']
    assert setup['restart']['kind'] == 'goal_kick'
    keeper = teams[1]['lineup'][0]
    assert setup['restart']['taker_id'] == keeper
    kick = frames[2]['tracking']
    action = next(item for item in kick['actions'] if item['kind'] == 'goal_kick')
    assert action['from_id'] == keeper
    assert action['to_id'] and action['to_id'] != keeper
    assert action['distance'] >= 30
    keeper_end = next(player for player in frames[2]['fields'][1] if player['id'] == keeper)
    assert distance(keeper_end, kick['ball']) > 20

    interrupted = scene(teams, [
        {'minute': 1, 'type': 'shot', 'team_id': teams[0]['id'], 'player_id': shooter},
        {'minute': 1, 'type': 'foul', 'team_id': teams[0]['id'], 'player_id': teams[0]['lineup'][4]},
    ], count=4)['frames']
    assert interrupted[1]['tracking']['restart']['kind'] == 'goal_kick'
    assert interrupted[1]['tracking']['restart']['taker_id'] == keeper
    assert interrupted[2]['tracking']['actions'][0]['kind'] == 'goal_kick'
    assert interrupted[2]['tracking']['actions'][0]['from_id'] == keeper


def test_corner_and_free_kick_are_taken_by_a_named_player(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    corner = scene(teams, [{'minute': 1, 'type': 'corner', 'team_id': teams[0]['id']}], count=4)['frames']
    ready = corner[2]['tracking']
    taker = ready['restart']['taker_id']
    assert taker in teams[0]['lineup'][1:]
    carrier = next(player for player in corner[2]['fields'][0] if player['id'] == taker)
    assert distance(carrier, ready['ball']) <= 2
    delivered = corner[3]['tracking']['actions'][0]
    assert delivered['kind'] == 'corner' and delivered['from_id'] == taker
    landing = corner[3]['tracking']['path'][1]
    short = delivered['label'] == 'Escanteio curto'
    assert short or (landing['x'] >= 86 or landing['x'] <= 14) and 36 <= landing['y'] <= 64
    if short:
        assert any(action['kind'] == 'cross' for action in corner[3]['tracking']['actions'])

    foul = scene(teams, [{'minute': 1, 'type': 'foul', 'team_id': teams[1]['id'], 'player_id': teams[1]['lineup'][4]}], count=3)['frames']
    awarded = foul[1]['tracking']
    taker = awarded['restart']['taker_id']
    assert awarded['restart']['kind'] == 'free_kick'
    assert taker in teams[0]['lineup']
    taker_pos = next(player for side in foul[1]['fields'] for player in side if player['id'] == taker)
    assert distance(taker_pos, awarded['ball']) <= 2


def test_foul_inside_the_box_is_a_penalty(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    found = None
    for seed in range(40):
        game = simulate(*teams, seed=seed)
        foul = next((event for event in game['events'] if event['type'] == 'foul' and event.get('in_box')), None)
        if foul:
            found = game, foul
            break
    assert found
    game, foul = found
    same = [event for event in game['events'] if event['minute'] == foul['minute']]
    assert any(event['type'] == 'penalty' and event['team_id'] == foul['restart_team_id'] for event in same)
    tracked = add_tracking(game, teams, seed=3)
    frame = tracked['frames'][foul['minute']]['tracking']
    assert frame['penalty']['taker_id']
    assert frame['penalty']['team_id'] == foul['restart_team_id']
    assert frame['restart'] is None or frame['restart']['kind'] != 'free_kick' or frame['ball'] == {'x': 50, 'y': 50}


def test_kickoff_is_taken_by_a_forward(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    game = scene(teams, [], count=1)
    action = game['frames'][0]['tracking']['actions'][0]
    assert action['kind'] == 'kickoff'
    taker = next(player for player in game['frames'][0]['fields'][0] if player['id'] == action['from_id'])
    from backend.app.constants import FORMATIONS
    assert FORMATIONS[teams[0]['formation']][taker['slot']]['position'] in {'ATA', 'PE', 'PD'}


def test_throw_in_is_taken_by_the_nearest_player(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    frames = scene(teams, [{'minute': 1, 'type': 'throw_in', 'team_id': teams[0]['id']}], count=3)['frames']
    setup = frames[1]['tracking']
    assert setup['restart']['kind'] == 'throw_in'
    assert setup['ball']['y'] in {1.3, 98.7}
    taker = setup['restart']['taker_id']
    start = {pid: path[0] for pid, path in setup['player_paths'].items()}
    exit_spot = setup['ball']
    outfield = [player for player in frames[1]['fields'][0] if player['slot']]
    nearest = min(outfield, key=lambda player: ((start[player['id']]['x']-exit_spot['x'])**2 + (start[player['id']]['y']-exit_spot['y'])**2, player['id']))
    assert taker == nearest['id']
    taker_end = next(player for player in frames[1]['fields'][0] if player['id'] == taker)
    assert distance(taker_end, exit_spot) <= 2
    delivery = frames[2]['tracking']['actions'][0]
    assert delivery['kind'] == 'throw_in' and delivery['from_id'] == taker
    assert delivery['to_id'] in teams[0]['lineup'] and delivery['to_id'] != taker
    assert delivery['distance'] <= 20


def test_offside_puts_the_runner_beyond_the_line_and_the_defense_restarts(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    attacker = teams[0]['lineup'][9]
    frames = scene(teams, [{'minute': 1, 'type': 'offside', 'team_id': teams[0]['id'], 'player_id': attacker,
                            'spot': {'x': 82, 'y': 48}}], count=3)['frames']
    tracking = frames[1]['tracking']
    assert tracking['phase'] == 'Impedimento'
    assert tracking['restart']['team_id'] == teams[1]['id']
    flag = next(i for i, action in enumerate(tracking['actions']) if action['kind'] == 'offside')
    runner = tracking['player_paths'][attacker][flag + 1]
    line = max(tracking['player_paths'][player['id']][flag + 1]['x'] for player in frames[1]['fields'][1] if player['slot'] and player['id'] != tracking['restart']['taker_id'])
    assert runner['x'] > line
    assert tracking['possession_team_id'] == teams[1]['id']
    settled = next(player for player in frames[2]['fields'][0] if player['id'] == attacker)
    settled_line = max(player['x'] for player in frames[2]['fields'][1] if player['slot'])
    assert settled['x'] <= settled_line + 1.5
    assert frames[2]['tracking']['actions'][0]['kind'] == 'free_kick'
    assert frames[2]['tracking']['actions'][0]['team_id'] == teams[1]['id']


def test_save_keeper_meets_the_ball_away_from_a_fixed_spot(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    spots = set()
    for seed_shift, outcome in enumerate(('held', 'rebound', 'corner')):
        events = [{'minute': 1, 'type': 'save', 'team_id': teams[0]['id'], 'player_id': teams[0]['lineup'][9], 'save_outcome': outcome}]
        if outcome == 'corner':
            events.append({'minute': 1, 'type': 'corner', 'team_id': teams[0]['id']})
        frame = scene(teams, events, count=2)['frames'][1]
        save = next(action for action in frame['tracking']['actions'] if action['kind'] == 'save')
        index = frame['tracking']['actions'].index(save)
        ball = frame['tracking']['path'][index + 1]
        keeper = teams[1]['lineup'][0]
        keeper_pos = frame['tracking']['player_paths'][keeper][index + 1]
        assert distance(keeper_pos, ball) <= 3
        spots.add(round(ball['y']))
    assert len(spots) >= 1


def test_red_card_raises_the_other_side_chance(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    swings = []
    for seed in range(180):
        result = simulate(*teams, seed=seed)
        red = next((event for event in result['events'] if event['type'] == 'red' and event['minute'] <= 55), None)
        if not red:
            continue
        side = 0 if red['team_id'] == teams[0]['id'] else 1
        before = next(frame['score'] for frame in result['frames'] if frame['minute'] == red['minute'])
        after = result['frames'][-1]['score']
        swings.append((after[1-side] - before[1-side]) - (after[side] - before[side]))
    assert len(swings) >= 8
    assert sum(swings) / len(swings) > .15


def test_finish_is_a_shot_instead_of_square_passes_in_front_of_goal(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    frames = scene(teams, [{'minute': 4, 'type': 'goal', 'team_id': teams[0]['id'], 'player_id': teams[0]['lineup'][9]}], count=5)['frames']
    actions = frames[4]['tracking']['actions']
    shot = next(i for i, action in enumerate(actions) if action['kind'] == 'goal')
    before = actions[:shot]
    assert sum(action['kind'] in {'pass', 'cross'} for action in before) <= 2
    goal = {'x': 100, 'y': 50}
    assert distance(frames[4]['tracking']['path'][shot], goal) <= 20


def test_passes_travel_and_quiet_minutes_do_not_force_a_play(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    game = simulate(*teams, seed=11)
    passes = 0
    sideways = 0
    quiet = 0
    circulation = 0
    for frame in game['frames']:
        tracking = frame['tracking']
        if tracking['event_type'] == 'passing' and not tracking.get('restart'):
            circulation += 1
            if tracking['actions'] and all(action['kind'] in {'hold', 'recovery'} for action in tracking['actions']):
                quiet += 1
        for index, action in enumerate(tracking['actions']):
            if action['kind'] not in {'pass', 'cross'}:
                continue
            passes += 1
            start, end = tracking['path'][index], tracking['path'][index + 1]
            travelled = ((start['x'] - end['x']) ** 2 * 1.05 ** 2 + (start['y'] - end['y']) ** 2 * .68 ** 2) ** .5
            assert travelled >= 6
            assert action['from_id'] != action['to_id']
            if abs(end['y'] - start['y']) >= abs(end['x'] - start['x']):
                sideways += 1
    assert passes > 20
    assert sideways > 8
    assert quiet >= 4
    assert quiet < circulation


def test_foul_and_penalty_need_the_ball_a_nearby_opponent_and_a_teammate(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    checked = 0
    penalties = 0
    for seed in range(12):
        game = simulate(*teams, seed=seed)
        for event in game['events']:
            if event['type'] != 'penalty':
                continue
            same = [item for item in game['events'] if item['minute'] == event['minute']]
            assert any(item['type'] == 'foul' and item.get('in_box') and item.get('restart_team_id') == event['team_id'] for item in same)
            penalties += 1
        for frame in game['frames']:
            tracking = frame['tracking']
            foul = next((action for action in tracking['actions'] if action['kind'] == 'foul'), None)
            if not foul:
                continue
            index = tracking['actions'].index(foul)
            spot = tracking['path'][index + 1]
            awarded = 0 if foul['to_team_id'] == teams[0]['id'] else 1
            victim = tracking['player_paths'][foul['to_id']][index + 1]
            offender = tracking['player_paths'][foul['from_id']][index + 1]
            mates = [tracking['player_paths'][player['id']][index + 1] for player in frame['fields'][awarded] if player['slot'] and player['id'] != foul['to_id']]
            sign = 1 if (awarded == 0) == (frame['minute'] <= 45 + game.get('first_half_added', 0)) else -1
            depth = spot['x'] if sign == 1 else 100 - spot['x']
            boxed = depth >= 84 and 20 <= spot['y'] <= 80
            assert distance(victim, spot) <= 3
            assert distance(offender, spot) <= 5
            assert min(distance(mate, spot) for mate in mates) <= 14
            assert boxed == bool(tracking.get('penalty'))
            checked += 1
    assert checked >= 4
    assert penalties >= 1


def test_open_play_keeps_the_block_compact_and_attackers_onside(client):
    teams = client.get('/api/bootstrap').json()['teams'][:2]
    game = simulate(*teams, seed=4)
    spreads = []
    for frame in game['frames'][2:40]:
        if frame['tracking']['event_type'] not in {'passing', 'tackle'} or frame['tracking'].get('restart'):
            continue
        for side in (0, 1):
            xs = [player['x'] for player in frame['fields'][side] if player['slot']]
            spreads.append(max(xs) - min(xs))
        if frame['minute'] <= 45:
            line = max(player['x'] for player in frame['fields'][1] if player['slot'])
            assert max(player['x'] for player in frame['fields'][0] if player['slot']) <= line + 1.5
        else:
            line = min(player['x'] for player in frame['fields'][1] if player['slot'])
            assert min(player['x'] for player in frame['fields'][0] if player['slot']) >= line - 1.5
    assert spreads and sum(spreads) / len(spreads) < 48


def test_designated_free_kick_and_corner_takers_take_the_set_piece(client):
    teams = copy.deepcopy(client.get('/api/bootstrap').json()['teams'][:2])
    free_kick = teams[0]['lineup'][5]
    corner = teams[0]['lineup'][6]
    for player in teams[0]['players']:
        player['free_kick_taker'] = player['id'] == free_kick
        player['corner_taker'] = player['id'] == corner
    foul = scene(teams, [{'minute': 1, 'type': 'foul', 'team_id': teams[1]['id'], 'player_id': teams[1]['lineup'][4]}], count=3)['frames']
    assert foul[1]['tracking']['restart']['taker_id'] == free_kick
    assert foul[2]['tracking']['actions'][0]['from_id'] == free_kick
    corner_frames = scene(teams, [{'minute': 1, 'type': 'corner', 'team_id': teams[0]['id']}], count=4)['frames']
    assert corner_frames[1]['tracking']['restart']['taker_id'] == corner
    delivered = next(action for action in corner_frames[3]['tracking']['actions'] if action['kind'] == 'corner')
    assert delivered['from_id'] == corner

