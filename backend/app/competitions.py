"""Edition scheduling, group qualification and immutable championship honors."""
import json
import math
import random

from fastapi import HTTPException

from .schemas import CompetitionSettings
from .simulator import calendar

FORMAT_LABELS = {"league": "Pontos corridos", "knockout": "Mata-mata", "groups_knockout": "Grupos + mata-mata", "league_playoffs": "Liga + playoffs"}


def settings_for(conn, league_id):
    row = conn.execute("SELECT * FROM leagues WHERE id=?", (league_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Campeonato não encontrado.")
    settings = CompetitionSettings(name=row["name"], **{k: v for k, v in json.loads(row["settings"]).items() if k != "name"}).model_dump()
    return {**dict(row), **settings}


def insert_game(conn, league_id, round_number, home, away, stage="league", group=None, *, first_leg_id=None, leg=1, leg_count=1, tie_size=0, neutral=False):
    return conn.execute("INSERT INTO matches(league_id, round, home_id, away_id, stage, group_name, first_leg_id, leg, leg_count, tie_size, neutral) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (league_id, round_number, home, away, stage, group, first_leg_id, leg, leg_count, tie_size, int(neutral))).lastrowid


def insert_ties(conn, league_id, round_number, pairings, settings, stage='knockout'):
    size = len(pairings) * 2
    legs = 1 if stage == 'third_place' else settings['final_legs'] if size == 2 else settings['knockout_legs']
    neutral = settings['neutral_venue'] or (size == 2 and legs == 1 and settings['final_neutral'])
    first_ids = []
    for home, away in pairings:
        # Higher seeds are supplied as home: they host the deciding game.
        if legs == 2:
            home, away = away, home
        first_ids.append(insert_game(conn, league_id, round_number, home, away, stage, leg_count=legs, tie_size=size, neutral=neutral))
    if legs == 2:
        for (home, away), first_id in zip(pairings, first_ids):
            insert_game(conn, league_id, round_number + 1, home, away, stage, first_leg_id=first_id, leg=2, leg_count=2, tie_size=size, neutral=neutral)


def create_schedule(conn, league_id, team_ids, settings):
    teams = list(team_ids)
    if settings["format"] != "league":
        random.SystemRandom().shuffle(teams)
    groups = {None: teams}
    if settings["format"] == "groups_knockout":
        groups = {chr(65 + i): teams[i::settings["group_count"]] for i in range(settings["group_count"])}
    for group, ids in groups.items():
        for tid in ids:
            conn.execute("INSERT INTO league_teams(league_id, team_id, group_name) VALUES (?, ?, ?)", (league_id, tid, group))
        if settings["format"] == "knockout":
            insert_ties(conn, league_id, 1, list(zip(ids[::2], ids[1::2])), settings)
        else:
            for number, games in enumerate(calendar(ids, settings["double_round"]), 1):
                for home, away in games:
                    insert_game(conn, league_id, number, home, away, "groups" if group else "league", group, neutral=settings['neutral_venue'])


def build_table(team_ids, matches, names):
    table = {tid: {"team_id": tid, "points": 0, "played": 0, "won": 0, "drawn": 0, "lost": 0, "gf": 0, "ga": 0, "gd": 0, "form": []} for tid in team_ids}
    for m in matches:
        if m["status"] != "finished":
            continue
        for tid, gf, ga in [(m["home_id"], m["home_score"], m["away_score"]), (m["away_id"], m["away_score"], m["home_score"])]:
            if tid not in table:
                continue
            s = table[tid]
            result = "V" if gf > ga else "E" if gf == ga else "D"
            s["played"] += 1
            s["won"] += result == "V"
            s["drawn"] += result == "E"
            s["lost"] += result == "D"
            s["points"] += 3 if result == "V" else 1 if result == "E" else 0
            s["gf"] += gf
            s["ga"] += ga
            s["gd"] = s["gf"] - s["ga"]
            s["form"] = (s["form"] + [result])[-5:]
    return sorted(table.values(), key=lambda s: (-s["points"], -s["won"], -s["gd"], -s["gf"], names[s["team_id"]]))


def stage_label(stage, teams_left):
    if stage == 'friendly': return 'Amistoso'
    if stage == 'third_place': return 'Terceiro lugar'
    if stage == "groups": return "Fase de grupos"
    if stage == "league": return "Pontos corridos"
    return {2: "Final", 4: "Semifinal", 8: "Quartas de final", 16: "Oitavas de final", 32: "16 avos de final"}.get(teams_left, "Mata-mata")


def total_schedule(team_count, settings):
    if settings["format"] == "league":
        return ((team_count - 1 if team_count % 2 == 0 else team_count) * (2 if settings["double_round"] else 1), team_count * (team_count - 1) // 2 * (2 if settings["double_round"] else 1))
    if settings["format"] == "knockout":
        stages = int(math.log2(team_count))
        return (stages - 1) * settings['knockout_legs'] + settings['final_legs'], (team_count - 2) * settings['knockout_legs'] + settings['final_legs'] + int(settings['third_place'] and team_count >= 4)
    if settings['format'] == 'league_playoffs':
        rounds, matches = total_schedule(team_count, {**settings, 'format': 'league'})
        playoffs_rounds, playoffs_matches = total_schedule(settings['playoff_teams'], {**settings, 'format': 'knockout'})
        return rounds + playoffs_rounds, matches + playoffs_matches
    size = team_count // settings["group_count"]
    qualified = settings["group_count"] * settings["advance_per_group"]
    group_rounds, group_matches = total_schedule(size, {**settings, "format": "league"})
    ko_rounds, ko_matches = total_schedule(qualified, {**settings, 'format': 'knockout'})
    return group_rounds + ko_rounds, group_matches * settings["group_count"] + ko_matches


def advance_competition(conn, league_id):
    """Called inside the caller's write transaction; safe to call repeatedly."""
    league = settings_for(conn, league_id)
    if league.get('is_friendly') or league["honors"]:
        return
    rows = [dict(r) for r in conn.execute("SELECT * FROM matches WHERE league_id=? ORDER BY round, id", (league_id,))]
    if not rows or any(r["status"] != "finished" for r in rows):
        return
    names = {r["id"]: r["name"] for r in conn.execute("SELECT id, name FROM teams")}
    champion = runner_up = None
    if league["format"] == "league":
        ids = [r[0] for r in conn.execute("SELECT team_id FROM league_teams WHERE league_id=?", (league_id,))]
        table = build_table(ids, rows, names)
        champion, runner_up = table[0]["team_id"], table[1]["team_id"]
    elif league['format'] == 'league_playoffs' and all(r['stage'] == 'league' for r in rows):
        ids = [r[0] for r in conn.execute('SELECT team_id FROM league_teams WHERE league_id=?', (league_id,))]
        qualifiers = build_table(ids, rows, names)[:league['playoff_teams']]
        pairings = [(qualifiers[i]['team_id'], qualifiers[-1-i]['team_id']) for i in range(len(qualifiers)//2)]
        insert_ties(conn, league_id, rows[-1]['round'] + 1, pairings, league)
        return
    elif league["format"] == "groups_knockout" and all(r["stage"] == "groups" for r in rows):
        ranked = []
        groups = conn.execute("SELECT DISTINCT group_name FROM league_teams WHERE league_id=? ORDER BY group_name", (league_id,)).fetchall()
        for (group,) in groups:
            ids = [r[0] for r in conn.execute("SELECT team_id FROM league_teams WHERE league_id=? AND group_name=?", (league_id, group))]
            ranked.append(build_table(ids, [r for r in rows if r["group_name"] == group], names)[:league["advance_per_group"]])
        # Cross group winners/runners-up; each qualifier appears exactly once.
        pairings = []
        if len(ranked) % 2 == 0:
            for rank in range(league["advance_per_group"]):
                for i in range(0, len(ranked), 2):
                    pairings.append((ranked[i][rank]["team_id"], ranked[i + 1][league["advance_per_group"] - 1 - rank]["team_id"]))
        else:
            qualified = [r["team_id"] for group in ranked for r in group]
            pairings = list(zip(qualified[::2], qualified[1::2]))
        insert_ties(conn, league_id, rows[-1]['round'] + 1, pairings, league)
        return
    else:
        knockout_rows = [r for r in rows if r['stage'] == 'knockout']
        last_round = [r for r in knockout_rows if r['round'] == knockout_rows[-1]['round']]
        if len(last_round) == 1:
            final = last_round[0]
            champion = final["winner_id"]
            runner_up = final["away_id"] if champion == final["home_id"] else final["home_id"]
        else:
            winners = [r["winner_id"] for r in last_round]
            pairings = list(zip(winners[::2], winners[1::2]))
            if len(last_round) == 2 and league['third_place']:
                losers = [r['away_id'] if r['winner_id'] == r['home_id'] else r['home_id'] for r in last_round]
                insert_ties(conn, league_id, rows[-1]['round'] + 1, [tuple(losers)], league, 'third_place')
            insert_ties(conn, league_id, rows[-1]['round'] + 1, pairings, league)
            return
    if champion:
        def snapshot(tid):
            r = conn.execute("SELECT * FROM teams WHERE id=?", (tid,)).fetchone()
            t = json.loads(r["data"])
            return {"id": tid, **{k: t.get(k) for k in ("name", "short_name", "color", "logo", "country")}}
        honors = {"champion": snapshot(champion), "runner_up": snapshot(runner_up)}
        third = next((r for r in rows if r['stage'] == 'third_place'), None)
        if third:
            honors['third_place'] = snapshot(third['winner_id'])
        conn.execute("UPDATE leagues SET honors=?, completed_at=CURRENT_TIMESTAMP WHERE id=? AND honors IS NULL", (json.dumps(honors, ensure_ascii=False), league_id))
