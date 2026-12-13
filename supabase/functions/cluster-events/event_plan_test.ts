import { assertEquals, assertRejects } from "jsr:@std/assert";
import { clusterDetections, type Detection } from "./cluster.ts";
import { prepareCandidateEventPlan } from "./event_plan.ts";

const raw: Detection[] = [
  { id: "00000000-0000-4000-8000-000000000001", detectedAt: "2026-12-10T00:00:00Z", latitude: -0.5, longitude: 100.2, source: "FIRMS_A", sensor: "VIIRS", locationUncertaintyM: 80 },
  { id: "00000000-0000-4000-8000-000000000002", detectedAt: "2026-12-10T00:08:00Z", latitude: -0.5005, longitude: 100.2005, source: "FIRMS_B", sensor: "MODIS", locationUncertaintyM: 90 },
];
const options = { spatialWindowM: 1000, temporalWindowMinutes: 30, algorithmVersion: "cl-v1" };
const cluster = clusterDetections(raw, options)[0];

Deno.test("prepares a candidate-only idempotent persistence plan", async () => {
  const plan = await prepareCandidateEventPlan(cluster, raw, options);
  assertEquals(plan.event.event_status, "candidate");
  assertEquals(plan.idempotencyKey, plan.event.event_code);
  assertEquals(plan.memberships.length, 2);
  assertEquals(plan.memberships.map((m) => m.hotspot_id).sort(), cluster.detectionIds);
  assertEquals(plan.event.candidate_metadata.requires_human_review, true);
  assertEquals(plan.event.candidate_metadata.persistence_plan_only, true);
});

Deno.test("event key is deterministic regardless of input order", async () => {
  const first = await prepareCandidateEventPlan(cluster, raw, options);
  const second = await prepareCandidateEventPlan(cluster, [...raw].reverse(), options);
  assertEquals(first.idempotencyKey, second.idempotencyKey);
});

Deno.test("algorithm version changes idempotency identity", async () => {
  const first = await prepareCandidateEventPlan(cluster, raw, options);
  const second = await prepareCandidateEventPlan(cluster, raw, { ...options, algorithmVersion: "cl-v2" });
  assertEquals(first.idempotencyKey === second.idempotencyKey, false);
});

Deno.test("rejects non-UUID detection IDs and inconsistent membership", async () => {
  await assertRejects(() => prepareCandidateEventPlan(cluster, [
    { ...raw[0], id: "not-a-uuid" }, raw[1],
  ], options));
  await assertRejects(() => prepareCandidateEventPlan(cluster, [raw[0]], options));
});

Deno.test("rejects mismatched source metadata", async () => {
  await assertRejects(() => prepareCandidateEventPlan(
    { ...cluster, sources: ["OTHER"] }, raw, options,
  ));
});

Deno.test("rejects cluster geometry beyond the configured spatial window", async () => {
  await assertRejects(() => prepareCandidateEventPlan(
    { ...cluster, maxUncertaintyAdjustedDistanceM: options.spatialWindowM + 1 },
    raw, options,
  ));
});

Deno.test("rejects cluster temporal span beyond the configured window", async () => {
  await assertRejects(() => prepareCandidateEventPlan(
    { ...cluster, lastDetectedAt: "2026-12-10T01:00:00.000Z" },
    raw, options,
  ));
});

Deno.test("rejects invalid cluster center coordinates", async () => {
  await assertRejects(() => prepareCandidateEventPlan(
    { ...cluster, centerLatitude: 91 },
    raw, options,
  ));
});
