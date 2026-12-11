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
