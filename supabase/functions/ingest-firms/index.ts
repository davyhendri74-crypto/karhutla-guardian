// Karhutla Guardian — NASA FIRMS ingestion Edge Function
// Deploy only to the dedicated Karhutla Guardian Supabase project.
// Required server secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FIRMS_MAP_KEY.
// Optional server env: KG_FIRMS_BBOX (west,south,east,north), KG_FIRMS_SOURCE, KG_FIRMS_DAY_RANGE.
// Never expose any of these secrets in portal JavaScript or a mobile client.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("KG_ALLOWED_ORIGIN") ?? "https://davyhendri74-crypto.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      out.push(value); value = "";
    } else value += ch;
  }
  out.push(value);
  return out;
}

function parseCsv(csv: string): Record<string, string>[] {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((x) => x.trim().length);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((x) => x.trim());
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

function finite(v: string | undefined): number | null {
  if (!v || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fingerprint(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const mapKey = Deno.env.get("FIRMS_MAP_KEY");
  if (!supabaseUrl || !serviceKey || !mapKey) {
    return json(503, { error: "Server integration secrets are not configured." });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!accessToken) return json(401, { error: "Authentication required." });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user) return json(401, { error: "Invalid session." });

  const { data: role, error: roleError } = await admin
    .from("kg_user_roles").select("role_name").eq("user_id", userData.user.id).maybeSingle();
  if (roleError || !role || role.role_name !== "admin") {
    return json(403, { error: "Only a Karhutla Guardian administrator may run ingestion." });
  }

  const bbox = Deno.env.get("KG_FIRMS_BBOX") ?? "";
  const source = Deno.env.get("KG_FIRMS_SOURCE") ?? "VIIRS_NOAA20_NRT";
  const dayRange = Number(Deno.env.get("KG_FIRMS_DAY_RANGE") ?? "1");
  const validSources = new Set([
    "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "VIIRS_SNPP_NRT",
    "MODIS_NRT", "VIIRS_NOAA20_SP", "VIIRS_NOAA21_SP", "VIIRS_SNPP_SP", "MODIS_SP",
  ]);
  const coords = bbox.split(",").map((x) => Number(x.trim()));
  if (coords.length !== 4 || coords.some((x) => !Number.isFinite(x)) ||
      coords[0] < -180 || coords[2] > 180 || coords[1] < -90 || coords[3] > 90 ||
      coords[0] >= coords[2] || coords[1] >= coords[3] ||
      !validSources.has(source) || !Number.isInteger(dayRange) || dayRange < 1 || dayRange > 5) {
    return json(500, { error: "Invalid server-side FIRMS area/source/day-range configuration." });
  }

  const { data: run, error: runError } = await admin.from("kg_ingestion_runs").insert({
    source_name: source, area_bbox: bbox, day_range: dayRange,
    requested_by: userData.user.id, run_status: "running",
  }).select("id").single();
  if (runError || !run) return json(500, { error: "Could not create ingestion audit record." });

  try {
    const endpoint = "https://firms.modaps.eosdis.nasa.gov/api/area/csv/" +
      encodeURIComponent(mapKey) + "/" + source + "/" + bbox + "/" + dayRange;
    const response = await fetch(endpoint, { headers: { "Accept": "text/csv" } });
    const body = await response.text();
    if (!response.ok) throw new Error("NASA FIRMS returned HTTP " + response.status + ": " + body.slice(0, 240));
    if (/invalid_map_key|error|not found/i.test(body.slice(0, 180)) && !body.includes("latitude,longitude")) {
      throw new Error("NASA FIRMS did not return a recognizable CSV response.");
    }

    const rawRows = parseCsv(body);
    const records = [];
    for (const row of rawRows) {
      const lat = finite(row.latitude), lon = finite(row.longitude);
      const date = row.acq_date?.trim(), time = (row.acq_time ?? "").trim().padStart(4, "0");
      if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180 ||
          !date || !/^\d{4}$/.test(time)) continue;
      const detectedAt = new Date(date + "T" + time.slice(0, 2) + ":" + time.slice(2) + ":00Z");
      if (!Number.isFinite(detectedAt.getTime())) continue;
      const satellite = row.satellite || row.instrument || source;
      const fingerprintInput = [source, satellite, date, time, lat.toFixed(5), lon.toFixed(5), row.version ?? ""].join("|");
      const sourceRecordId = await fingerprint(fingerprintInput);
      records.push({
        source_name: source, source_record_id: sourceRecordId,
        detected_at: detectedAt.toISOString(), latitude: lat, longitude: lon,
        confidence: row.confidence || null, satellite_name: satellite,
        verification_status: "unverified",
        metadata: {
          provider: "NASA FIRMS", sensor: row.instrument ?? null,
          acquisition_date: date, acquisition_time_utc: time,
          frp: finite(row.frp), brightness_ti4: finite(row.bright_ti4),
          brightness_ti5: finite(row.bright_ti5), scan: finite(row.scan),
          track: finite(row.track), daynight: row.daynight ?? null,
          product_version: row.version ?? null, raw_attributes: row,
        },
      });
    }

    let upserted = 0;
    for (let i = 0; i < records.length; i += 500) {
      const batch = records.slice(i, i + 500);
      const { error } = await admin.from("hotspot_data")
        .upsert(batch, { onConflict: "source_name,source_record_id", ignoreDuplicates: false });
      if (error) throw new Error("Database upsert failed: " + error.message);
      upserted += batch.length;
    }

    await admin.from("kg_ingestion_runs").update({
      completed_at: new Date().toISOString(), records_received: rawRows.length,
      records_upserted: upserted, run_status: "success",
      metadata: { provider: "NASA FIRMS", source, valid_records: records.length },
    }).eq("id", run.id);

    return json(200, {
      run_id: run.id, source, records_received: rawRows.length,
      valid_records: records.length, records_upserted: upserted,
      verification_status: "unverified",
      note: "Satellite detections are not confirmed fires; field verification is required.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown ingestion error";
    await admin.from("kg_ingestion_runs").update({
      completed_at: new Date().toISOString(), run_status: "failed",
      error_message: message.slice(0, 1000),
    }).eq("id", run.id);
    return json(502, { run_id: run.id, error: message });
  }
});
