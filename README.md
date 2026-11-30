# LaundrySuite — Kasir Laundry Offline-First PWA

**LaundrySuite** adalah aplikasi kasir laundry berbasis PWA (Progressive Web App) yang super cepat, simpel, dan berjalan **100% offline** tanpa server backend. Seluruh data tersimpan lokal di perangkat menggunakan SQLite (WebAssembly + OPFS, dengan fallback IndexedDB).

---

## Fitur Utama

1. **Kasir Super Cepat (< 20 detik)**:
   - Autocomplete pelanggan + tambah pelanggan baru inline.
   - Layanan **Kiloan** (numpad desimal), **Satuan** (+/- instan), **Mandiri** (pilih mesin & siklus dengan status terpakai/kosong), dan **Kombinasi**.
   - Toggle cepat Express, Antar Jemput, Diskon (Rp/%), Catatan, Estimasi selesai otomatis, Pembayaran (Lunas/DP/Nanti, Tunai + kalkulator kembalian, QRIS, Transfer).
   - Nomor nota otomatis harian (`INV-YYMMDD-001`).
2. **Struk & WhatsApp**:
   - Cetak thermal **58mm / 80mm** via `window.print()` (kompatibel RawBT/dialog cetak Android & AirPrint iOS).
   - Bagikan nota langsung ke WhatsApp (`wa.me`) atau Web Share API.
3. **Status Order & Antar Jemput**:
   - Alur 1-tap: `Baru → Diproses → Selesai → Diambil` (dengan Undo), plus tawaran kirim WA otomatis saat status menjadi Selesai.
   - Layar **Antar Jemput Hari Ini** dengan tombol buka Google Maps & chat WA.
4. **Pusat Pengingat**:
   - Antrean tugas pengingat WA 1-tap (cucian siap, belum lunas, belum diambil > X hari, jadwal antar/jemput, pelanggan lama) + template variabel yang bisa diedit + Notification API lokal.
5. **Laporan & Tutup Kasir**:
   - Filter Hari ini / Minggu ini / Bulan ini / Rentang tanggal.
   - Omzet, jumlah order, total kg, piutang, metode bayar, grafik SVG tren harian & per layanan, pengeluaran, laba kotor, ekspor CSV, dan **Tutup Kasir Harian** via WA.
6. **Backup & Restore `.db`**:
   - Ekspor database SQLite utuh (unduh atau kirim ke WhatsApp/Google Drive/iCloud via Web Share API) dan restore dengan validasi header & integritas + migrasi otomatis.
7. **Lisensi Offline (Trial 3 Hari + Token Ed25519)**:
   - Trial 3 hari otomatis setelah setup awal, anti-manipulasi jam perangkat, dan verifikasi token Ed25519 offline via `tweetnacl`.

---

## Pengembangan Lokal

```bash
npm install
npm run dev
```

Jalankan unit test dan build produksi:

```bash
npm test
npm run build
```

---

## Cara Install di HP (Android & iPhone)

### Android (Google Chrome)
1. Buka URL aplikasi LaundrySuite di **Chrome**.
2. Ketuk ikon titik tiga (`⋮`) di pojok kanan atas → pilih **Tambahkan ke Layar Utama** / **Install App**.
3. Konfirmasi **Install**. Aplikasi akan muncul di home screen dan berjalan full-screen offline.

### iPhone / iPad (Safari)
1. Buka URL aplikasi LaundrySuite di **Safari** (wajib Safari, bukan Chrome iOS).
2. Ketuk ikon **Bagikan (Share)** (kotak dengan panah ke atas) di bagian bawah.
3. Pilih **Tambahkan ke Layar Utama (Add to Home Screen)** → ketuk **Tambah**.
4. **Penting**: Selalu buka aplikasi dari ikon Layar Utama agar iOS Safari tidak menghapus penyimpanan lokal saat tidak dibuka >7 hari.

---

## Cara Deploy Statis

Hasil build berada di folder `dist/`. Aplikasi ini 100% statis (tanpa backend).

### 1. Netlify
- Build command: `npm run build`
- Publish directory: `dist`
- File `public/_headers` sudah disertakan untuk mengatur header `Cross-Origin-Opener-Policy` dan `Cross-Origin-Embedder-Policy`.
- Tambahkan `_redirects` atau konfigurasi SPA fallback `/* /index.html 200` bila perlu.

### 2. Vercel
- Framework Preset: **Vite**
- Build Command: `npm run build`
- Output Directory: `dist`
- Tambahkan `vercel.json` bila perlu untuk SPA rewrite ke `/index.html` dan header COOP/COEP.

### 3. Cloudflare Pages
- Build command: `npm run build`
- Build output directory: `dist`
- `public/_headers` otomatis dibaca oleh Cloudflare Pages.

### 4. VPS (Nginx) — `laundrysuite.site` & `admin.laundrysuite.site`
- Build di VPS atau lokal (`npm run build`), lalu arahkan root `laundrysuite.site` ke folder `dist/` dengan SPA fallback (`try_files $uri $uri/ /index.html;`) dan header:
  ```nginx
  add_header Cross-Origin-Opener-Policy "same-origin";
  add_header Cross-Origin-Embedder-Policy "require-corp";
  ```
- Arahkan root `admin.laundrysuite.site` ke folder `admin-tools/` (disarankan tambah Basic Auth di Nginx agar tidak sembarang orang membuka generator token).

---

## Cara Menerbitkan Token Lisensi (`/admin-tools`)

Folder `admin-tools/` terpisah dari bundle aplikasi (`src/`) sehingga **Private Key tidak pernah masuk ke aplikasi klien**.

### Opsi A: CLI Node.js
1. Membuat keypair baru (opsional, jika ingin mengganti keypair bawaan):
   ```bash
   node admin-tools/generate-keys.mjs
   ```
   Salin `PUBLIC_KEY` ke `LICENSE_PUBLIC_KEY_B64` di `src/features/lisensi/licenseService.ts`.
2. Menerbitkan token:
   ```bash
   # Paket Bulanan (30 hari), bebas perangkat
   node admin-tools/issue-token.mjs --plan monthly

   # Paket Tahunan (365 hari), terkunci ke ID Perangkat tertentu
   node admin-tools/issue-token.mjs --plan yearly --device LS-A1B2C3D4

   # Paket Lifetime
   node admin-tools/issue-token.mjs --plan lifetime --device LS-A1B2C3D4
   ```

### Opsi B: Halaman Web Lokal
Buka `admin-tools/index.html` di browser (atau via local server), masukkan Secret Key, pilih paket & ID perangkat (opsional), lalu klik **Terbitkan Token**.

---

## Asumsi & Catatan Teknis
- **Lisensi Offline**: Proteksi lisensi offline menggunakan tanda tangan digital Ed25519 + penanda di SQLite/IndexedDB/localStorage + pengecekan mundur jam perangkat. Pendekatan ini **cukup kuat untuk skala UMKM**, namun secara inheren bukan anti-crack mutlak apabila pengguna memodifikasi kode sumber/penyimpanan browser secara manual.
- **Notifikasi iOS**: iOS tidak mengizinkan push notifikasi background tanpa server APNs. Oleh karena itu pengingat dibuat menggunakan **Pusat Pengingat** di dalam aplikasi dengan badge angka + pengiriman 1-tap via WhatsApp.
- **Database Fallback**: Aplikasi memprioritaskan `@sqlite.org/sqlite-wasm` dengan OPFS SAHPool, dan otomatis jatuh ke `wa-sqlite` (IndexedDB VFS) jika browser/mode privasi tidak mendukung OPFS.
