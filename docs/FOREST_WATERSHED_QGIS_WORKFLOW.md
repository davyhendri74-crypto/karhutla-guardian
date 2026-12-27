# Forest & Watershed Intelligence — QGIS processing workflow

**Project CRS:** EPSG:32747 — WGS 84 / UTM zone 47S  
**Study context:** Balai Gadang, Sungai Bangek, Kota Padang  
**Status:** Processing specification; terrain and hydrology outputs are not yet computed because a verified DEM and analysis boundary file have not been located in the available project files.

## 1. Input data register

| Input | Expected format | Current evidence / action |
|---|---|---|
| ESA WorldCover 2021 | GeoTIFF | Prior project records identify `WorldCover_Balai_Gadang_UTM47S.tif`; confirm the actual file is present in the QGIS working directory before processing |
| Elevation model | GeoTIFF | Not located. Acquire a DEM covering the complete intended catchment, preferably Copernicus DEM GLO-30 or NASA SRTM 1 arc-second; retain source, version, acquisition date, vertical datum, and resolution metadata |
| KTH Balai Gadang boundary | GeoPackage / SHP | Prior project records refer to a GeoPackage containing `kth_bg`; locate and verify source geometry, CRS, and approval status |
| HKm Saiba boundary | GeoPackage / SHP | Prior project records refer to `hkm_saiba`; treat as a proposal boundary unless formally confirmed |
| Stream / river reference | GeoPackage / SHP | Obtain official hydrography where available and verify with field GPS; DEM-derived channels are model outputs, not automatically official river names |
| Rainfall | Station / gridded time series | Needed for runoff modelling; record temporal resolution, period, and source |

Do not substitute a web basemap or hillshade tile for an elevation raster. A visual terrain layer is not a DEM suitable for quantitative slope or flow calculations.

## 2. Prepare and validate the DEM

1. Load the DEM and boundary layers in QGIS.
2. Inspect raster metadata: CRS, pixel size, NoData, vertical units, elevation datum, and coverage.
3. Reproject the DEM to EPSG:32747 using GDAL Warp. Use a suitable continuous-data resampling method (bilinear or cubic); do not use nearest-neighbour for continuous elevation unless preserving original cells is specifically required.
4. Reproject the analysis boundary to EPSG:32747. Preserve the original source layer unchanged.
5. Clip the projected DEM to a boundary that includes the full hydrological catchment and an adequate upstream buffer. Do not clip only to the KTH administrative polygon if the contributing watershed extends beyond it.
6. Set NoData explicitly and check for voids, edge artefacts, and disconnected tiles. Mosaic adjacent DEM tiles before clipping if necessary.

Suggested working names:
- `dem_bg_utm47s.tif`
- `dem_bg_catchment_clip.tif`
- `boundary_bg_analysis_utm47s.gpkg`

## 3. Terrain derivatives

Use QGIS Processing Toolbox:

| Output | QGIS algorithm | Key settings |
|---|---|---|
| Slope in degrees | GDAL / QGIS slope | Z factor 1 only if vertical units are metres; confirm horizontal units are metres |
| Aspect | GDAL / QGIS aspect | Preserve flat / NoData handling |
| Hillshade | GDAL hillshade | Document azimuth, altitude, z-factor; visualization only |
| Elevation classes | Raster calculator / reclassify | Use project-defined class breaks; report area per class |

Suggested outputs:
- `slope_deg_bg.tif`
- `aspect_bg.tif`
- `hillshade_bg.tif`
- `elevation_classes_bg.tif`

For slope percentage, calculate `tan(slope_degrees * pi / 180) * 100`. Do not label degrees as percent.

## 4. Hydrological conditioning and flow network

Use the GRASS GIS provider in QGIS Processing Toolbox. Confirm the provider is installed and enabled.

1. Inspect DEM sinks and artefacts. Decide whether to fill or breach depressions based on terrain and known water bodies; do not blindly erase real closed depressions.
2. Run GRASS `r.watershed` on the conditioned DEM to derive flow accumulation, drainage direction, and basin-related outputs. Record the accumulation threshold and all flags.
3. Use GRASS `r.stream.extract` with the accumulation output and a documented threshold to derive candidate channel cells and stream segments.
4. Convert candidate channels to vector only for mapping and field planning. Validate channel heads, confluences, and channel continuity against imagery, authoritative hydrography, and field observations.
5. Delineate catchments / sub-catchments for candidate River Watch stations. Confirm that each station's upstream contributing area is hydrologically connected to the DEM-derived network.

Suggested outputs:
- `dem_conditioned_bg.tif`
- `flow_accumulation_bg.tif`
- `flow_direction_bg.tif`
- `stream_cells_bg.tif`
- `stream_network_candidate_bg.gpkg`
- `subcatchments_candidate_bg.gpkg`

Flow-accumulation thresholds are resolution- and terrain-dependent. Do not choose a threshold solely to make the map look plausible. Test several thresholds, document channel density and drainage-area implications, and compare against known channels.

## 5. Vegetation change

WorldCover 2021 is a single-year land-cover baseline, not a vegetation-change time series.

For change analysis:
1. Obtain Sentinel-2 Level-2A imagery for comparable seasonal windows in at least two periods.
2. Apply cloud / cloud-shadow masking and use a consistent spatial footprint.
3. Calculate NDVI and, where relevant, NBR for each period.
4. Compare only valid pixels and comparable seasons; report cloud-free coverage and pixel counts.
5. Interpret index differences as spectral change candidates, not confirmed deforestation or degradation. Confirm with imagery review and field evidence.

## 6. Runoff screening — not a flood forecast

A first screening layer may combine:
- rainfall intensity / accumulation for a defined event;
- slope and flow accumulation;
- soil / hydrologic soil group or infiltration information;
- land-cover / imperviousness;
- drainage and channel condition.

A simple weighted overlay is a relative susceptibility index only. A quantitative runoff or peak-flow model requires event rainfall, catchment parameters, calibration, and validation. Keep runoff susceptibility separate from observed River Watch water levels and from flood hazard / inundation maps.

## 7. River Watch spatial linkage

Candidate station records:
- RW-SB-001: supplied point `-0.813661, 100.366929`; verify field position and river reach.
- RW-SB-002: Batang Kandis–Batang Sako confluence; exact GPS still required.
- RW-SB-003: `-0.796944, 100.374444` is approximate and must not be treated as surveyed.

For each station, derive the upstream catchment only after its location has been verified and snapped / checked against the candidate stream network. Do not infer upstream/downstream order from station IDs.

## 8. Quality assurance checklist

- [ ] DEM covers the full contributing watershed, not just the land-tenure polygon.
- [ ] Horizontal CRS is EPSG:32747 and vertical units / datum are recorded.
- [ ] DEM seams, voids, NoData edges, and artefacts are checked.
- [ ] Slope z-factor and units are correct.
- [ ] Hydrological conditioning choices are documented.
- [ ] Flow accumulation threshold sensitivity is assessed.
- [ ] Candidate streams checked against reference hydrography and field evidence.
- [ ] Vegetation comparisons use comparable seasons and cloud masks.
- [ ] Runoff outputs labelled as screening / susceptibility unless calibrated.
- [ ] Every output records input filename, source, date, CRS, algorithm, parameters, and processing date.

## 9. Release rule

Until the actual DEM and verified boundary layers are available and the processing outputs pass the checklist, the portal must show terrain, drainage, vegetation-change, and runoff layers as **pending data / not computed**. Do not publish illustrative values as measured results.
