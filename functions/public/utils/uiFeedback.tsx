import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
  duration?: number;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'primary' | 'danger' | 'warning';
}

export interface PromptOptions {
  title: string;
  message: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  presets?: string[];
  required?: boolean;
  warningBanner?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'primary' | 'danger' | 'warning';
}

type ConfirmState = (ConfirmOptions & { resolve: (val: boolean) => void }) | null;
type PromptState = (PromptOptions & { resolve: (val: string | null) => void }) | null;

type Listener = {
  onToast: (item: ToastItem) => void;
  onConfirm: (state: NonNullable<ConfirmState>) => void;
  onPrompt: (state: NonNullable<PromptState>) => void;
};

let activeListener: Listener | null = null;
const pendingToasts: ToastItem[] = [];

const emitToast = (variant: ToastVariant, message: string, title?: string, duration?: number) => {
  const item: ToastItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    message,
    variant,
    duration: duration ?? (variant === 'error' || variant === 'warning' ? 5200 : 3800),
  };
  if (activeListener) {
    activeListener.onToast(item);
  } else {
    pendingToasts.push(item);
  }
};

export const showToast = {
  success: (message: string, title?: string) => emitToast('success', message, title),
  error: (message: string, title?: string) => emitToast('error', message, title),
  warning: (message: string, title?: string) => emitToast('warning', message, title),
  info: (message: string, title?: string) => emitToast('info', message, title),
};

export const showConfirm = (options: ConfirmOptions): Promise<boolean> => {
  if (!activeListener) {
    return Promise.resolve(window.confirm(options.message));
  }
  return new Promise<boolean>((resolve) => {
    activeListener!.onConfirm({ ...options, resolve });
  });
};

export const showPromptDialog = (options: PromptOptions): Promise<string | null> => {
  if (!activeListener) {
    return Promise.resolve(window.prompt(options.message, options.defaultValue || ''));
  }
  return new Promise<string | null>((resolve) => {
    activeListener!.onPrompt({ ...options, resolve });
  });
};

const TOAST_STYLES: Record<ToastVariant, { bg: string; iconBg: string; text: string; icon: React.ReactNode }> = {
  success: {
    bg: 'bg-white border-emerald-200 shadow-emerald-950/10',
    iconBg: 'bg-emerald-100 text-emerald-600',
    text: 'text-emerald-950',
    icon: <CheckCircle2 size={18} />,
  },
  error: {
    bg: 'bg-white border-rose-200 shadow-rose-950/10',
    iconBg: 'bg-rose-100 text-rose-600',
    text: 'text-rose-950',
    icon: <AlertCircle size={18} />,
  },
  warning: {
    bg: 'bg-white border-amber-200 shadow-amber-950/10',
    iconBg: 'bg-amber-100 text-amber-600',
    text: 'text-amber-950',
    icon: <AlertTriangle size={18} />,
  },
  info: {
    bg: 'bg-white border-blue-200 shadow-blue-950/10',
    iconBg: 'bg-blue-100 text-blue-600',
    text: 'text-blue-950',
    icon: <Info size={18} />,
  },
};

export const GlobalFeedbackHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [promptState, setPromptState] = useState<PromptState>(null);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState('');

  useEffect(() => {
    activeListener = {
      onToast: (item) => {
        setToasts((prev) => [...prev.slice(-3), item]);
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== item.id));
        }, item.duration || 4000);
      },
      onConfirm: (state) => {
        setConfirmState(state);
      },
      onPrompt: (state) => {
        setPromptValue(state.defaultValue || '');
        setPromptError('');
        setPromptState(state);
      },
    };

    if (pendingToasts.length > 0) {
      const queued = [...pendingToasts];
      pendingToasts.length = 0;
      queued.forEach((item) => activeListener?.onToast(item));
    }

    return () => {
      activeListener = null;
    };
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmState) {
        confirmState.resolve(false);
        setConfirmState(null);
      } else if (promptState) {
        promptState.resolve(null);
        setPromptState(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmState, promptState]);

  const handleConfirmClose = (accepted: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(accepted);
    setConfirmState(null);
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptState) return;
    const trimmed = promptValue.trim();
    if (promptState.required !== false && !trimmed) {
      setPromptError('Catatan / alasan wajib diisi.');
      return;
    }
    promptState.resolve(trimmed);
    setPromptState(null);
  };

  const handlePromptCancel = () => {
    if (!promptState) return;
    promptState.resolve(null);
    setPromptState(null);
  };

  return (
    <>
      {/* Non-Blocking Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 right-4 z-[9998] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        >
          {toasts.map((t) => {
            const style = TOAST_STYLES[t.variant];
            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl border shadow-xl animate-in slide-in-from-top-2 fade-in duration-200 ${style.bg}`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${style.iconBg}`}>
                  {style.icon}
                </div>
                <div className="flex-1 min-w-0">
                  {t.title && (
                    <p className={`text-xs font-black uppercase tracking-wider mb-0.5 ${style.text}`}>
                      {t.title}
                    </p>
                  )}
                  <p className="text-xs font-semibold text-gray-700 leading-relaxed break-words">
                    {t.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                  aria-label="Tutup notifikasi"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => handleConfirmClose(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-gray-100 p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  confirmState.variant === 'danger'
                    ? 'bg-rose-100 text-rose-600'
                    : confirmState.variant === 'warning'
                      ? 'bg-amber-100 text-amber-600'
                      : 'bg-orange-100 text-orange-600'
                }`}
              >
                {confirmState.variant === 'danger' ? (
                  <ShieldAlert size={22} />
                ) : confirmState.variant === 'warning' ? (
                  <AlertTriangle size={22} />
                ) : (
                  <HelpCircle size={22} />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-black text-gray-900 tracking-tight leading-snug">
                  {confirmState.title}
                </h3>
                <p className="text-xs font-medium text-gray-600 leading-relaxed mt-1.5 whitespace-pre-line">
                  {confirmState.message}
                </p>
              </div>
            </div>

            {confirmState.details && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 leading-relaxed">
                {confirmState.details}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-bold transition-colors cursor-pointer"
              >
                {confirmState.cancelText || 'Batal'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`px-5 py-2.5 rounded-xl text-white text-xs font-black uppercase tracking-wider shadow-md transition-all active:scale-95 cursor-pointer ${
                  confirmState.variant === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/20'
                    : confirmState.variant === 'warning'
                      ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/20'
                      : 'bg-orange-500 hover:bg-orange-600 shadow-orange-500/20'
                }`}
              >
                {confirmState.confirmText || 'Ya, Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Prompt / Reason Modal */}
      {promptState && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={handlePromptCancel}
        >
          <form
            onSubmit={handlePromptSubmit}
            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-gray-100 p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                    promptState.variant === 'danger'
                      ? 'bg-rose-100 text-rose-600'
                      : promptState.variant === 'warning'
                        ? 'bg-amber-100 text-amber-600'
                        : 'bg-orange-100 text-orange-600'
                  }`}
                >
                  <ShieldAlert size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900 tracking-tight leading-snug">
                    {promptState.title}
                  </h3>
                  <p className="text-xs font-medium text-gray-600 mt-1 leading-relaxed">
                    {promptState.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handlePromptCancel}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Tutup dialog"
              >
                <X size={16} />
              </button>
            </div>

            {promptState.warningBanner && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] font-bold text-amber-900 leading-relaxed">
                <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                <span>{promptState.warningBanner}</span>
              </div>
            )}

            {promptState.presets && promptState.presets.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  Pilih Alasan Cepat
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {promptState.presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setPromptValue((prev) => {
                          const base = prev.trim();
                          if (!base || base === promptState.defaultValue?.trim()) return preset;
                          return base.includes(preset) ? base : `${base}; ${preset}`;
                        });
                        setPromptError('');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-700 border border-slate-200 hover:border-orange-200 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {promptState.label && (
                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest">
                  {promptState.label}
                </label>
              )}
              <textarea
                rows={3}
                autoFocus
                value={promptValue}
                onChange={(e) => {
                  setPromptValue(e.target.value);
                  if (promptError) setPromptError('');
                }}
                placeholder={promptState.placeholder || 'Tuliskan alasan atau catatan di sini...'}
                className={`w-full rounded-2xl border p-3.5 text-xs font-semibold outline-none transition-all resize-none ${
                  promptError
                    ? 'border-rose-400 bg-rose-50/40 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-gray-200 bg-gray-50/60 focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                }`}
              />
              {promptError && (
                <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                  <AlertCircle size={12} /> {promptError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handlePromptCancel}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-bold transition-colors cursor-pointer"
              >
                {promptState.cancelText || 'Batal'}
              </button>
              <button
                type="submit"
                className={`px-5 py-2.5 rounded-xl text-white text-xs font-black uppercase tracking-wider shadow-md transition-all active:scale-95 cursor-pointer ${
                  promptState.variant === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/20'
                    : promptState.variant === 'warning'
                      ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/20'
                      : 'bg-orange-500 hover:bg-orange-600 shadow-orange-500/20'
                }`}
              >
                {promptState.confirmText || 'Kirim'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
