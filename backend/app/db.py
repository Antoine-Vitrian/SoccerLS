import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DB_PATH = Path(os.environ.get("SOCCERLS_DB", DATA_DIR / "soccerls.db"))


@contextmanager
def connection(write=False):
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        if write:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with connection() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS teams (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS leagues (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                double_round INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS league_teams (
                league_id INTEGER NOT NULL REFERENCES leagues(id),
                team_id INTEGER NOT NULL REFERENCES teams(id),
                PRIMARY KEY (league_id, team_id)
            );
            CREATE TABLE IF NOT EXISTS matches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                league_id INTEGER NOT NULL REFERENCES leagues(id),
                round INTEGER NOT NULL,
                home_id INTEGER NOT NULL REFERENCES teams(id),
                away_id INTEGER NOT NULL REFERENCES teams(id),
                status TEXT NOT NULL DEFAULT 'scheduled',
                minute INTEGER NOT NULL DEFAULT 0,
                home_score INTEGER NOT NULL DEFAULT 0,
                away_score INTEGER NOT NULL DEFAULT 0,
                elapsed REAL NOT NULL DEFAULT 0,
                anchor REAL,
                speed INTEGER NOT NULL DEFAULT 1,
                paused INTEGER NOT NULL DEFAULT 0,
                duration INTEGER NOT NULL DEFAULT 95,
                events TEXT NOT NULL DEFAULT '[]',
                simulation TEXT,
                snapshot TEXT
            );
            CREATE INDEX IF NOT EXISTS matches_league ON matches(league_id, round, id);
        """)
        # Upgrade databases created before the compact event index was added.
        columns = {row[1] for row in conn.execute("PRAGMA table_info(matches)")}
        if "events" not in columns:
            conn.execute("ALTER TABLE matches ADD COLUMN events TEXT NOT NULL DEFAULT '[]'")
            import json
            for row in conn.execute("SELECT id, simulation FROM matches WHERE simulation IS NOT NULL").fetchall():
                conn.execute("UPDATE matches SET events=? WHERE id=?", (json.dumps(json.loads(row["simulation"])["events"], ensure_ascii=False), row["id"]))
        from .migrations import upgrade
        upgrade(conn)
        from .auth import init_auth
        init_auth(conn)
