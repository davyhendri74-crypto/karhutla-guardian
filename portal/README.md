# Karhutla Guardian — Portal Mobile Tahap 10.1

Portal statis responsif untuk HP dan desktop.

## Fitur
- Dashboard ringkasan dan modul pemantauan.
- Peta dasar OpenStreetMap dengan titik orientasi umum Padang (bukan lokasi pilot/kejadian terverifikasi).
- Form laporan lapangan, GPS opsional, riwayat lokal, dan ekspor JSON.
- Manifest dan service worker untuk shell PWA.

## Batasan
- Belum terhubung ke Supabase, hotspot satelit, cuaca, sensor, CCTV, atau notifikasi.
- Laporan hanya tersimpan pada localStorage browser perangkat tersebut; belum tersinkron ke server.
- Peta memerlukan internet untuk Leaflet dan tile OpenStreetMap.
- Tidak ada skor risiko atau peringatan kebakaran aktual. Data demo tidak boleh digunakan untuk keputusan tanggap darurat.

Portal ditempatkan di /portal agar halaman utama repositori tetap utuh. Jika GitHub Pages aktif dari root branch, portal dapat dibuka di /portal/.

Skema backend awal ada di /backend/supabase_schema.sql. Jalankan hanya pada proyek Supabase khusus Karhutla Guardian setelah review. RLS aktif tanpa policy klien. Jangan masukkan service_role/secret key ke frontend atau APK.
