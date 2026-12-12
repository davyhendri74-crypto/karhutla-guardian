// Compute observation age without assuming that an old or future-dated detection is valid.
// The caller must preserve the raw provider timestamp and interpret these fields with
// the source product's documented cadence and any known provider clock limitations.
export function observationFreshness(detectedAt: string, ingestedAt: string): {
  observationAgeMinutes: number;
  timestampInFuture: boolean;
} {
  const detectedMs = Date.parse(detectedAt);
  const ingestedMs = Date.parse(ingestedAt);
  if (!Number.isFinite(detectedMs) || !Number.isFinite(ingestedMs)) {
    throw new RangeError("Observation and ingestion timestamps must be valid dates.");
  }
  const age = Math.round((ingestedMs - detectedMs) / 60_000);
  return {
    observationAgeMinutes: age,
    timestampInFuture: age < 0,
  };
}

export type FreshnessStatus = "not_assessed" | "future_timestamp" | "stale" | "within_policy";

// A freshness limit is a product-specific operational policy, never a guessed default.
export function classifyObservationFreshness(
  observationAgeMinutes: number,
  maxAgeMinutes: number | null,
): FreshnessStatus {
  if (!Number.isFinite(observationAgeMinutes)) {
    throw new RangeError("Observation age must be finite.");
  }
  if (maxAgeMinutes !== null &&
      (!Number.isInteger(maxAgeMinutes) || maxAgeMinutes < 1)) {
    throw new RangeError("Freshness policy must be a positive whole number of minutes.");
  }
  if (observationAgeMinutes < 0) return "future_timestamp";
  if (maxAgeMinutes === null) return "not_assessed";
  return observationAgeMinutes > maxAgeMinutes ? "stale" : "within_policy";
}
