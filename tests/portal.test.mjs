import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("portal shell and manifest are present and valid", async () => {
  const html = await read("portal/index.html");
  const manifest = JSON.parse(await read("portal/manifest.webmanifest"));
  assert.match(html, /<html lang="id"/i);
  assert.match(html, /Karhutla Guardian/i);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /serviceWorker\.register/);
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  await access(new URL("portal/icon.svg", root));
  await access(new URL("portal/sw.js", root));
});

test("external script tags do not swallow inline JavaScript", async () => {
  const html = await read("portal/index.html");
  const scriptTags = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
  const externalWithInline = scriptTags.filter(([, attrs, body]) =>
    /\\bsrc\\s*=/.test(attrs) && body.trim().length > 0
  );
  assert.deepEqual(externalWithInline, [], "external script tags must have empty bodies");
  assert.match(html, /leaflet\\.js"><\\/script>\\s*<script>/i);
});

test("inline portal JavaScript parses cleanly", async () => {
  const html = await read("portal/index.html");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1].trim())
    .filter(Boolean);
  assert.ok(scripts.length > 0, "expected at least one inline script");
  for (const [index, script] of scripts.entries()) {
    const result = spawnSync(process.execPath, ["--check", "-"], {
      input: script,
      encoding: "utf8"
    });
    assert.equal(result.status, 0, `inline script ${index + 1}: ${result.stderr}`);
  }
});

test("prototype clearly distinguishes observations from verified incidents", async () => {
  const html = await read("portal/index.html");
  const readme = await read("portal/README.md");
  assert.match(html, /Belum terhubung|BELUM TERHUBUNG/i);
  assert.match(html, /Menunggu verifikasi/i);
  assert.match(readme, /not a confirmed fire|not.*confirmed/i);
  assert.match(readme, /do not sync|does not sync/i);
});

test("public portal does not contain server credential assignments", async () => {
  const files = [
    await read("portal/index.html"),
    await read("portal/sw.js"),
    await read("portal/manifest.webmanifest")
  ].join("\n");
  assert.doesNotMatch(files, /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["'][^"']+/i);
  assert.doesNotMatch(files, /FIRMS_MAP_KEY\s*[:=]\s*["'][^"']+/i);
});

test("database schema keeps sensitive operational tables behind RLS", async () => {
  const base = await read("backend/supabase_schema.sql");
  const migration = await read("backend/migrations/002_hotspot_risk_verification.sql");
  for (const table of ["incident_reports", "hotspot_data", "fire_risk_assessments", "alert_notifications"]) {
    assert.match(base, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }
  for (const table of ["weather_observations", "risk_model_runs", "kg_user_roles", "field_verifications"]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }
});
