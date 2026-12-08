# Data Pipeline — Karhutla Guardian

## Tujuan dan batasan
Dokumen ini menetapkan alur impor dan verifikasi data sebelum integrasi otomatis diaktifkan. Portal saat ini masih berupa prototipe; belum ada koneksi live ke SiPongi+, NASA FIRMS, BMKG, sensor, atau Supabase. Jangan menampilkan data contoh sebagai observasi aktual.

## Sumber data
1. **SiPongi+ / Kementerian Kehutanan** — sumber utama nasional untuk pemantauan hotspot dan informasi penanganan karhutla: https://sipongi.gakkum.kehutanan.go.id/
2. **NASA FIRMS** — data deteksi aktif MODIS/VIIRS/Landsat. API area memerlukan MAP_KEY gratis yang diminta melalui akun/email NASA FIRMS: https://firms.modaps.eosdis.nasa.gov/api/map_key
3. **BMKG** — informasi cuaca/peringatan resmi: https://www.bmkg.go.id/

Akses API, ketentuan penggunaan, format, dan batas permintaan harus diperiksa kembali sebelum pipeline produksi dibuat. Jangan melakukan scraping endpoint privat atau tidak terdokumentasi.

## Skema normalisasi hotspot
Pemetaan ke tabel `public.hotspot_data`:
- `source_name`: nama sumber, misalnya `NASA_FIRMS_VIIRS_NOAA20_NRT` atau `SIPONGI_PLUS`.
- `source_record_id`: ID dari sumber bila tersedia. Jika sumber tidak menyediakan ID stabil, buat fingerprint deterministik dari sumber + sensor + waktu akuisisi + koordinat yang dibulatkan sesuai presisi sumber.
- `detected_at`: gabungan tanggal dan waktu akuisisi dengan zona waktu yang dinormalisasi secara eksplisit.
- `latitude`, `longitude`: koordinat WGS84.
- `confidence`: simpan label/nilai asli dari sumber; jangan menyamakan skala antar-sumber tanpa dokumentasi.
- `satellite_name`: satelit/sensor sebagaimana diterbitkan sumber.
- `metadata`: simpan atribut asli penting, versi produk, FRP, day/night, ukuran piksel, serta payload sumber bila diizinkan.
- `imported_at`: waktu sistem mengimpor data.
- `verification_status`: mulai dari `unverified`; hanya petugas berwenang yang dapat mengubah status.

## Tahapan pipeline
1. **Fetch** — ambil data per wilayah Sumatera Barat/area studi dan rentang waktu yang didukung, menggunakan kredensial di sisi server.
2. **Validate** — periksa skema, koordinat (-90..90; -180..180), timestamp, sensor, confidence, dan versi produk.
3. **Normalize** — pertahankan atribut asli; normalisasi waktu ke UTC untuk penyimpanan dan tampilkan waktu lokal Asia/Jakarta pada UI.
4. **Deduplicate** — gunakan unique key sumber + record ID; jika tidak tersedia, gunakan fingerprint yang terdokumentasi. Jangan menggabungkan dua deteksi hanya karena berdekatan tanpa aturan yang diuji.
5. **Persist** — tulis ke Supabase melalui backend/Edge Function dengan secret disimpan sebagai server secret. Jangan pernah menaruh MAP_KEY atau Supabase service_role key di HTML, JavaScript publik, atau APK.
6. **Audit** — catat sumber, waktu pengambilan, jumlah record diterima/ditolak, error, versi dataset, dan waktu pembaruan terakhir.
7. **Verify** — semua deteksi satelit berstatus belum terverifikasi sampai pemeriksaan lapangan/otoritas dilakukan.
8. **Publish** — peringatan publik hanya setelah disetujui petugas berwenang; simpan identitas approver dan waktu persetujuan.

## Prinsip interpretasi
Hotspot adalah indikasi anomali termal satelit, bukan bukti otomatis terjadinya kebakaran. Satu kejadian dapat menghasilkan beberapa deteksi. Confidence merupakan tingkat keyakinan algoritma/sumber, bukan probabilitas kebakaran yang sudah terverifikasi. Lakukan pemeriksaan lapangan dan bandingkan konteks cuaca, tutupan lahan, serta laporan petugas sebelum menetapkan kejadian.

## Status implementasi
- Portal: prototipe statis; tautan sumber resmi tersedia.
- Database: SQL awal tersedia di `backend/supabase_schema.sql`, RLS aktif dan belum ada policy klien.
- Otomasi impor: belum aktif.
- Kredensial NASA FIRMS: belum disediakan/diatur.
- Proyek Supabase khusus: belum dibuat; jangan gunakan proyek Supabase aplikasi lain.
- Data lapangan/sensor: belum terhubung.

## Rencana tahap berikutnya
1. Siapkan proyek Supabase khusus Karhutla Guardian dan review RLS/policy bersama admin.
2. Daftarkan MAP_KEY NASA FIRMS dan simpan sebagai secret backend.
3. Uji impor terbatas pada area studi Sumatera Barat; simpan log dan sampel respons.
4. Bandingkan hasil dengan SiPongi+ dan lakukan pemeriksaan manual sebelum menampilkan sebagai data operasional.
5. Baru setelah uji kualitas lolos, jadwalkan impor berkala dan tambahkan indikator freshness di portal.
