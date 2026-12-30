"""Standalone exhibitions using the shared match engine and match controls."""
import json
import secrets
import time
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, ValidationError

from .competitions import insert_game
from .db import connection
from .rosters import validate_participants
from .schemas import CompetitionSettings, Team
from .services import get_team, match_row, match_summary, match_view, ready_error, synchronize
from .simulator import simulate

router = APIRouter(prefix='/api/friendlies', tags=['Amistosos'])


class FriendlySide(BaseModel):
    team_id: int = Field(gt=0)
    formation: str
    lineup: list[str] = Field(min_length=11, max_length=11)
    mentality: Literal['Equilibrada', 'Ofensiva', 'Defensiva'] = 'Equilibrada'
    attack_strategy: Literal['Equilibrado', 'Posse de bola', 'Contra-ataque', 'Pelas pontas', 'Bolas longas'] = 'Equilibrado'
    defense_strategy: Literal['Equilibrada', 'Pressão alta', 'Bloco baixo', 'Marcação individual', 'Por zona'] = 'Equilibrada'


class FriendlyCreate(BaseModel):
    home: FriendlySide
    away: FriendlySide


@router.get('')
def list_friendlies():
    with connection(write=True) as conn:
        rows = conn.execute("SELECT m.* FROM matches m JOIN leagues l ON l.id=m.league_id WHERE l.is_friendly=1 ORDER BY m.id DESC LIMIT 20").fetchall()
        return [match_summary(synchronize(conn, dict(row))) for row in rows]


@router.post('', status_code=201)
def create_friendly(payload: FriendlyCreate):
    if payload.home.team_id == payload.away.team_id:
        raise HTTPException(422, 'Escolha duas equipes diferentes para o amistoso.')
    with connection(write=True) as conn:
        teams = []
        for side in (payload.home, payload.away):
            source = get_team(conn, side.team_id)
            try:
                configured = Team.model_validate({**source, **side.model_dump(exclude={'team_id'})})
            except ValidationError as error:
                raise HTTPException(422, f'{source["name"]}: {error.errors()[0]["msg"].removeprefix("Value error, ")}')
            team = {**source, **configured.model_dump()}
            error = ready_error(team)
            if error:
                raise HTTPException(422, error)
            teams.append(team)
        validate_participants(conn, teams)
        rules = CompetitionSettings(name='Amistoso', scope='Internacional', double_round=False, injuries_enabled=False).model_dump()
        result = simulate(*teams, seed=secrets.randbits(64), rules=rules, knockout=False)
        # A private fixture container preserves the existing engine's foreign keys.
        # It has no competition, participants, standings or championship honors.
        league_id = conn.execute("INSERT INTO leagues(name, double_round, settings, is_friendly) VALUES ('Amistoso', 0, ?, 1)", (json.dumps(rules, ensure_ascii=False),)).lastrowid
        match_id = insert_game(conn, league_id, 1, teams[0]['id'], teams[1]['id'], stage='friendly')
        snapshot = [{**team, 'logo': None} for team in teams]
        conn.execute("UPDATE matches SET status='live', simulation=?, events=?, snapshot=?, anchor=?, duration=?, winner_id=?, player_ratings=? WHERE id=?", (
            json.dumps(result, ensure_ascii=False), json.dumps(result['events'], ensure_ascii=False),
            json.dumps(snapshot, ensure_ascii=False), time.time(), result['duration'], result['winner_id'],
            json.dumps(result['player_ratings'], ensure_ascii=False), match_id,
        ))
        return match_view(conn, match_row(conn, match_id))
