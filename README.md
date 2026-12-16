# E-Modul Usrah Ahli (PWA): Firebase + GitHub + Apps Script

| Bahagian | Peranan |
|---|---|
| **GitHub Pages** | Menghoskan aplikasi (percuma) di `https://<username>.github.io/<repo>/` |
| **Firebase Authentication** | Daftar & log masuk emel + kata laluan, lupa kata laluan, emel pengesahan |
| **Google Sheet + Apps Script** | Simpan profil (nama, universiti, kos, tahun), markah kuiz, refleksi, papan kedudukan |

```
index.html, sw.js, manifest.webmanifest, .nojekyll
css/  icons/
js/config.js          <-- tampal firebaseConfig + URL Apps Script
js/auth.js            log masuk / daftar / lupa kata laluan
js/app.js             aplikasi
js/content-*.js       kandungan 6 modul + kuiz
js/vendor/            Firebase SDK 13.4.0 (compat), dihoskan sendiri
apps-script/Code.gs   backend Google Sheet (tampal ke Apps Script)
apps-script/soalan.csv bank 60 soalan (pilihan)
```

## Langkah 1: Firebase (log masuk sahaja, tiada hosting)
1. https://console.firebase.google.com > **Create a project** (cth: `emodul-usrah`).
2. **Build > Authentication > Get started > Sign-in method > Email/Password > Enable > Save.**
3. **Project settings (ikon gear) > Your apps > ikon `</>` (Web)** > beri nama > **Register app**.
   (Tidak perlu tandakan Firebase Hosting.)
4. Salin objek `firebaseConfig` ke `js/config.js` pada `FIREBASE: { ... }`.
5. **Authentication > Settings > Authorized domains > Add domain**: masukkan `<username>.github.io`
   (tanpa https:// dan tanpa nama repo). **Wajib**, jika tidak log masuk akan gagal di GitHub Pages.
6. (Pilihan) **Authentication > Templates**: tukar bahasa emel ke Bahasa Melayu.

> `apiKey` Firebase bukan rahsia; ia memang direka untuk diletakkan dalam kod web awam.

## Langkah 2: Google Sheet + Apps Script
1. Cipta Google Sheet baharu > **Extensions > Apps Script**. Tampal isi `apps-script/Code.gs`.
2. Tampal `apiKey` Firebase pada `const FIREBASE_API_KEY = '';` (untuk mengesahkan token log masuk).
3. Pilih fungsi **setup** > **Run** > benarkan akses.
4. **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone** > Deploy.
5. Salin URL `/exec` ke `APPS_SCRIPT_URL` dalam `js/config.js`.
6. Uji: buka `URL?action=ping`, mesti nampak `{"ok":true,...}`.

## Langkah 3: GitHub Pages
1. Log masuk GitHub > **New repository** (cth: `emodul-usrah`) > **Public** > Create.
2. **Add file > Upload files** > seret **semua isi folder ini** (bukan folder itu sendiri),
   supaya `index.html` berada di tingkat atas repo > **Commit changes**.
   Pastikan `js/vendor/` dan fail `.nojekyll` turut dimuat naik.
3. **Settings > Pages > Build and deployment > Source: Deploy from a branch > Branch: `main` / `(root)` > Save.**
4. Tunggu 1-2 minit. Aplikasi di `https://<username>.github.io/emodul-usrah/`.
5. Di telefon: buka pautan > menu pelayar > **Add to Home Screen / Install app**.

Alternatif (Git): `git init && git add . && git commit -m "E-Modul" && git branch -M main && git remote add origin https://github.com/<username>/emodul-usrah.git && git push -u origin main`

## Mengemas kini
1. Edit kandungan dalam `js/content-*.js` (boleh terus di GitHub: buka fail > ikon pensel).
2. Naikkan `VERSION` dalam `sw.js` (cth `emodul-v1.2.1`) supaya telefon ahli dapat versi baharu.
3. Commit. GitHub Pages akan terbit semula secara automatik.
4. Jika ubah `Code.gs`: Deploy > Manage deployments > Edit > Version: New version.

## Ciri
- Daftar: nama, universiti, kos pengajian, tahun pengajian, emel, kata laluan. Emel pengesahan dihantar automatik.
- Log masuk / lupa kata laluan / log keluar. Profil diambil semula dari Google Sheet di peranti baharu.
- 6 modul interaktif + kaitan kesihatan + aktiviti + refleksi + kuiz 10 soalan, papan kedudukan, sijil, mod luar talian.
- Jika `FIREBASE: null`, aplikasi berjalan dalam **mod demo** (akaun hanya dalam peranti, untuk ujian).

Nota: Repo GitHub Pages percuma adalah awam, jadi `apps-script/Code.gs` juga boleh dilihat orang
(hanya mengandungi apiKey Firebase yang memang awam; tiada data ahli). Data ahli hanya ada dalam Google Sheet anda.
Papan kedudukan memaparkan nama dan universiti, bukan emel.
