import json
import re

from .schemas import CompetitionSettings, Team


def upgrade(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS competitions (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, data TEXT NOT NULL)")
    additions = {
        "leagues": {"competition_id": "INTEGER REFERENCES competitions(id)", "edition": "INTEGER NOT NULL DEFAULT 1", "settings": "TEXT NOT NULL DEFAULT '{}'", "honors": "TEXT", "completed_at": "TEXT"},
        "league_teams": {"group_name": "TEXT"},
        "matches": {"stage": "TEXT NOT NULL DEFAULT 'league'", "group_name": "TEXT", "winner_id": "INTEGER", "shootout_home": "INTEGER", "shootout_away": "INTEGER", "player_ratings": "TEXT NOT NULL DEFAULT '[]'", "first_leg_id": "INTEGER", "leg": "INTEGER NOT NULL DEFAULT 1", "leg_count": "INTEGER NOT NULL DEFAULT 1", "tie_size": "INTEGER NOT NULL DEFAULT 0", "neutral": "INTEGER NOT NULL DEFAULT 0"},
    }
    additions['leagues']['is_friendly'] = 'INTEGER NOT NULL DEFAULT 0'
    for table, fields in additions.items():
        if table == 'matches':
            fields['duration_seconds'] = 'INTEGER NOT NULL DEFAULT 90'
        existing = {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}
        for name, definition in fields.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
    for row in conn.execute("SELECT * FROM leagues WHERE competition_id IS NULL AND is_friendly=0").fetchall():
        settings = CompetitionSettings(name=row["name"], double_round=bool(row["double_round"])).model_dump()
        content = json.dumps(settings, ensure_ascii=False)
        cid = conn.execute("INSERT INTO competitions(name, data) VALUES (?, ?)", (row["name"], content)).lastrowid
        conn.execute("UPDATE leagues SET competition_id=?, settings=? WHERE id=?", (cid, content, row["id"]))
    for row in conn.execute("SELECT id, data FROM teams").fetchall():
        original = json.loads(row["data"])
        changed = False
        if not original.get("sigla"):
            legacy = (original.get("short_name") or "").strip()
            if re.fullmatch(r"[A-Za-z]{2,4}", legacy):
                original["sigla"] = legacy.upper()
                changed = True
        if "country" not in original or "attack_strategy" not in original or "kind" not in original or changed:
            conn.execute("UPDATE teams SET data=? WHERE id=?", (Team.model_validate(original).model_dump_json(), row["id"]))
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS league_editions ON leagues(competition_id, edition)")
