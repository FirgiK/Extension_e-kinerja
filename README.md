# Isi Bukti Dukung e-Kinerja (Chrome / Edge Extension)

Ekstensi browser (Manifest V3) untuk mengisi otomatis **Nama Bukti Dukung** (diambil dari kolom **`RENCANA HASIL KERJA`**) dan **Link Folder Google Drive** (`Folder SKP -> Bulan -> Folder Nama Bukti`) ke halaman Penilaian **e-Kinerja BKN** (`https://kinerja.bkn.go.id`).

---

## Download untuk Dipasang di PC Lain

Klik link di bawah ini untuk langsung mengunduh paket ekstensi siap pakai:

- **[Download `ekinerja-bukti-dukung-v0.2.0.zip`](https://github.com/FirgiK/ekinerja-bukti-dukung/releases/latest/download/ekinerja-bukti-dukung-v0.2.0.zip)**
- Atau buka halaman **[Releases](https://github.com/FirgiK/ekinerja-bukti-dukung/releases/latest)**

---

## Cara Pasang di PC Lain (Chrome / Microsoft Edge)

1. Unduh file **`ekinerja-bukti-dukung-v0.2.0.zip`** dari link di atas.
2. Klik kanan file `.zip` tersebut -> pilih **Extract All...** (*Ekstrak Semua*) ke folder yang permanen (misalnya di `Documents\ekinerja-bukti-dukung`).
3. Buka browser:
   - **Google Chrome**: ketik `chrome://extensions` di bilah alamat lalu tekan Enter.
   - **Microsoft Edge**: ketik `edge://extensions` di bilah alamat lalu tekan Enter.
4. Aktifkan saklar **Developer mode** (*Mode pengembang*) di pojok kanan atas (atau kiri bawah di Edge).
5. Klik tombol **Load unpacked** (*Muat yang belum dikemas*), lalu pilih folder hasil ekstrak tadi (folder yang di dalamnya langsung ada file `manifest.json`).
6. Klik ikon puzzle (Extensions) di kanan atas browser -> klik ikon **Pin** pada **Isi Laporan Penilaian e-Kinerja** agar muncul di toolbar.

---

## Cara Menghubungkan Google Drive

- **Jika belum pernah membuat Google Apps Script sama sekali**:
  Ikuti panduan 1 menit di [`apps-script/CARA_PASANG.md`](./apps-script/CARA_PASANG.md) menggunakan kode di [`apps-script/Code.gs`](./apps-script/Code.gs).
- **Jika sudah pernah membuat URL Apps Script di PC sebelumnya**:
  Di PC baru **tidak perlu** membuat ulang di `script.google.com`. Cukup buka popup ekstensi -> buka **Pengaturan Google Drive (Apps Script)** -> tempel **URL Web App (`/exec`)** dan **Link Folder Induk SKP** yang sama -> klik **Simpan & Muat Drive**.

---

## Cara Pakai di Halaman e-Kinerja

1. Buka halaman Penilaian SKP di `https://kinerja.bkn.go.id` (sampai tabel **`HASIL KERJA`** terlihat).
2. Klik ikon ekstensi **Isi Bukti Dukung e-Kinerja**.
3. Pilih **Bulan Drive** sesuai periode penilaian.
4. Ekstensi otomatis membaca semua baris **`RENCANA HASIL KERJA`** dan mencocokkannya dengan nama folder bukti di Google Drive (bisa diubah manual lewat dropdown jika perlu).
5. Klik **Isi** pada baris tertentu atau **Isi Semua yang Terpilih**:
   - Mode default akan mengklik tombol **Kuning (`Edit`)** jika bukti sudah ada atau **Hijau (`Tambah`)** jika masih kosong, mengisi **Nama Bukti Dukung** + **Link Folder Drive**, lalu klik **OK** untuk seluruh kotak aspek di baris tersebut.
   - Hilangkan centang **"Klik tombol OK otomatis"** jika ingin mengecek isian terlebih dahulu sebelum klik OK manual.
