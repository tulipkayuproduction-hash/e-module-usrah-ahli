/* =========================================================
   KONFIGURASI
   1. FIREBASE: Firebase Console > Project settings > Your apps
      > (Web app) > SDK setup and configuration > "Config".
      Tampal objek firebaseConfig di bawah.
      Jika dibiarkan null, aplikasi berjalan dalam MOD DEMO
      (akaun hanya disimpan dalam peranti).
   2. APPS_SCRIPT_URL: URL Web App Apps Script (berakhir /exec).
   ========================================================= */
window.APP_CONFIG = {
  FIREBASE: null,
  /* contoh:
  FIREBASE: {
    apiKey: "AIzaSyAQUVnchvf7aeJsw6_Mc1kvkIDpDQ7PyOY",
    authDomain: "e-module-usrah-ahli.firebaseapp.com",
    projectId: "e-module-usrah-ahli",
    storageBucket: "e-module-usrah-ahli.firebasestorage.app",
    messagingSenderId: "193115947996",
    appId: "1:193115947996:web:b711c499a0d656e59ec519"
  },
  */
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxJwykwdMApLBTFQIQC-fsg9X9xZDr1awNKpcSI9y6ZE1cnciNCd4oVTG6HtuGxfjDq/exec",
  PASS_PERCENT: 70,
  ORG_NAME: "Usrah Ahli",
  USE_SHEET_QUESTIONS: true
};
