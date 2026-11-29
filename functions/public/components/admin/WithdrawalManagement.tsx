import React, { useState, useEffect } from 'react';
import {
    Search,
    RefreshCw,
    Home,
    Briefcase,
    Landmark,
    Wallet,
    CheckCircle2,
    XCircle,
    FileCheck2,
    AlertCircle,
    X
} from 'lucide-react';
import { supabase } from '../../supabase';
import { FORMAT_CURRENCY } from '../../constants';
import { showToast } from '../../utils/uiFeedback';

interface WithdrawalRequest {
    id: string;
    agent_id: string;
    amount: number;
    bank_name: string;
    bank_account: string;
    bank_account_name: string;
    status: 'pending' | 'approved' | 'rejected';
    transfer_reference?: string | null;
    rejection_reason?: string | null;
    processed_by?: string | null;
    processed_at?: string | null;
    created_at: string;
    updated_at: string;
    agent?: {
        name: string;
        email: string;
        phone: string;
        role?: string;
    };
}

interface WithdrawalManagementProps {}

const WithdrawalManagement: React.FC<WithdrawalManagementProps> = () => {
    const [localLoading, setLocalLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [tab, setTab] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');

    // Structured action modal state (replaces window.confirm/alert)
    const [actionModal, setActionModal] = useState<{
        withdrawal: WithdrawalRequest;
        targetStatus: 'approved' | 'rejected';
    } | null>(null);
    const [actionInput, setActionInput] = useState('');

    const loadWithdrawals = async () => {
        setLocalLoading(true);
        try {
            const { data: wdData, error: wdError } = await supabase
                .from('withdrawal_requests')
                .select('*')
                .order('created_at', { ascending: false });

            if (wdError) throw wdError;

            if (wdData && wdData.length > 0) {
                const agentIds = [...new Set(wdData.map(w => w.agent_id).filter(Boolean))];
                const { data: usersData, error: usersError } = await supabase
                    .from('users')
                    .select('id, name, email, phone, role')
                    .in('id', agentIds);

                if (usersError) {
                    console.error('Error loading agent users:', usersError);
                }

                const userMap = new Map(usersData?.map(u => [u.id, u]) || []);
                const mappedWithdrawals = wdData.map(w => ({
                    ...w,
                    agent: userMap.get(w.agent_id) || undefined
                }));

                setWithdrawals(mappedWithdrawals);
            } else {
                setWithdrawals([]);
            }
        } catch (err: any) {
            console.error('Error loading withdrawals:', err);
            showToast.error('Gagal memuat daftar pengajuan penarikan.');
        } finally {
            setLocalLoading(false);
        }
    };

    useEffect(() => {
        loadWithdrawals();
    }, []);

    const openActionModal = (withdrawal: WithdrawalRequest, targetStatus: 'approved' | 'rejected') => {
        setActionInput('');
        setActionModal({ withdrawal, targetStatus });
    };

    const handleConfirmAction = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!actionModal || isSubmitting) return;

        const { withdrawal, targetStatus } = actionModal;
        const trimmedInput = actionInput.trim();

        if (targetStatus === 'approved' && !trimmedInput) {
            showToast.warning('Nomor referensi / bukti transfer wajib diisi untuk jejak audit.');
            return;
        }
        if (targetStatus === 'rejected' && !trimmedInput) {
            showToast.warning('Alasan penolakan wajib diisi agar pemohon mengetahui tindak lanjutnya.');
            return;
        }

        setIsSubmitting(true);
        try {
            const { data: sessionRes } = await supabase.auth.getSession();
            const adminUid = sessionRes?.session?.user?.id || null;
            const nowIso = new Date().toISOString();

            const auditPayload: Record<string, any> = {
                status: targetStatus,
                updated_at: nowIso,
                processed_at: nowIso,
                ...(adminUid ? { processed_by: adminUid } : {}),
                transfer_reference: targetStatus === 'approved' ? trimmedInput : null,
                rejection_reason: targetStatus === 'rejected' ? trimmedInput : null
            };

            // Atomic guard: only update if row is STILL 'pending' (anti-double-payout lock)
            let updateRes = await supabase
                .from('withdrawal_requests')
                .update(auditPayload)
                .eq('id', withdrawal.id)
                .eq('status', 'pending')
                .select('*')
                .maybeSingle();

            // Fallback gracefully if live DB hasn't applied MIGRATION_OPERATIONAL_COMMERCIAL.sql yet
            if (updateRes.error && /column .* does not exist|Could not find the/i.test(updateRes.error.message || '')) {
                updateRes = await supabase
                    .from('withdrawal_requests')
                    .update({ status: targetStatus, updated_at: nowIso })
                    .eq('id', withdrawal.id)
                    .eq('status', 'pending')
                    .select('*')
                    .maybeSingle();
            }

            if (updateRes.error) throw updateRes.error;

            if (!updateRes.data) {
                showToast.warning('Pengajuan ini sudah diproses sebelumnya (proteksi anti-double-payout aktif).');
                setActionModal(null);
                await loadWithdrawals();
                return;
            }

            // Send in-app notification to applicant
            if (withdrawal.agent_id) {
                await supabase.from('notifications').insert({
                    user_id: withdrawal.agent_id,
                    title: targetStatus === 'approved' ? 'Penarikan Dana Disetujui' : 'Penarikan Dana Ditolak',
                    message: targetStatus === 'approved'
                        ? `Dana sebesar ${FORMAT_CURRENCY(withdrawal.amount)} telah ditransfer ke ${withdrawal.bank_name} (${withdrawal.bank_account}). Ref: ${trimmedInput}.`
                        : `Pengajuan penarikan sebesar ${FORMAT_CURRENCY(withdrawal.amount)} ditolak. Alasan: ${trimmedInput}.`,
                    type: targetStatus === 'approved' ? 'success' : 'warning',
                    metadata: {
                        withdrawal_id: withdrawal.id,
                        status: targetStatus,
                        transfer_reference: targetStatus === 'approved' ? trimmedInput : undefined,
                        rejection_reason: targetStatus === 'rejected' ? trimmedInput : undefined
                    }
                });
            }

            showToast.success(
                targetStatus === 'approved'
                    ? `Pencairan ${FORMAT_CURRENCY(withdrawal.amount)} berhasil dikonfirmasi & dicatat.`
                    : 'Pengajuan penarikan telah ditolak dengan alasan tercatat.'
            );
            setActionModal(null);
            await loadWithdrawals();
        } catch (err: any) {
            console.error('Error updating withdrawal status:', err);
            showToast.error(err?.message || 'Gagal memperbarui status penarikan.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const filteredWithdrawals = withdrawals.filter(w => {
        const agentName = w.agent?.name || w.bank_account_name || '';
        const matchesSearch = agentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (w.bank_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (w.bank_account || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (w.transfer_reference || '').toLowerCase().includes(searchQuery.toLowerCase());

        if (tab === 'all') return matchesSearch;
        return matchesSearch && w.status === tab;
    });

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex justify-between items-center mb-2">
                <div>
                    <h2 className="text-2xl font-black text-gray-900 uppercase tracking-tight">Kelola Penarikan Saldo (WD)</h2>
                    <p className="text-gray-500 text-sm mt-1">Konfirmasi pencairan dana mitra pemilik kost dan agen dengan kunci atomik anti-double-payout.</p>
                </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md p-1.5 rounded-2xl border border-gray-100 flex flex-wrap gap-1 shadow-sm sticky top-0 z-10 sm:w-fit">
                <button
                    onClick={() => setTab('pending')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all cursor-pointer ${tab === 'pending' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Menunggu ({withdrawals.filter(w => w.status === 'pending').length})
                </button>
                <button
                    onClick={() => setTab('approved')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all cursor-pointer ${tab === 'approved' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Selesai ({withdrawals.filter(w => w.status === 'approved').length})
                </button>
                <button
                    onClick={() => setTab('rejected')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all cursor-pointer ${tab === 'rejected' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Ditolak ({withdrawals.filter(w => w.status === 'rejected').length})
                </button>
                <button
                    onClick={() => setTab('all')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all cursor-pointer ${tab === 'all' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Semua ({withdrawals.length})
                </button>
            </div>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="relative w-full md:w-96">
                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Cari nama mitra, agen, bank, rekening, ref..."
                        className="w-full pl-11 pr-4 py-3 bg-white border border-gray-200 rounded-2xl text-sm font-bold outline-none focus:border-orange-500 shadow-sm"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <button
                    onClick={loadWithdrawals}
                    disabled={localLoading}
                    className="px-5 py-3 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-black uppercase tracking-widest rounded-2xl shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                    <RefreshCw size={14} className={localLoading ? 'animate-spin' : ''} />
                    Refresh Data
                </button>
            </div>

            {localLoading ? (
                <div className="py-20 text-center font-bold text-gray-400 uppercase tracking-widest animate-pulse">Memuat Pengajuan WD...</div>
            ) : (
                <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-500">
                            <thead className="bg-gray-50/50 text-xs font-black text-gray-500 uppercase tracking-[0.1em] border-b border-gray-100">
                                <tr>
                                    <th className="px-6 py-5">Pemohon (Mitra / Agen)</th>
                                    <th className="px-6 py-5">Nominal WD</th>
                                    <th className="px-6 py-5">Rekening Tujuan</th>
                                    <th className="px-6 py-5">Tanggal Pengajuan</th>
                                    <th className="px-6 py-5">Status & Jejak Audit</th>
                                    <th className="px-6 py-5 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {filteredWithdrawals.map((w) => {
                                    const isMitra = ['owner', 'mitra'].includes(w.agent?.role || '');
                                    return (
                                        <tr key={w.id} className="hover:bg-gray-50/50 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-10 h-10 rounded-full flex items-center justify-center border ${
                                                        isMitra
                                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                            : 'bg-blue-50 text-blue-700 border-blue-200'
                                                    }`}>
                                                        {isMitra ? <Home size={18} /> : <Briefcase size={18} />}
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <p className="font-bold text-gray-900">{w.agent?.name || w.bank_account_name || 'Pengguna'}</p>
                                                            <span className={`inline-flex px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                                                                isMitra
                                                                    ? 'bg-orange-50 text-orange-700 border border-orange-200'
                                                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                                                            }`}>
                                                                {isMitra ? 'Mitra Kost' : 'Agen'}
                                                            </span>
                                                        </div>
                                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">{w.agent?.email || w.agent?.phone || '-'}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="font-black text-gray-900 text-base">{FORMAT_CURRENCY(w.amount)}</p>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                                                        <Landmark size={15} />
                                                    </div>
                                                    <div>
                                                        <p className="font-extrabold text-gray-900 text-sm">{w.bank_name}</p>
                                                        <p className="text-xs text-gray-500 font-bold mt-0.5">{w.bank_account}</p>
                                                        <p className="text-[10px] font-bold text-gray-400 uppercase mt-0.5">a.n. {w.bank_account_name}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="text-gray-700 font-medium">
                                                    {new Date(w.created_at).toLocaleDateString('id-ID', {
                                                        day: 'numeric',
                                                        month: 'short',
                                                        year: 'numeric'
                                                    })}
                                                </p>
                                                <p className="text-[10px] text-gray-400 font-bold">
                                                    Pukul {new Date(w.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="space-y-1">
                                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${
                                                        w.status === 'approved' ? 'bg-green-50 text-green-700 border-green-100' :
                                                        w.status === 'rejected' ? 'bg-red-50 text-red-700 border-red-100' :
                                                        'bg-yellow-50 text-yellow-700 border-yellow-100'
                                                    }`}>
                                                        {w.status === 'approved' ? <CheckCircle2 size={11} /> : w.status === 'rejected' ? <XCircle size={11} /> : null}
                                                        {w.status === 'approved' ? 'Selesai' :
                                                         w.status === 'rejected' ? 'Ditolak' :
                                                         'Menunggu'}
                                                    </span>
                                                    {w.transfer_reference && (
                                                        <p className="text-[10px] font-bold text-emerald-700">Ref: {w.transfer_reference}</p>
                                                    )}
                                                    {w.rejection_reason && (
                                                        <p className="text-[10px] font-bold text-red-600">Alasan: {w.rejection_reason}</p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                {w.status === 'pending' ? (
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            onClick={() => openActionModal(w, 'rejected')}
                                                            className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer"
                                                        >
                                                            Tolak
                                                        </button>
                                                        <button
                                                            onClick={() => openActionModal(w, 'approved')}
                                                            className="px-3.5 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-md shadow-green-100 transition-all active:scale-95 cursor-pointer"
                                                        >
                                                            Setujui & Transfer
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-gray-300 text-xs font-bold">Terkunci</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filteredWithdrawals.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-20 text-center">
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                                                    <Wallet size={24} />
                                                </div>
                                                <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">Tidak ada pengajuan penarikan</p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Structured Action Confirmation Modal (Transfer Reference / Rejection Reason) */}
            {actionModal && (
                <div className="fixed inset-0 z-[2000] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200">
                        <div className="flex items-start justify-between gap-3 mb-4">
                            <div className="flex items-center gap-3">
                                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                                    actionModal.targetStatus === 'approved'
                                        ? 'bg-emerald-50 text-emerald-600'
                                        : 'bg-red-50 text-red-600'
                                }`}>
                                    {actionModal.targetStatus === 'approved' ? <FileCheck2 size={20} /> : <AlertCircle size={20} />}
                                </div>
                                <div>
                                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">
                                        {actionModal.targetStatus === 'approved' ? 'Konfirmasi Pencairan Dana' : 'Tolak Pengajuan Penarikan'}
                                    </h3>
                                    <p className="text-[11px] font-medium text-slate-500">
                                        {actionModal.withdrawal.agent?.name || actionModal.withdrawal.bank_account_name}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => !isSubmitting && setActionModal(null)}
                                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 mb-4 space-y-1.5 text-xs">
                            <div className="flex justify-between">
                                <span className="text-slate-500 font-bold">Nominal Transfer</span>
                                <span className="font-black text-slate-900">{FORMAT_CURRENCY(actionModal.withdrawal.amount)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-500 font-bold">Bank Tujuan</span>
                                <span className="font-bold text-slate-800">{actionModal.withdrawal.bank_name} — {actionModal.withdrawal.bank_account}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-500 font-bold">Atas Nama</span>
                                <span className="font-bold text-slate-800 uppercase">{actionModal.withdrawal.bank_account_name}</span>
                            </div>
                        </div>

                        <form onSubmit={handleConfirmAction} className="space-y-4">
                            <div>
                                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 mb-1.5">
                                    {actionModal.targetStatus === 'approved'
                                        ? 'Nomor Referensi / ID Mutasi Bank *'
                                        : 'Alasan Penolakan *'}
                                </label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    value={actionInput}
                                    onChange={(e) => setActionInput(e.target.value)}
                                    placeholder={actionModal.targetStatus === 'approved'
                                        ? 'Contoh: BCA-20261130-88412'
                                        : 'Contoh: Nomor rekening tujuan tidak valid / belum terverifikasi'}
                                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-xs font-bold text-slate-900 outline-none focus:border-orange-500"
                                />
                            </div>

                            <div className="flex gap-2.5 pt-1">
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => setActionModal(null)}
                                    className="flex-1 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || !actionInput.trim()}
                                    className={`flex-1 py-3 px-4 rounded-xl text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50 ${
                                        actionModal.targetStatus === 'approved'
                                            ? 'bg-emerald-600 hover:bg-emerald-700'
                                            : 'bg-red-600 hover:bg-red-700'
                                    }`}
                                >
                                    {isSubmitting
                                        ? 'Memproses...'
                                        : actionModal.targetStatus === 'approved'
                                        ? 'Konfirmasi Sudah Transfer'
                                        : 'Kirim Penolakan'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default WithdrawalManagement;
