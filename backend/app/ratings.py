"""Performance ratings use only actions already revealed at the requested minute."""


def rate_players(teams, events, minute, score):
    visible = [e for e in events if e["minute"] <= minute]
    result = []
    for side, team in enumerate(teams):
        entered = {pid: 0 for pid in team["lineup"]}
        left = {}
        for e in visible:
            if e.get("team_id") != team["id"]:
                continue
            if e["type"] == "substitution":
                entered[e["player_id"]] = e["minute"]
                left[e["out_id"]] = e["minute"]
            elif e["type"] in {"red", "injury"}:
                left[e["player_id"]] = e["minute"]
        for p in team["players"]:
            if p["id"] not in entered:
                continue
            start, end = entered[p["id"]], min(minute, left.get(p["id"], minute))
            minutes = max(0, end - start)
            value = 6.2
            own_goals = assists = saves = tackles = 0
            conceded = 0
            for e in visible:
                if e["type"] == "goal" and e.get("team_id") != team["id"] and start <= e["minute"] <= end:
                    conceded += 1
                if e.get("team_id") == team["id"] and e.get("assist_id") == p["id"] and e["type"] == "goal":
                    assists += 1
                    value += .65
                if e.get("keeper_id") == p["id"] and e.get("team_id") != team["id"]:
                    saves += 1
                    value += .12
                if e.get("team_id") != team["id"] or e.get("player_id") != p["id"]:
                    continue
                kind = e["type"]
                if kind == "goal":
                    own_goals += 1
                    value += 1.2 if p["position"] in {"ZAG", "LE", "LD", "VOL"} else .95
                elif kind == "tackle":
                    tackles += 1
                    value += .09
                elif kind == "yellow": value -= .25
                elif kind == "red": value -= 1.2
                elif kind == "shot": value -= .025
                elif kind == "save": value += .03
                elif kind == "penalty_miss": value -= .7
            if p["position"] in {"GOL", "ZAG", "LE", "LD", "VOL"}:
                value -= conceded * (.22 if p["position"] == "GOL" else .16)
                if minute >= 60 and minutes >= 60 and conceded == 0:
                    value += .55
            value += max(-.3, min(.3, (score[side] - score[1 - side]) * .1)) * min(1, minutes / 60)
            result.append({"id": p["id"], "team_id": team["id"], "name": p["name"], "position": p["position"], "minutes": minutes, "rating": round(max(1, min(10, value)), 1), "goals": own_goals, "assists": assists, "saves": saves, "tackles": tackles})
    return sorted(result, key=lambda p: (-p["rating"], -p["minutes"], p["name"]))
