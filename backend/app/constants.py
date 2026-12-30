"""Formations are ordered from goalkeeper to forwards; coordinates are percentages."""
import json
from pathlib import Path

POSITION_FIT = json.loads((Path(__file__).resolve().parents[2] / 'shared' / 'position-fit.json').read_text(encoding='utf-8'))

def slots(rows):
    result = [{"position": "GOL", "x": 50, "y": 88}]
    for positions, y in rows:
        for index, position in enumerate(positions):
            result.append({"position": position, "x": (index + 1) * 100 / (len(positions) + 1), "y": y})
    return result


FORMATIONS = {
    "3-4-2-1": slots([(["ZAG", "ZAG", "ZAG"], 72), (["LE", "VOL", "MC", "LD"], 48), (["MEI", "MEI"], 30), (["ATA"], 16)]),
    "3-4-3": slots([(["ZAG", "ZAG", "ZAG"], 71), (["LE", "MC", "MC", "LD"], 47), (["PE", "ATA", "PD"], 18)]),
    "3-5-2": slots([(["ZAG", "ZAG", "ZAG"], 70), (["LE", "VOL", "LD"], 50), (["MC", "MEI"], 34), (["ATA", "ATA"], 16)]),
    "4-1-4-1": slots([(["LE", "ZAG", "ZAG", "LD"], 71), (["VOL"], 52), (["PE", "MC", "MC", "PD"], 40), (["ATA"], 17)]),
    "4-2-2-2": slots([(["LE", "ZAG", "ZAG", "LD"], 70), (["VOL", "VOL"], 52), (["MEI", "MEI"], 32), (["ATA", "ATA"], 18)]),
    "4-2-3-1": slots([(["LE", "ZAG", "ZAG", "LD"], 72), (["VOL", "VOL"], 54), (["PE", "MEI", "PD"], 35), (["ATA"], 16)]),
    "4-3-1-2": slots([(["LE", "ZAG", "ZAG", "LD"], 70), (["MC", "VOL", "MC"], 46), (["MEI"], 32), (["ATA", "ATA"], 18)]),
    "4-3-3": slots([(["LE", "ZAG", "ZAG", "LD"], 69), (["MC", "VOL", "MC"], 45), (["PE", "ATA", "PD"], 20)]),
    "4-4-1-1": slots([(["LE", "ZAG", "ZAG", "LD"], 70), (["PE", "MC", "MC", "PD"], 44), (["MEI"], 28), (["ATA"], 17)]),
    "4-4-2": slots([(["LE", "ZAG", "ZAG", "LD"], 69), (["PE", "MC", "MC", "PD"], 44), (["ATA", "ATA"], 20)]),
    "4-5-1": slots([(["LE", "ZAG", "ZAG", "LD"], 71), (["PE", "MC", "VOL", "MC", "PD"], 42), (["ATA"], 17)]),
    "5-3-2": slots([(["LE", "ZAG", "ZAG", "ZAG", "LD"], 70), (["MC", "VOL", "MEI"], 43), (["ATA", "ATA"], 19)]),
    "5-4-1": slots([(["LE", "ZAG", "ZAG", "ZAG", "LD"], 72), (["PE", "MC", "MC", "PD"], 42), (["ATA"], 16)]),
}
POSITIONS = ["GOL", "ZAG", "LE", "LD", "VOL", "MC", "MEI", "PE", "PD", "ATA"]
GROUPS = POSITION_FIT['groups']
ATTACK = {"GOL": .02, "ZAG": .13, "LE": .32, "LD": .32, "VOL": .35, "MC": .55, "MEI": .78, "PE": .95, "PD": .95, "ATA": 1.2}
DEFENSE = {"GOL": .1, "ZAG": 1.1, "LE": .85, "LD": .85, "VOL": .9, "MC": .55, "MEI": .3, "PE": .22, "PD": .22, "ATA": .12}


def suitability(natural, assigned):
    if natural == assigned:
        return POSITION_FIT['natural']
    if natural == "GOL" or assigned == "GOL":
        return POSITION_FIT['goalkeeper']
    if GROUPS[natural] == GROUPS[assigned]:
        return POSITION_FIT['same_group']
    related = POSITION_FIT['related']
    return POSITION_FIT['related_group'] if any(GROUPS[natural] in group and GROUPS[assigned] in group for group in related) else POSITION_FIT['unrelated']
