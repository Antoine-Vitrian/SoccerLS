"""Shared athlete identities, with squad-specific shirts and responsibilities."""
import json

from fastapi import HTTPException

from .schemas import Team, country_key

BIO_FIELDS = ('name', 'age', 'position', 'ability', 'foot', 'nationality')


def player_catalog(conn, country=None):
    teams = [{'id': r['id'], **json.loads(r['data'])} for r in conn.execute('SELECT id,data FROM teams ORDER BY id')]
    players = {}
    # Club and independently created athletes are the sources, never copied call-ups.
    for team in sorted(teams, key=lambda t: t.get('kind', 'club') != 'club'):
        for player in team['players']:
            if player.get('source_team_id') or player['id'] in players:
                continue
            players[player['id']] = {**player, 'source_team_id': team['id'], 'source_team_name': team['name'], 'source_team_kind': team.get('kind', 'club')}
    return [p for p in players.values() if country is None or country_key(p['nationality']) == country_key(country)]


def resolve_callups(conn, team, strict=False):
    if team.get('kind', 'club') != 'national':
        return team
    sources = {}
    roster = []
    for player in team['players']:
        source_id = player.get('source_team_id')
        if source_id:
            if source_id not in sources:
                row = conn.execute('SELECT data FROM teams WHERE id=?', (source_id,)).fetchone()
                sources[source_id] = json.loads(row[0]) if row else None
            source = sources[source_id]
            original = next((p for p in source['players'] if p['id'] == player['id'] and not p.get('source_team_id')), None) if source else None
            if not original:
                if strict:
                    raise HTTPException(409, f'O cadastro de origem de {player["name"]} não está disponível. Remova a convocação e selecione outro atleta.')
            else:
                player = {**player, **{k: original[k] for k in BIO_FIELDS}}
        roster.append(player)
    return {**team, 'players': roster}


def validate_shared_roster(conn, team, team_id=None):
    if team_id and any(p.source_team_id == team_id for p in team.players):
        raise HTTPException(422, 'O cadastro de origem de um convocado deve pertencer a outra equipe.')
    normalized = resolve_callups(conn, team.model_dump(), strict=True)
    try:
        team = Team.model_validate(normalized)
    except ValueError as error:
        raise HTTPException(422, str(error))
    own_ids = {p.id for p in team.players}
    for row in conn.execute('SELECT id,data FROM teams WHERE id != ?', (team_id or -1,)):
        other = json.loads(row['data'])
        other_players = {p['id']: p for p in other['players']}
        for player in team.players:
            if player.id in other_players and not player.source_team_id and not other_players[player.id].get('source_team_id'):
                raise HTTPException(422, 'Este atleta já tem um cadastro de origem. Use a convocação para incluí-lo na seleção.')
        if own_ids.intersection(other_players) and team_id:
            together = conn.execute('SELECT 1 FROM league_teams a JOIN league_teams b ON a.league_id=b.league_id WHERE a.team_id=? AND b.team_id=?', (team_id, row['id'])).fetchone()
            if together:
                raise HTTPException(409, 'Um atleta não pode representar duas equipes na mesma edição. Ajuste os participantes ou a convocação.')
        # Keep national eligibility valid when the original registration is edited.
        if other.get('kind') == 'national':
            removed = [p for p in other['players'] if p.get('source_team_id') == team_id and p['id'] not in own_ids]
            if removed:
                raise HTTPException(409, f'{removed[0]["name"]} está convocado para {other["name"]}. Remova a convocação antes de excluir o cadastro de origem.')
            for player in team.players:
                copy = other_players.get(player.id)
                if copy and copy.get('source_team_id') == team_id and country_key(player.nationality) != country_key(other['country']):
                    raise HTTPException(409, f'{player.name} está convocado para {other["name"]}. Remova a convocação antes de alterar a nacionalidade.')
    return team


def validate_participants(conn, teams):
    seen = set()
    for team in teams:
        ids = {p['id'] for p in team['players']}
        if seen.intersection(ids):
            raise HTTPException(422, 'Há atletas em mais de uma equipe. Clubes e seleções com os mesmos jogadores devem disputar edições separadas.')
        seen.update(ids)


def validate_league_country(teams, scope, country):
    if scope != 'Nacional':
        return
    key = country_key(country)
    outsiders = [team['name'] for team in teams if country_key(team.get('country') or 'Brasil') != key]
    if outsiders:
        raise HTTPException(422, f'Liga nacional de {country} só aceita times desse país.')
