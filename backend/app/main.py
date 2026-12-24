import json
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .constants import FORMATIONS, POSITIONS
from .countries import country_code, national_country_key
from .db import connection, init_db
from .schemas import CompetitionSettings, ConfirmDelete, Controls, LeagueCreate, Team, MatchChanges
from .auth import current_user, router as auth_router
from .competitions import create_schedule, settings_for
from .migrations import upgrade
from .seed import seed_database
from .services import (discipline, get_team, league_view, match_row, match_summary, match_teams, match_view, rating, ready_error, synchronize, synchronize_league)
from .simulator import calendar, simulate
from .rosters import player_catalog, validate_league_country, validate_shared_roster, validate_participants


@asynccontextmanager
async def lifespan(app):
    init_db()
    with connection(write=True) as conn:
        seed_database(conn)
        upgrade(conn)
    yield


app = FastAPI(title="SoccerLS", version="2.0.0", lifespan=lifespan)
app.include_router(auth_router)


@app.middleware("http")
async def access_control(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        allowed_origins = {f"{request.url.scheme}://{request.headers.get('host')}", "http://127.0.0.1:5173", "http://localhost:5173"}
        if origin and origin not in allowed_origins:
            return JSONResponse(status_code=403, content={"detail": "Origem da solicitação não permitida."})
        public = {"/api/auth/login", "/api/auth/register", "/api/auth/logout"}
        if request.url.path not in public and not current_user(request):
            return JSONResponse(status_code=401, content={"detail": "Entre na sua conta para criar, editar, excluir ou simular partidas."})
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, error: RequestValidationError):
    messages = []
    for item in error.errors():
        location = ".".join(str(part) for part in item["loc"] if part != "body")
        message = item["msg"].replace("Value error, ", "")
        messages.append(f"{location}: {message}" if location else message)
    return JSONResponse(status_code=422, content={"detail": " ".join(messages)})


@app.get("/api/health")
def health():
    return {"status": "ok", "name": "SoccerLS"}


@app.get("/api/bootstrap")
def bootstrap():
    with connection(write=True) as conn:
        teams = []
        for row in conn.execute("SELECT * FROM teams ORDER BY id"):
            team = get_team(conn, row['id'])
            teams.append({**team, "rating": rating(team), "ready_error": ready_error(team)})
        competition_names = {r["id"]: r["name"] for r in conn.execute("SELECT id,name FROM competitions")}
        leagues = []
        for row in conn.execute("SELECT id FROM leagues ORDER BY id DESC").fetchall():
            synchronize_league(conn, row["id"])
            league = settings_for(conn, row["id"])
            tids = [r[0] for r in conn.execute("SELECT team_id FROM league_teams WHERE league_id=?", (row["id"],))]
            leagues.append({**{k: league[k] for k in ("id", "name", "competition_id", "edition", "format", "scope", "country", "continent", "primary_color", "secondary_color", "logo")}, "competition_name": competition_names[league["competition_id"]], "team_count": len(tids), "team_ids": tids, "status": "finished" if league["honors"] else "active"})
    return {"teams": teams, "leagues": leagues, "formations": FORMATIONS, "positions": POSITIONS}


def save_team(conn, team, team_id=None):
    team = validate_shared_roster(conn, team, team_id)
    if team.kind == "national":
        key = national_country_key(team.country)
        for row in conn.execute("SELECT id, data FROM teams WHERE id != ?", (team_id or -1,)):
            other = json.loads(row["data"])
            if other.get("kind") == "national" and national_country_key(other.get("country") or "Brasil") == key:
                raise HTTPException(409, f"Já existe uma seleção de {other.get('country') or team.country}. Cada país tem apenas uma seleção.")
        team = team.model_copy(update={"short_name": country_code(team.country), "city": ""})
    if team_id is not None:
        get_team(conn, team_id)
        for match in conn.execute("SELECT * FROM matches WHERE status='live' AND (home_id=? OR away_id=?)", (team_id, team_id)).fetchall():
            if synchronize(conn, dict(match))["status"] == "live":
                raise HTTPException(409, "Aguarde o fim da partida para editar este time.")
        has_leagues = conn.execute("SELECT 1 FROM league_teams WHERE team_id=?", (team_id,)).fetchone()
        if has_leagues and ready_error(team.model_dump()):
            raise HTTPException(422, ready_error(team.model_dump()))
    try:
        if team_id is None:
            team_id = conn.execute("INSERT INTO teams(name, data) VALUES (?, ?)", (team.name, team.model_dump_json())).lastrowid
        else:
            conn.execute("UPDATE teams SET name=?, data=? WHERE id=?", (team.name, team.model_dump_json(), team_id))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Já existe um time com esse nome.")
    return {"id": team_id, **team.model_dump(), "rating": rating(team.model_dump()), "ready_error": ready_error(team.model_dump())}


@app.post("/api/teams", status_code=201)
def create_team(team: Team):
    with connection(write=True) as conn:
        return save_team(conn, team)


@app.put("/api/teams/{team_id}")
def update_team(team_id: int, team: Team):
    with connection(write=True) as conn:
        return save_team(conn, team, team_id)


@app.delete("/api/teams/{team_id}", status_code=204)
def delete_team(team_id: int):
    with connection(write=True) as conn:
        get_team(conn, team_id)
        if any(p.get('source_team_id') == team_id for row in conn.execute('SELECT data FROM teams') for p in json.loads(row['data'])['players']):
            raise HTTPException(409, 'Esta equipe tem atletas convocados. Remova as convocações antes de excluir o cadastro de origem.')
        if conn.execute("SELECT 1 FROM league_teams WHERE team_id=?", (team_id,)).fetchone() or conn.execute(
            "SELECT 1 FROM matches WHERE home_id=? OR away_id=?", (team_id, team_id)
        ).fetchone():
            raise HTTPException(409, "Este time participa de uma liga e seu histórico deve ser preservado.")
        conn.execute("DELETE FROM teams WHERE id=?", (team_id,))


@app.post("/api/leagues", status_code=201)
def create_league(payload: LeagueCreate):
    with connection(write=True) as conn:
        chosen = [get_team(conn, tid) for tid in payload.team_ids]
        validate_participants(conn, chosen)
        validate_league_country(chosen, payload.scope, payload.country)
        for team in chosen:
            error = ready_error(team)
            if error:
                raise HTTPException(422, error)
        config = CompetitionSettings.model_validate(payload.model_dump()).model_dump_json()
        cid = payload.competition_id
        if cid is not None:
            if not conn.execute("SELECT 1 FROM competitions WHERE id=?", (cid,)).fetchone():
                raise HTTPException(404, "Campeonato não encontrado para criar uma edição.")
        else:
            cid = conn.execute("INSERT INTO competitions(name, data) VALUES (?, ?)", (payload.name, config)).lastrowid
        edition = conn.execute("SELECT COALESCE(MAX(edition),0)+1 FROM leagues WHERE competition_id=?", (cid,)).fetchone()[0]
        league_id = conn.execute("INSERT INTO leagues(name, double_round, competition_id, edition, settings) VALUES (?, ?, ?, ?, ?)", (payload.name, payload.double_round, cid, edition, config)).lastrowid
        create_schedule(conn, league_id, payload.team_ids, payload.model_dump())
        return league_view(conn, league_id)


@app.put("/api/leagues/{league_id}")
def edit_competition(league_id: int, payload: LeagueCreate):
    with connection(write=True) as conn:
        league = settings_for(conn, league_id)
        structural = ("format", "double_round", "group_count", "advance_per_group", "yellow_limit", "red_suspension", "injuries_enabled", "injury_min_rounds", "injury_max_rounds", "knockout_legs", "final_legs", "playoff_teams", "third_place", "neutral_venue", "final_neutral")
        present_ids = [r[0] for r in conn.execute("SELECT team_id FROM league_teams WHERE league_id=?", (league_id,))]
        rebuild = any(getattr(payload, key) != league[key] for key in structural) or set(payload.team_ids) != set(present_ids)
        started = conn.execute("SELECT 1 FROM matches WHERE league_id=? AND status!='scheduled'", (league_id,)).fetchone()
        if rebuild and started:
            raise HTTPException(409, "A edição já começou. Edite nome, logo e região ou crie uma nova edição para mudar participantes, formato e regras.")
        chosen = [get_team(conn, tid) for tid in payload.team_ids]
        validate_participants(conn, chosen)
        validate_league_country(chosen, payload.scope, payload.country)
        for team in chosen:
            error = ready_error(team)
            if error: raise HTTPException(422, error)
        config = CompetitionSettings.model_validate(payload.model_dump()).model_dump_json()
        if rebuild:
            conn.execute("DELETE FROM matches WHERE league_id=?", (league_id,))
            conn.execute("DELETE FROM league_teams WHERE league_id=?", (league_id,))
            create_schedule(conn, league_id, payload.team_ids, payload.model_dump())
        conn.execute("UPDATE leagues SET name=?, double_round=?, settings=? WHERE id=?", (payload.name, payload.double_round, config, league_id))
        conn.execute("UPDATE competitions SET name=?, data=? WHERE id=?", (payload.name, config, league["competition_id"]))
        return league_view(conn, league_id)


def remove_edition(conn, league_id):
    conn.execute("DELETE FROM matches WHERE league_id=?", (league_id,))
    conn.execute("DELETE FROM league_teams WHERE league_id=?", (league_id,))
    conn.execute("DELETE FROM leagues WHERE id=?", (league_id,))


@app.delete("/api/leagues/{league_id}", status_code=204)
def delete_edition(league_id: int, payload: ConfirmDelete):
    with connection(write=True) as conn:
        league = settings_for(conn, league_id)
        if payload.confirm_name != league["name"]:
            raise HTTPException(409, "Confirme o nome da edição que deseja excluir.")
        remove_edition(conn, league_id)
        if not conn.execute("SELECT 1 FROM leagues WHERE competition_id=?", (league["competition_id"],)).fetchone():
            conn.execute("DELETE FROM competitions WHERE id=?", (league["competition_id"],))


@app.delete("/api/competitions/{competition_id}", status_code=204)
def delete_championship(competition_id: int, payload: ConfirmDelete):
    with connection(write=True) as conn:
        row = conn.execute("SELECT name FROM competitions WHERE id=?", (competition_id,)).fetchone()
        if not row: raise HTTPException(404, "Campeonato não encontrado.")
        if payload.confirm_name != row["name"]:
            raise HTTPException(409, "Confirme o nome do campeonato que deseja excluir.")
        for edition in conn.execute("SELECT id FROM leagues WHERE competition_id=?", (competition_id,)).fetchall():
            remove_edition(conn, edition[0])
        conn.execute("DELETE FROM competitions WHERE id=?", (competition_id,))


@app.get("/api/live-matches")
def live_matches():
    with connection(write=True) as conn:
        matches = []
        for row in conn.execute("SELECT * FROM matches WHERE status='live' ORDER BY id DESC").fetchall():
            game = match_view(conn, dict(row))
            if game["status"] != "live": continue
            matches.append({**{k: game[k] for k in ("id", "league_id", "minute", "paused", "home_score", "away_score", "first_half_added")}, "shootout": game["frame"].get("shootout"), "home": {k: game["home"][k] for k in ("id","name","short_name","color","logo")}, "away": {k: game["away"][k] for k in ("id","name","short_name","color","logo")}})
        return matches


@app.get('/api/players')
def all_players(country: str | None = None):
    with connection() as conn:
        return player_catalog(conn, country)


@app.get("/api/hall")
def hall_of_champions(competition_id: int | None = None):
    with connection(write=True) as conn:
        for row in conn.execute("SELECT id FROM leagues WHERE honors IS NULL").fetchall():
            synchronize_league(conn, row[0])
        result = []
        for row in conn.execute("SELECT id FROM leagues WHERE honors IS NOT NULL ORDER BY completed_at DESC, id DESC").fetchall():
            league = settings_for(conn, row[0])
            if competition_id is not None and league["competition_id"] != competition_id:
                continue
            result.append({**{k: league[k] for k in ("id", "competition_id", "edition", "name", "format", "country", "scope", "continent", "logo", "primary_color", "secondary_color", "completed_at")}, **json.loads(league["honors"])})
        return result


@app.get("/api/teams/{team_id}/availability")
def team_availability(team_id: int, league_id: int | None = None):
    with connection(write=True) as conn:
        team = get_team(conn, team_id)
        editions = []
        for row in conn.execute("SELECT league_id FROM league_teams WHERE team_id=? ORDER BY league_id DESC", (team_id,)).fetchall():
            if league_id is not None and row[0] != league_id:
                continue
            synchronize_league(conn, row[0])
            league = settings_for(conn, row[0])
            states = {p["player_id"]: p for p in discipline(conn, row[0]) if p["team_id"] == team_id}
            editions.append({"league_id": row[0], "name": league["name"], "edition": league["edition"], "yellow_limit": league["yellow_limit"], "status": "finished" if league["honors"] else "active", "players": [{"player_id": p["id"], "name": p["name"], "yellows": 0, "games": 0, "injury_rounds": 0, "return_round": None, "available": True, **states.get(p["id"], {})} for p in team["players"]]})
        return editions


@app.get("/api/teams/{team_id}/stats")
def team_stats(team_id: int):
    with connection(write=True) as conn:
        team = get_team(conn, team_id)
        rows = conn.execute(
            "SELECT id, home_score, away_score, duration, snapshot, events, player_ratings FROM matches WHERE status='finished' AND (home_id=? OR away_id=?)",
            (team_id, team_id),
        ).fetchall()
        players = {
            p["id"]: {
                "id": p["id"],
                "name": p["name"],
                "position": p["position"],
                "number": p["number"],
                "appearances": 0,
                "minutes": 0,
                "goals": 0,
                "assists": 0,
                "yellow": 0,
                "red": 0,
                "rating_sum": 0.0,
                "average_rating": 0.0,
                "motm": 0,
            }
            for p in team["players"]
        }
        for row in rows:
            snapshot = json.loads(row["snapshot"])
            events = json.loads(row["events"])
            ratings = json.loads(row["player_ratings"]) if row["player_ratings"] else []
            for index, p in enumerate(ratings):
                if p.get("team_id") != team_id or p.get("id") not in players:
                    continue
                entry = players[p["id"]]
                entry["appearances"] += 1
                entry["minutes"] += p.get("minutes", 0)
                entry["rating_sum"] += p.get("rating", 0.0)
                entry["average_rating"] = round(entry["rating_sum"] / entry["appearances"], 2)
                entry["motm"] += int(index == 0)
            for event in events:
                if event.get("team_id") != team_id:
                    continue
                pid = event.get("player_id")
                if pid in players:
                    field = {"goal": "goals", "yellow": "yellow", "red": "red"}.get(event.get("type"))
                    if field:
                        players[pid][field] += 1
                if event.get("type") == "goal" and event.get("assist_id") in players:
                    players[event["assist_id"]]["assists"] += 1
        return {
            "matches_played": len(rows),
            "players": sorted(
                players.values(),
                key=lambda p: (-p["goals"], -p["average_rating"], -p["appearances"], p["name"]),
            ),
        }


@app.get("/api/leagues/{league_id}")
def get_league(league_id: int):
    with connection(write=True) as conn:
        return league_view(conn, league_id)


@app.get("/api/matches/{match_id}")
def get_match(match_id: int):
    with connection(write=True) as conn:
        return match_view(conn, match_row(conn, match_id))


@app.post("/api/matches/{match_id}/start")
def start_match(match_id: int, payload: dict | None = Body(default=None)):
    with connection(write=True) as conn:
        match = match_row(conn, match_id)
        synchronize_league(conn, match["league_id"])
        match = match_row(conn, match_id)
        if match["status"] != "scheduled":
            return match_view(conn, match)
        next_game = conn.execute("SELECT id FROM matches WHERE league_id=? AND status!='finished' ORDER BY round, id LIMIT 1", (match["league_id"],)).fetchone()
        if next_game[0] != match_id:
            raise HTTPException(409, "Simule primeiro a próxima partida do calendário.")
        teams = match_teams(conn, match)
        custom_lineups = (payload or {}).get("lineups") or {}
        for team in teams:
            override = custom_lineups.get(str(team["id"]))
            if not override:
                continue
            by_id = {p["id"]: p for p in team["players"]}
            unavailable_ids = {p["id"] for p in team.get("unavailable", [])}
            if len(override) != 11 or len(set(override)) != 11 or any(pid not in by_id or pid in unavailable_ids for pid in override):
                raise HTTPException(422, f'{team["name"]}: escolha 11 jogadores disponíveis e sem repetição.')
            if by_id[override[0]]["position"] != "GOL" or any(by_id[pid]["position"] == "GOL" for pid in override[1:]):
                raise HTTPException(422, f'{team["name"]}: escale um goleiro no gol e jogadores de linha nas demais posições.')
            team["lineup"] = list(override)
        rules = settings_for(conn, match["league_id"])
        first = match_row(conn, match['first_leg_id']) if match['first_leg_id'] else None
        aggregate = [first['away_score'], first['home_score']] if first else None
        deciding = match['stage'] in {'knockout', 'third_place'} and match['leg'] == match['leg_count']
        result = simulate(*teams, seed=secrets.randbits(64), rules=rules, knockout=deciding, aggregate=aggregate, neutral=bool(match['neutral']))
        if match['stage'] == 'knockout' and not deciding:
            result['winner_id'] = None
        # Crests are loaded by reference; avoid duplicating large uploads per match.
        snapshot = [{**team, "logo": None} for team in teams]
        shootout = result["shootout"] or [None, None]
        conn.execute("UPDATE matches SET status='live', simulation=?, events=?, snapshot=?, anchor=?, duration=?, winner_id=?, shootout_home=?, shootout_away=?, player_ratings=? WHERE id=?", (json.dumps(result, ensure_ascii=False), json.dumps(result["events"], ensure_ascii=False), json.dumps(snapshot, ensure_ascii=False), time.time(), result["duration"], result["winner_id"], *shootout, json.dumps(result["player_ratings"], ensure_ascii=False), match_id))
        return match_view(conn, match_row(conn, match_id))


@app.post("/api/matches/{match_id}/control")
def control_match(match_id: int, payload: Controls):
    with connection(write=True) as conn:
        match = synchronize(conn, match_row(conn, match_id))
        if match["status"] != "live":
            raise HTTPException(409, "Esta partida não está em andamento.")
        if payload.action == "finish":
            conn.execute("UPDATE matches SET elapsed=duration, paused=0, anchor=? WHERE id=?", (time.time(), match_id))
        elif payload.action == "speed":
            conn.execute("UPDATE matches SET speed=? WHERE id=?", (payload.speed, match_id))
        else:
            conn.execute("UPDATE matches SET paused=? WHERE id=?", (int(payload.action == "pause"), match_id))
        return match_view(conn, match_row(conn, match_id))


@app.post('/api/matches/{match_id}/changes')
def change_match(match_id: int, payload: MatchChanges | list[MatchChanges], resume: bool = False):
    from .match_management import apply_changes
    changes = payload if isinstance(payload, list) else [payload]
    if not 1 <= len(changes) <= 2 or len({c.team_id for c in changes}) != len(changes):
        raise HTTPException(422, 'Envie uma alteração por equipe.')
    with connection(write=True) as conn:
        match = synchronize(conn, match_row(conn, match_id))
        for change in changes:
            apply_changes(conn, match, change)
            match = match_row(conn, match_id)
        if resume:
            conn.execute('UPDATE matches SET paused=0, anchor=? WHERE id=?', (time.time(), match_id))
        return match_view(conn, match_row(conn, match_id))


DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str):
    if path.startswith("api/"):
        raise HTTPException(404, "Endpoint não encontrado.")
    if DIST.exists():
        # Only serve known public entry points; never resolve arbitrary user paths.
        if path in {"favicon.svg"}:
            return FileResponse(DIST / path)
        if path in {'audio/crowd-goal.wav', 'audio/crowd-miss.wav'}:
            return FileResponse(DIST / path, media_type='audio/wav')
        return FileResponse(DIST / "index.html")
    return JSONResponse({"name": "SoccerLS", "message": "Frontend: execute npm run dev na pasta frontend.", "docs": "/docs"})
