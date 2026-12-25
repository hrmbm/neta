# Plan & Progress — SKU & Price List Archive

## Plan Besar
1. **Fase 1 — Data Update Harga** *(Selesai)*
   - Ekstraksi seluruh file di folder `Update Harga/` tanpa kehilangan data (`137/137` file).
   - Pemetaan seluruh kolom jenis harga ke kanan (`Harga apapun yang tercantum`).
   - Pengambilan harga terupdate dari barang yang sesuai (`Update per`).
   - Pengumpulan & normalisasi seluruh anomali dengan keputusan terbaik.
2. **Fase 2 — Normalisasi Tahap 1** *(Selesai)*
   - Mengganti tab placeholder `Data Master` menjadi `Normalisasi Tahap 1`.
   - Mengelompokkan kolom harga menjadi `R1`, `R2`, `Ecer`, dan `Online` dari data raw (serta tampilan terupdate per produk).
   - Mengembalikan pagination **250 baris per halaman** di semua tab dan sub-tab.
3. **Fase 3 — Normalisasi Tahap 2** *(Selesai)*
   - Mengganti tab placeholder `Data Fixed` menjadi `Normalisasi Tahap 2`.
   - Mengomparasikan data `Normalisasi Tahap 1` dengan `Master Barang Accurate/Barang & Jasa.html` (**3.474** barang master unik).
   - Mengisi `SKU Baru`, `Nama Produk`, dan `Satuan` dari Master Data yang paling sesuai, sambil tetap mempertahankan baris yang belum ada di Master dengan `SKU Baru` kosong (`""`).
4. **Fase 4 — Audit & Redesign UI** *(Selesai)*
   - Membangun menu `Audit` yang identik dengan `Normalisasi Tahap 2` (`250` baris/halaman, sub-tab `Terupdate per Produk` & `Dari Data Raw`, filter, dan Export CSV).
   - Menambahkan panel referensi interaktif saat baris diklik (`#audit-drawer`) yang menampilkan seluruh baris mentah `raw.json` terkait lengkap dengan semua kolom aslinya (`Nomor`, `SKU Lama`, `SKU Baru`, `Nama Produk (Raw)`, `Satuan`, `Update per`, `Bagian / Blok`, `Sumber`, dan seluruh kolom harga standar).
   - Membangun ulang tampilan `index.html` secara menyeluruh agar profesional, estetik, elegan, bersih, dan konsisten di seluruh tab.
5. **Fase 5 — Filter & Sort Excel, Export XLSX & Mandiri GitHub Pages** *(Selesai)*
   - Menambahkan sort dan filter ala Excel (lengkap dengan kotak pencarian di dalam menu filter kolom, pilihan nilai unik + `(Kosong)`, dan tombol reset kolom) di setiap header seluruh tabel termasuk tabel referensi Audit.
   - Menambahkan **Export XLSX** murni tanpa pustaka eksternal (lengkap dengan header beku, AutoFilter Excel, lebar kolom otomatis, serta format angka & Rupiah) dan **Export CSV** di semua tabel.
   - Menghilangkan seluruh ketergantungan eksternal (CDN font, CDN library, dan tautan/API eksternal) agar 100% mandiri di GitHub Pages.
6. **Fase 6 — Dashboard Modern, Home & Menu Navigasi** *(Selesai)*
   - Membangun tata letak dashboard modern dengan navigasi sidebar (`Home`, `Data Update Harga`, `Normalisasi Tahap 1`, `Normalisasi Tahap 2`, `Audit`) yang responsif hingga layar mobile + header breadcrumb kontekstual.
   - Membangun halaman utama **Home** dengan ringkasan KPI nyata, alur tahapan data interaktif, rincian status Master Accurate, sebaran folder sumber, cakupan tier harga Tahap 1, dan ringkasan anomali terbanyak yang langsung terhubung ke masing-masing menu/filter.
   - Mempertahankan penuh sort & filter ala Excel di semua header tabel, Export XLSX & CSV di semua tabel, panel referensi Audit, serta kemandirian penuh GitHub Pages.

---

## Checkpoint Kecil (Fase 1: Data Update Harga)

- [x] **CP-01**: Inventarisasi seluruh isi folder `Update Harga/1..4` (137 file harga + 1 `DAFTAR ISI PL PRODUK.html`, 5 gambar di `Update Harga/4/resources/`).
- [x] **CP-02**: Identifikasi struktur anomali layout file (multi-tabel horizontal/staggered, `rowspan` bertingkat, 2 file hanya gambar, 3 file teks bebas, 3 file tabel + gambar, multi-row header).
- [x] **CP-03**: Buat skrip ekstraktor tanpa kehilangan data (`scripts/extract-update-harga.mjs`) yang mendukung multi-blok vertikal & horizontal, propagasi `rowspan`, dan pembacaan header bertingkat.
- [x] **CP-04**: Ekstrak seluruh baris mentah ke `data/raw.json` (**8.474 baris** dari **137/137 file** — 0 file kosong, 0 file tanpa harga; plus perbaikan `rowspan=3` header leak `28 okt.html`).
- [x] **CP-05**: Petakan seluruh kolom harga ke kanan (**396 variasi header sumber** di `data/meta.json` `priceColumnMapping`).
- [x] **CP-06**: Hitung tabel `Harga Terupdate` (**2.624 item** di `data/latest.json`) dengan aturan: grup per `SKU Lama` (atau `Nama Produk + Satuan` jika SKU kosong) dan ambil tanggal `Update per` terbaru.
- [x] **CP-07**: Kumpulkan seluruh anomali data ke `data/anomalies.json` (**5.799 catatan** lengkap per tipe + file + baris + detail).
- [x] **CP-08**: Bangun `index.html` statis siap GitHub Pages dengan 4 tab utama, UI clean, filter, dan export CSV.
- [x] **CP-09**: Terapkan keputusan terbaik untuk setiap anomali:
  - **2 file gambar** (`Update Harga/2/13 Agust.html` = 5 item Gully Hidroponik; `Update Harga/3/25 nov.html` = 2 item CBA): ditranskrip masuk ke dataset & dicatat sebagai `IMAGE_TRANSCRIBED`.
  - **Tanggal `Update per`**: prioritas tanggal eksplisit di dalam sheet (mempertahankan tahun `2025` bila tertulis eksplisit), fallback ke tanggal nama file (default tahun `2026`); konflik tanggal sama (`96` kasus `SAME_DATE_PRICE_CONFLICT`) diselesaikan deterministik (`updatePer DESC -> filenameDate DESC -> folder DESC -> rowIndex DESC`) dengan tetap mencatat anomali & menggabungkan kolom harga kosong pada tanggal yang sama.
  - **`SKU Lama` & `SKU Baru`**: placeholder (`-`, `0`, `???`) dinormalisasi menjadi kosong `""`; multi-SKU (`;`, `/`) dipertahankan + dicatat di `MULTI_OR_SUSPECT_SKU`; `SKU Baru` dibiarkan kosong `""`.
  - **Format angka harga**: **984 nilai** berformat `"Rp"#,####(.00)` (`Rp.63,3000.00`, `Rp4,7500`) dan **24 nilai** ribuan terpotong nol belakang (`29.75`, `858.86`) diperbaiki presisi menjadi `Rp X.XXX` (+ tercatat di anomali); nilai `< 500`, teks catatan, dan serial tanggal Excel (`EXCEL_DATE_AS_PRICE`) tetap dipertahankan/dicatat dalam `anomalies.json`.
- [x] **CP-10**: Perbaiki seluruh edge case parser (`NO-NAMA-SKU` pada `28 okt.html`, `Nama Produk + Kandungan` & gap kolom `07 Agust .html`, `VOL (ml)` `15 APRIL.html`, header `TOPLES` & banner `TUTUP PP/PET/ALUMINIUM`, `DATA ONLINE / OFFLINE` `17 des.html`, freetext `9 des.html`, staggered table `17 nov.html` & `12 JAN 2026.html`).
- [x] **CP-11**: Normalisasi **396 header kolom harga sumber** menjadi **188 kolom harga standar** (memisahkan channel & tier unit/qty secara bersih tanpa kehilangan pemetaan asli di tab `Jenis Harga`).
- [x] **CP-12**: Siapkan viewer statis GitHub Pages (`index.html`) tanpa panduan teks yang tidak perlu dan UI clean.

---

## Checkpoint Kecil (Fase 2: Normalisasi Tahap 1)

- [x] **CP-13**: Perbaiki deteksi tinggi header multi-row (`maxHeaderRowspan` di `scripts/extract-update-harga.mjs`) agar header bertingkat `rowspan=3` (`Update Harga/4/28 okt.html`) tidak bocor sebagai baris data.
- [x] **CP-14**: Definisikan aturan pengelompokan harga Normalisasi Tahap 1:
  - Abaikan kolom `Harga Lama*`, `HPP`, dan `Harga Tanpa Header`.
  - **R1**: Harga reseller terendah (*bottom*), memfilter outlier sub-unit (misal harga per-kg di baris yang sejajar `50kg/Zak`).
  - **R2**: Harga reseller tertinggi (termasuk kolom `R2` eksplisit bila reseller hanya 1 tier).
  - **Ecer**: Harga ecer / offline / retail tertinggi pada skala unit yang selaras.
  - **Online**: Harga online shop tertinggi (memilih harga satuan reguler di atas harga grosir/paket `Min >=2 pcs` bila tersedia).
- [x] **CP-15**: Pastikan parsing angka Stage 1 mendukung harga kecil berdesimal koma tanpa pemisah ribuan (`Rp275,00`, `Rp300,00`, `Rp650,00`) serta kolom `Harga 1` / `Harga 2`.
- [x] **CP-16**: Generate `data/stage1_raw.json` (**8.474 baris**: `5.545 R1`, `4.342 R2`, `6.194 Ecer`, `7.062 Online`) dan `data/stage1_latest.json` (**2.624 item**: `1.704 R1`, `1.134 R2`, `1.837 Ecer`, `2.047 Online`) serta pembaruan `data/meta.json`.
- [x] **CP-17**: Ganti tab placeholder `Data Master` menjadi `Normalisasi Tahap 1` di `index.html` dengan kolom tepat: `Nomor`, `SKU Lama`, `SKU Baru` (kosong), `Nama Produk`, `Satuan`, `Update per`, `R1`, `R2`, `Ecer`, `Online`, dilengkapi sub-tab `Dari Data Raw` & `Terupdate per Produk`, filter, serta Export CSV.
- [x] **CP-18**: Kembalikan pagination **250 baris per halaman** di semua tabel (`Data Update Harga` maupun `Normalisasi Tahap 1`) dengan navigasi halaman `|<`, `Sebelumnya`, `Berikutnya`, `>|`.

---

## Checkpoint Kecil (Fase 3: Normalisasi Tahap 2)

- [x] **CP-19**: Parse `Master Barang Accurate/Barang & Jasa.html` ke parser Stage 2 (`parseMasterAccurate` — **3.474** barang master unik, `0` kode kosong, `0` duplikat).
- [x] **CP-20**: Bangun fitur ekstraksi ciri unik (`s2ExtractFeatures`) dan penjaga konflik ketat: berat (`kg`/`gr`), volume (`liter`/`ml`), dimensi (`WxL`, `cm`/`mm`/`inch`, `meter`), kode varian (`Pxxx`, `PFxxx`, `Tipe`, tebal mikron, formula `SL/EC/SC/WP`), warna, merek (`meroke`, `kebomas`, `petrokimia`, dll.), mode satuan (`roll`/`mtr`/`dus`/`zak`/`bundle_N`/`single`), dan pembedaan alat/aksesori (`Pemotong`, `Drilling Skrew`, `Baterai`, `Pump`, jasa `SVC`).
- [x] **CP-21**: Implementasikan pencocokan bertingkat deterministik (`exact-sku` -> `sku-dash-norm` -> `sku-base-variant` -> `unique-name`, sambil menghindari SKU `REVISI HAPUS`).
- [x] **CP-22**: Generate `data/stage2_latest.json` (**1.484 / 2.624** match Master: `1.055 exact-sku`, `8 sku-dash-norm`, `47 sku-base-variant`, `374 unique-name`; **1.140** tetap dipertahankan dengan `SKU Baru = ""`) dan `data/stage2_raw.json` (**5.962 / 8.474** match Master; **2.512** tetap dipertahankan dengan `SKU Baru = ""`).
- [x] **CP-23**: Ganti tab placeholder `Data Fixed` menjadi `Normalisasi Tahap 2` di `index.html` dengan kolom tepat: `Nomor`, `SKU Lama`, `SKU Baru`, `Nama Produk`, `Satuan`, `Update per`, `R1`, `R2`, `Ecer`, `Online`, sub-tab `Terupdate per Produk` & `Dari Data Raw`, filter status Master/harga, dan Export CSV.
- [x] **CP-24**: Pastikan pagination **250 baris per halaman** berjalan konsisten di seluruh tab (`Data Update Harga`, `Normalisasi Tahap 1`, dan `Normalisasi Tahap 2`).

---

## Checkpoint Kecil (Fase 4: Audit & Redesign UI)

- [x] **CP-25**: Bangun tab `Audit` di `index.html` dengan struktur tabel, sub-tab (`Terupdate per Produk` & `Dari Data Raw`), filter status Master/harga, pagination **250 baris per halaman**, dan Export CSV yang identik dengan `Normalisasi Tahap 2`.
- [x] **CP-26**: Bangun indeks referensi $O(1)$ dari `data/raw.json` (`rawBySku`, `rawByName`) sehingga setiap baris pada `Audit` dapat ditelusuri kembali ke 100% baris sumbernya tanpa kehilangan kolom.
- [x] **CP-27**: Tambahkan panel referensi bawah (`#audit-drawer`) yang terbuka saat baris di tab `Audit` diklik (atau ditekan `Enter`/`Space`, dan ditutup lewat tombol / `Esc`), menampilkan seluruh kolom lengkap `raw.json` (`Nomor`, `SKU Lama`, `SKU Baru`, `Nama Produk (Raw)`, `Satuan`, `Update per`, `Bagian / Blok`, tautan `Sumber`, serta seluruh kolom harga dari baris referensi tersebut).
- [x] **CP-28**: Desain ulang penuh antarmuka `index.html` dengan tipografi `Manrope` + `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), top bar 3 zona, strip metrik bersih tanpa pil berlebihan, bingkai tabel tunggal yang rapi, fokus aksesibilitas keyboard, dan dukungan `prefers-reduced-motion`.
- [x] **CP-29**: Verifikasi sintaks JavaScript inline, build/lint applet, serta uji respon HTTP server pada seluruh endpoint data (`meta.json`, `raw.json`, `stage2_latest.json`, `stage2_raw.json`).

---

## Checkpoint Kecil (Fase 5: Filter/Sort Excel, Export XLSX & Standalone GitHub Pages)

- [x] **CP-30**: Bangun mesin sort & filter ala Excel di setiap header kolom seluruh tabel (`Data Update Harga`, `Normalisasi Tahap 1`, `Normalisasi Tahap 2`, `Audit`, serta panel referensi `Audit`), dengan tipe sort cerdas (`Nomor`, teks natural, tanggal kronologis `Update per`, dan nominal angka/Rupiah).
- [x] **CP-31**: Tambahkan popover filter Excel pada setiap `<th>` berisi pencarian nilai cepat (`Cari nilai di kolom ini...`), checkbox `Pilih Semua` / `Pilih Semua hasil pencarian`, opsi `(Kosong)`, jumlah kemunculan tiap nilai, serta tombol `Reset Filter Kolom`.
- [x] **CP-32**: Implementasikan generator OOXML `.xlsx` murni tanpa dependensi eksternal (CRC32 + ZIP dengan kompresi `deflate-raw`/fallback `STORE`, XML worksheet dengan header beku, AutoFilter, lebar kolom otomatis, dan format angka Rupiah) tersedia melalui tombol `Export XLSX` di semua tabel.
- [x] **CP-33**: Sediakan pula tombol `Export CSV` di toolbar seluruh tabel dan di panel referensi `Audit` yang mengikuti hasil filter & sort aktif secara persis.
- [x] **CP-34**: Hilangkan seluruh ketergantungan eksternal (`fonts.googleapis.com`, CDN, maupun API eksternal) serta tambahkan `.nojekyll` agar aplikasi berjalan 100% mandiri di GitHub Pages.
- [x] **CP-35**: Verifikasi integritas sintaks JS, validitas berkas `.xlsx` yang dihasilkan (uji arsip ZIP & XML), build/lint applet, dan layanan HTTP seluruh berkas.

---

## Checkpoint Kecil (Fase 6: Dashboard Modern, Home & Menu Navigasi)

- [x] **CP-36**: Rancang ulang shell aplikasi menjadi layout dashboard modern (`sidebar` navigasi permanen di desktop + drawer responsif di mobile, header breadcrumb `Dashboard / <Menu>`, serta tombol aksi utama kontekstual).
- [x] **CP-37**: Bangun menu **Home** sebagai halaman awal berisi strip KPI 4 kolom (`Produk Terupdate`, `Match Master SKU`, `Jenis Harga & Tier`, `Catatan Anomali`) dari data nyata `meta.json`, `stage1_latest.json`, dan `stage2_latest.json`.
- [x] **CP-38**: Tambahkan panel **Alur & Menu Data**, **Pencocokan Master & Folder**, **Cakupan Harga Tahap 1**, serta **Anomali Sumber Terbanyak** di halaman `Home` yang setiap barisnya dapat diklik untuk langsung melompat ke menu dan filter terkait.
- [x] **CP-39**: Selaraskan posisi panel referensi bawah `Audit` agar sejajar bersih dengan area kerja dashboard di desktop (`left: 248px`) maupun penuh di mobile.
- [x] **CP-40**: Verifikasi sintaks JS, seluruh ID DOM, nol ketergantungan URL eksternal, build/lint applet, serta respon HTTP server pada seluruh aset.
