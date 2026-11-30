# WALKTHROUGH: Opsi A — Privasi Lokasi Gaya Airbnb (Non-Login) & On-Demand Lazy Load Google Maps SDK

Seluruh rencana pada **Fase 2** `IMPLEMENTATION_PLAN.md` untuk **Opsi A Privasi Lokasi** dan **On-Demand Lazy Load Google Maps SDK** telah selesai dikerjakan, lolos uji verifikasi penuh (`tsc --noEmit`, `vite build`, `functions test`, dan assertion `locationPrivacy`), serta memulihkan markup header desktop `AgentDashboard.tsx`.

---

## 1. Daftar Perubahan Mendetail

### A. On-Demand Lazy Load Google Maps SDK
1. **`functions/public/index.html`**: Menghapus tag `<script src="https://maps.googleapis.com/maps/api/js?...">` global dari `<head>`.
2. **`functions/public/utils/googleMapsLoader.ts`** (*Baru*): Singleton `loadGoogleMapsScript()` yang memuat SDK secara *on-demand* hanya pada 7 pemakai peta internal (`KostFormMitra.tsx`, `AgentDashboard.tsx`, `Dashboard.tsx`, `KostManagerLanding.tsx`, `KostManagerManagement.tsx`, `KostManagerPortal.tsx`, `KostManagerPropertyFormModal.tsx`).
3. **`functions/public/pages/AgentDashboard.tsx`**: Memulihkan tag penutup `<header>` desktop yang terpotong sebelumnya.

### B. Privasi Lokasi Gaya Airbnb untuk Non-Login (Opsi A)
1. **`functions/public/utils/locationPrivacy.ts`** (*Baru*): `getApproximateCoordinates(lat, lng, seedId)` (offset deterministik `220m–320m`) dan `maskStreetAddress(fullAddress, area, city)`.
2. **`functions/public/pages/KostDetail.tsx`**: Menyamarkan alamat header & JSON-LD (`geo` dihilangkan untuk non-login), menampilkan iframe area (`z=15`) + ring estimasi `±300m` + CTA **"Masuk untuk Lokasi Akurat"**, dan mengarahkan tombol *"Rute"* non-login ke login.
3. **`functions/public/components/KostCard.tsx`**, **`Home.tsx`**, **`Listings.tsx`**, & **`Profile.tsx`**: Menambahkan prop `showExactAddress` (`Boolean(user)`).

---

## 2. Hasil Pengujian & Verifikasi Aktual

1. **Verifikasi Unit `locationPrivacy.ts`**: **5/5 assertion lulus** (`LOCATION_PRIVACY_TESTS_PASSED`, `offset = 298.1m`).
2. **`npm.cmd --prefix functions/public run lint`**: **Exit Code `0` (`0` error)**.
3. **`npm.cmd --prefix functions/public run build`**: **Exit Code `0` (`✓ 2521 modules transformed.`, `✓ built in 29.18s`)**.
4. **`npm.cmd --prefix functions test`**: **Exit Code `0` (`5/5` contract tests lulus)**.

---

## 3. Panduan Verifikasi & Deploy Manual (User)

1. Pasang **HTTP Referrer Restriction**, **API Restrictions**, dan **Budget Alert** pada `VITE_GOOGLE_MAPS_API_KEY` di Google Cloud Console.
2. Saat siap merilis ke produksi, jalankan `firebase deploy --only functions,hosting`.
