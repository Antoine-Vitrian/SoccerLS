"""Spatial decisions on a 105 x 68 metre pitch, independent of match outcomes."""
import math


def metres(a, b):
    return math.hypot((b['x'] - a['x']) * 1.05, (b['y'] - a['y']) * .68)


def lane_clearance(origin, destination, opponents):
    """Closest opponent to the interior of a ground passing lane, in metres."""
    dx, dy = (destination['x'] - origin['x']) * 1.05, (destination['y'] - origin['y']) * .68
    squared = dx * dx + dy * dy
    clearance = 30.
    for opponent in opponents:
        ox, oy = (opponent['x'] - origin['x']) * 1.05, (opponent['y'] - origin['y']) * .68
        t = (ox * dx + oy * dy) / max(.01, squared)
        if .08 < t < .94:
            clearance = min(clearance, math.hypot(ox - t * dx, oy - t * dy))
    return clearance


def pass_value(origin, destination, opponents, sign, style, sideways=False):
    length = metres(origin, destination)
    maximum = 44 if style == 'Bolas longas' else 32
    if length < 7 or length > maximum:
        return None
    lane = lane_clearance(origin, destination, opponents)
    space = min((metres(destination, opponent) for opponent in opponents), default=20.)
    # An available teammate is not enough: the ball must also have a route there.
    if lane < 1.3 or space < 1.8:
        return None
    progress = (destination['x'] - origin['x']) * sign * 1.05
    width = abs(destination['y'] - origin['y']) * .68
    directness = 1.15 if style in {'Contra-ataque', 'Bolas longas'} else .45 if style == 'Posse de bola' else .8
    score = progress * directness + min(space, 10) * 1.6 + min(lane, 6) * 1.8 - abs(length - 14) * .35
    if sideways:
        score += min(width, 15) * .65 - abs(progress) * .45
    if style == 'Pelas pontas':
        score += abs(destination['y'] - 50) * .15
    # A safe return pass is useful when the player with the ball is being pressed.
    pressure = min((metres(origin, opponent) for opponent in opponents), default=20.)
    if pressure < 5:
        score += min(lane, 8) * 2 + min(space, 10)
    return score


def carry_target(ball, opponents, sign, wide=False):
    """Advance towards open grass instead of dribbling straight into a defender."""
    options = []
    for shift in (0, -9, 9, -16, 16):
        point = {'x': max(8, min(92, ball['x'] + sign * (8 if abs(shift) < 10 else 5))),
                 'y': max(10, min(90, ball['y'] + shift))}
        space = min((metres(point, p) for p in opponents), default=20.)
        lane = lane_clearance(ball, point, opponents)
        score = min(space, 12) + min(lane, 7) * 1.8 - abs(shift) * .08
        if wide:
            score += abs(point['y'] - 50) * .12
        options.append((score, point))
    return max(options, key=lambda option: option[0])[1]
