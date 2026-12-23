# Cara Pasang Izin Akses Google Drive (Google Apps Script)

Cukup dilakukan **1 kali saja** agar ekstensi bisa membaca daftar folder **Bulan -> Nama Bukti** dan menyalin link foldernya dari akun Google Drive kamu:

1. Buka [https://script.google.com](https://script.google.com) dan login dengan akun Google tempat menyimpan folder **SKP**.
2. Klik tombol **Proyek baru** (*New project*).
3. Hapus isi awal `function myFunction() {}`, lalu salin & tempel seluruh isi file [`Code.gs`](./Code.gs).
4. Klik ikon **Simpan** (Ctrl+S).
5. Klik tombol biru **Terapkan** (*Deploy*) di kanan atas -> pilih **Deployment baru** (*New deployment*).
6. Klik ikon roda gigi di sebelah *Pilih jenis* -> pilih **Aplikasi web** (*Web app*):
   - **Jalankan sebagai (*Execute as*)**: `Saya` (*Me*)
   - **Siapa yang memiliki akses (*Who has access*)**: `Siapa saja` (*Anyone*)
7. Klik **Terapkan** (*Deploy*) -> klik **Izinkan akses** (*Authorize access*):
   - Pilih akun Google kamu.
   - Jika muncul peringatan *"Google belum memverifikasi aplikasi ini"*, klik **Lanjutan** (*Advanced*) -> klik **Buka ... (tidak aman)** -> klik **Izinkan** (*Allow*).
8. Salin **URL Aplikasi Web** (yang berakhiran `/exec`).
9. Buka popup ekstensi **Isi Laporan Penilaian** di Chrome -> buka bagian **Pengaturan Google Drive**:
   - Tempel **URL Aplikasi Web** tadi.
   - Buka folder induk **SKP** di Google Drive, salin link alamatnya dari browser (contoh: `https://drive.google.com/drive/folders/1AbCdEfG...`), lalu tempel ke kolom **Link Folder Induk SKP**.
   - Klik **Simpan & Muat Drive**.
