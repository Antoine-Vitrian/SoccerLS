import json
import time
from fastapi import HTTPException
from .competitions import advance_competition, build_table, settings_for, stage_label, total_schedule
from .constants import FORMATIONS, suitability
from .ratings import rate_players
from .simulator import eligible_team
from .tracking import TRACKING_VERSION, add_tracking
from .rosters import resolve_callups
from .broadcast import scene_timing, time_scene


def get_team(conn, team_id):
    row = conn.execute("SELECT * FROM teams WHERE id=?", (team_id,)).fetchone()
    if not row: raise HTTPException(404, "Time não encontrado.")
    return resolve_callups(conn, {"id": row["id"], **json.loads(row["data"])})


def rating(team):
    players = {p["id"]: p for p in team["players"]}
    values = [players[pid]["ability"] * suitability(players[pid]["position"], FORMATIONS[team["formation"]][i]["position"]) for i, pid in enumerate(team["lineup"]) if pid in players]
    return round(sum(values) / len(values)) if values else 0


def ready_error(team):
    if len(team["players"]) < 11 or any(not pid for pid in team["lineup"]): return f'{team["name"]}: cadastre ao menos 11 jogadores e preencha toda a escalação.'
    if sum(p["captain"] for p in team["players"]) != 1: return f'{team["name"]}: escolha um capitão.'
    if not any(p["penalty_order"] for p in team["players"]): return f'{team["name"]}: escolha ao menos um cobrador de pênaltis.'
    return None


def match_row(conn, match_id):
    row = conn.execute("SELECT * FROM matches WHERE id=?", (match_id,)).fetchone()
    if not row: raise HTTPException(404, "Partida não encontrada.")
    return dict(row)


def frame_seconds(match, frame):
    """Legacy preferences cannot change the shared broadcast pace."""
    return scene_timing(frame)[1]


def synchronize(conn, match):
    if match["status"] != "live": return match
    now = time.time()
    elapsed = match["elapsed"]
    simulation = json.loads(match['simulation'])
    if simulation.get('tracking_version') != TRACKING_VERSION and match.get('snapshot'):
        add_tracking(simulation, json.loads(match['snapshot']), seed=match['id'])
        match['simulation'] = json.dumps(simulation, ensure_ascii=False)
        conn.execute('UPDATE matches SET simulation=?, speed=1 WHERE id=?', (match['simulation'], match['id']))
    if not match["paused"] and match["anchor"] is not None:
        remaining = max(0, now - match['anchor'])
        while remaining > 0 and elapsed < match['duration']:
            index = min(int(elapsed), match['duration'])
            current = simulation['frames'][index]
            cost = frame_seconds(match, current)
            needed = (index + 1 - elapsed) * cost
            if remaining + 1e-9 < needed:
                elapsed += remaining / cost
                break
            elapsed = index + 1
            remaining -= needed
    minute = min(match["duration"], int(elapsed))
    frame = simulation['frames'][minute]
    finished = minute >= match["duration"]
    match.update(elapsed=min(elapsed, match["duration"]), minute=minute, anchor=now, home_score=frame["score"][0], away_score=frame["score"][1], status="finished" if finished else "live", paused=0 if finished else match["paused"])
    conn.execute("UPDATE matches SET elapsed=?, minute=?, anchor=?, home_score=?, away_score=?, status=?, paused=? WHERE id=?", tuple(match[k] for k in ("elapsed", "minute", "anchor", "home_score", "away_score", "status", "paused", "id")))
    if finished: advance_competition(conn, match["league_id"])
    return match


def match_summary(match):
    result = {key: match[key] for key in ("id", "league_id", "round", "home_id", "away_id", "status", "minute", "home_score", "away_score", "speed", "paused", "duration", "stage", "group_name")}
    result['first_half_added'] = json.loads(match['simulation']).get('first_half_added', 0) if match.get('simulation') else 0
    result['speed'] = 1
    for key in ("winner_id", "shootout_home", "shootout_away"):
        result[key] = match.get(key) if match["status"] == "finished" else None
    for key, default in [('first_leg_id', None), ('leg', 1), ('leg_count', 1), ('tie_size', 0), ('neutral', 0)]:
        result[key] = match.get(key, default)
    return result


def match_view(conn, match, after_minute=None):
    match = synchronize(conn, match)
    result = match_summary(match)
    league = settings_for(conn, match["league_id"])
    result["competition"] = {k: league[k] for k in ("id", "name", "edition", "competition_id", "primary_color", "secondary_color", "logo", "format")}
    count = conn.execute("SELECT COUNT(*) FROM matches WHERE league_id=? AND round=? AND stage=?", (match["league_id"], match["round"], match["stage"])).fetchone()[0]
    result["stage_label"] = stage_label(match["stage"], count * 2)
    if match.get('tie_size'):
        result['stage_label'] = stage_label(match['stage'], match['tie_size'])
    result['aggregate'] = None
    result['first_leg_score'] = None
    if match.get('first_leg_id'):
        first = match_row(conn, match['first_leg_id'])
        if first['status'] == 'finished':
            result['first_leg_score'] = [first['away_score'], first['home_score']]
            result['aggregate'] = [first['away_score'] + match['home_score'], first['home_score'] + match['away_score']]
    if match["simulation"]:
        simulation = json.loads(match["simulation"])
        snapshot = json.loads(match["snapshot"])
        if simulation.get('tracking_version') != TRACKING_VERSION or not simulation['frames'][0].get('tracking'):
            add_tracking(simulation, snapshot, seed=match['id'])
            conn.execute('UPDATE matches SET simulation=? WHERE id=?', (json.dumps(simulation, ensure_ascii=False), match['id']))
        for team in snapshot: team["logo"] = get_team(conn, team["id"])["logo"]
        visible = [e for e in simulation["events"] if e["minute"] <= match["minute"]]
        for event in visible:
            event['first_half_added'] = simulation.get('first_half_added', 0)
            if event['type'] in {'shootout_goal', 'shootout_miss', 'penalty_miss'} or event.get('penalty'):
                kick = simulation['frames'][event['minute']]['tracking'].get('penalty')
                if kick and kick['stage'] == 'result' and kick['team_id'] == event.get('team_id'):
                    event['kick'] = kick
        frame = simulation["frames"][match["minute"]]
        first_frame = max(0, match['minute'] - 10) if after_minute is None else max(0, min(after_minute + 1, match['minute']))
        # Apply the current tempo to saved matches as well as new simulations.
        for visible_frame in simulation['frames'][first_frame:match['minute'] + 1]:
            time_scene(visible_frame)
        for side, tactics in enumerate(frame.get('tactics', [])):
            snapshot[side].update({k: v for k, v in tactics.items() if v is not None})
        ratings = json.loads(match.get("player_ratings") or "[]") if match["status"] == "finished" else []
        regular_minute = min(match["minute"], next((e["minute"] for e in visible if e["type"] == "shootout_start"), match["minute"]))
        if not ratings: ratings = rate_players(snapshot, visible, regular_minute, frame["score"])
        result.update(home=snapshot[0], away=snapshot[1], events=visible, frame=frame, player_ratings=ratings)
        result['tracking_frames'] = [{**f, 'step_seconds': frame_seconds(match, f)}
                                     for f in simulation['frames'][first_frame:match['minute'] + 1]]
        result['step_seconds'] = frame_seconds(match, frame)
        result['frame_progress'] = max(0, min(1, match['elapsed'] - match['minute']))
        result['regular_duration'] = simulation.get('regular_duration', next((e['minute'] for e in simulation['events'] if e['type'] == 'shootout_start'), simulation['duration']))
    else:
        teams = [get_team(conn, match["home_id"]), get_team(conn, match["away_id"])]
        bans = discipline(conn, match["league_id"], match["round"])
        for team in teams:
            team["unavailable"] = [
                {
                    "id": b["player_id"],
                    "name": b["name"],
                    "injury_rounds": b["injury_rounds"],
                    "games": b["games"],
                    "reason": "Lesionado" if b["injury_rounds"] > 0 else "Suspenso",
                }
                for b in bans
                if b["team_id"] == team["id"] and not b["available"]
            ]
        result.update(home=teams[0], away=teams[1], events=[], frame=None, player_ratings=[])
    return result


def synchronize_league(conn, league_id):
    for row in conn.execute("SELECT * FROM matches WHERE league_id=? AND status='live'", (league_id,)).fetchall(): synchronize(conn, dict(row))
    advance_competition(conn, league_id)


def discipline(conn, league_id, target_round=None):
    rules = settings_for(conn, league_id)
    state = {}
    rows = conn.execute("SELECT round, home_id, away_id, events FROM matches WHERE league_id=? AND status='finished' ORDER BY round, id", (league_id,)).fetchall()
    for row in rows:
        for (team_id, _), info in state.items():
            if team_id in (row["home_id"], row["away_id"]): info["games"] = max(0, info["games"] - 1)
        for event in json.loads(row["events"]):
            if event["type"] not in {"yellow", "red", "injury"}: continue
            key = (event["team_id"], event["player_id"])
            entry = state.setdefault(key, {"team_id": key[0], "player_id": key[1], "name": event["player_name"], "yellows": 0, "games": 0, "injured_until_round": 0, "injury_rounds": 0})
            if event["type"] == "red":
                entry["games"] = max(entry["games"], rules["red_suspension"])
                if event.get("second_yellow"): entry["yellows"] = 0
            elif event["type"] == "injury": entry["injured_until_round"] = max(entry["injured_until_round"], row["round"] + event.get("rounds_out", 0))
            else:
                entry["yellows"] += 1
                if entry["yellows"] >= rules["yellow_limit"]:
                    entry["yellows"] = 0
                    entry["games"] = max(1, entry["games"])
    for entry in state.values():
        next_game = conn.execute("SELECT round FROM matches WHERE league_id=? AND (home_id=? OR away_id=?) AND status!='finished' ORDER BY round, id LIMIT 1", (league_id, entry["team_id"], entry["team_id"])).fetchone()
        next_round = target_round if target_round is not None else next_game[0] if next_game else (rows[-1]["round"] + 1 if rows else 1)
        entry["injury_rounds"] = max(0, entry["injured_until_round"] - next_round + 1)
        entry["return_round"] = entry["injured_until_round"] + 1 if entry["injury_rounds"] else None
        entry["available"] = entry["games"] == 0 and entry["injury_rounds"] == 0
    return list(state.values())


def match_teams(conn, match):
    bans = discipline(conn, match["league_id"], match["round"])
    teams = []
    for tid in (match["home_id"], match["away_id"]):
        team = get_team(conn, tid)
        error = ready_error(team)
        if error: raise HTTPException(422, error)
        try: teams.append(eligible_team(team, {b["player_id"] for b in bans if b["team_id"] == tid and not b["available"]}))
        except ValueError as error: raise HTTPException(422, str(error))
    return teams


def league_view(conn, league_id):
    if settings_for(conn, league_id).get('is_friendly'):
        raise HTTPException(404, 'Amistosos não pertencem a um campeonato.')
    synchronize_league(conn, league_id)
    league = settings_for(conn, league_id)
    memberships = [dict(r) for r in conn.execute("SELECT team_id, group_name FROM league_teams WHERE league_id=? ORDER BY team_id", (league_id,))]
    team_ids = [r["team_id"] for r in memberships]
    teams = {tid: get_team(conn, tid) for tid in team_ids}
    names = {tid: t["name"] for tid, t in teams.items()}
    rows = [dict(r) for r in conn.execute("SELECT id, league_id, round, home_id, away_id, status, minute, home_score, away_score, speed, paused, duration, events, snapshot, stage, group_name, winner_id, shootout_home, shootout_away, player_ratings, first_leg_id, leg, leg_count, tie_size, neutral FROM matches WHERE league_id=? ORDER BY round, id", (league_id,))]
    table = build_table(team_ids, [r for r in rows if r['stage'] in {'league', 'groups'}], names)
    groups = []
    for group in sorted({m["group_name"] for m in memberships if m["group_name"]}):
        ids = [m["team_id"] for m in memberships if m["group_name"] == group]
        groups.append({"name": group, "standings": build_table(ids, [r for r in rows if r["stage"] == "groups" and r["group_name"] == group], names)})
    players = {}
    total_goals = finished = 0
    for row in rows:
        if row["status"] != "finished": continue
        finished += 1
        total_goals += row["home_score"] + row["away_score"]
        snapshot = json.loads(row["snapshot"])
        for team in snapshot:
            for p in team["players"]:
                players.setdefault((team["id"], p["id"]), {"id": p["id"], "team_id": team["id"], "name": p["name"], "position": p["position"], "goals": 0, "assists": 0, "yellow": 0, "red": 0, "appearances": 0, "minutes": 0, "rating_sum": 0., "average_rating": 0., "motm": 0})
        events = json.loads(row["events"])
        ratings = json.loads(row["player_ratings"])
        if not ratings:
            ratings = rate_players(snapshot, events, row["duration"], [row["home_score"], row["away_score"]])
            conn.execute("UPDATE matches SET player_ratings=? WHERE id=?", (json.dumps(ratings, ensure_ascii=False), row["id"]))
        for index, p in enumerate(ratings):
            key = (p["team_id"], p["id"])
            if key in players:
                player = players[key]
                player["appearances"] += 1
                player["minutes"] += p["minutes"]
                player["rating_sum"] += p["rating"]
                player["average_rating"] = round(player["rating_sum"] / player["appearances"], 2)
                player["motm"] += index == 0
        for event in events:
            key = (event["team_id"], event["player_id"])
            if key not in players: continue
            field = {"goal": "goals", "yellow": "yellow", "red": "red"}.get(event["type"])
            if field: players[key][field] += 1
            if event["type"] == "goal" and event.get("assist_id"): players[(event["team_id"], event["assist_id"])]["assists"] += 1
    pending = next((r for r in rows if r["status"] != "finished"), None)
    total_rounds, total_matches = total_schedule(len(team_ids), league)
    stages = []
    for row in rows:
        if row['stage'] not in {'knockout', 'third_place'}:
            continue
        size = row['tie_size'] or sum(r['round'] == row['round'] and r['stage'] == row['stage'] for r in rows) * 2
        label = stage_label(row['stage'], size)
        stage = next((s for s in stages if s['label'] == label), None)
        if stage is None:
            stage = {'round': row['round'], 'label': label, 'matches': []}
            stages.append(stage)
        stage['matches'].append(match_summary(row))
    return {**league, "honors": json.loads(league["honors"]) if league["honors"] else None,
            "team_ids": team_ids, "matches": [match_summary(r) for r in rows], "standings": table, "groups": groups, "bracket": stages,
            "players": sorted(players.values(), key=lambda p: (-p["goals"], -p["assists"], p["name"])), "discipline": discipline(conn, league_id),
            "next_match_id": pending["id"] if pending else None, "current_round": pending["round"] if pending else total_rounds,
            "total_rounds": total_rounds, "finished_matches": finished, "total_matches": total_matches, "total_goals": total_goals,
            "status": "finished" if league["honors"] else "active"}
