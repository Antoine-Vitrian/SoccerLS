import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from .db import connection

router = APIRouter(prefix="/api/auth", tags=["Acesso"])
COOKIE = "soccerls_session"
SESSION_SECONDS = 7 * 24 * 60 * 60
ROUNDS = 600_000


def init_auth(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
        CREATE TABLE IF NOT EXISTS auth_attempts (
            attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at REAL NOT NULL
        );
    """)


class LoginInput(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Informe um e-mail válido.")
        return value


class RegisterInput(LoginInput):
    name: str = Field(min_length=2, max_length=70)

    @field_validator("name")
    @classmethod
    def valid_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Informe seu nome.")
        return value


def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), ROUNDS).hex()
    return f"pbkdf2_sha256${ROUNDS}${salt}${digest}"


DUMMY_HASH = hash_password(secrets.token_urlsafe(32))


def verify_password(password, stored):
    try:
        algorithm, iterations, salt, expected = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations)).hex()
        return hmac.compare_digest(digest, expected)
    except (ValueError, TypeError):
        return False


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current_user(request):
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 200:
        return None
    with connection() as conn:
        row = conn.execute("SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?", (token_hash(token), time.time())).fetchone()
    return dict(row) if row else None


def throttle(request, email):
    now = time.time()
    ip = request.client.host if request.client else "local"
    with connection(write=True) as conn:
        conn.execute("DELETE FROM auth_attempts WHERE reset_at<?", (now,))
        for label, limit in [(f"ip:{ip}", 100), (f"login:{ip}:{email}", 12)]:
            key = hashlib.sha256(label.encode()).hexdigest()
            row = conn.execute("SELECT attempts FROM auth_attempts WHERE attempt_key=?", (key,)).fetchone()
            if row and row[0] >= limit:
                raise HTTPException(429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.")
            conn.execute("INSERT INTO auth_attempts VALUES (?, 1, ?) ON CONFLICT(attempt_key) DO UPDATE SET attempts=attempts+1", (key, now + 900))


def issue_session(conn, request, response, user):
    old = request.cookies.get(COOKIE)
    if old:
        conn.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash(old),))
    conn.execute("DELETE FROM sessions WHERE expires_at<?", (time.time(),))
    token = secrets.token_urlsafe(32)
    conn.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_hash(token), user["id"], time.time() + SESSION_SECONDS))
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="strict", secure=os.environ.get("SOCCERLS_SECURE_COOKIE") == "1", path="/")
    return {"user": {k: user[k] for k in ("id", "name", "email")}}


@router.get("/me")
def me(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"user": current_user(request)}


@router.post("/register", status_code=201)
def register(payload: RegisterInput, request: Request, response: Response):
    throttle(request, payload.email)
    digest = hash_password(payload.password)
    with connection(write=True) as conn:
        try:
            uid = conn.execute("INSERT INTO users(name,email,password_hash) VALUES (?,?,?)", (payload.name, payload.email, digest)).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Este e-mail já está cadastrado. Entre na sua conta.")
        return issue_session(conn, request, response, {"id": uid, "name": payload.name, "email": payload.email})


@router.post("/login")
def login(payload: LoginInput, request: Request, response: Response):
    throttle(request, payload.email)
    with connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?", (payload.email,)).fetchone()
    valid = verify_password(payload.password, row["password_hash"] if row else DUMMY_HASH)
    if not row or not valid:
        raise HTTPException(401, "E-mail ou senha incorretos.")
    with connection(write=True) as conn:
        return issue_session(conn, request, response, dict(row))


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        with connection(write=True) as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash(token),))
    response.delete_cookie(COOKIE, path="/", httponly=True, samesite="strict")
