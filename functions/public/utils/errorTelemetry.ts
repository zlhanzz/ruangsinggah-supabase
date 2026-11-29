import { supabase } from '../supabase';

export type ErrorSeverity = 'warning' | 'error' | 'critical';

export interface ClientErrorPayload {
  source: string;
  severity?: ErrorSeverity;
  message: string;
  stack?: string;
  route?: string;
  metadata?: Record<string, any>;
}

const reportedSignatures = new Map<string, number>();
let sessionReportCount = 0;
const MAX_SESSION_REPORTS = 15;
const DEDUP_WINDOW_MS = 10000;

/**
 * Reports production client-side errors to public.client_error_logs
 * with deduplication and session rate limiting so retry loops never flood DB.
 */
export async function reportClientError(payload: ClientErrorPayload): Promise<void> {
  try {
    if (sessionReportCount >= MAX_SESSION_REPORTS) return;

    const cleanMessage = String(payload.message || 'Unknown client error').trim().slice(0, 800);
    if (!cleanMessage) return;

    const cleanSource = String(payload.source || 'frontend').slice(0, 100);
    const sig = `${cleanSource}:${cleanMessage.slice(0, 120)}`;
    const now = Date.now();
    const lastSent = reportedSignatures.get(sig) || 0;
    if (now - lastSent < DEDUP_WINDOW_MS) return;

    reportedSignatures.set(sig, now);
    sessionReportCount += 1;

    const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const uid = sessionData?.session?.user?.id || null;

    await supabase.from('client_error_logs').insert([{
      user_id: uid,
      source: cleanSource,
      severity: payload.severity || 'error',
      message: cleanMessage,
      stack_trace: payload.stack ? String(payload.stack).slice(0, 3000) : null,
      route: payload.route || (typeof window !== 'undefined' ? window.location.pathname + window.location.search : ''),
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : '',
      metadata: payload.metadata || {}
    }]);
  } catch {
    // Telemetry must never trigger cascading runtime failures
  }
}

/**
 * Installs lightweight global listeners for unhandled errors and rejected promises.
 */
export function installGlobalErrorTelemetry(): () => void {
  if (typeof window === 'undefined') return () => {};

  const onError = (event: ErrorEvent) => {
    const msg = event?.message || event?.error?.message;
    if (!msg || /ResizeObserver loop/i.test(msg)) return;
    void reportClientError({
      source: 'window.onerror',
      severity: 'error',
      message: msg,
      stack: event?.error?.stack || `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event?.reason;
    const msg = typeof reason === 'string'
      ? reason
      : (reason?.message || 'Unhandled Promise Rejection');
    if (!msg || /AbortError|The user aborted a request/i.test(msg)) return;
    void reportClientError({
      source: 'unhandledrejection',
      severity: 'warning',
      message: msg,
      stack: reason?.stack || ''
    });
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}
