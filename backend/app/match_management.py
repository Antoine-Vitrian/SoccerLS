"""Apply paused match changes and regenerate only the unplayed remainder."""
import copy
import json
import secrets

from fastapi import HTTPException

from .competitions import settings_for
from .simulator import simulate
from .tracking import TRACKING_VERSION, add_tracking


def apply_changes(conn, match, payload):
    if match['status'] != 'live' or not match['paused']:
        raise HTTPException(409, 'Pause a partida antes de fazer alterações.')
    if payload.expected_minute != match['minute']:
        raise HTTPException(409, 'A partida foi atualizada. Reabra as alterações.')
    simulation = json.loads(match['simulation'])
    minute = match['minute']
    regular_duration = simulation.get('regular_duration', next((e['minute'] for e in simulation['events'] if e['type'] == 'shootout_start'), simulation['duration']))
    if minute >= regular_duration:
        raise HTTPException(409, 'As alterações de equipe terminam antes da disputa de pênaltis.')
    teams = json.loads(match['snapshot'])
    if simulation.get('tracking_version') != TRACKING_VERSION:
        add_tracking(simulation, teams, seed=match['id'])
    side = next((s for s, t in enumerate(teams) if t['id'] == payload.team_id), None)
    if side is None:
        raise HTTPException(422, 'Equipe não participa desta partida.')
    frame = copy.deepcopy(simulation['frames'][minute])
    for index, tactics in enumerate(frame.get('tactics', [])):
        teams[index].update({k: v for k, v in tactics.items() if v is not None})
    team = teams[side]
    players = {p['id']: p for p in team['players']}
    active = {p['id']: p for p in frame['fields'][side]}
    own_events = [e for e in simulation['events'] if e['minute'] <= minute and e.get('team_id') == team['id']]
    played = set(team['lineup']) | {e['player_id'] for e in own_events if e['type'] == 'substitution'}
    unavailable = {e['player_id'] for e in own_events if e['type'] in {'red', 'injury'}}
    ids = [pid for pid in payload.lineup if pid]
    if len(ids) != len(set(ids)) or not set(ids) <= set(players):
        raise HTTPException(422, 'Escalação contém jogadores repetidos ou fora dos relacionados.')
    if len(ids) != len(active):
        raise HTTPException(422, 'Mantenha o número de atletas em campo. Uma expulsão não pode ser reposta.')
    if any(pid in unavailable for pid in ids):
        raise HTTPException(422, 'Um jogador expulso ou lesionado não pode entrar em campo.')
    if not payload.lineup[0] or players[payload.lineup[0]]['position'] != 'GOL' or any(players[pid]['position'] == 'GOL' for pid in payload.lineup[1:] if pid):
        raise HTTPException(422, 'Escale um goleiro no gol e jogadores de linha nas outras posições.')
    incoming = [pid for pid in ids if pid not in active]
    outgoing = [pid for pid in active if pid not in ids]
    if any(pid in played for pid in incoming):
        raise HTTPException(422, 'Um atleta que já saiu não pode voltar à partida.')
    substitutions = sum(e['type'] == 'substitution' for e in own_events)
    if substitutions + len(incoming) > 5:
        raise HTTPException(422, 'O limite é de cinco substituições por equipe.')
    events = [copy.deepcopy(e) for e in simulation['events'] if e['minute'] <= minute]
    for new_id, old_id in zip(incoming, outgoing):
        events.append({'minute': minute, 'type': 'substitution', 'team_id': team['id'], 'player_id': new_id, 'player_name': players[new_id]['name'], 'out_id': old_id, 'out_name': players[old_id]['name'], 'manual': True, 'text': f'Alteração do técnico: entra {players[new_id]["name"]}, sai {players[old_id]["name"]}.'})
    team.update({k: getattr(payload, k) for k in ('formation', 'mentality', 'attack_strategy', 'defense_strategy', 'manual_control')})
    events.append({'minute': minute, 'type': 'tactical_change', 'team_id': team['id'], 'player_id': None, 'player_name': None, 'text': f'{team["short_name"]} ajusta o time: {team["formation"]}, {team["mentality"].lower()}.', 'formation': team['formation']})
    # Keep the played action and ball exactly where the coach paused the match.
    slots = {p['slot']: p for p in active.values()}
    frame['fields'][side] = [
        {'id': pid, 'slot': slot, 'energy': active.get(pid, {}).get('energy', 100),
         'yellow': active.get(pid, {}).get('yellow', 0),
         'x': slots.get(slot, {}).get('x', 50), 'y': slots.get(slot, {}).get('y', 50)}
        for slot, pid in enumerate(payload.lineup) if pid
    ]
    tracking = frame['tracking']
    if tracking['possession_team_id'] == team['id'] and tracking['carrier_id'] in active:
        tracking['carrier_id'] = payload.lineup[active[tracking['carrier_id']]['slot']]
    frame['stats'][side]['substitutions'] += len(incoming)
    history = copy.deepcopy(simulation['frames'][:minute + 1])
    history[-1] = frame
    first = conn.execute('SELECT home_score,away_score FROM matches WHERE id=?', (match.get('first_leg_id'),)).fetchone() if match.get('first_leg_id') else None
    aggregate = [first['away_score'], first['home_score']] if first else None
    deciding = match['stage'] in {'knockout', 'third_place'} and match['leg'] == match['leg_count']
    result = simulate(*teams, seed=secrets.randbits(64), rules=settings_for(conn, match['league_id']), knockout=deciding, aggregate=aggregate, neutral=bool(match['neutral']), resume={'minute': minute, 'frames': history, 'events': events, 'regular_duration': regular_duration, 'first_half_added': simulation.get('first_half_added', 0)})
    shootout = result['shootout'] or [None, None]
    conn.execute('UPDATE matches SET simulation=?, events=?, duration=?, winner_id=?, shootout_home=?, shootout_away=?, player_ratings=? WHERE id=?', (json.dumps(result, ensure_ascii=False), json.dumps(result['events'], ensure_ascii=False), result['duration'], result['winner_id'] if match['stage'] != 'knockout' or deciding else None, *shootout, json.dumps(result['player_ratings'], ensure_ascii=False), match['id']))
