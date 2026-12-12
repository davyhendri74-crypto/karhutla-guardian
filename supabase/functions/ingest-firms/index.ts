// Karhutla Guardian — hardened NASA FIRMS ingestion Edge Function
// Deploy only to the dedicated Karhutla Guardian Supabase project.
// Required server secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FIRMS_MAP_KEY.
// Required env: KG_FIRMS_BBOX (west,south,east,north).
// Optional env: KG_FIRMS_SOURCE, KG_FIRMS_DAY_RANGE, KG_ALLOWED_ORIGIN.
// Never expose secrets in portal JavaScript, GitHub, or a mobile client.
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseCsv } from "./csv.ts";
import { classifyObservationFreshness, observationFreshness } from "./freshness.ts";

const DEFAULT_ORIGIN = "https://davyhendri74-crypto.github.io";
const ALLOWED_ORIGIN = Deno.env.get("KG_ALLOWED_ORIGIN") ?? DEFAULT_ORIGIN;
const MAX_CSV_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 25_000;
const BATCH_SIZE = 500;

function headers(origin?: string | null) {
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}
function json(status: number, body: Record<string, unknown>, origin?: string | null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}
function finite(v: string | undefined): number | null {
  if (!v || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(date + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date;
}
async function fingerprint(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function parseConfig() {
  const bbox = Deno.env.get("KG_FIRMS_BBOX") ?? "";
  const source = Deno.env.get("KG_FIRMS_SOURCE") ?? "VIIRS_NOAA20_NRT";
  const dayRange = Number(Deno.env.get("KG_FIRMS_DAY_RANGE") ?? "1");
  const maxAgeRaw = Deno.env.get("KG_FIRMS_MAX_AGE_MINUTES");
  const maxAgeMinutes = maxAgeRaw === undefined || maxAgeRaw.trim() === "" ? null : Number(maxAgeRaw);
  const validSources = new Set([
    "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "VIIRS_SNPP_NRT", "MODIS_NRT",
    "VIIRS_NOAA20_SP", "VIIRS_NOAA21_SP", "VIIRS_SNPP_SP", "MODIS_SP",
  ]);
  const coords = bbox.split(",").map((x) => Number(x.trim()));
  if (coords.length !== 4 || coords.some((x) => !Number.isFinite(x)) ||
      coords[0] < -180 || coords[2] > 180 || coords[1] < -90 || coords[3] > 90 ||
      coords[0] >= coords[2] || coords[1] >= coords[3] ||
      !validSources.has(source) || !Number.isInteger(dayRange) || dayRange < 1 || dayRange > 5 ||
      (maxAgeMinutes !== null && (!Number.isInteger(maxAgeMinutes) || maxAgeMinutes < 1))) {
    throw new Error("Invalid server-side FIRMS area/source/day-range configuration.");
  }
  return { bbox, source, dayRange, maxAgeMinutes };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (origin && origin !== ALLOWED_ORIGIN) return json(403, { error: "Origin is not allowed." });
  if (req.method === "OPTIONS") {
    if (origin && origin !== ALLOWED_ORIGIN) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: headers(origin ?? ALLOWED_ORIGIN) });
  }
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, origin);
  if (!req.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return json(415, { error: "Content-Type must be application/json." }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const mapKey = Deno.env.get("FIRMS_MAP_KEY");
  if (!supabaseUrl || !serviceKey || !mapKey) {
    return json(503, { error: "Server integration secrets are not configured." }, origin);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!accessToken) return json(401, { error: "Authentication required." }, origin);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user) return json(401, { error: "Invalid session." }, origin);

  const { data: role, error: roleError } = await admin.from("kg_user_roles")
    .select("role_name").eq("user_id", userData.user.id).maybeSingle();
  if (roleError || !role || role.role_name !== "admin") {
    return json(403, { error: "Only a Karhutla Guardian administrator may run ingestion." }, origin);
  }

  let config: ReturnType<typeof parseConfig>;
  try { config = parseConfig(); }
  catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Invalid ingestion configuration." }, origin);
  }

  const { data: run, error: runError } = await admin.from("kg_ingestion_runs").insert({
    source_name: config.source, area_bbox: config.bbox, day_range: config.dayRange,
    requested_by: userData.user.id, run_status: "running",
  }).select("id").single();
  if (runError || !run) return json(500, { error: "Could not create ingestion audit record." }, origin);

  try {
    const endpoint = "https://firms.modaps.eosdis.nasa.gov/api/area/csv/" +
      encodeURIComponent(mapKey) + "/" + config.source + "/" + config.bbox + "/" + config.dayRange;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let body = "";
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "text/csv" }, signal: controller.signal,
      });
      if (!response.ok) throw new Error("NASA FIRMS returned HTTP " + response.status + ".");
      const declaredLength = Number(response.headers.get("content-length") ?? "0");
      if (declaredLength > MAX_CSV_BYTES) {
        await response.body?.cancel();
        throw new Error("NASA FIRMS response exceeds the 10 MB safety limit.");
      }
      if (!response.body) throw new Error("NASA FIRMS returned an empty response stream.");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_CSV_BYTES) {
            await reader.cancel();
            throw new Error("NASA FIRMS response exceeds the 10 MB safety limit.");
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
      body = new TextDecoder("utf-8", { fatal: true }).decode(merged);
    } catch (error) {
      if (controller.signal.aborted) throw new Error("NASA FIRMS request timed out after 25 seconds.");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (/invalid_map_key|unauthorized|error:/i.test(body.slice(0, 300))) {
      throw new Error("NASA FIRMS returned an API error; verify the server-side MAP_KEY and request configuration.");
    }

    const rawRows = parseCsv(body);
    const records = [];
    const ingestedAt = new Date().toISOString();
    let futureTimestampRecords = 0;
    let staleRecords = 0;
    let policyEligibleRecords = 0;
    let oldestObservationAgeMinutes: number | null = null;
    for (const row of rawRows) {
      const lat = finite(row.latitude), lon = finite(row.longitude);
      const date = (row.acq_date ?? "").trim();
      const time = (row.acq_time ?? "").trim().padStart(4, "0");
      if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180 ||
          !validDate(date) || !/^\d{4}$/.test(time) ||
          Number(time.slice(0, 2)) > 23 || Number(time.slice(2)) > 59) continue;
      const detectedAt = new Date(date + "T" + time.slice(0, 2) + ":" + time.slice(2) + ":00Z");
      const satellite = row.satellite || row.instrument || config.source;
      const freshness = observationFreshness(detectedAt.toISOString(), ingestedAt);
      if (freshness.timestampInFuture) futureTimestampRecords++;
      const freshnessStatus = classifyObservationFreshness(freshness.observationAgeMinutes, config.maxAgeMinutes);
      if (freshnessStatus === "stale") staleRecords++;
      if (freshnessStatus === "within_policy") policyEligibleRecords++;
      oldestObservationAgeMinutes = oldestObservationAgeMinutes === null
        ? freshness.observationAgeMinutes
        : Math.max(oldestObservationAgeMinutes, freshness.observationAgeMinutes);
      const sourceRecordId = await fingerprint([
        config.source, satellite, date, time, lat.toFixed(5), lon.toFixed(5), row.version ?? "",
      ].join("|"));
      records.push({
        source_name: config.source, source_record_id: sourceRecordId,
        detected_at: detectedAt.toISOString(), latitude: lat, longitude: lon,
        confidence: row.confidence || null, satellite_name: satellite,
        verification_status: "unverified",
        metadata: {
          provider: "NASA FIRMS", sensor: row.instrument ?? null,
          acquisition_date: date, acquisition_time_utc: time,
          frp: finite(row.frp), brightness_ti4: finite(row.bright_ti4),
          brightness_ti5: finite(row.bright_ti5), scan: finite(row.scan),
          track: finite(row.track), daynight: row.daynight ?? null,
          product_version: row.version ?? null,
          ingested_at: ingestedAt,
          observation_age_minutes_at_ingestion: freshness.observationAgeMinutes,
          provider_timestamp_in_future: freshness.timestampInFuture,
          freshness_status_at_ingestion: freshnessStatus,
          freshness_policy_max_age_minutes: config.maxAgeMinutes,
          raw_attributes: row,
        },
      });
    }

    let submittedToUpsert = 0;
    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const batch = records.slice(i, i + BATCH_SIZE);
      const { error } = await admin.from("hotspot_data")
        .upsert(batch, { onConflict: "source_name,source_record_id", ignoreDuplicates: false });
      if (error) throw new Error("Database upsert failed: " + error.message);
      submittedToUpsert += batch.length;
    }
    const finalStatus = records.length === rawRows.length ? "success" : "partial";
    const { error: auditError } = await admin.from("kg_ingestion_runs").update({
      completed_at: new Date().toISOString(), records_received: rawRows.length,
      records_upserted: submittedToUpsert, run_status: finalStatus,
      metadata: { provider: "NASA FIRMS", source: config.source, valid_records: records.length,
        records_submitted_to_upsert: submittedToUpsert,
        rejected_records: rawRows.length - records.length,
        ingested_at: ingestedAt,
        future_timestamp_records: futureTimestampRecords,
        stale_records: staleRecords,
        within_policy_records: policyEligibleRecords,
        freshness_policy_max_age_minutes: config.maxAgeMinutes,
        oldest_observation_age_minutes: oldestObservationAgeMinutes },
    }).eq("id", run.id);
    if (auditError) throw new Error("Data saved, but audit finalization failed: " + auditError.message);

    return json(200, {
      run_id: run.id, source: config.source, records_received: rawRows.length,
      valid_records: records.length, records_submitted_to_upsert: submittedToUpsert, run_status: finalStatus,
      verification_status: "unverified",
      freshness: { ingested_at: ingestedAt, future_timestamp_records: futureTimestampRecords,
        stale_records: staleRecords, within_policy_records: policyEligibleRecords,
        policy_max_age_minutes: config.maxAgeMinutes,
        assessment: config.maxAgeMinutes === null ? "not_assessed" : "policy_assessed",
        oldest_observation_age_minutes: oldestObservationAgeMinutes },
      note: "Satellite detections are not confirmed fires; field verification is required.",
    }, origin);
  } catch (error) {
    // Provider URLs contain the NASA MAP_KEY. Never persist raw exception text:
    // fetch/database errors can include request URLs, headers, or sensitive context.
    const errorClass = error instanceof Error ? error.name : "UnknownError";
    await admin.from("kg_ingestion_runs").update({
      completed_at: new Date().toISOString(), run_status: "failed",
      error_message: "Ingestion failed. Detailed exception text is intentionally not persisted.",
      metadata: {
        provider: "NASA FIRMS",
        source: config.source,
        diagnostic_class: errorClass.slice(0, 80),
        diagnostics_redacted: true,
      },
    }).eq("id", run.id);
    return json(502, { run_id: run.id, error: "Ingestion failed. Check the administrator run log." }, origin);
  }
});
