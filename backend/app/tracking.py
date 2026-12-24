"""Persist a deterministic tactical reconstruction of the simulator's actual events."""
import math



TRACKING_VERSION = 22


def distance(a, b):
    """Distance in metres on the same 105 x 68 pitch as the 2D view."""
    return round(math.hypot((a['x'] - b['x']) * 1.05, (a['y'] - b['y']) * .68))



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
    from .play_director import reconstruct
    return reconstruct(simulation, teams, seed, start)
