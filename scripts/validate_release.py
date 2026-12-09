#!/usr/bin/env python3
"""Repository release guard: structural checks only; not a substitute for PostgreSQL execution."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
errors = []
migrations_dir = ROOT / "supabase" / "migrations"
migrations = sorted(migrations_dir.glob("*.sql"))
if not migrations:
    errors.append("No timestamped SQL migrations found.")

versions = []
for path in migrations:
    match = re.match(r"^(\d{14})_[a-z0-9_]+\.sql$", path.name)
    if not match:
        errors.append(f"Invalid migration filename: {path.name}")
    else:
        versions.append(match.group(1))
    content = path.read_text(encoding="utf-8")
    if not content.strip():
        errors.append(f"Empty migration: {path.name}")
    if re.search(r"\bDROP\s+(TABLE|SCHEMA|DATABASE)\b", content, re.I):
        errors.append(f"Destructive DROP statement requires manual review: {path.name}")
audit_migration = migrations_dir / "20261209000500_event_audit.sql"
if audit_migration.exists():
    audit_sql = audit_migration.read_text(encoding="utf-8").lower()
    for marker in ("kg_event_audit", "enable row level security", "kg_reject_event_audit_mutation", "before update or delete", "grant select, insert"):
        if marker not in audit_sql:
            errors.append(f"Event audit migration missing safeguard: {marker}")
else:
    errors.append("Missing append-only operational event audit migration.")

cluster_migration = migrations_dir / "20261209000600_multisensor_event_clustering.sql"
if cluster_migration.exists():
    cluster_sql = cluster_migration.read_text(encoding="utf-8").lower()
    for marker in ("kg_fire_events", "kg_fire_event_detections", "unverified", "enable row level security", "idx_kg_event_one_active_membership", "candidate"):
        if marker not in cluster_sql:
            errors.append(f"Multi-sensor clustering migration missing safeguard: {marker}")
else:
    errors.append("Missing multi-sensor candidate event migration.")

if len(versions) != len(set(versions)):
    errors.append("Duplicate migration version timestamps found.")

config = ROOT / "supabase" / "config.toml"
if not config.exists():
    errors.append("Missing supabase/config.toml.")
else:
    text = config.read_text(encoding="utf-8")
    if 'project_id = "qqwarqxydbwplsryyspo"' not in text:
        errors.append("Supabase project_id does not match the dedicated Karhutla Guardian project.")
    if "[functions.ingest-firms]" not in text or "verify_jwt = true" not in text:
        errors.append("ingest-firms must have verify_jwt = true.")

function = ROOT / "supabase" / "functions" / "ingest-firms" / "index.ts"
if not function.exists():
    errors.append("Missing NASA FIRMS ingestion function.")
else:
    source = function.read_text(encoding="utf-8")
    for required in ("FIRMS_MAP_KEY", "SUPABASE_SERVICE_ROLE_KEY", "kg_user_roles", "unverified"):
        if required not in source:
            errors.append(f"FIRMS function is missing required safeguard/config marker: {required}")

# Catch obvious committed credentials without matching variable names or documentation.
secret_patterns = [
    re.compile(r"sb_secret_[A-Za-z0-9_-]{24,}"),
    re.compile(r"AIza[0-9A-Za-z_-]{30,}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
]
for path in ROOT.rglob("*"):
    if not path.is_file() or ".git" in path.parts or any(part in {"node_modules", ".next"} for part in path.parts):
        continue
    if path.suffix.lower() not in {".ts", ".js", ".json", ".toml", ".sql", ".md", ".yml", ".yaml", ".html", ".env"}:
        continue
    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue
    for pattern in secret_patterns:
        if pattern.search(content):
            errors.append(f"Possible committed credential detected in {path.relative_to(ROOT)}")
            break

if errors:
    print("Karhutla Guardian release guard: FAILED")
    for error in errors:
        print(f"- {error}")
    sys.exit(1)

print(f"Karhutla Guardian release guard: PASS ({len(migrations)} migrations checked)")
print("Note: this is a repository structure/security guard, not a live database or SQL execution test.")
