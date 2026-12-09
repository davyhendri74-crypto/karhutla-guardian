# Fire-risk model evaluation protocol

This document defines the evidence required before a Karhutla Guardian model can issue operational risk levels. It does not specify or fabricate a model, thresholds, training sample, or accuracy.

## Target definition
Document the event definition, source of truth, spatial unit, observation time, forecast horizon, and minimum event evidence. Distinguish satellite detections, verified field fires, burned-area products and administrative incident records; they are not interchangeable labels.

## Dataset design
- Preserve source identifiers, acquisition times, ingestion times, coordinates, provider product/version, and verification history.
- Deduplicate repeated detections without erasing repeat observations from distinct overpasses.
- Label uncertain and unverified events separately; do not silently treat them as negatives.
- Document missingness and source coverage by date, geography and sensor.
- Freeze a versioned dataset manifest and hash before model fitting.

## Validation design
- Use chronological train/validation/test partitions.
- Add spatial blocking or grouped validation to reduce spatial leakage.
- Keep all records for one event/group in one partition.
- Tune hyperparameters only on training/validation data.
- Preserve a final untouched test period.
- Compare to simple, reproducible baselines.

## Required reporting
- Confusion matrix at each proposed operating threshold.
- Precision, recall, specificity, F1 and precision-recall AUC.
- False alarms per area-time unit and missed verified incidents.
- Calibration curve, Brier score and expected calibration error where probabilities are produced.
- Lead-time distribution and detection-to-verification delay.
- Confidence intervals or bootstrap uncertainty.
- Performance slices by season, land-cover, terrain and subregion, with sample counts.
- Operational cost analysis for false positives and false negatives.

## Release gate
A model may be marked operational only after reproducible evaluation, data-quality sign-off, independent review, documented threshold selection, monitoring design, rollback plan and human approval. Until then, display development / not validated, not a numeric public risk rating.
