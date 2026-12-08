# Karhutla Guardian

Early Warning & Environmental Monitoring — pilot concept for Balai Gadang–Sungai Bangek, Kota Padang.

## Portal mobile
Portal dashboard berada di folder [portal/](./portal/). Jika GitHub Pages diaktifkan dari branch `main` dengan source `/(root)`, buka:
`https://davyhendri74-crypto.github.io/karhutla-guardian/portal/`

## Isi repositori
- `index.html` — halaman utama/portal awal yang dipertahankan.
- `portal/` — dashboard mobile, peta dasar, laporan lapangan lokal, PWA shell.
- `backend/supabase_schema.sql` — skema database awal.

## Batasan data dan keselamatan
Portal saat ini adalah prototipe. Hotspot satelit, cuaca, sensor, CCTV, skor risiko, notifikasi, dan backend Supabase belum terhubung. Laporan pada portal demo tersimpan lokal di browser dan tidak otomatis tersinkron. Basemap dan marker orientasi bukan batas pilot atau lokasi kejadian yang terverifikasi. Jangan gunakan data simulasi sebagai peringatan kebakaran atau dasar respons darurat.

## Publikasi GitHub Pages
Periksa **Settings → Pages**. Pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu simpan. Folder `portal/` akan tersedia sebagai subpath tanpa mengganti `index.html` lama.

## Backend
Jalankan skema hanya pada proyek Supabase khusus Karhutla Guardian setelah peninjauan. RLS aktif tanpa policy klien; autentikasi dan kebijakan akses harus disusun sebelum integrasi. Jangan pernah menaruh `service_role` atau secret key di frontend maupun APK.
