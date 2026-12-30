import json
import random

from .schemas import Team

FIRST = ["Rafael", "Gabriel", "Lucas", "Matheus", "Pedro", "Bruno", "Thiago", "Felipe", "André", "Diego", "Vinícius", "Gustavo", "Henrique", "Caio", "Eduardo", "Leonardo", "João", "Samuel", "Daniel", "Arthur", "Miguel", "Davi", "Igor", "Victor"]
LAST = ["Almeida", "Castro", "Moura", "Santana", "Ribeiro", "Costa", "Ferreira", "Barbosa", "Nunes", "Duarte", "Azevedo", "Cardoso", "Rocha", "Martins", "Lima", "Andrade", "Dias", "Freitas", "Pereira", "Monteiro", "Campos", "Soares", "Mendes", "Teixeira"]


def seed_database(conn):
    if conn.execute("SELECT COUNT(*) FROM teams").fetchone()[0]:
        return
    rng = random.Random(2026)
    definitions = [
        ("Aurora FC", "AUR", "#b9ee69", "Porto Alegre", "Estádio do Amanhecer", "Marcos Valente", 79),
        ("Atlético Solaris", "SOL", "#ffb95c", "Belo Horizonte", "Arena Solaris", "Renato Guedes", 76),
        ("Esporte Clube Maré", "MAR", "#64b5f6", "Florianópolis", "Estádio das Ondas", "Paulo Menezes", 74),
        ("Ferroviária do Vale", "FER", "#c49cf7", "São Paulo", "Arena dos Trilhos", "Antônio Reis", 77),
    ]
    positions = ["GOL", "LE", "ZAG", "ZAG", "LD", "MC", "VOL", "MC", "PE", "ATA", "PD", "GOL", "LE", "ZAG", "ZAG", "LD", "VOL", "MC", "MEI", "PE", "ATA", "PD", "GOL"]
    numbers = [1, 6, 3, 4, 2, 8, 5, 15, 11, 9, 7, 12, 16, 13, 14, 22, 18, 20, 10, 17, 19, 21, 23]
    ids = []
    for index, (name, short, color, city, stadium, coach, level) in enumerate(definitions):
        players = []
        for j, position in enumerate(positions):
            players.append({"id": f"demo-{index}-{j}", "name": f"{FIRST[(j + index * 5) % len(FIRST)]} {LAST[(j * 7 + index * 3) % len(LAST)]}",
                            "number": numbers[j], "age": rng.randint(19, 35), "position": position,
                            "ability": min(95, max(45, level + rng.randint(-9, 10) - (4 if j >= 11 else 0))),
                            "captain": j == 2,
                            "penalty_order": {9: 1, 8: 2, 10: 3}.get(j, 0),
                            "foot": "Esquerdo" if position in {"LE", "PE"} else "Direito", "nationality": "Brasil"})
        short_label = name.rsplit(" ", 1)[0] if " " in name else name
        team = Team(
            name=name,
            sigla=short,
            short_name=short_label,
            color=color,
            city=city,
            stadium=stadium,
            coach=coach,
            players=players,
            lineup=[p["id"] for p in players[:11]],
        )
        cur = conn.execute("INSERT INTO teams(name, data) VALUES (?, ?)", (name, team.model_dump_json()))
        ids.append(cur.lastrowid)
    from .simulator import calendar
    league_id = conn.execute("INSERT INTO leagues(name, double_round) VALUES (?, 1)", ("Liga SoccerLS · Temporada 2026",)).lastrowid
    for tid in ids:
        conn.execute("INSERT INTO league_teams(league_id, team_id) VALUES (?, ?)", (league_id, tid))
    for round_number, games in enumerate(calendar(ids), 1):
        for home, away in games:
            conn.execute("INSERT INTO matches(league_id, round, home_id, away_id) VALUES (?, ?, ?, ?)", (league_id, round_number, home, away))
