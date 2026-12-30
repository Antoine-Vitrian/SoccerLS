"""Estimated market value in millions of euros from overall, age and position."""

POSITION_FACTOR = {
    "GOL": 0.72,
    "ZAG": 0.88,
    "LE": 0.92,
    "LD": 0.92,
    "VOL": 0.96,
    "MC": 1.0,
    "MEI": 1.08,
    "PE": 1.14,
    "PD": 1.14,
    "ATA": 1.22,
}


def _age_factor(age: int) -> float:
    if age <= 18:
        return 0.42 + (age - 15) * 0.09
    if age <= 21:
        return 0.69 + (age - 18) * 0.085
    if age <= 24:
        return 0.94 + (age - 21) * 0.02
    if age <= 28:
        return 1.0
    if age <= 31:
        return 1.0 - (age - 28) * 0.11
    if age <= 34:
        return 0.67 - (age - 31) * 0.14
    return max(0.1, 0.25 - (age - 34) * 0.04)


def market_value_millions(player: dict) -> float:
    skill = player["ability"] / 100
    talent = skill ** 3.35 * 168
    position = POSITION_FACTOR.get(player["position"], 1.0)
    raw = talent * position * _age_factor(int(player["age"]))
    clamped = min(220.0, max(0.1, raw))
    return round(clamped, 1)