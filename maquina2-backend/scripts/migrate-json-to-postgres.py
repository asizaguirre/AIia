#!/usr/bin/env python3
"""Migração one-shot JSON (db/*.json) -> Postgres M1. Idempotente via ON CONFLICT DO NOTHING.
Uso: POSTGRES_URL=postgresql://app_user:senha@<IP_M1>:5432/app_db python3 scripts/migrate-json-to-postgres.py
"""
import json
import os
import sys
from pathlib import Path

try:
    import psycopg2
    import psycopg2.extras
except ImportError:
    print("Instale: pip install psycopg2-binary", file=sys.stderr)
    sys.exit(2)

BASE = Path(__file__).resolve().parent.parent
DB = BASE / "db"
URL = os.environ.get("POSTGRES_URL", "postgresql://app_user@localhost:5432/app_db")


def load(name):
    p = DB / name
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception as ex:
        print(f"[WARN] {name}: {ex}")
        return []


def main():
    conn = psycopg2.connect(URL)
    conn.autocommit = True
    cur = conn.cursor()
    counts = {}

    pages = load("public_pages.json")
    for p in pages:
        cur.execute(
            """INSERT INTO pages (id, slug, title, content, owner_email, created_at)
               VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING""",
            (str(p.get("id")), str(p.get("slug")).lower(), str(p.get("title", "")),
             str(p.get("content", "")), str(p.get("ownerEmail", "")).lower(),
             int(p.get("createdAt") or 0)))
    counts["pages"] = len(pages)

    users = load("users.json")
    for u in users:
        cur.execute(
            """INSERT INTO users (id, email, name, created_at)
               VALUES (%s,%s,%s,%s) ON CONFLICT (email) DO NOTHING""",
            (str(u.get("id")), str(u.get("email")).lower(), str(u.get("name", "")),
             int(u.get("createdAt") or 0)))
    counts["users"] = len(users)

    reqs = load("access_requests.json")
    for r in reqs:
        cur.execute(
            """INSERT INTO access_requests (id, email, name, status, created_at)
               VALUES (%s,%s,%s,%s,%s) ON CONFLICT (email) DO NOTHING""",
            (str(r.get("id")), str(r.get("email")).lower(), str(r.get("name", "")),
             str(r.get("status", "PENDING")), int(r.get("createdAt") or 0)))
    counts["access_requests"] = len(reqs)

    agents = load("custom_agents.json")
    for a in agents:
        cfg = {k: v for k, v in a.items()
               if k not in ("id", "name", "role", "ownerEmail", "createdAt")}
        cur.execute(
            """INSERT INTO custom_agents (id, name, role, owner_email, config, created_at)
               VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING""",
            (str(a.get("id")), str(a.get("name", "agente")), str(a.get("role", "")),
             str(a.get("ownerEmail", "")).lower(),
             psycopg2.extras.Json(cfg), int(a.get("createdAt") or 0)))
    counts["custom_agents"] = len(agents)

    print("Migração concluída:", counts)
    cur.close()
    conn.close()


if __name__ == "__main__":
    main()
