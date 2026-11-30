// functions/src/securityHelpers.ts
import * as crypto from 'crypto';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

/**
 * Verify Midtrans webhook SHA-512 signature_key:
 * SHA512(order_id + status_code + gross_amount + serverKey)
 */
export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string | number;
  grossAmount: string | number;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const { orderId, statusCode, grossAmount, signatureKey, serverKey } = params;
  if (!orderId || statusCode === undefined || statusCode === null || grossAmount === undefined || !signatureKey || !serverKey) {
    return false;
  }

  const rawPayload = `${String(orderId)}${String(statusCode)}${String(grossAmount)}${String(serverKey)}`;
  const expectedHex = crypto.createHash('sha512').update(rawPayload).digest('hex').toLowerCase();
  const providedHex = String(signatureKey).trim().toLowerCase();

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(providedHex, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Check whether Midtrans webhook gross_amount matches expected DB order total.
 */
export function verifyWebhookAmountMatch(grossAmount: string | number, expectedTotal: number, toleranceRupiah = 10): boolean {
  const parsedGross = Number(grossAmount);
  if (!Number.isFinite(parsedGross) || parsedGross <= 0) return false;
  if (!Number.isFinite(expectedTotal) || expectedTotal <= 0) return false;
  return Math.abs(Math.round(parsedGross) - Math.round(expectedTotal)) <= toleranceRupiah;
}

export function extractBearerToken(req: any): string | null {
  const authHeader = req?.headers?.authorization || req?.headers?.Authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Verifies a Supabase Bearer JWT and checks that the caller holds admin role in public.users.
 * Sends 401/403 directly on `res` and returns null if unauthorized.
 */
export async function requireVerifiedAdmin(
  req: any,
  res: any,
  supabase: any
): Promise<{ id: string; email?: string; role: string } | null> {
  if (!supabase) {
    res.status(500).send({ message: 'Database client not available.' });
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).send({ message: 'Unauthorized: Missing Bearer token.' });
    return null;
  }

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    const authUser = authData?.user;
    if (authError || !authUser?.id) {
      res.status(401).send({ message: 'Unauthorized: Invalid or expired session token.' });
      return null;
    }

    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id, email, role, is_admin')
      .eq('id', authUser.id)
      .maybeSingle();

    if (userErr || !userRow || (userRow.role !== 'admin' && userRow.is_admin !== true)) {
      res.status(403).send({ message: 'Forbidden: Admin privileges required.' });
      return null;
    }

    return {
      id: userRow.id,
      email: userRow.email || authUser.email,
      role: 'admin'
    };
  } catch (err: any) {
    console.error('requireVerifiedAdmin error:', err?.message || err);
    res.status(401).send({ message: 'Unauthorized: Token verification failed.' });
    return null;
  }
}

function findMatchingRoom(roomTypes: any[], metadata: any): any | null {
  if (!Array.isArray(roomTypes) || roomTypes.length === 0) return null;
  const targetId = metadata?.roomId ? String(metadata.roomId).trim() : '';
  const targetNum = metadata?.roomNumber ? String(metadata.roomNumber).trim().toLowerCase() : '';
  const targetType = metadata?.roomType ? String(metadata.roomType).trim().toLowerCase() : '';
  const targetVar = metadata?.variantName ? String(metadata.variantName).trim().toLowerCase() : '';

  return (
    roomTypes.find((r: any) => targetId && String(r?.id || '') === targetId) ||
    roomTypes.find((r: any) => targetNum && String(r?.roomNumber || r?.name || '').trim().toLowerCase() === targetNum) ||
    roomTypes.find((r: any) => targetVar && String(r?.name || r?.type || '').trim().toLowerCase() === targetVar) ||
    roomTypes.find((r: any) => targetType && String(r?.type || r?.roomTypeName || r?.name || '').trim().toLowerCase() === targetType) ||
    roomTypes[0]
  );
}

function getRoomPeriodPrice(room: any, propPrice: number, periodKey: string): { price: number; monthsFactor: number } {
  const norm = String(periodKey || 'bulanan').toLowerCase().trim();
  const monthsMap: Record<string, number> = {
    harian: 1 / 30,
    mingguan: 0.25,
    bulanan: 1,
    '3bulanan': 3,
    '6bulanan': 6,
    tahunan: 12
  };
  const monthsFactor = monthsMap[norm] ?? 1;

  if (room && Array.isArray(room.pricing)) {
    const scheme = room.pricing.find((p: any) => String(p?.period || '').toLowerCase() === norm && Number(p?.price) > 0);
    if (scheme) return { price: Number(scheme.price), monthsFactor };
  }

  const baseMonthly = Number(room?.price || propPrice || 0);
  if (norm === 'harian') return { price: Math.round(baseMonthly / 30), monthsFactor };
  if (norm === 'mingguan') return { price: Math.round(baseMonthly / 4), monthsFactor };
  return { price: Math.round(baseMonthly * monthsFactor), monthsFactor };
}

export interface AuthoritativePaymentResult {
  finalAmount: number;
  rentAmount: number;
  facilityAmount: number;
  existingOrder: any | null;
  productDisplayName: string;
}

/**
 * Resolves and enforces server-side authoritative payment pricing from Supabase
 * so client-supplied `amount` or `item_details` cannot be tampered downward.
 */
export async function resolveAuthoritativePaymentAmount(params: {
  supabase: any;
  productType: string;
  productId: string;
  userId: string;
  existingOrderId?: string | null;
  clientAmount: number;
  metadata?: any;
}): Promise<AuthoritativePaymentResult> {
  const { supabase, productType, productId, userId, existingOrderId, clientAmount, metadata = {} } = params;
  const finalOrderId = isValidUuid(existingOrderId) ? existingOrderId.trim() : null;

  // 1. Existing DB Order (e.g., approved kost_booking, resuming pending transaction, or existing bill)
  if (finalOrderId) {
    const { data: existingTrx, error: trxErr } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', finalOrderId)
      .maybeSingle();

    if (trxErr || !existingTrx) {
      throw new Error('Transaksi tidak ditemukan.');
    }
    if (existingTrx.user_id !== userId) {
      throw new Error('Akses ditolak: transaksi tidak sesuai dengan akun Anda.');
    }
    const existingStatus = String(existingTrx.status || '').toUpperCase();
    if (existingStatus === 'EXPIRED') {
      throw new Error('Sesi pembayaran ini telah kadaluarsa. Silakan buat pengajuan baru.');
    }
    if (['PAID', 'SUCCESS', 'SETTLEMENT', 'CAPTURE'].includes(existingStatus)) {
      throw new Error('Transaksi ini sudah berhasil dibayar.');
    }

    const baseAmount = Math.round(Number(existingTrx.amount || 0));
    if (baseAmount <= 0) {
      throw new Error('Nominal tagihan transaksi tidak valid.');
    }

    let facilityAmount = 0;
    const existingFacId = metadata?.existing_facility_id;
    if (isValidUuid(existingFacId)) {
      const { data: facTrx } = await supabase
        .from('transactions')
        .select('id, amount, user_id, status')
        .eq('id', existingFacId)
        .maybeSingle();
      if (facTrx && facTrx.user_id === userId && !['PAID', 'SUCCESS', 'SETTLEMENT', 'CAPTURE'].includes(String(facTrx.status || '').toUpperCase())) {
        facilityAmount = Math.round(Number(facTrx.amount || 0));
      }
    } else if (existingTrx.metadata?.is_bundled_parent) {
      const { data: children } = await supabase
        .from('transactions')
        .select('amount, status')
        .eq('metadata->>parent_order_id', existingTrx.id);
      if (Array.isArray(children)) {
        facilityAmount = children
          .filter((c: any) => !['PAID', 'SUCCESS', 'SETTLEMENT', 'CAPTURE'].includes(String(c.status || '').toUpperCase()))
          .reduce((acc: number, c: any) => acc + Math.round(Number(c.amount || 0)), 0);
      }
    }

    return {
      finalAmount: baseAmount + facilityAmount,
      rentAmount: baseAmount,
      facilityAmount,
      existingOrder: existingTrx,
      productDisplayName: existingTrx.bill_name || 'Pembayaran Tagihan RuangSinggah'
    };
  }

  // 2. Database Kost Product
  if (productType === 'database' || productType === 'available_database') {
    const { data: dbProd, error: dbErr } = await supabase
      .from('available_databases')
      .select('price, area, campus')
      .eq('id', productId)
      .maybeSingle();
    if (dbErr || !dbProd || Number(dbProd.price) <= 0) {
      throw new Error('Produk database kost tidak ditemukan atau harga tidak valid.');
    }
    const price = Math.round(Number(dbProd.price));
    return {
      finalAmount: price,
      rentAmount: price,
      facilityAmount: 0,
      existingOrder: null,
      productDisplayName: `Database Kost ${dbProd.campus || dbProd.area || ''}`.trim()
    };
  }

  // 3. KostManager Subscription Package
  if (productType === 'kostmanager') {
    const durationMonths = Math.max(1, Number(metadata?.duration_months || 12));
    const { data: pkg, error: pkgErr } = await supabase
      .from('kostmanager_packages')
      .select('price, label')
      .eq('duration_months', durationMonths)
      .maybeSingle();

    if (pkgErr || !pkg || Number(pkg.price) <= 0) {
      throw new Error('Paket langganan KostManager tidak ditemukan atau tidak aktif.');
    }
    const price = Math.round(Number(pkg.price));
    return {
      finalAmount: price,
      rentAmount: price,
      facilityAmount: 0,
      existingOrder: null,
      productDisplayName: `Langganan KostManager - ${pkg.label || `${durationMonths} Bulan`}`
    };
  }

  // 4. Survey Service Product
  if (productType === 'survey') {
    const { data: settingRow } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'survey_catalog')
      .maybeSingle();

    const basePrice = Number(settingRow?.value?.price ?? 70000);
    const discountPrice = Number(settingRow?.value?.discount_price ?? 50000);
    const unitPrice = discountPrice > 0 && discountPrice < basePrice ? discountPrice : basePrice;

    const { data: userDbTrx } = await supabase
      .from('transactions')
      .select('id, status')
      .eq('user_id', userId)
      .eq('product_type', 'database');

    const hasBoughtDatabase = Array.isArray(userDbTrx) && userDbTrx.some((t: any) =>
      ['PAID', 'SUCCESS', 'SETTLEMENT', 'CAPTURE'].includes(String(t.status || '').toUpperCase())
    );

    const kostItems = Array.isArray(metadata?.kostList) && metadata.kostList.length > 0
      ? metadata.kostList
      : [{ source: metadata?.source || '' }];

    const computedTotal = kostItems.reduce((sum: number, item: any) => {
      if (hasBoughtDatabase && item?.source === 'database') {
        return sum + Math.round(unitPrice * 0.7);
      }
      return sum + Math.round(unitPrice);
    }, 0);

    if (computedTotal <= 0) {
      throw new Error('Nominal layanan survey tidak valid.');
    }

    return {
      finalAmount: computedTotal,
      rentAmount: computedTotal,
      facilityAmount: 0,
      existingOrder: null,
      productDisplayName: `Jasa Survey Lokasi (${kostItems.length} Lokasi)`
    };
  }

  // 5. Rent, Bookings, Extensions, and Extra Bills
  if (['kost_booking', 'property', 'kost', 'perpanjangan_sewa', 'rent', 'tagihan_ekstra'].includes(productType)) {
    const { data: prop, error: propErr } = await supabase
      .from('properties')
      .select('id, title, price, additional_fee_price, additional_fee_starts_from, room_types')
      .eq('id', productId)
      .maybeSingle();

    if (propErr || !prop) {
      throw new Error('Properti kost tidak ditemukan.');
    }

    // 5a. Bill bundle or single pending bill settlement
    if (metadata?.billPayment && Array.isArray(metadata?.pendingBills) && metadata.pendingBills.length > 0) {
      const bills: any[] = metadata.pendingBills;
      const realUuids = bills.map(b => b?.id).filter((id): id is string => isValidUuid(id));
      const dbBillsMap = new Map<string, any>();

      if (realUuids.length > 0) {
        const { data: dbBills } = await supabase
          .from('transactions')
          .select('id, amount, user_id, status')
          .eq('user_id', userId)
          .in('id', realUuids);
        if (Array.isArray(dbBills)) {
          for (const row of dbBills) {
            dbBillsMap.set(row.id, row);
          }
        }
      }

      const matchedRoom = findMatchingRoom(prop.room_types || [], metadata);
      const minMonthlyRent = Math.round(Number(matchedRoom?.price || prop.price || 0));
      const propFacilityFee = Math.round(Number(prop.additional_fee_price || 0));

      let verifiedTotal = 0;
      let facilityTotal = 0;

      for (const bill of bills) {
        const penalty = Math.max(0, Math.round(Number(bill?.penalty || 0)));
        if (isValidUuid(bill?.id)) {
          const dbRow = dbBillsMap.get(bill.id);
          if (!dbRow) {
            throw new Error('Tagihan tidak ditemukan atau bukan milik akun Anda.');
          }
          const amt = Math.round(Number(dbRow.amount || 0)) + penalty;
          verifiedTotal += amt;
          if (!bill?.isRent) facilityTotal += amt;
        } else {
          const clientItemAmt = Math.round(Number(bill?.total || bill?.amount || 0));
          const authoritativeFloor = bill?.isRent ? minMonthlyRent : propFacilityFee;
          const enforcedAmt = Math.max(clientItemAmt, authoritativeFloor);
          if (enforcedAmt <= 0) {
            throw new Error('Nominal tagihan tidak valid.');
          }
          verifiedTotal += enforcedAmt;
          if (!bill?.isRent) facilityTotal += enforcedAmt;
        }
      }

      return {
        finalAmount: verifiedTotal,
        rentAmount: Math.max(0, verifiedTotal - facilityTotal),
        facilityAmount: facilityTotal,
        existingOrder: null,
        productDisplayName: 'Pembayaran Tagihan Sewa Kost'
      };
    }

    // 5b. Direct Extension (`manual_extension`) or New Kost Booking
    const matchedRoom = findMatchingRoom(prop.room_types || [], metadata);
    const propBasePrice = Number(prop.price || 0);
    const propFacilityPrice = Math.round(Number(prop.additional_fee_price || 0));

    let expectedRent = 0;
    let expectedFacility = 0;

    if (productType === 'tagihan_ekstra') {
      expectedRent = 0;
      expectedFacility = propFacilityPrice > 0 ? propFacilityPrice : Math.round(Number(clientAmount || 0));
    } else if (productType === 'perpanjangan_sewa' || productType === 'rent') {
      const extMonths = Math.max(1, Number(metadata?.extensionPeriod || metadata?.duration || 1));
      let contractMonthlyRate = Math.round(Number(matchedRoom?.price || propBasePrice || 0));

      // Check existing resident_status / last paid rent for historical contract price parity
      const residentId = isValidUuid(metadata?.resident_status_id) ? metadata.resident_status_id : null;
      if (residentId) {
        const { data: resRow } = await supabase
          .from('resident_status')
          .select('id, user_id, last_transaction_id')
          .eq('id', residentId)
          .maybeSingle();
        if (resRow && resRow.user_id === userId && resRow.last_transaction_id) {
          const { data: lastTrx } = await supabase
            .from('transactions')
            .select('amount, metadata')
            .eq('id', resRow.last_transaction_id)
            .maybeSingle();
          const histBase = Number(lastTrx?.metadata?.baseRent || lastTrx?.metadata?.basePrice || 0);
          if (histBase > 0) {
            contractMonthlyRate = Math.min(contractMonthlyRate, Math.round(histBase));
          }
        }
      }

      expectedRent = contractMonthlyRate * extMonths;
      if (metadata?.includeFacility && propFacilityPrice > 0) {
        expectedFacility = propFacilityPrice;
      }
    } else {
      const periodKey = String(metadata?.period || 'bulanan').toLowerCase();
      const { price: periodRate, monthsFactor } = getRoomPeriodPrice(matchedRoom, propBasePrice, periodKey);
      const occupants = Math.max(1, Number(metadata?.occupants || 1));
      const extraPerPerson = Number(matchedRoom?.additionalCostPerPerson || matchedRoom?.extraOccupantFee || 0);
      const extraFee = occupants > 1 ? Math.round((occupants - 1) * extraPerPerson * monthsFactor) : 0;

      expectedRent = Math.round(periodRate + extraFee);
      if (propFacilityPrice > 0 && prop.additional_fee_starts_from !== 'month_2') {
        expectedFacility = propFacilityPrice;
      }
    }

    const expectedMinTotal = expectedRent + expectedFacility;
    const roundedClient = Math.round(Number(clientAmount || 0));
    if (expectedMinTotal > 0 && roundedClient < Math.round(expectedMinTotal * 0.99)) {
      throw new Error(`Nominal pembayaran (Rp ${roundedClient.toLocaleString('id-ID')}) tidak sesuai dengan tarif resmi properti (minimal Rp ${expectedMinTotal.toLocaleString('id-ID')}).`);
    }

    const finalTotal = Math.max(expectedMinTotal, roundedClient);
    const effectiveFacility = expectedFacility > 0 ? expectedFacility : Math.round(Number(metadata?.facilityAmount || metadata?.composition?.facilityFee || 0));

    return {
      finalAmount: finalTotal,
      rentAmount: Math.max(0, finalTotal - effectiveFacility),
      facilityAmount: effectiveFacility,
      existingOrder: null,
      productDisplayName: productType === 'kost_booking' ? `Booking ${prop.title}` : `Perpanjangan Sewa ${prop.title}`
    };
  }

  throw new Error(`Tipe produk tidak didukung: ${productType}`);
}

export function buildVerifiedItemDetails(params: {
  productId: string;
  productType: string;
  productDisplayName: string;
  finalAmount: number;
  rentAmount: number;
  facilityAmount: number;
  facilityName?: string;
}): Array<{ id: string; price: number; quantity: number; name: string }> {
  const { productId, productType, productDisplayName, finalAmount, rentAmount, facilityAmount, facilityName } = params;
  const totalRounded = Math.round(finalAmount);
  const facRounded = Math.round(facilityAmount);
  const rentRounded = Math.round(rentAmount);

  if (facRounded > 0 && rentRounded > 0 && rentRounded + facRounded === totalRounded && ['kost_booking', 'perpanjangan_sewa', 'rent', 'kost'].includes(productType)) {
    return [
      {
        id: String(productId || 'rent').substring(0, 50),
        price: rentRounded,
        quantity: 1,
        name: String(productDisplayName || 'Sewa Kost').substring(0, 50)
      },
      {
        id: `fac-${String(productId || 'item').substring(0, 40)}`,
        price: facRounded,
        quantity: 1,
        name: String(facilityName || 'Biaya Fasilitas Tambahan').substring(0, 50)
      }
    ];
  }

  return [
    {
      id: String(productId || 'item').substring(0, 50),
      price: totalRounded,
      quantity: 1,
      name: String(productDisplayName || 'Pembayaran RuangSinggah').substring(0, 50)
    }
  ];
}

export interface WithdrawalEligibilityInput {
  requestedAmount: number;
  totalEarnings: number;
  existingWithdrawals: Array<{ status?: string; amount?: number | string }>;
  minimumWithdrawal?: number;
  allowMultiplePending?: boolean;
}

export function validateWithdrawalRequestEligibility(params: WithdrawalEligibilityInput): {
  valid: boolean;
  availableBalance: number;
  hasPendingRequest: boolean;
  reason?: string;
} {
  const minAmt = params.minimumWithdrawal ?? 10000;
  const reqAmt = Math.round(Number(params.requestedAmount || 0));
  const earnings = Math.round(Number(params.totalEarnings || 0));
  const list = Array.isArray(params.existingWithdrawals) ? params.existingWithdrawals : [];

  const hasPendingRequest = list.some(w => String(w?.status || '').toLowerCase() === 'pending');
  const committedAmount = list
    .filter(w => String(w?.status || '').toLowerCase() !== 'rejected')
    .reduce((sum, w) => sum + Math.round(Number(w?.amount || 0)), 0);

  const availableBalance = Math.max(0, earnings - committedAmount);

  if (!Number.isFinite(reqAmt) || reqAmt < minAmt) {
    return {
      valid: false,
      availableBalance,
      hasPendingRequest,
      reason: `Nominal penarikan minimal adalah Rp ${minAmt.toLocaleString('id-ID')}.`
    };
  }

  if (!params.allowMultiplePending && hasPendingRequest) {
    return {
      valid: false,
      availableBalance,
      hasPendingRequest,
      reason: 'Masih ada pengajuan penarikan berstatus Menunggu yang belum selesai diproses Admin.'
    };
  }

  if (reqAmt > availableBalance) {
    return {
      valid: false,
      availableBalance,
      hasPendingRequest,
      reason: `Nominal penarikan (Rp ${reqAmt.toLocaleString('id-ID')}) melebihi saldo tersedia (Rp ${availableBalance.toLocaleString('id-ID')}).`
    };
  }

  return {
    valid: true,
    availableBalance,
    hasPendingRequest
  };
}

export function validateWithdrawalTransition(params: {
  currentStatus: string;
  nextStatus: string;
  transferReference?: string;
  rejectionReason?: string;
}): { valid: boolean; reason?: string } {
  const cur = String(params.currentStatus || '').toLowerCase();
  const next = String(params.nextStatus || '').toLowerCase();

  if (cur !== 'pending') {
    return {
      valid: false,
      reason: `Pengajuan penarikan sudah berstatus "${cur}" dan tidak dapat diproses ulang.`
    };
  }

  if (next !== 'approved' && next !== 'rejected') {
    return {
      valid: false,
      reason: `Status tujuan tidak valid: ${params.nextStatus}`
    };
  }

  if (next === 'approved' && !String(params.transferReference || '').trim()) {
    return {
      valid: false,
      reason: 'Nomor referensi / bukti transfer wajib diisi sebelum menyetujui pencairan.'
    };
  }

  if (next === 'rejected' && !String(params.rejectionReason || '').trim()) {
    return {
      valid: false,
      reason: 'Alasan penolakan wajib diisi agar pemohon mengetahui tindak lanjutnya.'
    };
  }

  return { valid: true };
}

export interface VerifiedUserContext {
  id: string;
  email?: string;
  role: string;
  isAdmin: boolean;
}

/**
 * Verifies a Supabase Bearer JWT for any authenticated user and returns their role context.
 * Sends 401/500 directly on `res` and returns null if unauthorized.
 */
export async function requireVerifiedUser(
  req: any,
  res: any,
  supabase: any
): Promise<VerifiedUserContext | null> {
  if (!supabase) {
    res.status(500).send({ message: 'Database client not available.' });
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).send({ message: 'Unauthorized: Missing Bearer token.' });
    return null;
  }

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    const authUser = authData?.user;
    if (authError || !authUser?.id) {
      res.status(401).send({ message: 'Unauthorized: Invalid or expired session token.' });
      return null;
    }

    const { data: userRow } = await supabase
      .from('users')
      .select('id, email, role, is_admin')
      .eq('id', authUser.id)
      .maybeSingle();

    const isAdmin = userRow?.role === 'admin' || userRow?.is_admin === true;
    return {
      id: authUser.id,
      email: userRow?.email || authUser.email,
      role: isAdmin ? 'admin' : String(userRow?.role || 'user').toLowerCase(),
      isAdmin
    };
  } catch (err: any) {
    console.error('requireVerifiedUser error:', err?.message || err);
    res.status(401).send({ message: 'Unauthorized: Token verification failed.' });
    return null;
  }
}

export function getClientIp(req: any): string {
  const cfIp = req?.headers?.['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'unknown').trim();
}

const rateLimitBuckets = new Map<string, number[]>();

export function resetRateLimitStore(): void {
  rateLimitBuckets.clear();
}

/**
 * In-memory sliding-window rate limiter per container instance.
 * Acts as a burst guard alongside upstream Cloudflare WAF rate limits.
 */
export function checkInMemoryRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const { key, maxRequests, windowMs } = params;
  const now = params.nowMs ?? Date.now();
  const cutoff = now - windowMs;

  if (rateLimitBuckets.size > 5000) {
    for (const [k, stamps] of rateLimitBuckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) rateLimitBuckets.delete(k);
      else rateLimitBuckets.set(k, fresh);
    }
  }

  const existing = (rateLimitBuckets.get(key) || []).filter((t) => t > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitBuckets.set(key, existing);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  existing.push(now);
  rateLimitBuckets.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.length),
    retryAfterSeconds: 0
  };
}

export async function verifyTurnstileToken(params: {
  token?: unknown;
  remoteIp?: string;
  secretKey?: string;
  fetchFn?: typeof fetch;
}): Promise<{ ok: boolean; skipped: boolean; reason?: string; errorCodes?: string[] }> {
  const secret = String(params.secretKey || '').trim();
  if (!secret) {
    // Graceful skip when TURNSTILE_SECRET_KEY is not yet configured in environment
    return { ok: true, skipped: true };
  }

  const token = typeof params.token === 'string' ? params.token.trim() : '';
  if (!token) {
    return {
      ok: false,
      skipped: false,
      reason: 'Verifikasi keamanan (CAPTCHA) wajib diselesaikan terlebih dahulu.'
    };
  }

  const doFetch = params.fetchFn || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const body = new URLSearchParams();
    body.set('secret', secret);
    body.set('response', token);
    if (params.remoteIp && params.remoteIp !== 'unknown') {
      body.set('remoteip', params.remoteIp);
    }

    const resp = await doFetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: controller.signal
    });

    if (!resp.ok) {
      return {
        ok: false,
        skipped: false,
        reason: 'Gagal memverifikasi CAPTCHA ke server keamanan. Silakan coba lagi.'
      };
    }

    const data: any = await resp.json().catch(() => ({}));
    if (data?.success === true) {
      return { ok: true, skipped: false };
    }

    return {
      ok: false,
      skipped: false,
      reason: 'Verifikasi CAPTCHA tidak valid atau sudah kadaluarsa. Silakan muat ulang verifikasi.',
      errorCodes: Array.isArray(data?.['error-codes']) ? data['error-codes'] : undefined
    };
  } catch (err: any) {
    console.error('Turnstile siteverify error:', err?.message || err);
    return {
      ok: false,
      skipped: false,
      reason: 'Koneksi verifikasi keamanan terputus. Silakan coba beberapa saat lagi.'
    };
  } finally {
    clearTimeout(timer);
  }
}

const ALLOWED_AUTH_EMAIL_TYPES = new Set(['signup', 'magiclink', 'recovery']);
const TRUSTED_REDIRECT_HOSTS = new Set([
  'ruangsinggah.id',
  'www.ruangsinggah.id',
  'ruangsinggahid-3afb2.web.app',
  'ruangsinggahid-3afb2.firebaseapp.com',
  'localhost',
  '127.0.0.1'
]);

export function sanitizeAuthSignupRequest(rawBody: any): {
  valid: boolean;
  reason?: string;
  type?: 'signup' | 'magiclink' | 'recovery';
  email?: string;
  redirectTo?: string;
  safeMetadata?: Record<string, any>;
} {
  const type = String(rawBody?.type || '').trim().toLowerCase();
  if (!ALLOWED_AUTH_EMAIL_TYPES.has(type)) {
    return { valid: false, reason: 'Tipe permintaan autentikasi tidak diizinkan.' };
  }

  const email = String(rawBody?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, reason: 'Format alamat email tidak valid.' };
  }

  let redirectTo = 'https://ruangsinggah.id/login';
  if (rawBody?.redirectTo) {
    try {
      const parsed = new URL(String(rawBody.redirectTo).trim());
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      const validProtocol = parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:');
      if (!validProtocol || !TRUSTED_REDIRECT_HOSTS.has(host)) {
        return { valid: false, reason: 'Domain URL redirect tidak diizinkan.' };
      }
      redirectTo = parsed.toString();
    } catch {
      return { valid: false, reason: 'Format URL redirect tidak valid.' };
    }
  }

  const rawMeta = rawBody?.metadata && typeof rawBody.metadata === 'object' ? rawBody.metadata : {};
  const requestedRole = String(rawMeta.role || '').trim().toLowerCase();
  // Explicitly restrict self-registered role to 'user' or 'owner' only (never admin/agent)
  const safeRole = requestedRole === 'owner' ? 'owner' : 'user';

  const safeMetadata: Record<string, any> = {
    role: safeRole,
    whatsapp_verified: false
  };
  if (typeof rawMeta.full_name === 'string' && rawMeta.full_name.trim()) {
    safeMetadata.full_name = rawMeta.full_name.trim().slice(0, 120);
  }
  if (typeof rawMeta.name === 'string' && rawMeta.name.trim()) {
    safeMetadata.name = rawMeta.name.trim().slice(0, 120);
  }
  if (typeof rawMeta.phone === 'string' && rawMeta.phone.trim()) {
    safeMetadata.phone = rawMeta.phone.trim().slice(0, 25);
  }
  if (safeRole === 'owner' && typeof rawMeta.referred_by === 'string' && rawMeta.referred_by.trim()) {
    safeMetadata.referred_by = rawMeta.referred_by.trim().slice(0, 40).toUpperCase();
  }

  return {
    valid: true,
    type: type as 'signup' | 'magiclink' | 'recovery',
    email,
    redirectTo,
    safeMetadata
  };
}

export function isAllowedMapShortUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (host === 'maps.app.goo.gl') return true;
    if (host === 'goo.gl') return path.startsWith('/maps');
    if (
      host === 'maps.google.com' ||
      host === 'www.google.com' ||
      host === 'google.com' ||
      host === 'maps.google.co.id' ||
      host === 'www.google.co.id'
    ) {
      return path.startsWith('/maps') || host.startsWith('maps.google.');
    }
    return false;
  } catch {
    return false;
  }
}


