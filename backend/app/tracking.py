"""Persist a deterministic tactical reconstruction of the simulator's actual events."""
import math
import random

from .constants import FORMATIONS
from .tactics import profiles


TRACKING_VERSION = 4


def distance(a, b):
    """Distance in metres on the same 105 x 68 pitch as the 2D view."""
    return round(math.hypot((a['x'] - b['x']) * 1.05, (a['y'] - b['y']) * .68))


def separate_players(fields, actor):
    """Keep shirts legible at receiving positions without moving the ball carrier."""
    settled = [actor] if actor else []
    for player in (p for field in fields for p in field if p is not actor):
        for other in settled:
            dx = (player['x'] - other['x']) * 1.05
            dy = (player['y'] - other['y']) * .68
            if abs(dx) >= 4.6 or abs(dy) >= 4.6:
                continue
            span = math.hypot(dx, dy)
            if span < 4.6:
                if not span:
                    dy, span = 1., 1.
                player['x'] = round(max(3, min(97, other['x'] + 4.6 * dx / span / 1.05)), 2)
                player['y'] = round(max(4, min(96, other['y'] + 4.6 * dy / span / .68)), 2)
        settled.append(player)


def describe_route(route, team_id, first, kind, assist_id, keeper_id, direction):
    """One action per ball segment, including changes of possession."""
    actions = []
    source = first
    for start, end in zip(route, route[1:]):
        target = end.get('player_id')
        length = distance(start, end)
        if target is None:
            action = kind
            target = keeper_id if kind == 'save' else None
            label = {'goal': 'Gol', 'save': 'Defesa', 'shot': 'Chute para fora'}.get(kind, 'Finalização')
        elif kind == 'tackle':
            action, label, source = 'tackle', 'Desarme', None
        elif source == target:
            action, label = 'carry', 'Condução'
        elif not source:
            action, label = 'recovery', 'Recuperação'
        else:
            action = 'pass'
            if assist_id == source and kind == 'goal':
                label = 'Assistência'
            elif abs(end['y'] - start['y']) > 40:
                label = 'Inversão de jogo'
            elif length >= 32:
                label = 'Lançamento'
            elif (end['x'] - start['x']) * direction > 14:
                label = 'Passe em profundidade'
            elif (end['x'] - start['x']) * direction < -8:
                label = 'Recuo'
            else:
                label = 'Passe curto' if length < 15 else 'Passe'
        actions.append({'kind': action, 'label': label, 'team_id': team_id,
                        'from_id': source, 'to_id': target, 'distance': length})
        source = target
    return actions


def penalty_details(event, teams, fields, rng):
    """Describe the shot from the taker's viewpoint, only after a kick occurs."""
    kind = event['type']
    stage = {'shootout_start': 'intro', 'shootout_ready': 'setup', 'penalty': 'setup'}.get(kind, 'result')
    shootout = kind.startswith('shootout')
    side = int(event.get('team_id') == teams[1]['id'])
    keeper_id = next((p['id'] for p in fields[1 - side] if p['slot'] == 0), None)
    keeper = next((p for p in teams[1 - side]['players'] if p['id'] == keeper_id), {})
    info = {'stage': stage, 'shootout': shootout, 'team_id': teams[side]['id'],
            'taker_id': event.get('player_id'), 'taker_name': event.get('player_name') or '',
            'keeper_name': keeper.get('name', ''), 'converted': None}
    if stage != 'result':
        return info
    scored = kind in {'goal', 'shootout_goal'}
    # Regulation misses are off target in the simulator's shooting stats.
    saved = not scored and shootout and keeper_id and rng.random() < .7
    lane = rng.choice([-1, -1, 0, 1, 1]) if scored or saved else rng.choice([-1, 1])
    dive = lane if saved else rng.choice([d for d in (-1, 0, 1) if d != lane or not scored])
    info.update(converted=scored, outcome='goal' if scored else 'save' if saved else 'wide',
                shot_lane=lane, shot_height=rng.choice(['low', 'mid', 'high']), keeper_lane=dive)
    return info


def add_tracking(simulation, teams, seed=None, start=0):
    rng = random.Random(f'tracking:{seed}')
    penalty_rng = random.Random(f'penalty:{seed}')
    previous = simulation['frames'][start - 1]['tracking'] if start else {}
    previous_ball = previous.get('ball', {'x': 50., 'y': 50.})
    events = {}
    for event in simulation['events']:
        events.setdefault(event['minute'], []).append(event)
    possession_side = int(previous.get('possession_team_id') == teams[1]['id'])
    restart = previous.get('event_type') == 'goal'
    priority = {'goal': 10, 'shootout_goal': 10, 'shootout_miss': 10, 'shootout_ready': 9, 'save': 8,
                'penalty_miss': 8, 'shot': 7, 'penalty': 6, 'corner': 5,
                'tackle': 4, 'red': 3, 'yellow': 2, 'injury': 1}
    labels = {'goal': 'Gol!', 'shot': 'Finalização', 'save': 'Defesa do goleiro',
              'penalty': 'Pênalti marcado', 'penalty_miss': 'Pênalti perdido',
              'corner': 'Escanteio', 'tackle': 'Desarme', 'red': 'Cartão vermelho',
              'yellow': 'Cartão amarelo', 'injury': 'Atendimento',
              'shootout_goal': 'Pênalti convertido', 'shootout_miss': 'Pênalti perdido'}
    for frame in simulation['frames'][start:]:
        minute = frame['minute']
        # Shootout frames share the regulation field in older simulations.
        frame['fields'] = [[dict(p) for p in field] for field in frame['fields']]
        tactics = [{**team, **frame.get('tactics', [{}, {}])[index]} for index, team in enumerate(teams)]
        current_events = events.get(minute, [])
        penalty_event = next((e for e in current_events if e['type'].startswith('shootout')
                              or e['type'] == 'penalty_miss' or e.get('penalty')), None)
        event = penalty_event or max((e for e in current_events if e['type'] in priority),
                                     key=lambda e: priority[e['type']], default=None)
        restarting = restart and event is None
        if restarting:
            possession_side = 1 - possession_side
        if event and event.get('team_id') in (teams[0]['id'], teams[1]['id']):
            possession_side = 0 if event['team_id'] == teams[0]['id'] else 1
        elif not restarting and rng.random() < (.23 if tactics[possession_side].get('attack_strategy') == 'Posse de bola' else .42 if tactics[possession_side].get('attack_strategy') == 'Bolas longas' else .35):
            possession_side = 0 if rng.random() * 100 < frame['stats'][0]['possession'] else 1
        kind = event['type'] if event else 'passing'
        side = possession_side
        attack_profile = profiles(tactics[side])[1]
        style = tactics[side].get('attack_strategy')
        direction = 1 if (side == 0) == (minute <= 45) else -1
        continuing = previous.get('possession_team_id') == teams[side]['id']
        progress = rng.uniform(32, 76)
        if kind == 'passing' and previous.get('carrier_id'):
            depth = previous_ball['x'] if direction == 1 else 100 - previous_ball['x']
            progress = max(24, min(86, depth + rng.uniform(-attack_profile['progress'] * .65, attack_profile['progress'])))
        bx = progress if direction == 1 else 100 - progress
        by = rng.uniform(17, 83)
        if kind == 'passing' and previous.get('carrier_id'):
            by = max(10, min(90, previous_ball['y'] + rng.uniform(-32, 32)))
        if kind == 'passing' and style == 'Pelas pontas':
            by = rng.choice([rng.uniform(10, 24), rng.uniform(76, 90)])
        shot = kind in {'goal', 'shot', 'save', 'penalty_miss', 'shootout_goal', 'shootout_miss'}
        if shot or kind == 'penalty':
            bx = 85 if direction == 1 else 15
            by = rng.uniform(39, 61)
        if kind == 'corner':
            bx, by = (98 if direction == 1 else 2), rng.choice([2, 98])
        stationary = (minute in (0, 45, 46) or restarting) and not shot
        finished = any(e['type'] in {'fulltime', 'abandoned'} for e in current_events)
        if stationary:
            bx, by = 50, 50
        for team_side, field in enumerate(frame['fields']):
            own_direction = 1 if (team_side == 0) == (minute <= 45) else -1
            formation = frame.get('tactics', [{}, {}])[team_side].get('formation') or teams[team_side]['formation']
            posture, attacking, defending = profiles(tactics[team_side])
            for entry in field:
                slot = FORMATIONS[formation][entry['slot']]
                depth = 5 if entry['slot'] == 0 else 6 + (100 - slot['y']) * (.47 if stationary else .76)
                x = depth if own_direction == 1 else 100 - depth
                if entry['slot'] != 0 and not stationary:
                    x += (bx - 50) * .34 + (4 if team_side == side else -3) * own_direction
                    x += (posture['depth'] + defending['depth']) * own_direction
                elif not entry['slot'] and not stationary:
                    x += own_direction * min(5, max(0, (bx - 50) * own_direction * .14))
                jitter = 0 if stationary else 1
                entry['x'] = round(max(3, min(97, x + rng.uniform(-3, 3) * jitter)), 2)
                width = attacking['width'] if jitter else 1
                entry['y'] = round(max(4, min(96, 50 + (slot['x'] - 50) * width + (by - 50) * .16 * jitter + rng.uniform(-4, 4) * jitter)), 2)
                if entry['slot'] == 0:
                    entry['y'] = round(50 + (by - 50) * .12 * jitter, 2)
        active = frame['fields'][side]
        actor = next((p for p in active if event and p['id'] == event.get('player_id')), None)
        if actor is None:
            candidates = [p for p in active if p['slot'] != 0] or active
            actor = min(candidates, key=lambda p: math.hypot(p['x'] - bx, p['y'] - by)) if candidates else None
        if actor:
            actor['x'], actor['y'] = round(bx, 2), round(by, 2)
        separate_players(frame['fields'], actor)
        origin = {'x': previous_ball['x'], 'y': previous_ball['y']}
        first = previous.get('carrier_id') if continuing else None
        if not any(p['id'] == first for p in active):
            first = None
        route = [origin]
        # Prefer a nearby link between the current owner and the attacking run.
        if not stationary and kind == 'passing' and actor:
            partners = [p for p in active if p['id'] not in {first, actor['id']} and p['slot'] != 0
                        and distance(p, origin) >= 4 and distance(p, actor) >= 4]
            for _ in range(attack_profile['combinations']):
                if not partners:
                    break
                passer = min(partners, key=lambda p: distance(p, origin) + distance(p, actor) * .6)
                route.append({'x': passer['x'], 'y': passer['y'], 'player_id': passer['id']})
                partners.remove(passer)
                origin = passer
        assist = next((p for p in active if event and p['id'] == event.get('assist_id')), None)
        if assist and first != assist['id']:
            route.append({'x': assist['x'], 'y': assist['y'], 'player_id': assist['id']})
        carrier = actor['id'] if actor else None
        route.append({'x': round(bx, 2), 'y': round(by, 2), 'player_id': carrier})
        keeper = None
        if shot:
            goal_x = 100 if direction == 1 else 0
            endpoint = {'x': goal_x, 'y': round(rng.uniform(46, 54), 2)}
            if kind in {'shot', 'penalty_miss', 'shootout_miss'}:
                endpoint['y'] = rng.choice([35., 65.])
            if kind == 'save':
                keeper = next((p for p in frame['fields'][1 - side] if p['slot'] == 0), None)
                if keeper:
                    endpoint = {'x': keeper['x'], 'y': keeper['y']}
                    possession_side = 1 - side
                    carrier = keeper['id']
            else:
                carrier = None
            route.append(endpoint)
        elif stationary:
            route = [{'x': 50., 'y': 50.}]
            carrier = None
        elif carrier:
            route[-1].update(x=round(max(1, min(99, bx + direction * 2.2)), 2), y=round(by + .6, 2))
        if minute == 0 or restarting:
            label = 'Saída de bola'
        elif minute == 45 and not shot:
            label = 'Intervalo'
        elif finished:
            label = 'Fim de jogo'
        else:
            label = labels.get(kind, 'Construção da jogada' if progress < 55 else 'Ataque organizado')
        actions = []
        if not penalty_event and kind in {'passing', 'tackle', 'goal', 'shot', 'save'} and not finished:
            actions = describe_route(route, teams[side]['id'], first, kind,
                                     assist and assist['id'], keeper and keeper['id'], direction)
            if actions and actions[0]['kind'] == 'recovery' and previous.get('phase') == 'Saída de bola':
                actions[0]['label'] = 'Saída de bola'
        previous_ball = dict(route[-1])
        frame['tracking'] = {
            'ball': dict(previous_ball), 'path': route, 'actions': actions,
            'possession_team_id': teams[possession_side]['id'], 'carrier_id': carrier,
            'phase': label, 'event_type': kind, 'attack_direction': direction,
        }
        frame['playback_seconds'] = 2
        if penalty_event:
            penalty = penalty_details(penalty_event, teams, frame['fields'], penalty_rng)
            frame['tracking']['penalty'] = penalty
            intro, setup = penalty['stage'] == 'intro', penalty['stage'] == 'setup'
            frame['tracking']['phase'] = ('Disputa de pênaltis' if intro else 'Preparação da cobrança'
                                          if setup else 'Gol de pênalti!' if penalty['converted']
                                          else 'Cobrança não convertida')
            frame['playback_seconds'] = 4 if intro else 6 if setup else 3 if penalty['shootout'] else 8
        previous = frame['tracking']
        restart = kind == 'goal'
    simulation['tracking_version'] = TRACKING_VERSION
    return simulation
