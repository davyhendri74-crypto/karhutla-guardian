# Karhutla Guardian — Spesifikasi Modul Intelligence

## 1. Hotspot Intelligence
Setiap deteksi disimpan sebagai rekaman sumber, bukan langsung sebagai kejadian kebakaran.

Field minimum:
- source_name dan source_record_id
- detected_at (timestamp sumber, disimpan UTC)
- latitude dan longitude (WGS84)
- satellite_name / sensor
- confidence asli dari penyedia data
- metadata asli, waktu impor, status verifikasi

Aturan:
- Pertahankan confidence sesuai skala sumber; jangan menyamakan confidence antar-provider.
- Deduplikasi memakai ID sumber; fingerprint hanya bila ID stabil tidak tersedia.
- Status awal selalu `unverified`.
- Satu kejadian dapat memiliki beberapa deteksi satelit. Pengelompokan kejadian harus menjadi proses analitik tersendiri dan menyimpan jejak asal record.

## 2. Multi-Sensor Candidate Events

The multi-sensor layer separates provider observations from analytical event candidates.

- `hotspot_data` remains the source-observation ledger; its source IDs, timestamps, coordinates, sensor labels and raw metadata are retained.
- `kg_fire_events` stores a candidate grouping, its time window, representative coordinates when supplied by the clustering process, spatial/temporal parameters, algorithm name/version and review outcome.
- `kg_fire_event_detections` links individual hotspot observations to candidate events. Unlinking preserves the historical membership row; a partial unique index prevents one detection from belonging to multiple active candidates at once.
- Candidate status starts as `candidate`. Only a reviewed workflow may move it to `verified_fire`, `not_fire`, or `inconclusive`; the database constraint requires reviewer identity and review time for those outcomes.
- A clustering algorithm must document sensor-specific confidence semantics, coordinate uncertainty, acquisition time, spatial/temporal windows, and the version of its rules. Do not compare provider confidence values as if they were one common probability.
- Candidate grouping is not fire confirmation and must not directly trigger public emergency alerts.

The database schema provides storage and integrity constraints only. It does not yet implement a production clustering worker or calculate cluster membership automatically.


## 2A. Conservative spatiotemporal clustering engine

A pure TypeScript analytical primitive is available at `supabase/functions/cluster-events/cluster.ts`.
It uses deterministic ordering, Haversine distance, explicit spatial/temporal windows, and a complete-link membership constraint: a new detection must fit the configured distance and total time span against every member. This reduces unbounded chain-link clusters. Output includes detection IDs, time bounds, spherical center, distinct source/sensor labels, and maximum pairwise distance.

The engine deliberately does not compare confidence values across providers, infer fire probability, write to the database, or issue alerts. It emits groups with at least two observations; singleton detections remain in the source ledger. When a source supplies horizontal location uncertainty, the engine uses a conservative envelope: center-to-center distance plus both uncertainty radii must fit inside the spatial window. Missing uncertainty remains explicitly unknown in source metadata and defaults to zero only for calculation; it is not inferred. This is not a probabilistic error model. Window values must still be calibrated against sensor/product characteristics before operational use.

Regression tests cover cross-sensor grouping, spatial and temporal exclusion, chain-link prevention, determinism, invalid input and distance calculation. This module is not yet a deployed Supabase worker and does not populate `kg_fire_events` automatically.

### 2B. Evidence completeness assessment

A deterministic helper is available at `supabase/functions/cluster-events/evidence.ts`. It summarizes freshness coverage, stale/future/not-assessed observations, source and sensor diversity, and coverage of reported horizontal location uncertainty. It emits explicit evidence flags and a documentation-completeness label (`incomplete`, `partially_assessed`, `well_documented`). The label is not a fire likelihood, confidence score, severity rating, or confirmation. Provider confidence values are not combined. Freshness refers only to the ingestion-time policy result. Tests cover complete evidence, explicit quality flags, exact cluster membership, and rejection of mismatched source, sensor, and time metadata.

### 2C. Idempotent candidate-event persistence planning

A pure planner is available at `supabase/functions/cluster-events/event_plan.ts`. It validates that cluster members map one-to-one to UUID hotspot records and that source, sensor, and time metadata match the observations. It prepares a candidate-only event payload and membership rows, with a deterministic SHA-256 event key derived from the algorithm version and sorted detection IDs. Reprocessing the same membership with the same algorithm version yields the same key; a version change yields a different key. The planner performs no database writes, does not merge or close existing events, and cannot confirm fires or issue alerts. A trusted server-side transaction and database uniqueness/conflict policy are still required before production use. Tests cover deterministic keys, versioning, membership validation, and metadata consistency.

## 3. Fire Risk Analytics
Tujuan modul adalah estimasi risiko relatif pada unit wilayah dan periode tertentu. Modul menggabungkan empat kelompok fitur:

| Kelompok | Kandidat fitur | Sumber/ketentuan |
|---|---|---|
| Cuaca | curah hujan, suhu, kelembapan, angin, indeks kekeringan | BMKG atau penyedia resmi; simpan waktu dan stasiun/grid sumber |
| Tutupan lahan | kelas tutupan, proporsi vegetasi mudah terbakar, jarak ke area terbangun/pertanian | raster/produk tutupan lahan dengan versi dan resolusi tercatat |
| Kemiringan | slope derajat, elevasi, aspek | DEM tervalidasi; simpan resolusi dan versi |
| Riwayat hotspot | jumlah deteksi unik, hari sejak deteksi terakhir, frekuensi dalam jendela waktu | hanya deteksi yang lolos validasi kualitas; pisahkan unverified dari field-confirmed |

Rancangan pemrosesan:
1. Tentukan unit analisis (grid atau poligon) dan periode analisis yang konsisten.
2. Lakukan spatial join untuk fitur tutupan lahan dan lereng; gunakan agregasi area, bukan titik tunggal jika unitnya poligon.
3. Agregasikan cuaca menurut jendela waktu dan lokasi sumber.
4. Hitung riwayat hotspot pada beberapa jendela waktu; dokumentasikan aturan pengelompokan deteksi berdekatan.
5. Tangani missing data secara eksplisit. Jangan mengisi data hilang dengan nol tanpa alasan.
6. Jalankan model yang tervalidasi dan simpan nama/versi model, input, sumber, waktu, serta output.
7. Tampilkan skor sebagai estimasi model dengan ketidakpastian dan tanggal data, bukan sebagai kepastian kejadian.

Belum ada bobot, ambang kategori, atau skor operasional yang ditetapkan. Nilai risiko tidak boleh dibuat sebelum data tersedia dan model diuji terhadap kejadian historis yang diverifikasi. Validasi yang disarankan: temporal holdout, calibration, precision/recall untuk ambang peringatan, serta evaluasi false alarm.

## 4. Field Verification
Alur status:
`unverified` → pemeriksaan petugas → `verified` / `false_positive` / tetap `inconclusive`.

Form verifikasi minimal:
- identitas petugas terautentikasi dan waktu pemeriksaan
- referensi hotspot atau laporan lapangan
- hasil: confirmed_fire, not_fire, inconclusive
- catatan pemeriksaan, koordinat pemeriksaan dan akurasi GPS
- bukti foto/dokumen yang disimpan secara privat dengan kontrol akses

Kontrol:
- hanya akun yang ditetapkan sebagai field_officer, supervisor, atau admin dapat mengirim verifikasi.
- identitas petugas tidak boleh dikirim bebas oleh klien; backend mengikat officer_id ke auth.uid().
- rekaman verifikasi bersifat audit; tidak boleh dihapus/ditimpa oleh petugas.
- perubahan status pada data induk dilakukan backend tepercaya berdasarkan rekaman verifikasi yang sah.
- status verified berarti dikonfirmasi oleh petugas sesuai SOP, bukan sekadar memiliki confidence satelit tinggi.
- peringatan publik memerlukan persetujuan supervisor/otoritas.

## 5. Implementasi repository
- Migration: `backend/migrations/002_hotspot_risk_verification.sql`\n- Multi-sensor event candidate migration: `supabase/migrations/20261209000600_multisensor_event_clustering.sql`
- Base schema: `backend/supabase_schema.sql`
- Data pipeline: `backend/DATA_PIPELINE.md`
- Portal saat ini masih prototipe statis dan belum terhubung ke database, API, atau autentikasi.
- Migration harus dijalankan hanya pada proyek Supabase khusus Karhutla Guardian. Jangan gunakan proyek aplikasi lain.
- Sebelum produksi: review SQL/RLS, siapkan role assignment aman, storage privat untuk bukti, backend update-status transaction, serta uji akses negatif/positif.

## 6. Kriteria penerimaan
1. Setiap hotspot dapat ditelusuri kembali ke sumber dan record asli.
2. Deteksi tanpa verifikasi tidak dihitung sebagai kejadian terkonfirmasi.
3. Setiap risk run menyimpan versi model dan provenance seluruh input.
4. Data cuaca/tutupan lahan/DEM yang hilang ditandai dan terlihat di hasil.
5. Perubahan status menyimpan petugas, waktu, hasil, dan bukti.
6. Dashboard tidak menampilkan skor risiko aktual sampai model dan input telah divalidasi.
