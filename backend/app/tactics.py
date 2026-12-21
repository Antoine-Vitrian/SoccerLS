"""Shared tactical profiles for sporting decisions and the 2D reconstruction."""
import json
from pathlib import Path

TACTICS = json.loads((Path(__file__).resolve().parents[2] / 'shared' / 'tactics.json').read_text(encoding='utf-8'))


def profiles(team):
    return (TACTICS['mentality'][team.get('mentality') or 'Equilibrada'],
            TACTICS['attack'][team.get('attack_strategy') or 'Equilibrado'],
            TACTICS['defense'][team.get('defense_strategy') or 'Equilibrada'])


def effort(team, position):
    mentality, attack, defense = profiles(team)
    # Width particularly taxes the players repeatedly advancing down the flanks.
    wide = 1.06 if team.get('attack_strategy') == 'Pelas pontas' and position in {'LE', 'LD', 'PE', 'PD'} else 1.
    return mentality['effort'] * attack['effort'] * defense['effort'] * wide


def power_modifier(team, opponent, kind):
    mentality, attack, defense = profiles(team)
    value = mentality.get(kind, 1) * (attack['attack'] if kind == 'attack' else
                                     defense['defense'] if kind == 'defense' else
                                     attack['midfield'] * defense['midfield'])
    if kind == 'attack':
        style, opposition = team.get('attack_strategy'), opponent.get('defense_strategy')
        if style == 'Contra-ataque' and opposition == 'Pressão alta':
            value *= 1.17
        if style == 'Posse de bola' and opposition == 'Bloco baixo':
            value *= .94
        if style == 'Pelas pontas' and opposition == 'Marcação individual':
            value *= 1.08
    return value
