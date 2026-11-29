# WALKTHROUGH: Audit & Upgrade Menyeluruh UI/UX, Fitur, Menu, dan Konsistensi Data 6 Aktor

Seluruh item pada **Fase 2** berdasarkan `IMPLEMENTATION_PLAN.md` beserta penyesuaian eksklusif dari komentar User (menjaga tampilan *Self-Listing* polos tanpa badge verifikasi apa pun dan memusatkan badge **`Terverifikasi Survei`** khusus pada properti **KostManager**) telah selesai diimplementasikan dan terverifikasi lulus build produksi.

---

## 1. Daftar Perubahan Mendetail

### A. Sistem Feedback In-App Global & Eliminasi Ikon FOUT (`lucide-react`)
1. **`functions/public/utils/uiFeedback.tsx`** (*Baru*) & **`functions/public/App.tsx`**:
   - Membangun singleton `showToast` (`success`, `error`, `warning`, `info`), `showConfirm`, `showPromptDialog`, dan `<GlobalFeedbackHost />` terpasang pada root aplikasi.
   - Menghilangkan dialog native browser (`alert`, `confirm`, `window.confirm`, `window.prompt`) di `App.tsx` (10 pemanggilan) serta seluruh portal teraudit.
2. **`functions/public/index.html`** & **`functions/public/index.css`**:
   - Menghapus `<link>` Google Fonts Material Icons/Symbols dan kelas CSS ligature-nya (`0` temuan tersisa).

### B. Auth Pemilik, Verifikasi KYC, dan Panel Admin / Super Admin
1. **`functions/public/pages/Login.tsx`**: Ikon `<Building2 />` serta checklist 3 poin pada modal konfirmasi *Upgrade Role* ke Pemilik Kost.
2. **`functions/public/components/admin/MitraManagement.tsx`** & **`AgentManagement.tsx`**: KTP *in-app Lightbox* (`Zoom 1.5x` & `Rotate 90°`), indikator `Percobaan X/3`, peringatan pemblokiran pada penolakan ke-3, dan chip alasan penolakan terstruktur.
3. **`functions/public/components/admin/PropertyManagement.tsx`**: Pemisahan tab `Siap Review Admin` vs `Revisi / Eks-KM` beserta sub-badge baris.
4. **`functions/public/components/admin/KostManagerManagement.tsx`** & **`functions/public/pages/Dashboard.tsx`**: Hitungan beban tugas agen (`(X tugas aktif)`), tag sumber pengajuan (`Upgrade Mandiri` vs `Daftar Baru`), tanggal berakhir paket aktif KM, serta 20 ikon sidebar berbasis SVG vektor `lucide-react` beserta badge antrean verifikasi.

### C. Portal Pemilik Kost, Form Listing & KostManager Landing
1. **`functions/public/components/mitra/MitraKmProgressPanel.tsx`** (*Baru*) & **`MitraProfile.tsx`**: Timeline progres KM, countdown & perpanjangan, copy verifikasi `1×24 jam`, routing langsung ke Step 2, panduan framing KTP, dan perbaikan bug `setPasswordOtpInput` -> `setPasswordOtpDigits`.
2. **`functions/public/pages/MitraDashboard.tsx`** & **`KostFormMitra.tsx`**: Pencarian & filter chip aktif di `Kelola Kost`, perbaikan Step 4 *Quick Start* (`hasBankConfigured`), tanggal berakhir + CTA `Perpanjang Paket KM` (`?renew=true`), CTA langsung di banner Eks-KM, pelindung anti-duplikasi pengajuan KM (`Pantau Pengajuan KM`), tab `Program KM`, serta banner revisi & navigasi tab bebas saat edit.
3. **`functions/public/pages/KostManagerLanding.tsx`**: Tabel perbandingan *Self-Listing vs KostManager Auto-Pilot*, dukungan `?renew=true`, pencegahan pengajuan ganda pada properti dalam proses KM, dan redirect pasca-pembayaran ke `/dashboard-mitra/km_progress`.

### D. Portal Agen Survey (`AgentDashboard.tsx`)
- Mengganti ikon emoji tab tugas & kategori pengecekan survei ke `lucide-react`, menambahkan jumlah badge tugas per tab, *Sticky Quick-Jump Section Nav Bar* di Step 1 (`id="km-sec-..."`), tombol chip revisi klik-langsung ke Step/seksi target, dan memulihkan penutup `<header>` top bar desktop.

### E. Pencarian Pencari Kost, Trust Badge & Transisi `MyKost.tsx`
1. **`FilterControls.tsx`**, **`Listings.tsx`**, & **`userService.ts`**: Menambahkan filter **`Verifikasi Properti`** (`Semua Kost` vs `Terverifikasi Survei`), sinkronisasi URL, query `.eq('is_managed', true)`, serta kunci cache `vf` pada SWR `filteredPropertiesCache`.
2. **`KostCard.tsx`** & **`KostDetail.tsx`**: Properti *Self-Listing* (`!isManaged`) tampil polos tanpa badge verifikasi apa pun; properti KM (`isManaged`) menampilkan badge **`Terverifikasi Survei`** + tooltip; banner pratinjau `sticky top-0 z-50`.
3. **`MyKost.tsx`**: Menambahkan deteksi `wasManagedTransition` & banner **`Peralihan Pengelolaan Kost`** saat masa KostManager properti berakhir dan pengelolaan kembali ke Pemilik Kost.

---

## 2. Hasil Pengujian & Verifikasi Aktual

1. **`npm.cmd run build`**: **Lulus (`Exit Code 0`)** — `✓ 2516 modules transformed.`, `✓ built in 42.69s`.
2. **`tsc.cmd -p functions/public/tsconfig.json --noEmit` (filtered)**: **0 error** pada seluruh file baru dan baris modifikasi.
3. **`git grep`**: **0 temuan** `material-symbols`/`material-icons` maupun dialog native browser pada ke-19 berkas teraudit.

---

## 3. Panduan Pengujian & Deploy Manual
```powershell
firebase deploy --only hosting
```
