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

def require_markers(path: Path, markers: tuple[str, ...], label: str) -> None:
    if not path.exists():
        errors.append(f"Missing {label}.")
        return
    source = path.read_text(encoding="utf-8").lower()
    for marker in markers:
        if marker not in source:
            errors.append(f"{label} missing safeguard: {marker}")

require_markers(
    migrations_dir / "20261209000500_event_audit.sql",
    ("kg_event_audit", "enable row level security",
     "kg_reject_event_audit_mutation", "before update or delete",
     "grant select, insert"),
    "Append-only operational event audit migration",
)
require_markers(
    migrations_dir / "20261209000600_multisensor_event_clustering.sql",
    ("kg_fire_events", "kg_fire_event_detections",
     "event_status text not null default 'candidate'",
     "kg_fire_event_time_order",
     "kg_fire_event_verified_requires_review",
     "reviewed_at is not null and reviewed_by is not null",
     "idx_kg_event_one_active_membership",
     "enable row level security",
     "revoke all on table public.kg_fire_events from anon, authenticated"),
    "Multi-sensor candidate event migration",
)

require_markers(
    migrations_dir / "20261214000000_transactional_event_persistence.sql",
    ("kg_persist_candidate_fire_event", "security definer", "request.jwt.claim.role",
     "pg_advisory_xact_lock", "on conflict (event_code) do nothing",
     "hotspot already belongs to another active candidate event",
     "candidate_persisted", "revoke all on function", "to service_role"),
    "Atomic candidate-event persistence migration",
)

if len(versions) != len(set(versions)):
    errors.append("Duplicate migration version timestamps found.")
if versions != sorted(versions):
    errors.append("Migration versions are not in chronological order.")

config = ROOT / "supabase" / "config.toml"
if not config.exists():
    errors.append("Missing supabase/config.toml.")
else:
    config_text = config.read_text(encoding="utf-8")
    if 'project_id = "qqwarqxydbwplsryyspo"' not in config_text:
        errors.append("Supabase project_id does not match the dedicated Karhutla Guardian project.")
    if "[functions.ingest-firms]" not in config_text or "verify_jwt = true" not in config_text:
        errors.append("ingest-firms must have verify_jwt = true.")

function = ROOT / "supabase" / "functions" / "ingest-firms" / "index.ts"
require_markers(
    function,
    ("firms_map_key", "supabase_service_role_key", "kg_user_roles",
     'role.role_name !== "admin"', 'verification_status: "unverified"',
     "max_csv_bytes", "fetch_timeout_ms", "observationfreshness", "classifyobservationfreshness", "observation_age_minutes_at_ingestion", "provider_timestamp_in_future", "freshness_status_at_ingestion", "future_timestamp_records", "stale_records", "kg_firms_max_age_minutes",
     "ingestion failed. check the administrator run log."),
    "NASA FIRMS ingestion function",
)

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
