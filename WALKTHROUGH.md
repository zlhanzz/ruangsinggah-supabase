# WALKTHROUGH: Pembersihan Total Pakasir (Midtrans-Only) & Hardening Keamanan Pra-Komersial

Seluruh rencana implementasi pada **Fase 2** `IMPLEMENTATION_PLAN.md` telah selesai dikerjakan secara bertahap, terverifikasi lulus kompilasi backend & frontend tanpa error, serta lolos 12/12 assertion pengujian unit keamanan.

---

## 1. Daftar Perubahan Mendetail

### A. Pembersihan Total Pakasir (100% Midtrans-Only)
1. **`functions/src/index.ts`**:
   - Menghapus parameter `pakasirApiKeyParam` dan `activeGatewayParam`.
   - Menghapus fungsi Cloud Functions `createPakasirPayment` dan `pakasirWebhook`, serta helper `sendEmailWithAttachment` dan `generatePDFBuffer` yang sudah tidak terpakai.
   - Mengunci endpoint `getPaymentConfig` agar selalu mengembalikan `activeGateway: 'MIDTRANS'`.
2. **`functions/public/components/PaymentGateway.tsx`** & **`functions/public/pages/SurveyService.tsx`**:
   - Mengunci `selectedGateway` dan endpoint checkout strictly ke `createmidtranspayment-hzxlewhsuq-uc.a.run.app`, menghapus seluruh percabangan/payload Pakasir.
   - Kompatibilitas skema database **tetap dijaga 100%**: pembacaan dan penulisan kolom historis `transactions.pakasir_order_id` dan `transactions.pakasir_link` untuk ID/tautan Snap Midtrans tetap utuh.

### B. Keamanan Pembayaran, Webhook Signature, & Otorisasi Endpoint
1. **`functions/src/securityHelpers.ts`** (*Baru*):
   - `verifyMidtransSignature`: Memvalidasi `signature_key` SHA-512 (`order_id + status_code + gross_amount + serverKey`) menggunakan `crypto.timingSafeEqual`.
   - `verifyWebhookAmountMatch`: Mencocokkan nominal `gross_amount` notifikasi Midtrans terhadap total tagihan di database (termasuk anak transaksi bundling).
   - `resolveAuthoritativePaymentAmount` & `buildVerifiedItemDetails`: Mengambil tarif otoritatif langsung dari tabel database (`available_databases`, `kostmanager_packages`, `app_settings` + validasi riwayat transaksi `database` untuk diskon member survey 30%, `properties`, `resident_status`, `transactions`) serta menolak upaya *underpayment* pada `kost_booking` / `perpanjangan_sewa`.
   - `requireVerifiedAdmin`: Memverifikasi `Authorization: Bearer <token>` lewat `supabase.auth.getUser(token)` dan memeriksa hak akses admin di tabel `public.users`.
2. **`functions/src/index.ts`** & **`functions/public/adminService.ts`**:
   - `createMidtransPayment`: Menggunakan `resolveAuthoritativePaymentAmount`, tidak menimpa nominal order eksisting dengan `req.body.amount`, memicu `syncSurveyRequestsBackend` saat `productType === 'survey'`, dan mengirim `verifiedItemDetails` ke Midtrans.
   - `midtransWebhook`: Menolak signature tidak sah (`403`) dan nominal tidak cocok (`400`).
   - `simulatePaymentSuccess`: Dinonaktifkan otomatis bila `MIDTRANS_IS_PRODUCTION === true` (`403`) dan wajib melewati `requireVerifiedAdmin`.
   - `manualCreateSurveyFolder`, `testEmailNotification`, `triggerCleanExpiredDrafts`, `triggerAutoActivateTenancies`, `triggerAutoExpireTenancies`, dan `triggerAutoExpireKostManager` kini dilindungi `requireVerifiedAdmin`; `generateManualDriveFolder` di `adminService.ts` otomatis menyertakan Bearer token sesi admin.

### C. Ketahanan Frontend & Hardening RLS Supabase
1. **`functions/public/components/common/ErrorBoundary.tsx`** (*Baru*) & **`functions/public/App.tsx`**:
   - Membungkus `<Routes>` dengan `<ErrorBoundary>` menggunakan ikon vektor `lucide-react` (`AlertTriangle`, `RefreshCw`, `Home`) untuk mencegah *white screen* saat error runtime.
2. **`functions/public/components/PaymentGateway.tsx`**:
   - Mengganti 4 pemanggilan `alert()` menjadi `showToast(...)`, menyertakan Bearer token pada simulasi admin sandbox, dan menyembunyikan tombol simulasi bila `midtransEnv === 'PRODUCTION'`.
3. **`functions/public/COMPLAINTS_DDL.sql`**, **`functions/public/PROPERTY_REPORTS_DDL.sql`**, & **`functions/public/MIGRATION_SECURITY_RLS.sql`** (*Baru*):
   - Menghapus seluruh kebijakan `USING (true)` / `WITH CHECK (true)` dan membatasi akses berdasarkan kepemilikan `auth.uid()` serta `public.is_admin()`.

---

## 2. Hasil Pengujian & Verifikasi

1. **Kompilasi TypeScript Cloud Functions** (`npm.cmd --prefix functions run build`):
   - **Lulus** (`Exit Code 0`, `0` error `tsc` dengan strict & `noUnusedLocals`).
2. **Build Produksi Vite Frontend** (`npm.cmd --prefix functions/public run build`):
   - **Lulus** (`Exit Code 0`, `✓ 2517 modules transformed.`, `✓ built in 40.38s`).
3. **Audit Kode `git grep`**:
   - **0** sisa endpoint atau logika aktif Pakasir (`createPakasirPayment`, `pakasirWebhook`, switch UI).
   - **0** klausa `USING (true)` / `WITH CHECK (true)` pada `COMPLAINTS_DDL.sql`, `PROPERTY_REPORTS_DDL.sql`, dan `MIGRATION_SECURITY_RLS.sql`.
4. **Simulasi Unit Keamanan (`functions/lib/securityHelpers.js`)**:
   - **12/12 assertion lulus (`ALL_SECURITY_ASSERTIONS_PASSED: 12/12 assertions passed cleanly`)**.

---

## 3. Panduan Verifikasi & Deploy Manual (Khusus User)

1. **Jalankan Migrasi RLS di Supabase Dashboard**:
   - Buka **Supabase Dashboard → SQL Editor → New Query**, salin dan eksekusi isi `functions/public/MIGRATION_SECURITY_RLS.sql`.
2. **Deploy Produksi Firebase Functions & Hosting** *(Saat siap ke Production)*:
   ```powershell
   firebase deploy --only functions,hosting
   ```
3. **Sinkronisasi Webhook URL di Midtrans Dashboard**:
   - Pastikan Notification URL Midtrans mengarah ke endpoint `midtranswebhook`.
