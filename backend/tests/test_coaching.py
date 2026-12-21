import copy
import json
import random
from collections import Counter

import pytest

from backend.app import db
from backend.app.coaching import pick_substitution
from backend.app.seed import seed_database
from backend.app.simulator import simulate


@pytest.fixture
def teams(tmp_path, monkeypatch):
    monkeypatch.setattr(db, 'DB_PATH', tmp_path / 'coaching.db')
    db.init_db()
    with db.connection(write=True) as conn:
        seed_database(conn)
        return [{'id': row['id'], **json.loads(row['data'])} for row in conn.execute('SELECT * FROM teams')]


def player(pid, position='MC', ability=80):
    return {'id': pid, 'position': position, 'ability': ability}


def test_tired_players_are_prioritised_but_weaker_reserves_can_enter():
    field = [{'id': 'tired', 'slot': 5}, {'id': 'fresh', 'slot': 7}]
    roster = {p['id']: p for p in [player('tired'), player('fresh'), player('strong', ability=86), player('weak', ability=72)]}
    outgoing, incoming = Counter(), Counter()
    for seed in range(500):
        old, new, _ = pick_substitution(random.Random(seed), {'formation': '4-3-3'}, roster, field,
                                        {'tired', 'fresh'}, lambda p: .48 if p['id'] == 'tired' else .96, 75, 0, {})
        outgoing[old['id']] += 1
        incoming[new['id']] += 1
    assert outgoing['tired'] > 470
    assert 0 < incoming['weak'] < incoming['strong']


def test_score_changes_which_sector_is_refreshed():
    field = [{'id': 'defender', 'slot': 2}, {'id': 'forward', 'slot': 9}]
    roster = {p['id']: p for p in [player('defender', 'ZAG'), player('forward', 'ATA'),
                                  player('defsub', 'ZAG'), player('attsub', 'ATA')]}
    counts = {}
    for margin in (-1, 1):
        counts[margin] = Counter()
        for seed in range(500):
            _, new, reason = pick_substitution(random.Random(seed), {'formation': '4-3-3'}, roster, field,
                                               {'defender', 'forward'}, lambda p: .7, 80, margin, {})
            counts[margin][new['position']] += 1
            assert ('virada' if margin < 0 else 'vantagem') in reason
    assert counts[-1]['ATA'] > counts[1]['ATA']
    assert counts[1]['ZAG'] > counts[-1]['ZAG']


def test_injury_replacement_never_returns_a_subbed_player_or_puts_a_keeper_outfield():
    field = [{'id': 'hurt', 'slot': 2}, {'id': 'keeper', 'slot': 0}]
    roster = {p['id']: p for p in [player('hurt', 'ZAG'), player('keeper', 'GOL'),
                                  player('left', 'ZAG', 99), player('benchkeeper', 'GOL', 99),
                                  player('available', 'ZAG', 65)]}
    choice = pick_substitution(random.Random(5), {'formation': '4-3-3'}, roster, field,
                               {'hurt', 'keeper', 'left'}, lambda p: .8, 25, 0, {}, forced='hurt')
    assert choice[0]['id'] == 'hurt' and choice[1]['id'] == 'available'
    assert 'lesão' in choice[2]


def test_tactics_change_possession_shots_and_fatigue(teams, monkeypatch):
    monkeypatch.setattr('backend.app.tracking.add_tracking', lambda result, *args, **kwargs: result)
    results = {}
    for attack, defense in [('Posse de bola', 'Bloco baixo'), ('Bolas longas', 'Pressão alta')]:
        home, away = copy.deepcopy(teams[:2])
        home.update(attack_strategy=attack, defense_strategy=defense, manual_control=True)
        away['manual_control'] = True
        possession, shots, energy = [], [], []
        for seed in range(80):
            result = simulate(home, away, seed=seed, rules={'injuries_enabled': False})
            frame = result['frames'][90]
            possession.append(frame['stats'][0]['possession'])
            shots.append(frame['stats'][0]['shots'])
            energy.extend(p['energy'] for p in frame['fields'][0] if p['slot'])
        results[attack] = (sum(possession) / 80, sum(shots) / 80, sum(energy) / len(energy))
    slow, direct = results['Posse de bola'], results['Bolas longas']
    assert slow[1] < direct[1]
    assert slow[2] > direct[2] + 5
    # Separate defense from attack to verify possession independently.
    home, away = copy.deepcopy(teams[:2])
    differences = []
    for seed in range(60):
        home['attack_strategy'] = 'Posse de bola'
        possession = simulate(home, away, seed=seed)['frames'][-1]['stats'][0]['possession']
        home['attack_strategy'] = 'Bolas longas'
        differences.append(possession - simulate(home, away, seed=seed)['frames'][-1]['stats'][0]['possession'])
    assert sum(differences) / len(differences) > 1


def test_tracking_depicts_short_combinations_and_direct_play(teams):
    samples = {}
    for attack in ('Posse de bola', 'Bolas longas'):
        home, away = copy.deepcopy(teams[:2])
        home['attack_strategy'] = attack
        game = simulate(home, away, seed=42)
        plays = [f['tracking']['actions'] for f in game['frames']
                 if f['tracking']['event_type'] == 'passing' and f['tracking']['possession_team_id'] == home['id']
                 and f['tracking']['actions']]
        samples[attack] = sum(map(len, plays)) / len(plays)
    assert samples['Posse de bola'] > samples['Bolas longas']
