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
