"""Seedable, minute-based football simulation. No future events leave the API."""
import math
import random
import copy

from .constants import ATTACK, DEFENSE, FORMATIONS, suitability
from .coaching import pick_substitution
from .tactics import profiles, effort, power_modifier


def calendar(team_ids, double_round=True):
    """Circle method: one game per team per round, including odd-sized leagues."""
    rotation = list(team_ids)
    if len(rotation) % 2:
        rotation.append(None)
    rounds = []
    for index in range(len(rotation) - 1):
        games = []
        for j in range(len(rotation) // 2):
            a, b = rotation[j], rotation[-1 - j]
            if a is not None and b is not None:
                games.append((a, b) if (index + j) % 2 == 0 else (b, a))
        rounds.append(games)
        rotation = [rotation[0], rotation[-1], *rotation[1:-1]]
    if double_round:
        rounds += [[(b, a) for a, b in games] for games in rounds.copy()]
    return rounds


def eligible_team(team, banned):
    """Auto-replace suspended starters; never place a field player in goal."""
    import copy
    result = copy.deepcopy(team)
    players = {p["id"]: p for p in result["players"] if p["id"] not in banned}
    lineup = [pid if pid in players else None for pid in result["lineup"]]
    used = set(filter(None, lineup))
    for index, pid in enumerate(lineup):
        if pid:
            continue
        position = FORMATIONS[result["formation"]][index]["position"]
        candidates = [p for p in players.values() if p["id"] not in used and ((p["position"] == "GOL") == (position == "GOL"))]
        if not candidates:
            raise ValueError(f'{team["name"]}: não há jogadores disponíveis para completar a escalação. Cadastre reservas ou aguarde a próxima liga.')
        selected = max(candidates, key=lambda p: p["ability"] * suitability(p["position"], position))
        lineup[index] = selected["id"]
        used.add(selected["id"])
    result["lineup"] = lineup
    result["unavailable"] = [p for p in result["players"] if p["id"] in banned]
    result["players"] = list(players.values())
    return result


def simulate(home, away, seed=None, rules=None, knockout=False, aggregate=None, neutral=False, resume=None):
    rules = rules or {}
    rng = random.Random(seed)
    detail_rng = random.Random(f'incidents:{seed}')
    teams = [home, away]
    rosters = [{p["id"]: p for p in t["players"]} for t in teams]
    fields = [[{"id": pid, "slot": slot, "entered": 0} for slot, pid in enumerate(t["lineup"])] for t in teams]
    played = [set(t["lineup"]) for t in teams]
    yellows = [{}, {}]
    reds = [set(), set()]
    sub_counts = [0, 0]
    score = [0, 0]
    stats = [{"shots": 0, "on_target": 0, "xg": 0, "possession": 50, "corners": 0, "fouls": 0, "saves": 0, "yellow": 0, "red": 0, "substitutions": 0} for _ in teams]
    possession_ticks = [0., 0.]
    events = []
    frames = []
    first_half_added = resume.get('first_half_added', 0) if resume else detail_rng.randint(1, 4)
    halftime_minute = 45 + first_half_added
    second_half_start = halftime_minute + 1
    duration = resume['regular_duration'] if resume else rng.randint(93, 97) + first_half_added
    start_minute = resume['minute'] if resume else 0
    energy_bases = [{}, {}]
    # After a shot the opposition must travel back up the pitch. An attacking
    # corner can create another chance immediately at the same end.
    next_chance = [5, 5]
    last_foul = -4
    # Walk back, hold the shape, then kick off. Open play waits until that is done.
    restart_after = 0

    def allow_next_attack(minute, side, outcome):
        own_build = 4 if teams[side].get('attack_strategy') == 'Posse de bola' else 3
        direct = teams[1-side].get('attack_strategy') in {'Bolas longas', 'Contra-ataque'}
        next_chance[side] = minute + (1 if outcome == 'corner' else own_build)
        next_chance[1-side] = minute + (5 if outcome == 'goal' else 3 if direct else 4)

    if resume:
        frames = copy.deepcopy(resume['frames'])
        events = copy.deepcopy(resume['events'])
        current = frames[-1]
        for event in events:
            if event['type'] in {'goal','save','shot','corner','penalty_miss'}:
                if start_minute >= second_half_start and event['minute'] < second_half_start:
                    continue
                allow_next_attack(event['minute'], int(event['team_id'] == away['id']), event['type'])
        if start_minute >= second_half_start:
            next_chance = [max(second_half_start + 2, value) for value in next_chance]
        last_goal = max((event['minute'] for event in events if event['type'] == 'goal'), default=-9)
        restart_after = last_goal + 4
        fields = [[{'id': p['id'], 'slot': p['slot'], 'entered': start_minute} for p in field] for field in current['fields']]
        energy_bases = [{p['id']: p['energy'] / 100 for p in field} for field in current['fields']]
        score = list(current['score'])
        stats = copy.deepcopy(current['stats'])
        possession_ticks = [s['possession'] / 100 * start_minute for s in stats]
        for side, team in enumerate(teams):
            own = [e for e in events if e.get('team_id') == team['id']]
            played[side] = set(team['lineup']) | {e['player_id'] for e in own if e['type'] == 'substitution'}
            sub_counts[side] = sum(e['type'] == 'substitution' for e in own)
            for event in own:
                if event['type'] == 'yellow': yellows[side][event['player_id']] = yellows[side].get(event['player_id'], 0) + 1
                if event['type'] == 'red': reds[side].add(event['player_id'])
        current['tactics'] = [{k: team.get(k) for k in ('formation', 'mentality', 'attack_strategy', 'defense_strategy', 'manual_control')} for team in teams]
    # Match-specific effort, sampled once so repeated energy reads never change it.
    fatigue_rng = random.Random(rng.getrandbits(64))
    fatigue = [{} for _ in teams]
    for side, roster in enumerate(rosters):
        for pid, player in roster.items():
            rate = fatigue_rng.uniform(.0020, .0044) * effort(teams[side], player['position'])
            if player['position'] == 'GOL':
                rate *= .5
            curve = [0.]
            for _ in range(duration):
                curve.append(curve[-1] + rate * fatigue_rng.uniform(.6, 1.4))
            fatigue[side][pid] = curve

    def emit(minute, kind, side=None, player=None, **extra):
        event = {"minute": minute, "type": kind, "team_id": teams[side]["id"] if side is not None else None,
                 "player_id": player["id"] if player else None, "player_name": player["name"] if player else None, **extra}
        events.append(event)

    def energy(side, entry, minute):
        curve = fatigue[side][entry['id']]
        load = curve[minute] - curve[entry['entered']]
        return max(.45, energy_bases[side].get(entry['id'], 1) - load)

    def power(side, kind, minute):
        total = 0.
        denominator = 0.
        weights = ATTACK if kind == "attack" else DEFENSE if kind == "defense" else {p: .65 if p in {"MC", "VOL", "MEI"} else .25 for p in ATTACK}
        for slot in FORMATIONS[teams[side]["formation"]]:
            denominator += weights[slot["position"]]
        captain = False
        for entry in fields[side]:
            p = rosters[side][entry["id"]]
            pos = FORMATIONS[teams[side]["formation"]][entry["slot"]]["position"]
            total += p["ability"] * weights[pos] * suitability(p["position"], pos) * energy(side, entry, minute)
            captain |= p["captain"]
        tactic = power_modifier(teams[side], teams[1 - side], kind)
        strength = total / denominator * tactic * (1.025 if captain else 1)
        # A sending-off already removes one player's contribution. The side with
        # eleven also gets the extra space, so its chance of winning rises.
        gap = len(fields[side]) - len(fields[1 - side])
        if gap:
            edge = {'attack': .12, 'defense': .10, 'midfield': .08}.get(kind, .08)
            strength *= max(.70, min(1.32, 1 + edge * gap))
        return max(3., strength)

    def choose(side, minute, attacking=False, exclude=None):
        candidates = [e for e in fields[side] if e["id"] != exclude and e["slot"] != 0]
        if not candidates:
            return None
        weights = []
        for entry in candidates:
            player = rosters[side][entry["id"]]
            pos = FORMATIONS[teams[side]["formation"]][entry["slot"]]["position"]
            weight = (ATTACK[pos] ** 1.4 if attacking else DEFENSE[pos] + .3) * (.25 + player["ability"] / 99) * suitability(player["position"], pos)
            if attacking and teams[side].get('attack_strategy') == 'Pelas pontas' and pos in {'PE', 'PD', 'LE', 'LD'}:
                weight *= 1.4
            elif attacking and teams[side].get('attack_strategy') == 'Bolas longas' and pos == 'ATA':
                weight *= 1.35
            weights.append(weight)
        return rosters[side][rng.choices(candidates, weights=weights)[0]["id"]]

    def substitute(side, minute, forced=None):
        if sub_counts[side] >= 5:
            return False
        candidates = [e for e in fields[side] if forced or minute - e['entered'] >= 12]
        margin = score[side] - score[1-side] + (aggregate or [0, 0])[side] - (aggregate or [0, 0])[1-side]
        choice = pick_substitution(rng, teams[side], rosters[side], candidates, played[side],
                                   lambda entry: energy(side, entry, minute), minute, margin, yellows[side], forced)
        if not choice:
            return False
        outgoing, incoming, reason = choice
        old = rosters[side][outgoing["id"]]
        outgoing_energy = round(energy(side, outgoing, minute) * 100)
        played[side].add(incoming["id"])
        outgoing.update(id=incoming["id"], entered=minute)
        sub_counts[side] += 1
        stats[side]["substitutions"] += 1
        emit(minute, "substitution", side, incoming, out_id=old["id"], out_name=old["name"],
             reason=reason, out_energy=outgoing_energy,
             text=f'Entra {incoming["name"]}, sai {old["name"]}. {reason}.')
        return True

    if not resume: emit(0, "kickoff", text="Bola rolando! Começa a partida.")
    for minute in range(start_minute + 1 if resume else 0, duration + 1):
        if minute:
            clock_minute = minute if minute <= halftime_minute else minute - first_half_added
            if minute == second_half_start:
                next_chance = [second_half_start + 2, second_half_start + 2]
                emit(minute, 'kickoff', text='Bola rolando! Começa o segundo tempo.')
            midfield = [power(s, "midfield", minute) for s in range(2)]
            possession = max(.28, min(.72, .5 + math.tanh((midfield[0] - midfield[1] + (0 if neutral else 3)) / 38) * .22))
            possession_ticks[0] += possession
            possession_ticks[1] += 1 - possession
            stats[0]["possession"] = round(possession_ticks[0] / minute * 100)
            stats[1]["possession"] = 100 - stats[0]["possession"]
            # Only one side can take the shot in a tick. Alternate first look
            # so the iteration order doesn't add an unintended home advantage.
            settling = minute < restart_after
            for side in (minute % 2, 1 - minute % 2):
                other = 1 - side
                share = possession if side == 0 else 1 - possession
                ratio = max(.35, min(2.3, (power(side, "attack", minute) + 20) / (power(other, "defense", minute) + 20)))
                home_bonus = 1.09 if side == 0 and not neutral else 1.
                mentality, attack, defense = profiles(teams[side])
                opponent_defense = profiles(teams[other])[2]
                shot_rate = .60 * share * ratio ** .6 * home_bonus * mentality['tempo'] * attack['tempo']
                shot_rate *= max(.78, min(1.24, 1 + .10 * (len(fields[side]) - len(fields[other]))))
                shot_due = rng.random() < shot_rate
                if shot_due and minute >= next_chance[side] and not settling:
                    shooter = choose(side, minute, attacking=True)
                    if shooter:
                        # Keep the match near two and a half goals without forcing a ceiling.
                        xg = min(.58, max(.02, rng.betavariate(2, 11) * .61 * ratio ** .3 * attack['quality'] * opponent_defense['opponent_quality']))
                        stats[side]["shots"] += 1
                        stats[side]["xg"] += xg
                        goalkeeper = next((rosters[other][e["id"]]["ability"] for e in fields[other] if e["slot"] == 0), 12)
                        finishing = .55 + shooter["ability"] / 180
                        probability = min(.76, xg * finishing * (1.26 - goalkeeper / 220))
                        shot_roll = rng.random()
                        if shot_roll < probability:
                            score[side] += 1
                            stats[side]["on_target"] += 1
                            assist = choose(side, minute, attacking=True, exclude=shooter["id"]) if rng.random() < .74 else None
                            emit(minute, "goal", side, shooter, assist_id=assist["id"] if assist else None, assist_name=assist["name"] if assist else None, xg=round(xg, 3), text=f'GOOOL! {shooter["name"]} balança a rede!' + (f' Passe de {assist["name"]}.' if assist else ''))
                            restart_after = minute + 4
                        elif shot_roll < .37 + probability:
                            stats[side]["on_target"] += 1
                            stats[other]["saves"] += 1
                            outcome = detail_rng.choices(['held', 'corner', 'rebound'], weights=[.5, .35, .15])[0]
                            keeper_id = next((e['id'] for e in fields[other] if e['slot'] == 0), None)
                            keeper_name = rosters[other][keeper_id]['name'] if keeper_id else 'O goleiro'
                            emit(minute, "save", side, shooter, keeper_id=keeper_id, save_outcome=outcome,
                                 text=f'{shooter["name"]} finaliza! {keeper_name} ' + {'held':'faz a defesa e fica com a bola.', 'corner':'se estica e espalma para escanteio!', 'rebound':'defende e solta o rebote na área!'}[outcome])
                            if outcome == 'corner':
                                stats[side]['corners'] += 1
                                emit(minute, 'corner', side, keeper_id=keeper_id, caused_by='save', text='Escanteio após a defesa do goleiro. Os jogadores sobem para a área.')
                        else:
                            emit(minute, "shot", side, shooter, text=f'{shooter["name"]} arrisca, mas a bola não entra.')
                            if rng.random() < .3:
                                stats[side]["corners"] += 1
                                events[-1]['blocked'] = True
                                events[-1]['text'] = f'{shooter["name"]} chuta e a defesa bloqueia a finalização!'
                                emit(minute, "corner", side, caused_by='block', text="A defesa desvia pela linha de fundo. Escanteio, com os atacantes na área!")
                        allow_next_attack(minute, side, events[-1]['type'])
                penalty_due = rng.random() < .0034
                if penalty_due and minute >= next_chance[side] and not settling:
                    active = {e["id"] for e in fields[side]}
                    takers = sorted([p for p in rosters[side].values() if p["id"] in active and p["penalty_order"]], key=lambda p: p["penalty_order"])
                    taker = takers[0] if takers else choose(side, minute, attacking=True)
                    if taker:
                        # A penalty only exists after a foul on the player in possession, inside the area.
                        defenders = [e for e in fields[other] if e["slot"] != 0]
                        offender = rosters[other][detail_rng.choice(defenders)["id"]] if defenders else None
                        if offender:
                            sign = 1 if (side == 0) == (minute <= halftime_minute) else -1
                            depth = detail_rng.uniform(85.5, 94)
                            spot = {'x': round(depth if sign == 1 else 100 - depth, 2),
                                    'y': round(detail_rng.uniform(30, 70), 2)}
                            stats[other]["fouls"] += 1
                            emit(minute, 'foul', other, offender, restart_team_id=teams[side]['id'], spot=spot, in_box=True,
                                 text=f'Falta de {offender["name"]} dentro da área. Pênalti para {teams[side]["short_name"]}.')
                        emit(minute, "penalty", side, taker, text=f'Pênalti! {taker["name"]} vai para a cobrança.')
                        stats[side]["shots"] += 1
                        stats[side]["xg"] += .76
                        if rng.random() < .59 + taker["ability"] * .002:
                            score[side] += 1
                            stats[side]["on_target"] += 1
                            emit(minute, "goal", side, taker, penalty=True, xg=.76, text=f'GOOOL de pênalti! {taker["name"]} converte!')
                            restart_after = minute + 4
                        else:
                            emit(minute, "penalty_miss", side, taker, text=f'{taker["name"]} desperdiça o pênalti!')
                        allow_next_attack(minute, side, events[-1]['type'])
                recovery_due = rng.random() < defense['recovery']
                if recovery_due and not settling:
                    defender = choose(side, minute)
                    if defender:
                        emit(minute, "tackle", side, defender, text=f'{defender["name"]} faz o desarme e recupera a bola.')
                foul_rate = defense['fouls']
                foul_roll = rng.random()
                # Keep the random stream stable, but leave a couple of minutes of play
                # between whistles so an attack can actually develop.
                if foul_roll < foul_rate and minute >= last_foul + 3 and not settling:
                    last_foul = minute
                    stats[side]["fouls"] += 1
                    offender = choose(side, minute)
                    if offender:
                        # The foul spot decides the restart: inside the box it is a penalty.
                        sign = 1 if (other == 0) == (minute <= halftime_minute) else -1
                        in_box = detail_rng.random() < .04
                        depth = detail_rng.uniform(85.5, 94) if in_box else detail_rng.uniform(24, 78)
                        spot = {'x': round(depth if sign == 1 else 100 - depth, 2),
                                'y': round(detail_rng.uniform(30, 70) if in_box else detail_rng.uniform(16, 84), 2)}
                        emit(minute, 'foul', side, offender, restart_team_id=teams[other]['id'], spot=spot, in_box=in_box,
                             text=(f'Falta de {offender["name"]} dentro da área. Pênalti para {teams[other]["short_name"]}.'
                                   if in_box else f'Falta de {offender["name"]}. Cobrança para {teams[other]["short_name"]}.'))
                        if in_box:
                            active_ids = {e["id"] for e in fields[other]}
                            takers = sorted([p for p in rosters[other].values() if p["id"] in active_ids and p["penalty_order"]], key=lambda p: p["penalty_order"])
                            taker = takers[0] if takers else choose(other, minute, attacking=True)
                            if taker:
                                emit(minute, "penalty", other, taker, text=f'Pênalti! {taker["name"]} vai para a cobrança.')
                                stats[other]["shots"] += 1
                                stats[other]["xg"] += .76
                                if rng.random() < .59 + taker["ability"] * .002:
                                    score[other] += 1
                                    stats[other]["on_target"] += 1
                                    emit(minute, "goal", other, taker, penalty=True, xg=.76, text=f'GOOOL de pênalti! {taker["name"]} converte!')
                                    restart_after = minute + 4
                                else:
                                    emit(minute, "penalty_miss", other, taker, text=f'{taker["name"]} desperdiça o pênalti!')
                                allow_next_attack(minute, other, events[-1]['type'])
                    if offender and rng.random() < .2:
                        pid = offender["id"]
                        direct_red = rng.random() < .035
                        if not direct_red:
                            yellows[side][pid] = yellows[side].get(pid, 0) + 1
                            stats[side]["yellow"] += 1
                            emit(minute, "yellow", side, offender, text=f'Cartão amarelo para {offender["name"]}.')
                        if direct_red or yellows[side].get(pid, 0) >= 2:
                            reds[side].add(pid)
                            fields[side] = [e for e in fields[side] if e["id"] != pid]
                            stats[side]["red"] += 1
                            emit(minute, "red", side, offender, second_yellow=not direct_red, text=f'{offender["name"]} é expulso!' + (' Segundo amarelo.' if not direct_red else ' Vermelho direto.'))
                if not teams[side].get('manual_control') and clock_minute in (52, 58, 64, 70, 76, 82, 87) and minute > halftime_minute:
                    field_energy = [energy(side, e, minute) for e in fields[side] if e['slot']]
                    average_energy = sum(field_energy) / max(1, len(field_energy))
                    margin = score[side] - score[other] + (aggregate or [0, 0])[side] - (aggregate or [0, 0])[other]
                    change_chance = min(.95, .45 + max(0, .9 - average_energy) * 1.3 + min(2, abs(margin)) * .06 + (.08 if margin < 0 and minute >= 70 else 0))
                    if rng.random() < change_chance:
                        substitute(side, minute)
                if rules.get("injuries_enabled", True) and minute < 88 and rng.random() < .0005:
                    injured = choose(side, minute)
                    if injured:
                        rounds_out = rng.randint(rules.get("injury_min_rounds", 1), rules.get("injury_max_rounds", 3))
                        emit(minute, "injury", side, injured, rounds_out=rounds_out, text=f'{injured["name"]} sente uma lesão e precisa sair. Recuperação: {rounds_out} rodada(s).')
                        if not substitute(side, minute, injured["id"]):
                            fields[side] = [e for e in fields[side] if e["id"] != injured["id"]]
                if len(fields[side]) < 7:
                    score[other] = max(3, score[other], score[side] + 3)
                    emit(minute, "abandoned", text="Partida encerrada: uma equipe ficou com menos de sete atletas. Aplicado resultado administrativo.")
                    duration = minute
                    break
            quiet = not settling and not any(e['minute'] == minute and e['type'] in {'goal','save','shot','foul','penalty','corner','red','yellow','injury'} for e in events[-12:])
            # A restart already occupies the next minutes, so a new lateral or impediment waits.
            settling_restart = any(e['minute'] >= minute - 2 and e['type'] in {'goal','save','shot','foul','corner','penalty','throw_in','offside'} for e in events[-16:])
            if quiet and not settling_restart and minute not in {1, second_half_start}:
                roll = detail_rng.random()
                if roll < .08:
                    side = detail_rng.randrange(2)
                    available = [p for p in fields[side] if p['slot'] != 0]
                    if available:
                        emit(minute, 'throw_in', side, text='Bola pela linha lateral. O jogador mais próximo faz a reposição.')
                elif roll < .16:
                    side = detail_rng.randrange(2)
                    formation = FORMATIONS[teams[side]['formation']]
                    forwards = [rosters[side][p['id']] for p in fields[side]
                                if formation[p['slot']]['position'] in {'ATA', 'PE', 'PD', 'MEI'}]
                    available = forwards or [rosters[side][p['id']] for p in fields[side] if p['slot'] != 0]
                    if available:
                        attacker = detail_rng.choice(available)
                        sign = 1 if (side == 0) == (minute <= halftime_minute) else -1
                        depth = detail_rng.uniform(70, 88)
                        spot = {'x': round(depth if sign == 1 else 100 - depth, 2),
                                'y': round(detail_rng.uniform(28, 72), 2)}
                        emit(minute, 'offside', side, attacker, restart_team_id=teams[1-side]['id'], spot=spot,
                             text=f'Impedimento de {attacker["name"]}. A defesa volta a marcar e cobra o tiro livre.')
            if minute == 45 and first_half_added:
                emit(minute, 'added_time', added_minutes=first_half_added, period=1, text=f'O árbitro sinaliza {first_half_added} minuto(s) de acréscimo no primeiro tempo.')
            if minute == halftime_minute:
                emit(minute, "halftime", text="Intervalo. As equipes voltam para o segundo tempo.")
            if minute == 90 + first_half_added and duration > minute:
                emit(minute, 'added_time', added_minutes=duration - minute, period=2, text=f'O árbitro sinaliza {duration - minute} minutos de acréscimo no segundo tempo.')
        frames.append({"minute": minute, "score": score.copy(), "stats": [{**s, "xg": round(s["xg"], 2)} for s in stats],
                       "tactics": [{k: team.get(k) for k in ('formation', 'mentality', 'attack_strategy', 'defense_strategy', 'manual_control')} for team in teams],
                       "fields": [[{"id": e["id"], "slot": e["slot"], "energy": round(energy(side, e, minute) * 100), "yellow": yellows[side].get(e["id"], 0)} for e in fields[side]] for side in range(2)]})
        if minute == duration:
            break
    totals = [score[i] + (aggregate or [0, 0])[i] for i in range(2)]
    winner = home["id"] if totals[0] > totals[1] else away["id"] if totals[1] > totals[0] else None
    shootout = None
    if knockout and winner is None:
        regular_duration = duration
        shootout = [0, 0]
        kicks = [0, 0]
        takers = []
        for side in range(2):
            active = {e["id"] for e in fields[side]}
            takers.append(sorted([p for p in rosters[side].values() if p["id"] in active], key=lambda p: (p["penalty_order"] or 99, -p["ability"])))
        emit(duration, "shootout_start", text=("Empate no placar agregado. " if aggregate is not None else "Empate no tempo normal. ") + "A vaga será decidida nos pênaltis!")
        decided = False
        for turn in range(50):
            for side in range(2):
                duration += 1
                player = takers[side][turn % len(takers[side])]
                emit(duration, 'shootout_ready', side, player, text=f'{player["name"]} se prepara para a cobrança.')
                frames.append({**frames[regular_duration], 'minute': duration, 'shootout': shootout.copy()})
                duration += 1
                player = takers[side][turn % len(takers[side])]
                converted = rng.random() < .59 + player["ability"] * .002
                # A bounded sudden-death loop always produces a sporting winner.
                if turn == 49:
                    converted = side == 0
                kicks[side] += 1
                shootout[side] += int(converted)
                emit(duration, "shootout_goal" if converted else "shootout_miss", side, player, text=f'{player["name"]}: ' + ('converte a cobrança!' if converted else 'não converte a cobrança.'))
                frames.append({**frames[regular_duration], "minute": duration, "shootout": shootout.copy()})
                if (turn < 5 and (shootout[0] > shootout[1] + max(0, 5 - kicks[1]) or shootout[1] > shootout[0] + max(0, 5 - kicks[0]))) or (turn >= 4 and side == 1 and shootout[0] != shootout[1]):
                    decided = True
                    break
            if decided: break
        winner = teams[0 if shootout[0] > shootout[1] else 1]["id"]
        # Keep the decisive kick on screen before confirming the final result.
        duration += 1
        frames.append({**frames[-1], 'minute': duration})
    emit(duration, "fulltime", text=f'Fim de jogo! {home["short_name"]} {score[0]} × {score[1]} {away["short_name"]}.' + (f' Pênaltis: {shootout[0]} × {shootout[1]}.' if shootout else ''))
    from .ratings import rate_players
    ratings = rate_players(teams, events, min(duration, next((e["minute"] for e in events if e["type"] == "shootout_start"), duration)), score)
    from .tracking import add_tracking
    return add_tracking({"duration": duration, 'first_half_added': first_half_added, 'regular_duration': next((e['minute'] for e in events if e['type'] == 'shootout_start'), duration), "events": events, "frames": frames, "winner_id": winner, "shootout": shootout, "player_ratings": ratings}, teams, seed,
                        start=start_minute + 1 if resume else 0)
