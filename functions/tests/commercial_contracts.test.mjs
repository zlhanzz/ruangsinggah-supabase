import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  verifyMidtransSignature,
  verifyWebhookAmountMatch,
  resolveAuthoritativePaymentAmount,
  buildVerifiedItemDetails,
  validateWithdrawalRequestEligibility,
  validateWithdrawalTransition,
  sanitizeAuthSignupRequest,
  isAllowedMapShortUrl,
  checkInMemoryRateLimit,
  resetRateLimitStore,
  verifyTurnstileToken
} from '../lib/securityHelpers.js';

function makeMockSupabase({
  dbPrice = 150000,
  kmPrice = 250000,
  surveyPrice = 70000,
  surveyDiscountPrice = 50000,
  hasActiveDbMember = false,
  roomPrice = 1500000,
  additionalFee = 200000,
  existingPendingBillAmount = 500000
} = {}) {
  return {
    from(table) {
      const state = { table, filters: {} };
      const resolveQuery = () => {
        if (table === 'available_databases') {
          return { data: { price: dbPrice, area: 'Sleman', campus: 'UGM' }, error: null };
        }
        if (table === 'kostmanager_packages') {
          return { data: { price: kmPrice, label: '12 Bulan' }, error: null };
        }
        if (table === 'app_settings') {
          return { data: { value: { price: surveyPrice, discount_price: surveyDiscountPrice } }, error: null };
        }
        if (table === 'properties') {
          return {
            data: {
              id: state.filters.id,
              title: 'Kost Mawar',
              price: roomPrice,
              additional_fee_price: additionalFee,
              additional_fee_starts_from: 'month_1',
              room_types: [{ id: 'rt-1', name: 'Deluxe', price: roomPrice }]
            },
            error: null
          };
        }
        if (table === 'transactions' && state.filters.product_type === 'database') {
          return { data: hasActiveDbMember ? [{ id: 'db-trx-1', status: 'paid' }] : [], error: null };
        }
        if (table === 'transactions' && Array.isArray(state.filters.id)) {
          return {
            data: state.filters.id.map((id) => ({
              id,
              amount: existingPendingBillAmount,
              user_id: state.filters.user_id,
              status: 'pending'
            })),
            error: null
          };
        }
        return { data: null, error: null };
      };
      const chain = {
        select() { return chain; },
        eq(k, v) { state.filters[k] = v; return chain; },
        in(k, v) { state.filters[k] = v; return chain; },
        order() { return chain; },
        limit() { return chain; },
        async single() { return resolveQuery(); },
        async maybeSingle() { return resolveQuery(); },
        then(resolve) { return resolve(resolveQuery()); }
      };
      return chain;
    }
  };
}

test('Midtrans SHA-512 webhook signature validation', () => {
  const serverKey = 'SB-Mid-server-TESTKEY123';
  const orderId = 'trx-123-999999';
  const statusCode = '200';
  const grossAmount = '1500000.00';
  const validSig = crypto
    .createHash('sha512')
    .update(orderId + statusCode + grossAmount + serverKey)
    .digest('hex');

  assert.equal(verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey: validSig, serverKey }), true);
  assert.equal(verifyMidtransSignature({ orderId, statusCode, grossAmount: '10000.00', signatureKey: validSig, serverKey }), false);
  assert.equal(verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey: 'deadbeef', serverKey }), false);
});

test('Webhook gross_amount reconciliation against DB total', () => {
  assert.equal(verifyWebhookAmountMatch(1500000, 1500000), true);
  assert.equal(verifyWebhookAmountMatch(1500005, 1500000), true);
  assert.equal(verifyWebhookAmountMatch(10000, 1500000), false);
});

test('Authoritative server-side pricing resists client amount & discount spoofing', async () => {
  const uid = '00000000-0000-0000-0000-000000000001';
  const propId = '11111111-1111-1111-1111-111111111111';
  const billId = '22222222-2222-2222-2222-222222222222';

  const dbRes = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ dbPrice: 150000 }),
    productType: 'database',
    productId: 'db-1',
    userId: uid,
    clientAmount: 1000,
    metadata: {}
  });
  assert.equal(dbRes.finalAmount, 150000);

  const kmRes = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ kmPrice: 250000 }),
    productType: 'kostmanager',
    productId: 'pkg-1',
    userId: uid,
    clientAmount: 5000,
    metadata: { duration_months: 12 }
  });
  assert.equal(kmRes.finalAmount, 250000);

  const nonMemberSurvey = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ surveyPrice: 70000, surveyDiscountPrice: 50000, hasActiveDbMember: false }),
    productType: 'survey',
    productId: 'srv-1',
    userId: uid,
    clientAmount: 35000,
    metadata: { kostList: [{ source: 'database' }] }
  });
  assert.equal(nonMemberSurvey.finalAmount, 50000);

  const memberSurvey = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ surveyPrice: 70000, surveyDiscountPrice: 50000, hasActiveDbMember: true }),
    productType: 'survey',
    productId: 'srv-1',
    userId: uid,
    clientAmount: 35000,
    metadata: { kostList: [{ source: 'database' }] }
  });
  assert.equal(memberSurvey.finalAmount, 35000);

  await assert.rejects(
    resolveAuthoritativePaymentAmount({
      supabase: makeMockSupabase({ roomPrice: 1500000, additionalFee: 200000 }),
      productType: 'kost_booking',
      productId: propId,
      userId: uid,
      clientAmount: 10000,
      metadata: { roomTypeId: 'rt-1', period: 'bulanan' }
    }),
    /tidak sesuai dengan tarif resmi/
  );

  const validBooking = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ roomPrice: 1500000, additionalFee: 200000 }),
    productType: 'kost_booking',
    productId: propId,
    userId: uid,
    clientAmount: 1700000,
    metadata: { roomTypeId: 'rt-1', period: 'bulanan' }
  });
  assert.equal(validBooking.finalAmount, 1700000);

  const items = buildVerifiedItemDetails({
    productId: propId,
    productType: 'kost_booking',
    finalAmount: validBooking.finalAmount,
    rentAmount: validBooking.rentAmount,
    facilityAmount: validBooking.facilityAmount,
    productDisplayName: validBooking.productDisplayName,
    facilityName: 'Kebersihan & WiFi'
  });
  assert.equal(items.reduce((s, i) => s + i.price * i.quantity, 0), 1700000);

  const billBundle = await resolveAuthoritativePaymentAmount({
    supabase: makeMockSupabase({ existingPendingBillAmount: 500000 }),
    productType: 'perpanjangan_sewa',
    productId: propId,
    userId: uid,
    clientAmount: 1000,
    metadata: {
      billPayment: true,
      pendingBills: [{ id: billId, isRent: true, amount: 1000 }]
    }
  });
  assert.equal(billBundle.finalAmount, 500000);
});

test('Withdrawal eligibility blocks overdraw, below-minimum, and duplicate pending requests', () => {
  const belowMin = validateWithdrawalRequestEligibility({
    requestedAmount: 5000,
    totalEarnings: 500000,
    existingWithdrawals: []
  });
  assert.equal(belowMin.valid, false);

  const dupPending = validateWithdrawalRequestEligibility({
    requestedAmount: 100000,
    totalEarnings: 500000,
    existingWithdrawals: [{ status: 'pending', amount: 100000 }]
  });
  assert.equal(dupPending.valid, false);
  assert.equal(dupPending.hasPendingRequest, true);

  const overdraw = validateWithdrawalRequestEligibility({
    requestedAmount: 300000,
    totalEarnings: 500000,
    existingWithdrawals: [{ status: 'approved', amount: 250000 }]
  });
  assert.equal(overdraw.valid, false);
  assert.equal(overdraw.availableBalance, 250000);

  const valid = validateWithdrawalRequestEligibility({
    requestedAmount: 250000,
    totalEarnings: 500000,
    existingWithdrawals: [
      { status: 'approved', amount: 250000 },
      { status: 'rejected', amount: 150000 }
    ]
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.availableBalance, 250000);
});

test('Withdrawal state machine enforces one-way transition & mandatory audit fields', () => {
  assert.equal(
    validateWithdrawalTransition({ currentStatus: 'pending', nextStatus: 'approved', transferReference: '' }).valid,
    false
  );
  assert.equal(
    validateWithdrawalTransition({ currentStatus: 'pending', nextStatus: 'rejected', rejectionReason: '' }).valid,
    false
  );
  assert.equal(
    validateWithdrawalTransition({
      currentStatus: 'pending',
      nextStatus: 'approved',
      transferReference: 'BCA-20261130-001'
    }).valid,
    true
  );
  assert.equal(
    validateWithdrawalTransition({
      currentStatus: 'approved',
      nextStatus: 'rejected',
      rejectionReason: 'Reversal attempt'
    }).valid,
    false
  );
  assert.equal(
    validateWithdrawalTransition({
      currentStatus: 'approved',
      nextStatus: 'approved',
      transferReference: 'BCA-20261130-002'
    }).valid,
    false
  );
});

test('Auth signup sanitization blocks role privilege escalation and open redirects', () => {
  const adminAttempt = sanitizeAuthSignupRequest({
    type: 'signup',
    email: 'Hacker@Example.com',
    redirectTo: 'https://ruangsinggah.id/login?verified=true',
    metadata: { role: 'admin', is_admin: true, full_name: 'Attacker' }
  });
  assert.equal(adminAttempt.valid, true);
  assert.equal(adminAttempt.safeMetadata.role, 'user');
  assert.equal(adminAttempt.safeMetadata.is_admin, undefined);

  const validOwner = sanitizeAuthSignupRequest({
    type: 'signup',
    email: 'owner@ruangsinggah.id',
    redirectTo: 'https://ruangsinggah.id/login?verified=true&role=owner',
    metadata: { role: 'owner', referred_by: 'abc123' }
  });
  assert.equal(validOwner.valid, true);
  assert.equal(validOwner.safeMetadata.role, 'owner');
  assert.equal(validOwner.safeMetadata.referred_by, 'ABC123');

  const evilRedirect = sanitizeAuthSignupRequest({
    type: 'recovery',
    email: 'victim@ruangsinggah.id',
    redirectTo: 'https://evil-phishing.com/steal-token'
  });
  assert.equal(evilRedirect.valid, false);

  const unsupportedType = sanitizeAuthSignupRequest({
    type: 'invite',
    email: 'victim@ruangsinggah.id'
  });
  assert.equal(unsupportedType.valid, false);
});

test('SSRF allowlist only permits official HTTPS Google Maps URLs', () => {
  assert.equal(isAllowedMapShortUrl('https://maps.app.goo.gl/AbCdEf123'), true);
  assert.equal(isAllowedMapShortUrl('https://goo.gl/maps/XYZ'), true);
  assert.equal(isAllowedMapShortUrl('https://www.google.com/maps/place/Makassar'), true);

  assert.equal(isAllowedMapShortUrl('http://127.0.0.1:8080/admin'), false);
  assert.equal(isAllowedMapShortUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedMapShortUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedMapShortUrl('https://evil.com/maps'), false);
  assert.equal(isAllowedMapShortUrl('https://www.google.com/search?q=test'), false);
});

test('In-memory sliding-window rate limiter enforces burst limits and resets cleanly', () => {
  resetRateLimitStore();
  const key = 'test:ip:1.2.3.4';
  assert.equal(checkInMemoryRateLimit({ key, maxRequests: 2, windowMs: 60000, nowMs: 1000 }).allowed, true);
  assert.equal(checkInMemoryRateLimit({ key, maxRequests: 2, windowMs: 60000, nowMs: 2000 }).allowed, true);

  const blocked = checkInMemoryRateLimit({ key, maxRequests: 2, windowMs: 60000, nowMs: 3000 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 58);

  const afterWindow = checkInMemoryRateLimit({ key, maxRequests: 2, windowMs: 60000, nowMs: 65000 });
  assert.equal(afterWindow.allowed, true);
});

test('Cloudflare Turnstile verifier skips gracefully when unconfigured and validates when configured', async () => {
  const unconfigured = await verifyTurnstileToken({ token: '', secretKey: '' });
  assert.equal(unconfigured.ok, true);
  assert.equal(unconfigured.skipped, true);

  const missingToken = await verifyTurnstileToken({ token: '', secretKey: '0xSECRET' });
  assert.equal(missingToken.ok, false);

  const mockSuccessFetch = async () => ({
    ok: true,
    json: async () => ({ success: true })
  });
  const valid = await verifyTurnstileToken({
    token: 'tok-valid',
    remoteIp: '1.2.3.4',
    secretKey: '0xSECRET',
    fetchFn: mockSuccessFetch
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.skipped, false);

  const mockFailFetch = async () => ({
    ok: true,
    json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] })
  });
  const rejected = await verifyTurnstileToken({
    token: 'tok-bad',
    secretKey: '0xSECRET',
    fetchFn: mockFailFetch
  });
  assert.equal(rejected.ok, false);
});
