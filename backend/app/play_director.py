"""Continuous 2D action sequences from revealed sporting events; no result RNG."""
import copy
import math
import random

from .constants import ATTACK, FORMATIONS
from .tactics import profiles
from .tracking import TRACKING_VERSION, distance, penalty_details
from .football_geometry import carry_target, lane_clearance, pass_value
from .broadcast import time_scene


def clamp(value, low=3, high=97):
    return round(max(low, min(high, value)), 2)


def approach(origin, target, metres):
    length = math.hypot((target['x']-origin['x'])*1.05, (target['y']-origin['y'])*.68)
    fraction = min(1., metres / max(.01, length))
    return {axis: round(origin[axis] + (target[axis]-origin[axis])*fraction, 2) for axis in ('x','y')}


def attack_sign(side, minute):
    return 1 if (side == 0) == (minute <= 45) else -1


def shot_spot(event, sign, seed):
    # Better chances are taken closer to goal. Keep ordinary finishes within 20 metres.
    rng = random.Random(f"finish:{seed}:{event['minute']}:{event.get('player_id')}")
    metres = clamp(18 - event.get('xg', .12)*30 + rng.uniform(-3, 3), 5, 19)
    angle = rng.uniform(-.8, .8)
    depth = metres * math.cos(angle) / 1.05
    return {'x': round(100-depth if sign == 1 else depth, 2),
            'y': round(50 + metres * math.sin(angle) / .68, 2)}


def reconstruct(simulation, teams, seed=None, start=0):
    rng = random.Random(f'play:{seed}')
    penalty_rng = random.Random(f'penalty:{seed}')
    ids = [t['id'] for t in teams]
    halftime = 45 + simulation.get('first_half_added', 0)
    second_half = halftime + 1

    def sign_for(side, minute):
        return 1 if (side == 0) == (minute <= halftime) else -1
    events_by_minute = {}
    for event in simulation['events']:
        events_by_minute.setdefault(event['minute'], []).append(event)
    previous_frame = simulation['frames'][start - 1] if start else None
    previous = previous_frame.get('tracking', {}) if previous_frame else {}
    previous_ball = previous.get('ball', {'x': 50., 'y': 50.})
    owner_side = int(previous.get('possession_team_id') == ids[1])
    pending = previous.get('restart')
    priority = {'goal': 100, 'save': 90, 'shot': 80, 'penalty_miss': 85, 'penalty': 75,
                'foul': 65, 'red': 64, 'yellow': 63, 'corner': 60, 'offside': 55,
                'throw_in': 50, 'tackle': 40, 'injury': 30}

    for frame in simulation['frames'][start:]:
        minute = frame['minute']
        frame['fields'] = copy.deepcopy(frame['fields'])
        fields = frame['fields']
        active = [{p['id']: p for p in field} for field in fields]
        tactics = [{**team, **frame.get('tactics', [{}, {}])[i]} for i, team in enumerate(teams)]
        current_events = events_by_minute.get(minute, [])
        penalty_event = next((e for e in reversed(current_events) if e['type'].startswith('shootout') or e['type'] in {'penalty', 'penalty_miss'} or e.get('penalty')), None)
        if penalty_event and penalty_event['type'] == 'penalty':
            penalty_event = next((e for e in reversed(current_events) if e['type'] == 'penalty_miss' or e.get('penalty')), penalty_event)
        primary = max((e for e in current_events if e['type'] in priority), key=lambda e: priority[e['type']], default=None)
        if primary and primary['type'] in {'foul','yellow','red'}:
            primary = next(e for e in reversed(current_events) if e['type'] in {'foul','yellow','red'})
        kind = primary['type'] if primary else 'passing'
        side = ids.index(primary['team_id']) if primary and primary.get('team_id') in ids else owner_side
        if kind in {'foul', 'yellow', 'red', 'offside'}:
            side = 1 - side
        # The side awarded a restart stays fixed even if a later chance changes the attack.
        restart_side = side
        # Give an attack room to develop during earlier open play. Never carry a plan
        # through a whistle, a competing incident or the change of ends.
        chance = primary if kind in {'goal','shot','save'} else None
        if kind in {'passing','tackle'} and not penalty_event:
            for ahead in range(minute+1, minute+4):
                if ahead == second_half:
                    break
                upcoming = events_by_minute.get(ahead, [])
                incident = max((e for e in upcoming if e['type'] in priority),
                               key=lambda e: priority[e['type']], default=None)
                if not incident:
                    continue
                if incident['type'] in {'tackle', 'throw_in', 'offside'}:
                    continue
                if (incident['type'] in {'goal','shot','save'} and not incident.get('penalty')
                        and (not primary or incident.get('team_id') == primary.get('team_id'))):
                    chance = incident
                break
        if chance:
            side = ids.index(chance['team_id'])
        direction = sign_for(side, minute)
        finish_spot = shot_spot(chance, direction, seed) if chance else None
        # A box foul is prepared like a chance: the ball arrives in the area before the whistle.
        box_target = None
        if kind in {'passing', 'tackle'} and not penalty_event and not chance:
            for ahead in range(minute + 1, minute + 6):
                if ahead == second_half:
                    break
                upcoming = events_by_minute.get(ahead, [])
                box_foul = next((e for e in upcoming if e['type'] == 'foul' and e.get('in_box')), None)
                if box_foul and box_foul.get('restart_team_id') in ids:
                    side = ids.index(box_foul['restart_team_id'])
                    direction = sign_for(side, minute)
                    hinted = box_foul.get('spot') or {}
                    box_target = {'x': hinted.get('x', 89 if direction == 1 else 11),
                                  'y': hinted.get('y', 50)}
                    break
                if any(e['type'] in priority and e['type'] not in {'tackle', 'throw_in', 'offside'} for e in upcoming):
                    break
        # The eventual shooter starts the run before the chance, even if the ball is briefly elsewhere.
        prep = None
        for ahead in range(minute + 1, minute + 7):
            if ahead == second_half:
                break
            upcoming_shot = next((e for e in events_by_minute.get(ahead, [])
                                  if e['type'] in {'goal', 'shot', 'save'} and not e.get('penalty')), None)
            if upcoming_shot:
                prep = upcoming_shot
                break
        prep_side = ids.index(prep['team_id']) if prep and prep.get('team_id') in ids else None
        prep_spot = shot_spot(prep, sign_for(prep_side, minute), seed) if prep_side is not None else None
        finished = any(e['type'] in {'fulltime', 'abandoned'} for e in current_events)
        opening = minute in {0, second_half}
        restart_kickoff = (pending or {}).get('kind') == 'kickoff'
        reset = opening or restart_kickoff
        # After a goal the teams keep the positions they finished in, then walk back.
        keep_shape = restart_kickoff and not opening
        previous_positions = {p['id']: p for field in (previous_frame or {}).get('fields', []) for p in field}
        # The same player starts the next scene where the previous scene ended.
        positions = {}
        for team_side, field in enumerate(fields):
            own_direction = 1 if (team_side == 0) == (minute <= halftime) else -1
            formation = FORMATIONS[tactics[team_side]['formation']]
            for player in field:
                slot = formation[player['slot']]
                depth = 5 if player['slot'] == 0 else 6 + (100 - slot['y']) * .48
                old = previous_positions.get(player['id']) if (not reset or keep_shape) else None
                positions[player['id']] = {'x': old['x'] if old and 'x' in old else depth if own_direction == 1 else 100-depth,
                                           'y': old['y'] if old and 'y' in old else slot['x']}
        ball = {'x': previous_ball['x'], 'y': previous_ball['y']}
        if reset:
            ball = {'x': 50., 'y': 50.}
        route = [dict(ball)]
        poses = {pid: [dict(point)] for pid, point in positions.items()}
        actions = []
        moved = {pid: 0. for pid in positions}
        # Off-ball players jog. Set pieces get a little more room, still short of a sprint.
        minute_budget = 26. if (pending or reset or kind in {'goal','shot','save','corner','foul','yellow','red','throw_in','offside'}) else 20.
        carrier = previous.get('carrier_id')
        if carrier not in active[owner_side] or reset:
            carrier = None
        restart = None
        phase = 'Construção da jogada'

        def pick(team_side, *, keeper=False, target=None, exclude=()):
            candidates = [p for p in fields[team_side] if (p['slot'] == 0) == keeper and p['id'] not in exclude]
            if not candidates:
                return None
            target = target or ball
            return min(candidates, key=lambda p: distance(positions[p['id']], target) + rng.uniform(0, 3))['id']

        def designated(team_side, role):
            roster = {p['id']: p for p in tactics[team_side].get('players', [])}
            return next((p['id'] for p in fields[team_side] if p['id'] in active[team_side] and roster.get(p['id'], {}).get(role)), None)

        def set_piece_taker(team_side, role, fallback):
            chosen = designated(team_side, role)
            return chosen if chosen else fallback

        def closest(team_side, point, exclude=()):
            candidates = [p for p in fields[team_side] if p['slot'] and p['id'] not in exclude and p['id'] in positions]
            if not candidates:
                return None
            return min(candidates, key=lambda p: (math.hypot((positions[p['id']]['x']-point['x'])*1.05, (positions[p['id']]['y']-point['y'])*.68), p['id']))['id']

        def span(a, b):
            return math.hypot((a['x']-b['x'])*1.05, (a['y']-b['y'])*.68)

        def inside_box(point, attacking_side):
            sign = sign_for(attacking_side, minute)
            depth = point['x'] if sign == 1 else 100 - point['x']
            return depth >= 84 and 20 <= point['y'] <= 80

        def pass_option(team_side, sideways=False):
            sign = sign_for(team_side, minute)
            opponents = [positions[p['id']] for p in fields[1-team_side]]
            style = tactics[team_side].get('attack_strategy')
            ranked = []
            for player in fields[team_side]:
                if not player['slot'] or player['id'] == carrier or player['id'] not in positions:
                    continue
                spot = positions[player['id']]
                score = pass_value(ball, spot, opponents, sign, style, sideways)
                if score is not None:
                    ranked.append((score, player['id']))
            return max(ranked)[1] if ranked else None

        def role_of(team_side, player):
            return FORMATIONS[tactics[team_side]['formation']][player['slot']]['position']

        def corner_marks(attacking_side, point, delivery, taker_id=None):
            """Near post, far post, penalty spot, edge and a short option."""
            sign = sign_for(attacking_side, minute)
            top = point['y'] < 50
            near_y, far_y = (42., 58.) if top else (58., 42.)
            mouth = 94. if sign == 1 else 6.
            box = 88. if sign == 1 else 12.
            edge = 78. if sign == 1 else 22.
            marks = {}
            attackers = [p for p in fields[attacking_side] if p['slot'] and p['id'] != taker_id]
            short_man = min(attackers, key=lambda p: distance(positions[p['id']], point), default=None) if attackers else None
            if short_man:
                marks[short_man['id']] = {'x': 91. if sign == 1 else 9., 'y': 13. if top else 87.}
            rest = [p for p in attackers if not short_man or p['id'] != short_man['id']]
            rest.sort(key=lambda p: -ATTACK[role_of(attacking_side, p)])
            spots = [
                {'x': mouth, 'y': near_y},
                {'x': mouth - sign * 1.2, 'y': far_y},
                {'x': box, 'y': 50.},
                {'x': edge, 'y': 47. if top else 53.},
                {'x': box - sign * 2, 'y': 36. if top else 64.},
            ]
            for player, spot in zip(rest, spots):
                marks[player['id']] = spot
            defenders = [p for p in fields[1-attacking_side] if p['slot']]
            defenders.sort(key=lambda p: distance(positions[p['id']], {'x': mouth, 'y': 50}))
            cover = [
                {'x': 96.2 if sign == 1 else 3.8, 'y': near_y},
                {'x': 95.4 if sign == 1 else 4.6, 'y': far_y},
                {'x': 90. if sign == 1 else 10., 'y': 50.},
                {'x': 86. if sign == 1 else 14., 'y': 44. if top else 56.},
                {'x': 84. if sign == 1 else 16., 'y': 56. if top else 44.},
                {'x': edge, 'y': 50.},
            ]
            for player, spot in zip(defenders, cover):
                marks[player['id']] = spot
            if delivery:
                for pid, spot in list(marks.items()):
                    marks[pid] = approach(spot, point, 4. if spot['y'] < 20 or spot['y'] > 80 else 6.)
            return marks

        def keep_onside():
            """Open play stays onside: nobody waits isolated beyond the last defender."""
            for team_side in (0, 1):
                sign = sign_for(team_side, minute)
                line_xs = [positions[p['id']]['x'] for p in fields[1-team_side] if p['slot']]
                if not line_xs:
                    continue
                line = max(line_xs) if sign == 1 else min(line_xs)
                for p in fields[team_side]:
                    if not p['slot']:
                        continue
                    if (positions[p['id']]['x'] - line) * sign > .6:
                        positions[p['id']] = {'x': round(clamp(line - sign * 1.4), 2), 'y': positions[p['id']]['y']}

        def support(team_side, point, set_piece=None):
            """Runs off the ball, defensive pressure, marking and box occupation."""
            attack_direction = 1 if (team_side == 0) == (minute <= halftime) else -1
            pressing = closest(1-team_side, point)
            # Two nearby players offer diagonal options; the others hold width and depth.
            helpers = sorted((p for p in fields[team_side] if p['slot'] and p['id'] != carrier),
                             key=lambda p: span(positions[p['id']], point))[:2]
            support_roles = {}
            if not set_piece:
                for index, mate in enumerate(helpers):
                    support_roles[mate['id']] = {
                        'x': clamp(point['x'] - attack_direction * (7 if index == 0 else -5), 12, 88),
                        'y': clamp(point['y'] + (12 if index == 0 else -12), 12, 88),
                    }
            previous_passer = actions[-1].get('from_id') if actions and actions[-1]['kind'] in {'pass', 'cross'} else None
            corner_roles = corner_marks(team_side, point, set_piece == 'corner_delivery') if set_piece in {'corner', 'corner_delivery'} else {}
            throw_roles = {}
            if set_piece == 'throw_in':
                mates = sorted((p for p in fields[team_side] if p['slot']), key=lambda p: distance(positions[p['id']], point))
                for rank, mate in enumerate(mates[:3]):
                    throw_roles[mate['id']] = {'x': clamp(point['x'] + (rank - 1) * 7), 'y': clamp(point['y'] + (-9 if point['y'] < 50 else 9))}
                markers = sorted((p for p in fields[1-team_side] if p['slot']), key=lambda p: distance(positions[p['id']], point))
                for rank, marker in enumerate(markers[:3]):
                    throw_roles[marker['id']] = {'x': clamp(point['x'] + (rank - 1) * 6), 'y': clamp(point['y'] + (-14 if point['y'] < 50 else 14))}
            for own_side, field in enumerate(fields):
                posture, attack, defense = profiles(tactics[own_side])
                own_direction = attack_direction if own_side == team_side else -attack_direction
                formation = FORMATIONS[tactics[own_side]['formation']]
                for p in field:
                    slot = formation[p['slot']]
                    assigned = False
                    recovering = False
                    if p['slot'] == 0:
                        shade = .28 if set_piece in {'corner', 'corner_delivery'} else .17
                        depth = 4.5 if set_piece else clamp(4.5 + max(0, (point['x'] if own_direction == 1 else 100-point['x']) - 35) * .12, 4.5, 11)
                        target = {'x': depth if own_direction == 1 else 100-depth,
                                  'y': 50 + (point['y']-50) * shade}
                    elif set_piece == 'kickoff':
                        depth = 6 + (100-slot['y']) * .48
                        target = {'x':depth if own_direction == 1 else 100-depth,'y':slot['x']}
                    elif p['id'] in corner_roles:
                        target = corner_roles[p['id']]
                        assigned = True
                    elif p['id'] in throw_roles:
                        target = throw_roles[p['id']]
                        assigned = True
                    elif set_piece == 'free_kick' and own_side != team_side and p['slot'] in {5,6,7} and (point['x'] if attack_direction == 1 else 100-point['x']) > 68:
                        wall = approach(point, {'x':100 if attack_direction == 1 else 0,'y':50}, 9.15)
                        target = {**wall, 'y':clamp(wall['y'] + (p['slot']-6)*2.3)}
                        assigned = True
                    elif set_piece == 'free_kick' and (point['x'] if attack_direction == 1 else 100-point['x']) > 68 and p['slot'] in {2, 3, 8, 9, 10}:
                        depth = 87 if own_side == team_side else 89
                        target = {'x': depth if attack_direction == 1 else 100-depth, 'y': clamp(36 + p['slot'] * 4.2)}
                        assigned = True
                    elif p['id'] == pressing and not set_piece and own_side == 1 - team_side:
                        # Pressão curta: não arrasta o marcador para dentro da linha de meio.
                        shape = {'x': positions[p['id']]['x'], 'y': positions[p['id']]['y']}
                        press = approach(
                            shape,
                            {'x': point['x'] - attack_direction * 2.2, 'y': point['y']},
                            5,
                        )
                        lane_y = clamp(50 + (slot['x'] - 50) * .92, 12, 88)
                        target = {
                            'x': press['x'],
                            'y': clamp(lane_y + (press['y'] - lane_y) * .35, 10, 90),
                        }
                    elif prep and p['id'] == prep.get('player_id') and own_side == prep_side and not set_piece:
                        # Start the forward's run during buildup, before the final shot frame.
                        target = approach(positions[p['id']], prep_spot, 9)
                    elif p['id'] in support_roles and not set_piece:
                        target = support_roles[p['id']]
                    elif p['id'] == previous_passer and own_side == team_side and not set_piece:
                        target = {'x': clamp(positions[p['id']]['x'] + own_direction * 5, 12, 86),
                                  'y': clamp(positions[p['id']]['y'] + (5 if point['y'] < 50 else -5), 10, 90)}
                    else:
                        in_possession = own_side == team_side
                        recovering = not in_possession
                        progress = point['x'] if own_direction == 1 else 100-point['x']
                        # The whole block slides with the ball. Lines keep their spacing.
                        shift = (progress - 50) * .58
                        drop = 0.
                        if recovering:
                            drop = 4.2 if tactics[own_side].get('defense_strategy') == 'Bloco baixo' else 1.8
                            if tactics[own_side].get('defense_strategy') == 'Pressão alta':
                                drop = .8
                        base = 7 + (100 - slot['y']) * .50
                        # The block holds a medium line. It only sinks when the ball is already in the box.
                        ball_depth = point['x'] if own_direction == 1 else 100 - point['x']
                        floor = 10 if ball_depth < 22 else 16
                        depth = clamp(base + shift + (2.4 if in_possession else -drop)
                                      + posture['depth'] * .45 + defense['depth'] * .45, floor, 84)
                        x = depth if own_direction == 1 else 100-depth
                        width = attack['width'] if in_possession else .94
                        if recovering:
                            target = {
                                'x': x,
                                'y': clamp(
                                    50 + (slot['x'] - 50) * max(width, .95) + (point['y'] - 50) * .04,
                                    10,
                                    90,
                                ),
                            }
                        else:
                            target = {
                                'x': x,
                                'y': clamp(50 + (slot['x'] - 50) * width + (point['y'] - 50) * .08),
                            }
                    current = positions[p['id']]
                    runner = bool(chance and p['id'] == chance.get('player_id') and chance.get('minute') == minute)
                    budget = 12. if runner else minute_budget
                    remaining = max(0., budget - moved[p['id']])
                    # Wall and box runners may close the gap while the ball is dead,
                    # even if the earlier buildup already used the open-play budget.
                    # The block slides together. A player left behind jogs back into the line.
                    gap = distance(current, target)
                    step_cap = 22. if assigned else (9. if runner else (6. if set_piece else (10.5 if gap > 12 else (8. if recovering else 6.4))))
                    limit = step_cap if assigned else min(remaining, step_cap)
                    nxt = approach(current, target, limit)
                    moved[p['id']] += distance(current, nxt)
                    positions[p['id']] = nxt
                if not set_piece and own_side != team_side:
                    sign = sign_for(own_side, minute)
                    buckets = {'def': [], 'mid': [], 'fwd': []}
                    for mate in field:
                        if not mate['slot'] or mate['slot'] == 0:
                            continue
                        slot_info = formation[mate['slot']]
                        role = slot_info['position']
                        if role in {'ZAG', 'LE', 'LD'} or slot_info['y'] >= 62:
                            buckets['def'].append(mate)
                        elif role in {'PE', 'PD', 'ATA'} or slot_info['y'] < 36:
                            buckets['fwd'].append(mate)
                        else:
                            buckets['mid'].append(mate)

                    def split_lines(back, front, gap):
                        if not back or not front:
                            return
                        back_x = sum(positions[player['id']]['x'] for player in back) / len(back)
                        front_x = sum(positions[player['id']]['x'] for player in front) / len(front)
                        missing = gap - ((front_x - back_x) if sign == 1 else (back_x - front_x))
                        if missing <= 0:
                            return
                        for player in back:
                            positions[player['id']]['x'] = clamp(
                                positions[player['id']]['x'] - missing * .5 if sign == 1 else positions[player['id']]['x'] + missing * .5,
                            )
                        for player in front:
                            positions[player['id']]['x'] = clamp(
                                positions[player['id']]['x'] + missing * .5 if sign == 1 else positions[player['id']]['x'] - missing * .5,
                            )

                    split_lines(buckets['def'], buckets['mid'], 8.)
                    split_lines(buckets['mid'], buckets['fwd'], 6.)
                    for group in buckets.values():
                        ordered = sorted(group, key=lambda player: positions[player['id']]['y'])
                        for index in range(1, len(ordered)):
                            prev, curr = ordered[index - 1], ordered[index]
                            gap_y = positions[curr['id']]['y'] - positions[prev['id']]['y']
                            if gap_y < 5.5:
                                push = (5.5 - gap_y) / 2
                                positions[prev['id']]['y'] = clamp(positions[prev['id']]['y'] - push)
                                positions[curr['id']]['y'] = clamp(positions[curr['id']]['y'] + push)
            if not set_piece and kind in {'passing', 'tackle'}:
                keep_onside()

        def step(action_kind, label, point, *, team_side=None, source=None, target=None, target_side=None, keeper=None, duration=1., setup=None):
            nonlocal ball, carrier, owner_side
            own = side if team_side is None else team_side
            end = {'x': clamp(point['x'], 0, 100), 'y': clamp(point['y'], 0, 100)}
            receiver_side = own if target_side is None else target_side
            support(receiver_side if action_kind in {'foul', 'offside', 'center_reset'} else own, end, setup)
            own_direction = 1 if (own == 0) == (minute <= halftime) else -1
            if target in positions:
                # The player on the ball has to meet it; everyone else stays inside the minute budget.
                meet = {'x': clamp(end['x'] - (own_direction * 1.2 if action_kind in {'carry', 'pass', 'cross'} else 0)),
                        'y': clamp(end['y']-.4)}
                if action_kind in {'carry', 'pass', 'cross', 'kickoff', 'free_kick', 'throw_in', 'goal_kick', 'corner',
                                   'corner_setup', 'goal_kick_setup', 'throw_in_setup', 'foul', 'offside', 'recovery', 'tackle', 'hold'}:
                    positions[target] = {'x': end['x'], 'y': end['y']} if action_kind == 'hold' else meet
                else:
                    positions[target] = approach(positions[target], meet, 6.)
            if keeper in positions and action_kind in {'goal', 'shot', 'save'}:
                # Goalkeeper pushes off, moves across the goal and stretches for the shot.
                positions[keeper] = {'x': 96.8 if direction == 1 else 3.2,
                                     'y': clamp(end['y'] if action_kind == 'save' else 50 + (end['y']-50)*.55, 36, 64)}
            if not setup and kind in {'passing', 'tackle'} and action_kind in {'pass', 'cross', 'carry', 'tackle', 'recovery', 'clearance'}:
                placed = dict(positions[target]) if target in positions else None
                keep_onside()
                if placed and (positions[target]['x'] != placed['x'] or positions[target]['y'] != placed['y']):
                    end = {**end, 'x': positions[target]['x'], 'y': positions[target]['y']}
            # A pass has to leave the previous spot. If the lane collapsed, send it sideways to the receiver.
            if action_kind in {'pass', 'cross'} and span(ball, end) < 6:
                end = {'x': clamp(ball['x'] + own_direction * 3, 4, 96),
                       'y': clamp(ball['y'] + (9 if ball['y'] <= 50 else -9), 6, 94)}
                if target in positions:
                    positions[target] = {'x': end['x'], 'y': end['y']}
            if target:
                end['player_id'] = target
            travel = span(ball, end)
            if action_kind in {'pass', 'cross', 'goal_kick', 'throw_in', 'free_kick', 'kickoff', 'corner'}:
                duration = .22 + travel / (19 if action_kind in {'cross', 'goal_kick'} else 14)
            elif action_kind == 'carry':
                duration = .25 + travel / 4.8
            elif action_kind in {'goal', 'shot', 'save'}:
                duration = .25 + travel / 25
            actions.append({'kind': action_kind, 'label': label, 'team_id': ids[own],
                            'from_id': source, 'to_id': target, 'to_team_id': ids[receiver_side],
                            'distance': distance(ball, end), 'duration': duration,
                            'keeper_id': keeper})
            route.append(end)
            for pid in poses:
                poses[pid].append(dict(positions[pid]))
            ball = end
            carrier = target if target in active[receiver_side] else None
            owner_side = receiver_side

        def possession(team_side, target=None):
            nonlocal carrier, owner_side
            if owner_side != team_side or carrier not in active[team_side]:
                recipient = target or pick(team_side)
                if recipient:
                    step('recovery', 'Recuperação da bola', ball, team_side=team_side, target=recipient)
            owner_side = team_side

        def move_ball(team_side, point, receiver=None, label=None, direct=False, reach=None):
            """The ball travels to a teammate, or the carrier takes it forward."""
            if receiver and receiver != carrier and receiver in positions and span(ball, positions[receiver]) < 7:
                receiver = pass_option(team_side, sideways=not direct)
            landing = dict(positions[receiver]) if receiver and receiver in positions else None
            # A direct ball goes to a teammate who is already in that lane, not back to a marker behind the play.
            opponents = [positions[p['id']] for p in fields[1-team_side]]
            in_lane = landing and (not direct or not point or span(landing, point) <= 11)
            in_lane = in_lane and lane_clearance(ball, landing, opponents) >= 1.3
            if receiver and receiver != carrier and landing and in_lane and span(ball, landing) >= 7:
                landing = dict(positions[receiver])
                cross = (abs(ball['y']-50) > 20 and abs(landing['y']-50) < 17 and abs(landing['x']-50) > 27)
                forward = (landing['x'] - ball['x']) * sign_for(team_side, minute)
                text = label or ('Cruzamento para a área' if cross else
                                 'Passe em profundidade' if forward >= 12 else
                                 'Toque de lado' if abs(landing['y']-ball['y']) >= 6 else 'Passe curto')
                step('cross' if cross else 'pass', text, landing, team_side=team_side, source=carrier,
                     target=receiver, duration=1.25)
                return
            sign = sign_for(team_side, minute)
            goal = point or carry_target(ball, opponents, sign, tactics[team_side].get('attack_strategy') == 'Pelas pontas')
            stride = min(reach or 12, max(7., span(ball, goal)))
            landing = approach(ball, goal, stride)
            if span(ball, landing) < 6:
                landing = {'x': clamp(ball['x'] + sign * 7, 8, 92),
                           'y': clamp(ball['y'] + rng.choice([-1, 1]) * 6, 12, 88)}
            carry_label = label if label and label not in {'Toque de lado', 'Passe curto', 'Passe em profundidade', 'Bola longa', 'Passe para finalizar'} else None
            step('carry', carry_label or ('Drible' if span(ball, landing) >= 7 else 'Condução da bola'), landing,
                 team_side=team_side, source=carrier, target=carrier, duration=1.35)

        def build(team_side):
            # One open-play action per simulated minute; possession changes and
            # restarts already use this minute's turn on the ball.
            if actions:
                return
            possession(team_side)
            if actions:
                return
            sign = sign_for(team_side, minute)
            style = tactics[team_side].get('attack_strategy')
            progress = ball['x'] if sign == 1 else 100 - ball['x']
            counter = style == 'Contra-ataque' or (style != 'Posse de bola' and progress < 46 and rng.random() < .42)
            approaching = bool((finish_spot and chance and chance['minute'] > minute) or box_target)
            target = finish_spot if finish_spot and chance and chance['minute'] > minute else box_target
            if approaching and target:
                left = max(1, (chance['minute'] if chance else minute + 2) - minute)
                pace = 16 if style == 'Bolas longas' else 13
                stride = min(pace, max(8., (span(ball, target) - 16) / left))
                point = approach(ball, target, max(stride, 8))
                runner = pick(team_side, target=point, exclude={carrier})
                if runner and runner in positions:
                    # The receiver runs into the lane, then the ball travels to him.
                    positions[runner] = approach(positions[runner], point, 14)
                    move_ball(team_side, point, runner, direct=True)
                else:
                    move_ball(team_side, point, label='Condução para o ataque', reach=max(stride, 8))
                return
            if counter:
                outlet = {'x': clamp(ball['x'] + sign * rng.uniform(14, 20), 12, 88),
                          'y': clamp(ball['y'] + rng.uniform(-12, 12), 16, 84)}
                runner = pass_option(team_side, False)
                move_ball(team_side, outlet, runner, 'Contra-ataque em velocidade', direct=True, reach=20)
                return
            opponents = [positions[p['id']] for p in fields[1-team_side]]
            pressure = min((span(ball, opponent) for opponent in opponents), default=20.)
            if style in {'Posse de bola', 'Pelas pontas'} or pressure < 6 or rng.random() < .7:
                receiver = pass_option(team_side, sideways=style == 'Posse de bola')
                if receiver:
                    move_ball(team_side, positions[receiver], receiver)
                    return
            goal = carry_target(ball, opponents, sign, wide=style == 'Pelas pontas')
            if style == 'Bolas longas':
                receiver = pass_option(team_side, False)
                move_ball(team_side, goal, receiver, 'Bola longa', direct=True, reach=18)
            else:
                move_ball(team_side, goal, label='Drible', reach=11)

        def hand_to_shooter(shooter):
            """The shooter finishes from the ball. A pass is used only when it actually travels."""
            nonlocal carrier
            if shooter not in active[side]:
                return
            if carrier == shooter:
                return
            goal = {'x': 100 if direction == 1 else 0, 'y': 50}
            if (carrier != shooter and shooter in positions and span(ball, positions[shooter]) >= 7
                    and span(positions[shooter], goal) <= 20):
                step('pass', 'Passe para finalizar', dict(positions[shooter]), team_side=side,
                     source=carrier, target=shooter, duration=1.1)
                return
            # Keep the ball with its actual owner while the forward approaches.
            # A run without the ball must never be labelled as a dribble.
            if span(positions[shooter], ball) > 2.2:
                # Show the support run once, instead of several repeated waits.
                # Its travel still participates in the scene's duration.
                arrival = approach(positions[shooter], ball, span(positions[shooter], ball) - 1.5)
                source = carrier
                step('hold', 'Portador protege a bola e espera o apoio', dict(ball), team_side=side,
                     source=source, target=source, duration=1.8)
                positions[shooter] = arrival
                poses[shooter][-1] = dict(arrival)
            step('recovery', 'Atacante domina para finalizar', dict(ball), team_side=side,
                 source=carrier, target=shooter, duration=.35)

        def prepare_finish(shooter, assist):
            possession(side)
            # Inside shooting range the next touch is the shot.
            goal = {'x':100 if direction == 1 else 0,'y':50}
            if distance(ball, goal) <= 20:
                hand_to_shooter(shooter)
                return
            guard = 0
            while distance(ball, goal) > 20 and guard < 3:
                arrival = finish_spot if span(ball, finish_spot) <= 24 else approach(ball, finish_spot, 16)
                runner = shooter if shooter in positions and guard == 2 else pick(side, target=arrival, exclude={carrier})
                if runner in positions:
                    positions[runner] = approach(positions[runner], arrival, 14)
                    move_ball(side, arrival, runner, direct=True, reach=18)
                else:
                    move_ball(side, arrival, label='Condução para finalizar', reach=18)
                guard += 1
            guard = 0
            while distance(ball, goal) > 20 and finish_spot and guard < 3:
                move_ball(side, finish_spot, label='Condução para finalizar', reach=max(18, span(ball, finish_spot)))
                guard += 1
            hand_to_shooter(shooter)

        def stage_contact(awarded, offender, in_area, hinted, label):
            """A foul needs the ball, the player on it, a teammate near and the offender close."""
            nonlocal ball, carrier, owner_side
            possession(awarded)
            victim = carrier if carrier in active[awarded] else pick(awarded)
            sign = sign_for(awarded, minute)
            if in_area:
                if inside_box(ball, awarded):
                    spot = {'x': ball['x'], 'y': ball['y']}
                elif hinted and inside_box(hinted, awarded):
                    spot = {'x': hinted['x'], 'y': hinted['y']}
                else:
                    spot = {'x': 89. if sign == 1 else 11., 'y': clamp(ball['y'], 34, 66)}
            else:
                spot = {'x': ball['x'], 'y': ball['y']}
                if inside_box(spot, awarded):
                    spot = {'x': 82. if sign == 1 else 18., 'y': clamp(spot['y'], 24, 76)}
            if victim and span(ball, spot) > 6:
                step('carry', 'Condução até o contato', spot, team_side=awarded, source=victim, target=victim, duration=1.15)
                victim = carrier
            if victim in positions:
                positions[victim] = {'x': spot['x'], 'y': spot['y']}
            ball = {'x': spot['x'], 'y': spot['y']}
            if offender not in active[1 - awarded] or offender not in positions:
                offender = pick(1 - awarded, target=spot)
            mate = closest(awarded, spot, exclude={victim} if victim else ())
            step('foul', label, spot, team_side=1 - awarded, source=offender, target=victim,
                 target_side=awarded, setup=None if in_area else 'free_kick', duration=1.55)
            # Pin the contact after the block has shifted, so the whistle matches the picture.
            if victim in positions:
                positions[victim] = {'x': spot['x'], 'y': spot['y']}
                poses[victim][-1] = dict(positions[victim])
            if offender in positions:
                positions[offender] = {'x': clamp(spot['x'] - sign * 1.8), 'y': clamp(spot['y'] + 1.6)}
                poses[offender][-1] = dict(positions[offender])
            if mate in positions and span(positions[mate], spot) > 12:
                positions[mate] = {'x': clamp(spot['x'] - sign * 6), 'y': clamp(spot['y'] + 7)}
                poses[mate][-1] = dict(positions[mate])
            ball = {**ball, 'x': spot['x'], 'y': spot['y'], 'player_id': victim}
            route[-1] = {**route[-1], 'x': spot['x'], 'y': spot['y']}
            if actions:
                actions[-1]['distance'] = distance(route[-2], route[-1])
            carrier = victim
            owner_side = awarded
            return victim

        def clear_box(defending_side):
            sign = sign_for(defending_side, minute)
            clearer = carrier if owner_side == defending_side and carrier else pick(defending_side)
            outlet = {'x':clamp(ball['x'] + sign*23), 'y':clamp(ball['y']+rng.uniform(-12,12))}
            teammate = pick(defending_side, target=outlet, exclude={clearer})
            if teammate:
                outlet = approach(positions[teammate], outlet, 5)
            step('clearance','Zaga afasta o perigo',outlet,team_side=defending_side,
                 source=clearer,target=teammate,duration=1.2)

        def arrange_kickoff(kicking_side):
            """Place both teams in their own halves before the restart."""
            for team_side, field in enumerate(fields):
                own_direction = 1 if (team_side == 0) == (minute <= halftime) else -1
                formation = FORMATIONS[tactics[team_side]['formation']]
                for p in field:
                    slot = formation[p['slot']]
                    depth = 6 if p['slot'] == 0 else 10 + (100 - slot['y']) * .36
                    x = depth if own_direction == 1 else 100 - depth
                    x = min(x, 47) if own_direction == 1 else max(x, 53)
                    positions[p['id']] = {'x': round(x, 2), 'y': round(slot['x'], 2)}
            forwards = [p for p in fields[kicking_side] if p['slot'] and role_of(kicking_side, p) in {'ATA', 'PE', 'PD'}]
            if not forwards:
                forwards = [p for p in fields[kicking_side] if p['slot'] and role_of(kicking_side, p) in {'MEI', 'ATA'}]
            if not forwards:
                forwards = [p for p in fields[kicking_side] if p['slot']]
            forwards.sort(key=lambda p: (-ATTACK[role_of(kicking_side, p)], abs(positions[p['id']]['y'] - 50)))
            if forwards:
                sign = sign_for(kicking_side, minute)
                positions[forwards[0]['id']] = {'x': 50 - sign * 1.2, 'y': 50.}
                if len(forwards) > 1:
                    positions[forwards[1]['id']] = {'x': 50 - sign * 4.5, 'y': 54.}
            return forwards[0]['id'] if forwards else None

        def return_to_center(scoring_side):
            awarded = 1-scoring_side
            step('center_reset','Bola no centro para a nova saída',{'x':50.,'y':50.},
                 team_side=awarded,setup='kickoff',duration=2.4)
            return {'kind':'kickoff','team_id':ids[awarded],'taker_id':None,'ready':False,'stage':'walk'}

        # Resume exactly the restart awarded in the previous scene.
        if pending and not reset and not penalty_event:
            restart_side = ids.index(pending['team_id'])
            taker = pending.get('taker_id')
            if taker not in active[restart_side]:
                taker = pick(restart_side, keeper=pending['kind'] == 'goal_kick')
            if not taker:
                taker = pick(restart_side, keeper=pending['kind'] == 'goal_kick') or pick(restart_side)
            restart_kind = pending['kind']
            sign = sign_for(restart_side, minute)
            advanced = restart_kind == 'free_kick' and (ball['x']-50)*sign > 18
            if (restart_kind == 'corner' or advanced) and not pending.get('ready') and kind not in {'goal','shot','save'} and not finished:
                label = ('Movimentação nos dois postes' if restart_kind == 'corner' else
                         'Cobrador espera a formação da barreira')
                step('hold', label, ball, team_side=restart_side, target=taker, setup=restart_kind)
                restart = {**pending, 'ready':True, 'taker_id':taker}
            elif restart_kind == 'corner':
                top = ball['y'] < 50
                attacking_finish = kind in {'goal','shot','save'} and side == restart_side
                short = (not attacking_finish) and rng.random() < .34
                if short:
                    point = {'x': 91 if sign == 1 else 9, 'y': 14 if top else 86}
                    target = closest(restart_side, point, exclude={taker})
                    step('corner', 'Escanteio curto', point, team_side=restart_side,
                         source=taker, target=target, duration=1.25, setup='corner_delivery')
                    cross_to = {'x': 90 if sign == 1 else 10, 'y': 44 if top else 56}
                    header = pick(restart_side, target=cross_to, exclude={taker, target})
                    step('cross', 'Cruzamento depois do escanteio curto', cross_to, team_side=restart_side,
                         source=carrier, target=header, duration=1.35, setup='corner_delivery')
                    clear_box(1-restart_side)
                else:
                    far = rng.random() < .45
                    point = {'x': 91 if sign == 1 else 9, 'y': (57 if top else 43) if far else (43 if top else 57)}
                    target = (primary.get('assist_id') or primary.get('player_id')) if attacking_finish else None
                    if target not in active[restart_side] or target == taker:
                        target = pick(restart_side if attacking_finish else 1-restart_side, target=point, exclude={taker})
                    step('corner', 'Cruzamento no segundo poste' if far else 'Cruzamento na pequena área', point,
                         team_side=restart_side, source=taker, target=target,
                         target_side=restart_side if attacking_finish else 1-restart_side,
                         duration=1.5, setup='corner_delivery')
                    if not attacking_finish:
                        clear_box(1-restart_side)
            else:
                shooting_now = chance and chance.get('minute') == minute and ids.index(chance['team_id']) == restart_side
                building = chance and finish_spot and chance.get('minute', 0) > minute and ids.index(chance['team_id']) == restart_side
                if shooting_now and finish_spot:
                    target_point = finish_spot
                elif building:
                    # The restart keeps the attack moving toward the chance instead of resetting the field.
                    target_point = approach(ball, finish_spot, 16)
                else:
                    target_point = ({'x':86 if sign == 1 else 14, 'y':50} if advanced else
                                    {'x':clamp(ball['x']+sign*11), 'y':clamp(ball['y']*.8+10)})
                target = (chance.get('assist_id') or chance.get('player_id')) if shooting_now else None
                if target not in active[restart_side] or target == taker:
                    target = pick(restart_side, target=target_point, exclude={taker})
                point = target_point if shooting_now or advanced or building else approach(positions.get(target,ball),target_point,5)
                if restart_kind == 'throw_in':
                    target = closest(restart_side, {'x': clamp(ball['x'] + sign * 8), 'y': clamp(ball['y'] + (-12 if ball['y'] < 50 else 12))}, exclude={taker}) or target
                    point = approach(ball, positions.get(target, ball), 16)
                    if distance(ball, point) > 18:
                        point = approach(ball, point, 16)
                if restart_kind == 'goal_kick':
                    taker = pick(restart_side, keeper=True) or taker
                    positions[taker] = dict(ball)
                    # The keeper clears long and the team steps up with the ball.
                    target_point = {'x': clamp(ball['x'] + sign * rng.uniform(36, 50), 18, 82),
                                    'y': clamp(rng.uniform(22, 78))}
                    target = pick(restart_side, target=target_point, exclude={taker})
                    point = target_point
                label = {'free_kick':'Falta levantada na área' if advanced else 'Falta cobrada com passe curto',
                         'throw_in':'Cobrança de lateral', 'goal_kick':'Tiro de meta lançado pelo goleiro'}.get(restart_kind,'Reposição de bola')
                if taker in positions:
                    positions[taker] = dict(ball)
                step(restart_kind, label, point, team_side=restart_side, source=taker, target=target, duration=1.55 if restart_kind == 'goal_kick' else 1.3)
            pending = None

        if reset and not finished:
            kickoff_side = (ids.index(pending['team_id']) if minute != second_half and pending and pending['kind'] == 'kickoff'
                            else int(minute == second_half))
            after_goal = minute not in {0, second_half} and pending and pending.get('kind') == 'kickoff'
            if after_goal and not pending.get('ready') and pending.get('stage') != 'hold':
                ball = {'x': 50., 'y': 50.}
                route[0] = dict(ball)
                taker = arrange_kickoff(kickoff_side)
                # The walk is the whole minute: players leave the goal area and settle in their halves.
                for pid in list(positions):
                    positions[pid] = dict(poses[pid][0])
                step('hold', 'Jogadores voltam ao meio para a saída', ball,
                     team_side=kickoff_side, target=taker, setup='kickoff', duration=3.2)
                arrange_kickoff(kickoff_side)
                for pid in poses:
                    poses[pid][-1] = dict(positions[pid])
                restart = {'kind':'kickoff','team_id':ids[kickoff_side],'taker_id':taker,'ready':False,'stage':'hold'}
                phase = 'Jogadores se posicionam no meio'
            elif after_goal and not pending.get('ready'):
                ball = {'x': 50., 'y': 50.}
                route[0] = dict(ball)
                taker = arrange_kickoff(kickoff_side)
                for pid in poses:
                    poses[pid][0] = dict(positions[pid])
                step('hold', 'Times posicionados no meio, aguardando a saída', ball,
                     team_side=kickoff_side, target=taker, setup='kickoff', duration=2.6)
                arrange_kickoff(kickoff_side)
                for pid in poses:
                    poses[pid][-1] = dict(positions[pid])
                restart = {'kind':'kickoff','team_id':ids[kickoff_side],'taker_id':taker,'ready':True,'stage':'hold'}
                phase = 'Times posicionados para a saída'
            else:
                if not after_goal:
                    arrange_kickoff(kickoff_side)
                    for pid in poses:
                        poses[pid][0] = dict(positions[pid])
                taker = pending.get('taker_id') if pending and pending.get('taker_id') in positions else arrange_kickoff(kickoff_side)
                positions[taker] = {'x':50.,'y':50.}
                poses[taker][0] = dict(positions[taker])
                partner = next((p['id'] for p in fields[kickoff_side]
                                if p['slot'] and p['id'] != taker and role_of(kickoff_side, p) in {'ATA', 'PE', 'PD', 'MEI'}), None)
                receiver = partner or pick(kickoff_side, target={'x':50,'y':50}, exclude={taker})
                if receiver in positions:
                    positions[receiver] = {'x': 50 - sign_for(kickoff_side, minute) * 4.2, 'y': 54.}
                point = approach(ball, positions[receiver], 8) if receiver else ball
                step('kickoff', 'Saída de bola no círculo central', point, team_side=kickoff_side, source=taker, target=receiver)
                phase = 'Saída de bola'
                pending = None

        # After a goal the restart ceremony finishes before any later incident.
        holding_restart = reset and minute not in {0, second_half}
        # A corner or free kick already awarded is taken before a new whistle.
        if restart and kind in {'offside', 'throw_in', 'tackle'}:
            kind = 'restart'
        if holding_restart:
            pass
        elif penalty_event:
            # The dedicated camera remains authoritative for penalty playback.
            phase = 'Disputa de pênaltis'
            box_foul = next((e for e in current_events if e['type'] == 'foul' and e.get('in_box')), None)
            shootout = str(penalty_event['type']).startswith('shootout')
            if box_foul and not shootout:
                awarded = ids.index(box_foul['restart_team_id']) if box_foul.get('restart_team_id') in ids else 1 - ids.index(box_foul['team_id'])
                stage_contact(awarded, box_foul.get('player_id'), True, box_foul.get('spot'), 'Falta dentro da área')
                mark = {'x': ball['x'], 'y': ball['y']}
                victim = carrier
                step('hold', 'Pênalti marcado', mark, team_side=awarded, source=victim, target=victim, duration=1.1)
                if victim in positions:
                    positions[victim] = dict(mark)
                    poses[victim][-1] = dict(mark)
                ball = {**ball, **mark, 'player_id': victim}
                route[-1] = {**route[-1], **mark}
            if penalty_event.get('penalty') and penalty_event['type'] == 'goal':
                restart = return_to_center(ids.index(penalty_event['team_id']))
        elif kind == 'offside':
            awarded = restart_side
            flagged = 1 - awarded
            attacker = primary.get('player_id') if primary.get('player_id') in active[flagged] else pick(flagged)
            sign = sign_for(flagged, minute)
            line_players = [p for p in fields[awarded] if p['slot']]
            line_x = (max if sign == 1 else min)(positions[p['id']]['x'] for p in line_players) if line_players else (72 if sign == 1 else 28)
            spot = primary.get('spot') or {}
            ahead = line_x + sign * 4.5
            if spot.get('x') is not None:
                ahead = max(ahead, spot['x']) if sign == 1 else min(ahead, spot['x'])
            point = {'x': round(clamp(ahead, 8, 92), 2), 'y': round(clamp(spot.get('y', ball['y']), 24, 76), 2)}
            if attacker in positions:
                positions[attacker] = dict(point)
            passer = carrier if owner_side == flagged and carrier in active[flagged] and carrier != attacker else pick(flagged, exclude={attacker})
            step('pass', 'Passe nas costas da zaga', point, team_side=flagged, source=passer, target=attacker, duration=1.2)
            if attacker in positions:
                positions[attacker] = dict(point)
            recipient = closest(awarded, point)
            step('offside', 'Impedimento · a defesa volta a marcar', point, team_side=flagged,
                 source=attacker, target=recipient, target_side=awarded, setup='free_kick', duration=1.5)
            # The flag shows the runner beyond the line, then he comes back onside.
            held = [positions[p['id']]['x'] for p in fields[awarded] if p['slot'] and p['id'] != recipient]
            if held and attacker in positions:
                line_now = max(held) if sign == 1 else min(held)
                spot_now = {'x': round(clamp(line_now + sign * 2.2, 8, 92), 2), 'y': point['y']}
                positions[attacker] = {'x': round(clamp(line_now + sign * 3.2, 6, 94), 2), 'y': point['y']}
                poses[attacker][-1] = dict(positions[attacker])
                ball = {**ball, **spot_now, 'player_id': recipient}
                route[-1] = {**route[-1], **spot_now}
                if recipient in positions:
                    positions[recipient] = dict(spot_now)
                    poses[recipient][-1] = dict(spot_now)
            taker = set_piece_taker(awarded, 'free_kick_taker', recipient)
            if taker and taker != recipient and taker in positions:
                positions[taker] = dict(ball)
                poses[taker][-1] = dict(ball)
                carrier = taker
                ball = {**ball, 'player_id': taker}
            restart = {'kind':'free_kick','team_id':ids[awarded],'taker_id':taker}
            phase = 'Impedimento'
        elif kind in {'foul','yellow','red'}:
            recipient = stage_contact(side, primary.get('player_id'), bool(primary.get('in_box')), primary.get('spot'),
                                      'Falta · o jogo para para a cobrança')
            taker = set_piece_taker(side, 'free_kick_taker', recipient)
            if taker and taker != recipient and taker in positions:
                positions[taker] = {'x': ball['x'], 'y': ball['y']}
                poses[taker][-1] = dict(positions[taker])
                if recipient in positions:
                    positions[recipient] = {'x': clamp(ball['x'] - sign_for(side, minute) * 2.4), 'y': ball['y']}
                    poses[recipient][-1] = dict(positions[recipient])
                carrier = taker
                ball = {**ball, 'player_id': taker}
            restart = {'kind':'free_kick','team_id':ids[side],'taker_id':taker}
            phase = 'Falta marcada' if kind == 'foul' else 'Cartão e cobrança de falta'
            card = next((e for e in reversed(current_events) if e['type'] in {'yellow','red'} and e.get('team_id') == primary.get('team_id')), None)
            if card:
                phase = 'Cartão vermelho · falta para o adversário' if card['type']=='red' else 'Cartão amarelo · falta para o adversário'
        elif kind in {'goal','shot','save'}:
            shooter = primary.get('player_id')
            if shooter not in active[side]:
                shooter = pick(side)
            prepare_finish(shooter, primary.get('assist_id'))
            goal_mouth = {'x':100 if direction == 1 else 0, 'y':50}
            if span(ball, goal_mouth) > 20 and finish_spot:
                move_ball(side, finish_spot, label='Condução para finalizar', reach=max(18, span(ball, finish_spot)))
                hand_to_shooter(shooter)
            keeper = pick(1-side, keeper=True)
            if keeper in positions:
                positions[keeper] = {'x': 95.8 if direction == 1 else 4.2,
                                     'y': clamp(50 + (ball['y'] - 50) * .42, 40, 60)}
            outcome = primary.get('save_outcome','held')
            goal_x = 100 if direction == 1 else 0
            if kind == 'save':
                side_dive = 1 if ball['y'] >= 50 else -1
                if rng.random() < .32:
                    side_dive *= -1
                save_y = clamp(50 + side_dive * rng.uniform(3.1, 4.5), 45.4, 54.6)
                if rng.random() < .26:
                    save_y = clamp(50 + rng.uniform(-1.4, 1.4), 48.4, 51.6)
                point = {'x': 96.4 if direction == 1 else 3.6, 'y': round(save_y, 2)}
                label = 'Goleiro se estica no canto' if abs(save_y - 50) >= 2.6 else 'Goleiro espalma no meio do gol'
                step('save', label, point, team_side=side, source=shooter, target=keeper, target_side=1-side, keeper=keeper, duration=1.25)
                if outcome == 'held':
                    step('hold', 'Goleiro encaixa, protege a bola e organiza a saída', ball, team_side=1-side, source=keeper, target=keeper, duration=1.5)
                    phase='Defesa e encaixe do goleiro'
                elif outcome == 'rebound':
                    step('rebound', 'Goleiro espalma e a bola sobra na pequena área',
                         {'x': 88.5 if direction == 1 else 11.5, 'y': clamp(save_y + rng.uniform(-5, 5), 36, 64)},
                         team_side=side, duration=.75)
                    clear_box(1-side)
                    phase='Defesa, rebote e corte da zaga'
            else:
                point = ({'x':goal_x,'y':rng.uniform(46,54) if kind=='goal' else rng.choice([34.,66.])}
                         if not primary.get('blocked') else approach(ball, {'x':goal_x,'y':50}, 3))
                step(kind,'Gol!' if kind=='goal' else 'Chute bloqueado' if primary.get('blocked') else 'Finalização para fora',point,team_side=side,source=shooter,keeper=keeper,duration=1.45)
                phase='Gol!' if kind=='goal' else 'Finalização'
                if kind=='goal':
                    restart=return_to_center(side)
                elif not primary.get('blocked'):
                    spot = {'x':94.5 if direction == 1 else 5.5,'y':43 if point['y'] < 50 else 57}
                    if keeper in positions:
                        positions[keeper] = dict(spot)
                    step('goal_kick_setup','Goleiro prepara o tiro de meta',spot,team_side=1-side,target=keeper)
                    restart={'kind':'goal_kick','team_id':ids[1-side],'taker_id':keeper}
            corner = next((e for e in current_events if e['type']=='corner' and e.get('team_id')==ids[side]),None)
            if kind != 'goal' and (corner or (kind=='save' and outcome=='corner')):
                behind_goal = {'x':goal_x,'y':30. if ball['y'] < 50 else 70.}
                step('parry' if kind=='save' else 'deflection','Goleiro espalma pela linha de fundo' if kind=='save' else 'Desvio para escanteio',behind_goal,team_side=side,duration=.6)
                point={'x':98.7 if direction==1 else 1.3,'y':1.3 if ball['y']<50 else 98.7}
                taker=set_piece_taker(side, 'corner_taker', closest(side, point) or pick(side, target=point))
                if taker in positions:
                    positions[taker] = dict(point)
                step('corner_setup','Jogadores ocupam a área para o escanteio',point,team_side=side,target=taker,setup='corner',duration=1.8)
                restart={'kind':'corner','team_id':ids[side],'taker_id':taker}
                phase='Defesa para escanteio' if kind=='save' else 'Escanteio · equipes na área'
        elif kind=='corner':
            point={'x':98.7 if direction==1 else 1.3,'y':rng.choice([1.3,98.7])}
            taker=set_piece_taker(side, 'corner_taker', closest(side, point) or pick(side, target=point))
            if taker in positions:
                positions[taker] = dict(point)
            step('corner_setup','Equipes se posicionam para o escanteio',point,team_side=side,target=taker,setup='corner',duration=1.8)
            restart={'kind':'corner','team_id':ids[side],'taker_id':taker}
            phase='Escanteio'
        elif kind=='throw_in':
            awarded = restart_side
            line = {'x': clamp(ball['x'], 8, 92), 'y': 1.3 if ball['y'] <= 50 else 98.7}
            # Whoever is nearest the exit takes it from that touchline.
            taker = closest(awarded, line)
            if distance(ball, line) > 1.5:
                step('deflection', 'Bola sai pela linha lateral', line, team_side=awarded, duration=1.05)
            if taker in positions:
                positions[taker] = approach(positions[taker], line, 24)
            step('throw_in_setup', 'Lateral · cobra quem está mais perto', line,
                 team_side=awarded, target=taker, setup='throw_in', duration=1.25)
            restart = {'kind':'throw_in', 'team_id': ids[awarded], 'taker_id': taker}
            phase = 'Arremesso lateral'
        elif kind=='tackle':
            tackler=primary.get('player_id') if primary.get('player_id') in active[side] else pick(side)
            step('tackle','Desarme e mudança de posse',ball,team_side=side,target=tackler)
            phase='Recuperação da posse'
        elif not finished and minute != halftime and not reset:
            if not reset:
                if not chance and not actions and rng.random() < .12:
                    challenger = closest(1-owner_side, ball)
                    if challenger and span(positions[challenger], ball) <= 6:
                        side = 1-owner_side
                        direction = sign_for(side, minute)
                        step('tackle', 'Pressão e recuperação da posse', ball, team_side=side,
                             source=challenger, target=challenger)
                if not actions:
                    circulating = tactics[side].get('attack_strategy') == 'Posse de bola'
                    quiet = not chance and not box_target and rng.random() < (.30 if circulating else .42)
                    if quiet:
                        possession(side)
                        support(side, ball)
                        if carrier and not actions:
                            step('hold', 'O time se mexe e mantém a bola', ball, team_side=side,
                                 source=carrier, target=carrier, duration=1.4)
                    else:
                        build(side)
            phase = 'Jogo de posição' if actions and actions[-1]['kind'] == 'hold' and not restart else ('Bola em circulação' if len(actions) > 3 else 'Ataque organizado')
            if restart:
                phase = 'Preparação do escanteio' if restart['kind'] == 'corner' else 'Preparação da falta'

        later_events = current_events[current_events.index(primary)+1:] if primary else current_events
        late_foul = next((e for e in reversed(later_events) if e['type'] in {'foul','yellow','red'}), None)
        # A foul after the ball is already dead does not cancel the goal kick or the corner.
        dead_ball = restart and restart.get('kind') in {'goal_kick', 'corner', 'kickoff'}
        if late_foul and kind not in {'foul','yellow','red','goal'} and not penalty_event and not holding_restart and not dead_ball:
            awarded = 1-ids.index(late_foul['team_id'])
            recipient = stage_contact(awarded, late_foul.get('player_id'), bool(late_foul.get('in_box')), late_foul.get('spot'),
                                      'Falta · bola para a cobrança adversária')
            taker = set_piece_taker(awarded, 'free_kick_taker', recipient)
            if taker and taker != recipient and taker in positions:
                positions[taker] = {'x': ball['x'], 'y': ball['y']}
                poses[taker][-1] = dict(positions[taker])
                carrier = taker
                ball = {**ball, 'player_id': taker}
            restart={'kind':'free_kick','team_id':ids[awarded],'taker_id':taker}
            phase='Falta marcada · jogo interrompido'
        if minute==halftime and not primary:
            phase='Intervalo'
        if reset and not primary and phase not in {
            'Jogadores se posicionam no meio',
            'Times posicionados para a saída',
            'Saída de bola',
        }:
            phase='Saída de bola'
        if finished:
            phase='Fim de jogo'
        # After a corner or a clearance the block closes again instead of staying split.
        if not reset and not penalty_event and not restart and kind in {'passing', 'tackle'}:
            for own_side, field in enumerate(fields):
                own_direction = sign_for(own_side, minute)
                formation = FORMATIONS[tactics[own_side]['formation']]
                in_possession = owner_side == own_side
                progress = ball['x'] if own_direction == 1 else 100 - ball['x']
                shift = (progress - 50) * .58
                drop = 0. if in_possession else (4.2 if tactics[own_side].get('defense_strategy') == 'Bloco baixo' else 1.8)
                ball_depth = ball['x'] if own_direction == 1 else 100 - ball['x']
                floor = 10 if ball_depth < 22 else 16
                for p in field:
                    if not p['slot'] or p['id'] == carrier or (prep and p['id'] == prep.get('player_id')):
                        continue
                    slot = formation[p['slot']]
                    base = 7 + (100 - slot['y']) * .50
                    depth = clamp(base + shift + (2.4 if in_possession else -drop), floor, 84)
                    target = {'x': depth if own_direction == 1 else 100 - depth,
                              'y': clamp(50 + (slot['x'] - 50) * .94 + (ball['y'] - 50) * .08)}
                    if distance(positions[p['id']], target) > 9:
                        positions[p['id']] = approach(positions[p['id']], target, 12)
                        poses[p['id']][-1] = dict(positions[p['id']])
            keep_onside()
            for pid in poses:
                poses[pid][-1] = dict(positions[pid])
        # The taker stays on the ball until the corner, free kick or goal kick is taken.
        if restart and restart.get('kind') in {'corner', 'free_kick', 'goal_kick', 'throw_in'}:
            taker_id = restart.get('taker_id')
            if taker_id in positions:
                positions[taker_id] = {'x': ball['x'], 'y': ball['y']}
                poses[taker_id][-1] = dict(positions[taker_id])
                carrier = taker_id
                owner_side = ids.index(restart['team_id'])
        # Open play keeps the last line: attackers do not stand isolated beyond the defense.
        if not reset and not penalty_event and not restart and kind not in {'goal', 'shot', 'save', 'offside', 'corner'}:
            for team_side in (0, 1):
                sign = sign_for(team_side, minute)
                line_xs = [positions[p['id']]['x'] for p in fields[1-team_side] if p['slot']]
                if not line_xs:
                    continue
                line = max(line_xs) if sign == 1 else min(line_xs)
                for p in fields[team_side]:
                    if not p['slot']:
                        continue
                    if (positions[p['id']]['x'] - line) * sign > .4:
                        positions[p['id']] = {'x': round(clamp(line - sign * 1.5), 2), 'y': positions[p['id']]['y']}
                        poses[p['id']][-1] = dict(positions[p['id']])
            if carrier in positions and distance(positions[carrier], ball) > 2.5:
                # Keep a completed pass on its landing spot. The receiver comes back to the ball.
                if actions and actions[-1]['kind'] in {'pass', 'cross', 'hold'}:
                    positions[carrier] = {'x': ball['x'], 'y': ball['y']}
                    poses[carrier][-1] = dict(positions[carrier])
                else:
                    ball = {**ball, 'x': positions[carrier]['x'], 'y': positions[carrier]['y']}
                    route[-1] = {**route[-1], 'x': ball['x'], 'y': ball['y']}
                    if actions and len(route) > 1:
                        actions[-1]['distance'] = distance(route[-2], route[-1])
        for field in fields:
            for player in field:
                player.update(positions[player['id']])
        # Endpoint attachment is explicit; carded/expelled players never acquire a restart.
        if carrier not in active[owner_side] or finished or (minute == halftime and not primary):
            carrier=None
        # Contact and keeper corrections can move the final route endpoints.
        for action, origin, destination in zip(actions, route, route[1:]):
            action['distance'] = distance(origin, destination)
        tracking={'ball':dict(ball),'path':route,'actions':actions,'player_paths':poses,
                  'possession_team_id':ids[owner_side],'carrier_id':carrier,'phase':phase,
                  'event_type':kind,'attack_direction':direction,'restart':restart,'reset':reset}
        frame['tracking']=tracking
        if penalty_event:
            penalty=penalty_details(penalty_event,teams,fields,penalty_rng)
            tracking['penalty']=penalty
            intro,setup=penalty['stage']=='intro',penalty['stage']=='setup'
            tracking['phase']='Disputa de pênaltis' if intro else 'Preparação da cobrança' if setup else 'Gol de pênalti!' if penalty['converted'] else 'Cobrança não convertida'
        time_scene(frame)
        previous,previous_ball,previous_frame,pending=tracking,dict(ball),frame,restart
    simulation['tracking_version']=TRACKING_VERSION
    return simulation
