import React from 'react';
import {
  Sparkles,
  Check,
  Phone,
  Calendar,
  ArrowRight,
  Zap,
  MapPin,
} from 'lucide-react';
import { FORMAT_CURRENCY } from '../../constants';
import { Kost } from '../../types';

interface MitraKmProgressPanelProps {
  kmRequests: any[];
  properties?: Kost[];
  loading?: boolean;
  verificationStatus?: string;
  onJoinKm: () => void;
  onRequireVerification: () => void;
  onExtendKm?: (kostId?: string) => void;
}

const getKmStepIndex = (status: string): number => {
  const s = (status || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'ACTIVE') return 5;
  if (s === 'PENDING_ONBOARDING' || s === 'SUBMITTED' || s === 'REVISION_REQUIRED' || s === 'NEED_REVISION') return 4;
  if (s === 'SURVEYING' || s === 'AGENT_ASSIGNED' || s === 'HEADING_TO_LOCATION' || s === 'RESCHEDULED') return 3;
  if (s === 'PENDING_ASSIGNMENT' || s === 'PAID') return 2;
  return 1;
};

export const MitraKmProgressPanel: React.FC<MitraKmProgressPanelProps> = ({
  kmRequests,
  properties = [],
  loading = false,
  verificationStatus,
  onJoinKm,
  onRequireVerification,
  onExtendKm,
}) => {
  const handleJoinClick = () => {
    if (verificationStatus !== 'verified') {
      onRequireVerification();
      return;
    }
    onJoinKm();
  };

  if (loading) {
    return (
      <div className="space-y-4 py-6">
        {[1, 2].map((n) => (
          <div key={n} className="h-44 rounded-3xl bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }

  if (!kmRequests || kmRequests.length === 0) {
    return (
      <div className="text-center py-12 px-6 bg-white rounded-3xl border border-dashed border-slate-200 space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center mx-auto border border-orange-100 shadow-xs">
          <Sparkles size={28} />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h4 className="font-black text-gray-900 uppercase text-sm tracking-tight">
            Belum Ada Pengajuan KostManager
          </h4>
          <p className="text-xs text-gray-500 font-medium leading-relaxed">
            Daftarkan kost baru atau upgrade kost mandiri Anda ke KostManager Auto-Pilot agar operasional harian, foto profesional, dan penagihan ditangani penuh tim RuangSinggah.
          </p>
        </div>
        <button
          type="button"
          onClick={handleJoinClick}
          className="px-6 py-3 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest shadow-md shadow-orange-500/20 inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
        >
          <Zap size={14} fill="currentColor" /> Gabung KostManager Sekarang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {kmRequests.map((req) => {
        const s = (req.status || '').toUpperCase();
        const stepIndex = getKmStepIndex(s);
        const linkedProp = properties.find((p) => p.id === req.property_id);
        const expIso =
          (linkedProp as any)?.metadata?.km_expired_at ||
          req.transaction?.metadata?.km_expired_at ||
          req.expires_at ||
          req.active_until;

        let daysLeft: number | null = null;
        if (expIso) {
          const diffMs = new Date(expIso).getTime() - Date.now();
          daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        }

        const isCompletedOrActive = s === 'COMPLETED' || s === 'ACTIVE';
        const isRevision = s === 'REVISION_REQUIRED' || s === 'NEED_REVISION';
        const onboardingMode =
          req.transaction?.metadata?.onboardingMode ||
          ((req.notes || '').toLowerCase().includes('[pendaftaran kost baru]')
            ? 'NEW'
            : req.property_id
              ? 'UPGRADE'
              : 'NEW');

        const cleanAgentPhone = (req.agent_phone || '').replace(/\D/g, '');
        const waAgentPhone = cleanAgentPhone.startsWith('0')
          ? `62${cleanAgentPhone.slice(1)}`
          : cleanAgentPhone;

        const steps = [
          { label: 'Diajukan', desc: 'Pendaftaran & pembayaran diterima sistem' },
          { label: 'Verifikasi Admin', desc: 'Pengecekan data awal & penjadwalan survei' },
          {
            label: 'Penugasan Agen',
            desc: req.agent_name
              ? `Agen bertugas: ${req.agent_name}`
              : 'Menunggu penugasan agen survei lapangan',
          },
          {
            label: 'Pendataan Lapangan',
            desc: isRevision
              ? 'Tim Admin meminta kelengkapan ulang data kepada surveyor'
              : s === 'SURVEYING' || s === 'HEADING_TO_LOCATION'
                ? 'Agen sedang melakukan pemotretan & pendataan di lokasi'
                : s === 'PENDING_ONBOARDING' || s === 'SUBMITTED'
                  ? 'Hasil survei selesai & sedang ditinjau Admin'
                  : 'Menunggu jadwal kunjungan survei',
          },
          { label: 'Aktif Auto-Pilot', desc: 'Listing terverifikasi survei & aktif penuh' },
        ];

        return (
          <div
            key={req.id}
            className="p-5 sm:p-7 rounded-3xl border border-slate-200/80 bg-white space-y-6 shadow-xs"
          >
            {/* Properti Header */}
            <div className="flex flex-wrap justify-between items-start gap-3 pb-4 border-b border-slate-100">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider border ${
                      onboardingMode === 'UPGRADE'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {onboardingMode === 'UPGRADE' ? 'Upgrade Kost Mandiri' : 'Daftar Kost Baru'}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-slate-400">
                    #{String(req.id).slice(0, 8).toUpperCase()}
                  </span>
                </div>
                <h4 className="font-black text-slate-900 uppercase text-base tracking-tight truncate">
                  {req.kost_name}
                </h4>
                <p className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5 truncate">
                  <MapPin size={12} className="text-orange-500 shrink-0" />
                  <span className="truncate">
                    {req.kost_type} • {req.kost_address}
                  </span>
                </p>
              </div>

              <span
                className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-full border shrink-0 flex items-center gap-1.5 ${
                  isCompletedOrActive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : isRevision
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-orange-50 text-orange-700 border-orange-200'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {isCompletedOrActive ? 'Aktif Auto-Pilot' : isRevision ? 'Evaluasi Data' : 'Sedang Diproses'}
              </span>
            </div>

            {/* Active Subscription Expiry Banner & Renewal */}
            {isCompletedOrActive && expIso && (
              <div
                className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  daysLeft !== null && daysLeft <= 14
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Calendar size={16} className={daysLeft !== null && daysLeft <= 14 ? 'text-amber-600 mt-0.5 shrink-0' : 'text-emerald-600 mt-0.5 shrink-0'} />
                  <div className="text-xs">
                    <p className="font-black uppercase tracking-wide">
                      Masa Aktif Layanan s/d{' '}
                      {new Date(expIso).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="text-[11px] font-medium opacity-85 mt-0.5">
                      {daysLeft !== null && daysLeft > 0
                        ? `Tersisa ${daysLeft} hari lagi. Perpanjang sebelum berakhir agar foto & fitur Auto-Pilot tetap aktif.`
                        : 'Masa langganan perlu segera diperpanjang agar pengelolaan Auto-Pilot berlanjut.'}
                    </p>
                  </div>
                </div>
                {onExtendKm && (
                  <button
                    type="button"
                    onClick={() => onExtendKm(req.property_id)}
                    className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider shadow-xs transition-all shrink-0 cursor-pointer flex items-center gap-1"
                  >
                    Perpanjang Paket <ArrowRight size={12} />
                  </button>
                )}
              </div>
            )}

            {/* Agent Assigned Contact Box */}
            {!isCompletedOrActive && req.agent_name && (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 font-black text-xs flex items-center justify-center shrink-0">
                    {req.agent_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                      Agen Survey Bertugas
                    </p>
                    <p className="text-xs font-black text-slate-900 truncate">{req.agent_name}</p>
                  </div>
                </div>
                {waAgentPhone && (
                  <a
                    href={`https://wa.me/${waAgentPhone}?text=${encodeURIComponent(`Halo ${req.agent_name}, saya pemilik ${req.kost_name} ingin berkoordinasi mengenai jadwal kunjungan survey KostManager.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-xs shrink-0"
                  >
                    <Phone size={12} /> Hubungi Agen
                  </a>
                )}
              </div>
            )}

            {/* Vertical Progress Timeline */}
            <div className="relative pl-8 space-y-5 pt-1 pb-1">
              <div className="absolute left-[15px] top-6 bottom-6 w-[2px] bg-slate-100 z-0" />
              <div
                className="absolute left-[15px] top-6 w-[2px] bg-gradient-to-b from-orange-500 to-amber-500 z-0 transition-all duration-500"
                style={{ height: `${Math.max(0, Math.min(100, ((stepIndex - 1) / 4) * 100))}%` }}
              />

              {steps.map((step, idx) => {
                const stepNum = idx + 1;
                const isActive = stepNum <= stepIndex;
                const isCurrent = stepNum === stepIndex;

                return (
                  <div key={idx} className="flex items-start gap-4 relative z-10">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all duration-300 shrink-0 ${
                        isCurrent
                          ? 'bg-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/20 scale-105 ring-4 ring-orange-500/10'
                          : isActive
                            ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm shadow-emerald-500/10'
                            : 'bg-white text-slate-300 border-slate-200'
                      }`}
                    >
                      {isActive && !isCurrent ? (
                        <Check size={14} strokeWidth={3} />
                      ) : (
                        <span className="font-black text-[11px]">{stepNum}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex items-center gap-2">
                        <p
                          className={`text-[11px] font-black uppercase tracking-wider ${
                            isActive ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {step.label}
                        </p>
                        {isCurrent && !isCompletedOrActive && (
                          <span className="flex h-2 w-2 relative">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 font-medium leading-normal">
                        {step.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer Payment Summary */}
            {req.transaction?.amount && (
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Biaya Langganan Terbayar
                </span>
                <span className="font-black text-slate-900">
                  {FORMAT_CURRENCY(Number(req.transaction.amount))}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
