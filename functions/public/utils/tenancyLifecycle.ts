import { getCurrentDate, parseDateSafely } from './timeUtils';

export type TenancyPhase =
    | 'PRE_ARRIVAL'
    | 'READY_FOR_CHECKIN'
    | 'ACTIVE_LEASE'
    | 'CHECKED_OUT'
    | 'NON_ACTIVE';

export interface TenancyLifecycleResult {
    phase: TenancyPhase;
    isSurveyOccupant: boolean;
    isHandoverDone: boolean;
    isManualHandover: boolean;
    isAutoActivated: boolean;
    isPreArrival: boolean;
    isReadyForCheckIn: boolean;
    isUpcoming: boolean;
    isActiveLease: boolean;
    isCheckedOut: boolean;
    daysUntilArrival: number | null;
    startDateStr: string | null;
    needsDbAutoActivateSync: boolean;
    effectiveActivationIso: string | null;
}

export const toLocalDateStr = (d: Date): string => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/**
 * Single Source of Truth untuk mengevaluasi fase siklus hunian sewa (Tenancy Lifecycle).
 * Menggabungkan alur Hybrid:
 * 1. PRE_ARRIVAL (today < start_date): Menunggu tanggal masuk, mengunci kuota kamar, belum terhitung Penghuni Aktif.
 * 2. READY_FOR_CHECKIN (Hari-H): Siap Check-in manual oleh penyewa/pemilik, belum terhitung Penghuni Aktif.
 * 3. ACTIVE_LEASE: Aktif karena check-in manual, penghuni survey KostManager, atau Auto-Activate (lewat Hari-H / >14:00 paket harian).
 * 4. CHECKED_OUT: Masa sewa selesai / telah keluar.
 */
export function resolveTenancyLifecycle(
    record: any,
    nowDate: Date = getCurrentDate()
): TenancyLifecycleResult {
    const rawMeta = record?.metadata;
    const meta = typeof rawMeta === 'string'
        ? (() => { try { return JSON.parse(rawMeta); } catch { return {}; } })()
        : (rawMeta || {});
    const trxMetaRaw = record?.last_transaction?.metadata;
    const trxMeta = typeof trxMetaRaw === 'string'
        ? (() => { try { return JSON.parse(trxMetaRaw); } catch { return {}; } })()
        : (trxMetaRaw || {});
    const combinedMeta = { ...trxMeta, ...meta };

    const rawStatus = String(record?.status || combinedMeta.status || '').toUpperCase();
    const isCheckedOut = Boolean(
        record?.is_checked_out ||
        rawStatus === 'CHECKED_OUT' ||
        combinedMeta.resident_status === 'CHECKED_OUT' ||
        combinedMeta.checkout_at
    );

    const isSurveyOccupant = Boolean(
        record?.isSurveyOccupant ||
        record?.is_survey_occupant ||
        combinedMeta.isSurveyOccupant ||
        combinedMeta.is_survey_occupant ||
        String(record?.id || '').startsWith('survey-')
    );

    const isNonActiveBooking = Boolean(
        ['PENDING', 'PENDING_APPROVAL', 'AWAITING_PAYMENT', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(rawStatus)
    );

    const checkedInBy = combinedMeta.checked_in_by || record?.checked_in_by || null;
    const isSystemStamped = Boolean(combinedMeta.auto_activated || checkedInBy === 'system');
    const hasCheckInStamp = Boolean(
        combinedMeta.actual_checkin_at ||
        combinedMeta.handover_confirmed ||
        record?.actual_checkin_at ||
        record?.handover_confirmed ||
        record?.is_checked_in
    );

    const startRaw =
        record?.start_date ||
        record?.moveInDate ||
        record?.move_in_date ||
        record?.startDate ||
        combinedMeta.startDate ||
        combinedMeta.move_in_date ||
        null;

    const startDateObj = parseDateSafely(startRaw);
    const todayNorm = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const todayStr = toLocalDateStr(todayNorm);

    let startDateStr: string | null = null;
    let daysUntilArrival: number | null = null;
    if (startDateObj) {
        const startNorm = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate());
        startDateStr = toLocalDateStr(startNorm);
        daysUntilArrival = Math.ceil((startNorm.getTime() - todayNorm.getTime()) / (1000 * 60 * 60 * 24));
    }

    if (isCheckedOut) {
        return {
            phase: 'CHECKED_OUT',
            isSurveyOccupant,
            isHandoverDone: true,
            isManualHandover: Boolean(hasCheckInStamp && !isSystemStamped && !isSurveyOccupant),
            isAutoActivated: isSystemStamped,
            isPreArrival: false,
            isReadyForCheckIn: false,
            isUpcoming: false,
            isActiveLease: false,
            isCheckedOut: true,
            daysUntilArrival,
            startDateStr,
            needsDbAutoActivateSync: false,
            effectiveActivationIso: null
        };
    }

    if (isNonActiveBooking) {
        return {
            phase: 'NON_ACTIVE',
            isSurveyOccupant,
            isHandoverDone: false,
            isManualHandover: false,
            isAutoActivated: false,
            isPreArrival: false,
            isReadyForCheckIn: false,
            isUpcoming: false,
            isActiveLease: false,
            isCheckedOut: false,
            daysUntilArrival,
            startDateStr,
            needsDbAutoActivateSync: false,
            effectiveActivationIso: null
        };
    }

    if (isSurveyOccupant || hasCheckInStamp) {
        return {
            phase: 'ACTIVE_LEASE',
            isSurveyOccupant,
            isHandoverDone: true,
            isManualHandover: Boolean(!isSurveyOccupant && hasCheckInStamp && !isSystemStamped),
            isAutoActivated: isSystemStamped,
            isPreArrival: false,
            isReadyForCheckIn: false,
            isUpcoming: false,
            isActiveLease: true,
            isCheckedOut: false,
            daysUntilArrival,
            startDateStr,
            needsDbAutoActivateSync: false,
            effectiveActivationIso: combinedMeta.actual_checkin_at || record?.actual_checkin_at || null
        };
    }

    const periodRaw = String(record?.period || combinedMeta.period || combinedMeta.periodLabel || '').toLowerCase();
    const isDaily = periodRaw.includes('harian') || periodRaw === 'day';

    // Evaluasi aturan Auto-Activate:
    // - Paket reguler (mingguan/bulanan/tahunan): otomatis aktif mulai H+1 (todayStr > startDateStr)
    // - Paket harian: otomatis aktif di Hari-H setelah jam check-in 14:00 atau H+1
    const isPastArrivalDate = Boolean(startDateStr && todayStr > startDateStr);
    const isDailyPastCheckInHour = Boolean(isDaily && startDateStr && todayStr === startDateStr && nowDate.getHours() >= 14);
    const shouldAutoActivate = Boolean(isPastArrivalDate || isDailyPastCheckInHour);

    if (shouldAutoActivate) {
        const effectiveActivationIso = startDateStr
            ? `${startDateStr}T14:00:00.000Z`
            : nowDate.toISOString();
        return {
            phase: 'ACTIVE_LEASE',
            isSurveyOccupant: false,
            isHandoverDone: true,
            isManualHandover: false,
            isAutoActivated: true,
            isPreArrival: false,
            isReadyForCheckIn: false,
            isUpcoming: false,
            isActiveLease: true,
            isCheckedOut: false,
            daysUntilArrival,
            startDateStr,
            needsDbAutoActivateSync: true,
            effectiveActivationIso
        };
    }

    // Jika Hari-H tiba namun belum check-in manual dan belum masuk auto-activate
    if (startDateStr && todayStr === startDateStr) {
        return {
            phase: 'READY_FOR_CHECKIN',
            isSurveyOccupant: false,
            isHandoverDone: false,
            isManualHandover: false,
            isAutoActivated: false,
            isPreArrival: false,
            isReadyForCheckIn: true,
            isUpcoming: true,
            isActiveLease: false,
            isCheckedOut: false,
            daysUntilArrival: 0,
            startDateStr,
            needsDbAutoActivateSync: false,
            effectiveActivationIso: null
        };
    }

    // Default: Masih sebelum tanggal masuk (PRE_ARRIVAL)
    return {
        phase: 'PRE_ARRIVAL',
        isSurveyOccupant: false,
        isHandoverDone: false,
        isManualHandover: false,
        isAutoActivated: false,
        isPreArrival: true,
        isReadyForCheckIn: false,
        isUpcoming: true,
        isActiveLease: false,
        isCheckedOut: false,
        daysUntilArrival,
        startDateStr,
        needsDbAutoActivateSync: false,
        effectiveActivationIso: null
    };
}

