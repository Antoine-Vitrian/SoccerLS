import copy

import pytest

from backend.app import db, services
from backend.app.simulator import simulate
from backend.tests.test_soccerls import client
from backend.tests.test_competitions import create, finish_next


def national_payload(client, source_id=1, country='Brasil', name='Seleção Brasileira'):
    club = next(t for t in client.get('/api/bootstrap').json()['teams'] if t['id'] == source_id)
    return {**club, 'name': name, 'short_name': 'BRA', 'kind': 'national', 'country': country,
            'players': [{**p, 'source_team_id': source_id} for p in club['players']]}


def test_catalog_nationality_and_callups_keep_club_and_squad_roles(client):
    original = client.get('/api/bootstrap').json()['teams'][0]
    foreign = original['players'][-1]
    foreign['nationality'] = 'Portugal'
    assert client.put('/api/teams/1', json=original).status_code == 200
    candidates = client.get('/api/players', params={'country': 'brásil'}).json()
    assert len({p['id'] for p in candidates}) == len(candidates)
    assert foreign['id'] not in {p['id'] for p in candidates}
    assert all(p['source_team_name'] for p in candidates)
    payload = national_payload(client)
    payload['players'] = [p for p in payload['players'] if p['id'] != foreign['id']]
    selected = payload['players'][9]
    selected.update(number=99, captain=True, penalty_order=1)
    for p in payload['players']:
        if p['id'] != selected['id']:
            p['captain'] = False
            p['penalty_order'] = 0
    response = client.post('/api/teams', json=payload)
    assert response.status_code == 201, response.text
    national = response.json()
    assert national['kind'] == 'national'
    clubs = client.get('/api/bootstrap').json()['teams']
    assert next(t for t in clubs if t['id'] == 1)['players'] == original['players']
    linked = next(p for p in national['players'] if p['id'] == selected['id'])
    assert linked['number'] == 99 and linked['captain']
    # Ratings and personal data follow the original, team responsibilities do not.
    original['players'][9]['ability'] = 98
    assert client.put('/api/teams/1', json=original).status_code == 200
    updated = next(t for t in client.get('/api/bootstrap').json()['teams'] if t['id'] == national['id'])
    assert next(p for p in updated['players'] if p['id'] == selected['id'])['ability'] == 98
    assert next(p for p in updated['players'] if p['id'] == selected['id'])['number'] == 99
    assert len(client.get('/api/players').json()) == 92


def test_national_team_is_unique_per_country_and_uses_standard_code(client):
    payload = national_payload(client)
    payload['short_name'] = 'XXX'
    payload['city'] = 'Rio de Janeiro'
    created = client.post('/api/teams', json=payload)
    assert created.status_code == 201, created.text
    national = created.json()
    assert national['short_name'] == 'BRA'
    assert national['city'] == ''
    duplicate = national_payload(client, name='Outra seleção')
    duplicate['country'] = 'Brazil'
    duplicate['players'] = []
    duplicate['lineup'] = [None] * 11
    rejected = client.post('/api/teams', json=duplicate)
    assert rejected.status_code == 409
    assert 'apenas uma seleção' in rejected.json()['detail']
    national['stadium'] = 'Maracanã'
    again = client.put(f'/api/teams/{national["id"]}', json=national)
    assert again.status_code == 200, again.text
    assert again.json()['stadium'] == 'Maracanã'
    netherlands = client.post('/api/teams', json={'name': 'Seleção de Holanda', 'short_name': 'HOL', 'kind': 'national', 'country': 'Holanda', 'city': 'Amsterdã'})
    assert netherlands.status_code == 201, netherlands.text
    assert netherlands.json()['short_name'] == 'NED'
    assert netherlands.json()['city'] == ''


def test_national_selection_rejects_foreign_players_and_forged_callups(client):
    payload = national_payload(client, country='Argentina')
    assert client.post('/api/teams', json=payload).status_code == 422
    payload = national_payload(client)
    payload['players'][0]['source_team_id'] = 99999
    assert client.post('/api/teams', json=payload).status_code == 409
    payload['kind'] = 'club'
    assert client.post('/api/teams', json=payload).status_code == 422
    own = client.post('/api/teams', json={'name':'Seleção independente','short_name':'IND','kind':'national','players':[{'name':'Atleta Independente','number':1,'age':22,'position':'GOL','ability':70}]}).json()
    own['players'][0]['source_team_id'] = own['id']
    assert client.put(f'/api/teams/{own["id"]}', json=own).status_code == 422


def test_shared_player_cannot_play_for_both_participants_and_removing_source_is_blocked(client):
    response = client.post('/api/teams', json=national_payload(client))
    assert response.status_code == 201, response.text
    national = response.json()
    assert client.post('/api/leagues', json={'name':'Conflito de atletas', 'team_ids':[1,national['id']]}).status_code == 422
    club = client.get('/api/bootstrap').json()['teams'][0]
    club['players'][-1]['nationality'] = 'Argentina'
    assert client.put('/api/teams/1', json=club).status_code == 409
    club['players'].pop()
    assert client.put('/api/teams/1', json=club).status_code == 409


def test_national_team_can_compete_without_affecting_club_roster(client):
    national = client.post('/api/teams', json=national_payload(client)).json()
    league = create(client, team_ids=[national['id'],2], double_round=False)
    league, game = finish_next(client, league)
    assert league['honors'] and game['status'] == 'finished'
    side = game['home'] if game['home_id'] == national['id'] else game['away']
    assert side['kind'] == 'national' and side['players'][0]['source_team_id'] == 1
    assert len(client.get('/api/bootstrap').json()['teams'][0]['players']) == 23


@pytest.mark.parametrize('format,legs,final_legs,third,expected', [
    ('knockout',2,1,False,5), ('knockout',2,2,False,6), ('knockout',1,2,True,5),
    ('knockout',2,2,True,7), ('league_playoffs',2,1,True,12), ('groups_knockout',2,2,False,4),
])
def test_complete_extended_tournaments_and_counts(client, format, legs, final_legs, third, expected):
    league = create(client, format=format, double_round=False, knockout_legs=legs, final_legs=final_legs, third_place=third, final_neutral=True, injuries_enabled=False)
    assert league['total_matches'] == expected
    while league['next_match_id']:
        before = league
        league, game = finish_next(client, league)
        if game['stage'] == 'knockout' and game['leg_count'] == 2:
            if game['leg'] == 1:
                assert game['winner_id'] is None and game['shootout_home'] is None
            else:
                assert game['first_leg_score'] is not None
                assert game['aggregate'] == [game['first_leg_score'][0] + game['home_score'], game['first_leg_score'][1] + game['away_score']]
                if game['aggregate'][0] != game['aggregate'][1]:
                    assert game['winner_id'] == (game['home_id'] if game['aggregate'][0] > game['aggregate'][1] else game['away_id'])
                    assert game['shootout_home'] is None
        if game['stage'] == 'knockout' and game['stage_label'] == 'Final' and final_legs == 1:
            assert game['neutral'] == 1
        if format == 'league_playoffs' and game['stage'] == 'knockout':
            assert league['standings'] == before['standings']
    assert league['finished_matches'] == expected and league['honors']
    assert league['total_rounds'] == max(m['round'] for m in league['matches'])
    if third:
        assert league['honors']['third_place']['id'] not in {league['honors']['champion']['id'], league['honors']['runner_up']['id']}
    with db.connection() as conn:
        assert not conn.execute('PRAGMA foreign_key_check').fetchall()


def test_playoff_qualification_is_seeded_and_group_table_is_immutable(client):
    league = create(client, format='league_playoffs', playoff_teams=2, double_round=False)
    while not league['bracket']:
        league, _ = finish_next(client, league)
    ranked = league['standings']
    final = league['bracket'][0]['matches'][0]
    assert [final['home_id'], final['away_id']] == [ranked[0]['team_id'], ranked[1]['team_id']]
    league, _ = finish_next(client, league)
    assert league['standings'] == ranked


def test_aggregate_can_send_losing_second_leg_team_through_and_penalties_only_when_tied(client):
    home, away = client.get('/api/bootstrap').json()['teams'][:2]
    # Isolate aggregate rules from coaching decisions that depend on the aggregate.
    home['manual_control'] = away['manual_control'] = True
    tied_and_decided = False
    for seed in range(50):
        regular = simulate(home, away, seed=seed, rules={'injuries_enabled':False})
        score = regular['frames'][-1]['score']
        prior = [max(0,score[1]-score[0]), max(0,score[0]-score[1])]
        result = simulate(home, away, seed=seed, rules={'injuries_enabled':False}, knockout=True, aggregate=prior)
        assert result['shootout'] is not None
        if score[0] != score[1]:
            tied_and_decided = True
        # An overwhelming first leg determines the qualifier regardless of this game's score.
        result = simulate(home, away, seed=seed, rules={'injuries_enabled':False}, knockout=True, aggregate=[100,0])
        assert result['winner_id'] == home['id'] and result['shootout'] is None
        if tied_and_decided:
            break
    assert tied_and_decided


def test_invalid_playoffs_and_started_rule_changes_rejected(client):
    assert client.post('/api/leagues',json={'name':'Classificados demais','team_ids':[1,2,3,4],'format':'league_playoffs','playoff_teams':8}).status_code == 422
    league = create(client, format='knockout', knockout_legs=2)
    assert client.post(f'/api/matches/{league["next_match_id"]}/start').status_code == 200
    assert client.put(f'/api/leagues/{league["id"]}',json={**league,'final_legs':2}).status_code == 409


def test_neutral_venue_is_applied_to_qualifiers_and_final(client):
    league = create(client, format='league_playoffs', neutral_venue=True, double_round=False)
    while league['next_match_id']:
        assert all(m['neutral'] for m in league['matches'])
        league, game = finish_next(client, league)
        assert game['neutral'] == 1
