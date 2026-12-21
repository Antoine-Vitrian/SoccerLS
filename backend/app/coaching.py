"""Weighted substitution choices using only the state already played."""
import math
from .constants import ATTACK, DEFENSE, FORMATIONS, POSITION_FIT, suitability


def pick_substitution(rng, team, roster, field, played, energy, minute, margin, yellows, forced=None):
    choices = []
    fallback_choices = []
    urgency = min(1., max(0., (minute - 40) / 45))
    min_fit = POSITION_FIT['same_group']
    for outgoing in field:
        if (forced and outgoing['id'] != forced) or (not forced and outgoing['slot'] == 0):
            continue
        old = roster[outgoing['id']]
        position = FORMATIONS[team['formation']][outgoing['slot']]['position']
        freshness = energy(outgoing)
        effective = old['ability'] * suitability(old['position'], position)
        for player in roster.values():
            if player['id'] in played or (player['position'] == 'GOL') != (position == 'GOL'):
                continue
            fit = suitability(player['position'], position)
            if not forced and fit < min_fit:
                continue
            fresh_quality = player['ability'] * fit
            gain = fresh_quality - effective * freshness
            tiredness = (1 - freshness) * 100
            # Late in a match, refresh the sector that can change or protect the result.
            need = (ATTACK[position] if margin < 0 else DEFENSE[position] if margin > 0 else .5)
            natural_need = (ATTACK[player['position']] if margin < 0 else DEFENSE[player['position']] if margin > 0 else .5)
            tactical = (need * 9 + natural_need * 5) * urgency
            if team.get('attack_strategy') == 'Pelas pontas' and player['position'] in {'PE', 'PD', 'LE', 'LD'}:
                tactical += 3
            value = tiredness * .9 + gain * .7 + tactical - (1 - fit) * 60
            value += min(1, yellows.get(old['id'], 0)) * 3
            entry = (value, outgoing, player, tiredness, gain)
            if fit >= min_fit:
                choices.append(entry)
            else:
                fallback_choices.append(entry)
    pool = choices or (fallback_choices if forced else [])
    if not pool:
        return None
    best = max(c[0] for c in pool)
    # Every eligible option remains possible. Stronger fits are favoured, not guaranteed.
    weights = [math.exp(max(-12, (c[0] - best) / 7)) for c in pool]
    _, outgoing, incoming, tiredness, gain = rng.choices(pool, weights=weights)[0]
    reason = ('Troca forçada por lesão' if forced else
              'Renovar o fôlego e buscar o empate ou a virada' if margin < 0 and minute >= 60 else
              'Renovar o fôlego e proteger a vantagem' if margin > 0 and minute >= 60 else
              'Renovar um jogador cansado' if tiredness >= 20 else
              'Buscar mais rendimento na posição' if gain > 5 else 'Dar novas opções ao time')
    return outgoing, incoming, reason
