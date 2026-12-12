import { assertEquals, assertThrows } from "jsr:@std/assert";
import { observationFreshness } from "./freshness.ts";

Deno.test("calculates observation age in minutes", () => {
  assertEquals(
    observationFreshness("2026-12-12T00:00:00.000Z", "2026-12-12T01:30:00.000Z"),
    { observationAgeMinutes: 90, timestampInFuture: false },
  );
});

Deno.test("flags provider timestamps later than ingestion time", () => {
  assertEquals(
    observationFreshness("2026-12-12T02:00:00.000Z", "2026-12-12T01:30:00.000Z"),
    { observationAgeMinutes: -30, timestampInFuture: true },
  );
});

Deno.test("rejects invalid timestamps instead of inventing an age", () => {
  assertThrows(
    () => observationFreshness("not-a-date", "2026-12-12T01:30:00.000Z"),
    RangeError,
  );
});

import { classifyObservationFreshness } from "./freshness.ts";

Deno.test("does not invent a freshness policy when no limit is configured", () => {
  assertEquals(classifyObservationFreshness(999, null), "not_assessed");
});

Deno.test("classifies an observation within the configured policy", () => {
  assertEquals(classifyObservationFreshness(60, 120), "within_policy");
});

Deno.test("classifies an observation older than the configured policy", () => {
  assertEquals(classifyObservationFreshness(121, 120), "stale");
});

Deno.test("future timestamp takes precedence over an age policy", () => {
  assertEquals(classifyObservationFreshness(-2, 120), "future_timestamp");
});

Deno.test("rejects invalid freshness policy thresholds", () => {
  assertThrows(() => classifyObservationFreshness(10, 0), RangeError);
});
