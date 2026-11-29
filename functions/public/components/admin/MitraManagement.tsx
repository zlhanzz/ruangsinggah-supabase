
import React, { useState } from 'react';
import { updateMitraRequestStatus, banMitraRequest, unbanMitraRequest } from '../../adminService';
import {
    Building2, Search, Lock, Unlock, Trash2, Home, Link2, Inbox, Save, Loader2,
    ZoomIn, RotateCw, X, AlertTriangle, CheckCircle2, Phone, Mail, ShieldAlert, ArrowLeftRight
} from 'lucide-react';
import { showToast, showConfirm, showPromptDialog } from '../../utils/uiFeedback';

interface MitraManagementProps {
    mitraRequests: any[];
    activeMitra: any[];
    bannedMitra?: any[];
    loadMitraRequests: () => void;
    loadActiveMitra: () => void;
    loading: boolean;
    onTransferProperty?: (mitra: any) => void;
    onBlockUser?: (userId: string, name: string, isBlocked: boolean) => void;
    onDeleteUser?: (userId: string, name: string) => void;
    onViewProfile?: (userId: string) => void;
}

const MitraManagement: React.FC<MitraManagementProps> = (props) => {
    const {
        mitraRequests,
        activeMitra,
        bannedMitra = [],
        loadMitraRequests,
        loadActiveMitra,
        loading,
        onTransferProperty,
        onBlockUser,
        onDeleteUser,
        onViewProfile
    } = props;
    // --- LOCAL UI STATE ---
    const [isAddingManualMitra, setIsAddingManualMitra] = useState(false);
    const [manualMitraForm, setManualMitraForm] = useState<any>({});
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [tab, setTab] = useState<'requests' | 'active' | 'blocked'>('requests');
    const [searchQuery, setSearchQuery] = useState('');
    const [lightboxKtp, setLightboxKtp] = useState<{ url: string; name?: string } | null>(null);
    const [ktpZoom, setKtpZoom] = useState(false);
    const [ktpRotation, setKtpRotation] = useState(0);

    const openKtpLightbox = (url: string, name?: string) => {
        setKtpZoom(false);
        setKtpRotation(0);
        setLightboxKtp({ url, name });
    };

    const handleManualMitraSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        setIsSubmitting(true);
        try {
            showToast.info('Fitur tambah mitra manual akan segera dihubungkan ke database. Saat ini data hanya disimulasikan di sesi browser.');
            setIsAddingManualMitra(false);
            setManualMitraForm({});
        } finally {
            setIsSubmitting(false);
        }
    };

    const filteredMitra = (activeMitra || []).filter(mitra => 
        mitra && (
            (mitra.name || mitra.display_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (mitra.email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (mitra.phone || '').toLowerCase().includes(searchQuery.toLowerCase())
        )
    );

    const renderRequests = () => (
        <div className="space-y-6">
            <div className="flex justify-between items-center mb-2">
                <h2 className="text-xl font-black text-gray-900 uppercase tracking-tight">Pendaftar Mitra</h2>
                <button onClick={() => setIsAddingManualMitra(true)} className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-all active:scale-95 flex items-center gap-2 shrink-0 cursor-pointer">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                    Tambah Manual
                </button>
            </div>
            <div className="bg-orange-50/50 border border-orange-100 rounded-xl p-4 flex gap-3 mb-2 items-center">
                <ShieldAlert size={18} className="text-orange-500 shrink-0" />
                <p className="text-sm font-medium text-orange-900">Daftar pendaftar &amp; pengajuan verifikasi identitas KYC <strong>Mitra Pemilik Kost</strong>. Klik foto KTP untuk memperbesar atau memutar orientasi dokumen.</p>
            </div>
            <div className="grid grid-cols-1 gap-4">
                {mitraRequests.length === 0 ? (
                    <div className="text-center py-20 bg-white border border-gray-100 rounded-2xl">
                        <div className="w-16 h-16 rounded-2xl bg-gray-50 text-gray-300 flex items-center justify-center mx-auto mb-4">
                            <Inbox size={32} />
                        </div>
                        <h3 className="text-gray-900 font-bold mb-1">Belum Ada Pendaftar</h3>
                        <p className="text-gray-500 text-sm">Pendaftaran &amp; antrean KYC mitra yang masuk akan muncul di sini.</p>
                    </div>
                ) : (
                    mitraRequests.map((mitra: any) => (
                        <div key={mitra.id} className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row gap-6 hover:shadow-md transition-shadow">
                            
                            {/* If Verification type, show KTP photo with in-app zoom & rotate lightbox */}
                            {mitra.type === 'verification' && mitra.ktp_photo && (
                                <div className="w-full lg:w-60 shrink-0">
                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Dokumen KTP</p>
                                    <div 
                                        className="aspect-[3/2] rounded-xl border border-gray-100 overflow-hidden bg-gray-50 cursor-pointer group relative shadow-inner"
                                        onClick={() => openKtpLightbox(mitra.ktp_photo, mitra.name)}
                                    >
                                        <img src={mitra.ktp_photo} alt="KTP" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                                            <ZoomIn size={14} className="text-white" />
                                            <span className="text-white text-[10px] font-black uppercase tracking-widest">Perbesar KTP</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex-1">
                                <div className="flex flex-wrap justify-between items-start gap-2 mb-3">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <span className={`font-bold px-2 py-0.5 rounded text-[10px] uppercase tracking-wider ${mitra.type === 'verification' ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700'}`}>
                                                {mitra.type === 'verification' ? 'Verifikasi Identitas' : 'Pendaftar Baru'}
                                            </span>
                                            {Number(mitra.rejection_count || 0) > 0 && (
                                                <span className={`font-black px-2 py-0.5 rounded text-[10px] uppercase tracking-wider border flex items-center gap-1 ${Number(mitra.rejection_count) >= 2 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                                                    <AlertTriangle size={10} /> Percobaan {mitra.rejection_count}/3
                                                </span>
                                            )}
                                            <span className="text-xs text-gray-400 font-medium">{new Date(mitra.timestamp || mitra.created_at).toLocaleDateString('id-ID')}</span>
                                        </div>
                                        <p className="font-medium text-gray-500 text-sm">Nama: <span className="font-black text-gray-900 text-base">{mitra.name}</span></p>
                                    </div>
                                    <span className={`inline-flex px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-lg border ${
                                        mitra.status === 'accepted' ? 'bg-green-50 text-green-700 border-green-100' : 
                                        mitra.status === 'rejected' ? 'bg-red-50 text-red-700 border-red-100' : 
                                        'bg-yellow-50 text-yellow-700 border-yellow-100'
                                    }`}>
                                        {mitra.status === 'accepted' ? 'Diterima' : mitra.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                                    </span>
                                </div>

                                {mitra.type === 'registration' ? (
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">No. WA</p>
                                            <p className="font-bold text-gray-900 text-sm mt-0.5">{mitra.phone || '-'}</p>
                                        </div>
                                        <div className="col-span-1">
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Kost</p>
                                            <p className="font-bold text-gray-900 text-sm mt-0.5">{mitra.property_name || '-'}</p>
                                        </div>
                                        <div className="col-span-2">
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Alamat Kost</p>
                                            <p className="font-bold text-orange-600 text-[11px] leading-tight mt-1 line-clamp-1">{mitra.property_address || '-'}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50/50 p-4 rounded-xl border border-gray-100/80">
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Email</p>
                                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                <p className="font-bold text-gray-900 text-xs break-all">{mitra.email || '-'}</p>
                                                {mitra.email_verified && (
                                                    <span className="inline-flex items-center text-emerald-600 bg-emerald-50 px-1 py-0.2 rounded text-[8px] font-black uppercase tracking-tighter" title="Email Terverifikasi">✓ Verified</span>
                                                )}
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">No. WhatsApp</p>
                                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                <p className="font-bold text-gray-900 text-xs">{mitra.phone || '-'}</p>
                                                {mitra.whatsapp_verified ? (
                                                    <span className="inline-flex items-center text-emerald-600 bg-emerald-50 px-1 py-0.2 rounded text-[8px] font-black uppercase tracking-tighter" title="WA Terverifikasi">✓ Verified</span>
                                                ) : (
                                                    <span className="inline-flex items-center text-red-600 bg-red-50 px-1 py-0.2 rounded text-[8px] font-black uppercase tracking-tighter" title="Belum Verifikasi WA">Unverified</span>
                                                )}
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Tempat, Tanggal Lahir</p>
                                            <p className="font-bold text-gray-900 text-xs mt-0.5">
                                                {mitra.birth_place || '-'}{mitra.birth_date && mitra.birth_date !== '-' ? `, ${new Date(mitra.birth_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">No. KTP</p>
                                            <p className="font-bold text-gray-950 text-xs mt-0.5 tracking-wider">{mitra.ktp_number || '-'}</p>
                                        </div>
                                        <div className="lg:col-span-2">
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Alamat Domisili</p>
                                            <p className="font-bold text-gray-800 text-[11px] mt-0.5 leading-relaxed">{mitra.domicile_address || '-'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Jenis Kelamin</p>
                                            <p className="font-bold text-gray-900 text-xs mt-0.5">{mitra.gender || '-'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Agama</p>
                                            <p className="font-bold text-gray-900 text-xs mt-0.5">{mitra.religion || '-'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Status Perkawinan</p>
                                            <p className="font-bold text-gray-900 text-xs mt-0.5">
                                                {mitra.relationship_status === 'Single' ? 'Belum Kawin' : mitra.relationship_status === 'Menikah' ? 'Kawin' : mitra.relationship_status || '-'}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Pekerjaan</p>
                                            <p className="font-bold text-gray-900 text-xs mt-0.5">{mitra.occupation || '-'}</p>
                                        </div>
                                        <div className="lg:col-span-3 border-t border-gray-100 pt-2 mt-1">
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Alamat KTP</p>
                                            <p className="font-bold text-blue-700 text-[11px] mt-0.5 leading-relaxed">{mitra.address || '-'}</p>
                                        </div>
                                        {mitra.referred_by_code && (
                                            <div className="lg:col-span-3 bg-blue-50/60 border border-blue-100/60 rounded-xl p-2.5 flex items-center gap-2 mt-2">
                                                <Link2 size={14} className="text-blue-600 shrink-0" />
                                                <p className="text-[10px] font-bold text-blue-900">
                                                    Diundang via Referral Agen: <span className="font-black text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-200">{mitra.referred_by_code}</span> oleh <strong className="text-blue-950 font-black">{mitra.referred_by_agent_name}</strong>
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-col gap-2 sm:w-44 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-100 pt-3 lg:pt-0 lg:pl-5 justify-center">
                                {mitra.status !== 'accepted' && mitra.status !== 'rejected' && mitra.status !== 'banned' && (
                                    <div className="flex flex-col gap-2">
                                        <div className="grid grid-cols-2 gap-2">
                                            <button 
                                                onClick={async () => {
                                                    const label = mitra.type === 'verification' ? 'verifikasi identitas' : 'pendaftaran';
                                                    const confirmed = await showConfirm({
                                                        title: `Terima ${label}`,
                                                        message: `Konfirmasi persetujuan ${label} untuk ${mitra.name}?`,
                                                        confirmText: 'Ya, Terima',
                                                        variant: 'primary',
                                                    });
                                                    if (confirmed) {
                                                        try {
                                                            await updateMitraRequestStatus(mitra.id, 'accepted', mitra.user_id, mitra.type);
                                                            showToast.success('Verifikasi mitra berhasil disetujui!');
                                                            loadMitraRequests();
                                                            loadActiveMitra();
                                                        } catch (err) {
                                                            showToast.error('Gagal memproses: ' + (err instanceof Error ? err.message : 'Unknown error'));
                                                        }
                                                    }
                                                }} 
                                                className="w-full bg-green-500 hover:bg-green-600 text-white py-2 rounded-xl text-xs font-bold active:scale-95 flex justify-center items-center gap-1 shadow-sm cursor-pointer"
                                            >
                                                Terima
                                            </button>
                                            <button 
                                                onClick={async () => {
                                                    const label = mitra.type === 'verification' ? 'verifikasi identitas' : 'pendaftaran';
                                                    const rejCount = Number(mitra.rejection_count || 0);
                                                    const trimmedReason = await showPromptDialog({
                                                        title: `Tolak ${label}: ${mitra.name}`,
                                                        message: `Masukkan alasan penolakan yang spesifik agar ${mitra.name} dapat memperbaiki data KYC.`,
                                                        warningBanner: rejCount >= 2
                                                            ? `PERINGATAN KUOTA (${rejCount}/3): Penolakan ini akan otomatis MEMBLOKIR permanen akses kemitraan user ini!`
                                                            : rejCount === 1
                                                                ? 'Info: Ini adalah penolakan ke-2 dari batas maksimal 3 kali percobaan.'
                                                                : undefined,
                                                        defaultValue: 'Dokumen kurang lengkap atau kurang jelas.',
                                                        presets: [
                                                            'Foto KTP buram atau terkena pantulan flash',
                                                            'Nomor NIK tidak cocok dengan foto KTP',
                                                            'Foto KTP terpotong / tidak terbaca utuh',
                                                            'Alamat atau nama tidak sesuai identitas KTP',
                                                        ],
                                                        confirmText: 'Kirim Penolakan',
                                                        variant: rejCount >= 2 ? 'danger' : 'warning',
                                                    });
                                                    if (trimmedReason) {
                                                        try {
                                                            await updateMitraRequestStatus(mitra.id, 'rejected', undefined, mitra.type, trimmedReason);
                                                            showToast.info('Pengajuan telah ditolak & email pemberitahuan dikirim ke mitra.');
                                                            loadMitraRequests();
                                                        } catch (err) {
                                                            showToast.error('Gagal memproses: ' + (err instanceof Error ? err.message : 'Unknown error'));
                                                        }
                                                    }
                                                }} 
                                                className="w-full bg-red-50 hover:bg-red-100 text-red-600 py-2 rounded-xl text-xs font-bold border border-red-200 active:scale-95 flex justify-center items-center gap-1 cursor-pointer"
                                            >
                                                Tolak
                                            </button>
                                        </div>
                                        <button 
                                            onClick={async () => {
                                                const label = mitra.type === 'verification' ? 'verifikasi identitas' : 'pendaftaran';
                                                const trimmedReason = await showPromptDialog({
                                                    title: `Blokir Permanen: ${mitra.name}`,
                                                    message: `Masukkan alasan pemblokiran permanen akses ${label} untuk ${mitra.name}:`,
                                                    warningBanner: 'Akses kemitraan akan ditutup secara permanen dan hanya dapat dipulihkan oleh Admin di tab Akun Diblokir.',
                                                    defaultValue: 'Terdeteksi pemalsuan dokumen identitas atau indikasi penipuan.',
                                                    presets: [
                                                        'Indikasi dokumen KTP palsu / hasil editan',
                                                        'Terindikasi duplikasi akun atau penyalahgunaan sistem',
                                                    ],
                                                    confirmText: 'Blokir Kemitraan',
                                                    variant: 'danger',
                                                });
                                                if (trimmedReason) {
                                                    try {
                                                        await banMitraRequest(mitra.id, mitra.type, trimmedReason);
                                                        showToast.warning('Akses kemitraan user ini telah diblokir secara permanen.');
                                                        loadMitraRequests();
                                                        loadActiveMitra();
                                                    } catch (err) {
                                                        showToast.error('Gagal memproses: ' + (err instanceof Error ? err.message : 'Unknown error'));
                                                    }
                                                }
                                            }} 
                                            className="w-full bg-red-600 hover:bg-red-700 text-white py-2 rounded-xl text-xs font-bold active:scale-95 flex justify-center items-center gap-1 shadow-sm cursor-pointer"
                                        >
                                            Blokir Kemitraan
                                        </button>
                                    </div>
                                )}
                                <button onClick={() => window.open(`https://wa.me/${mitra.phone}?text=${encodeURIComponent(`Halo ${mitra.name}, kami dari Admin RuangSinggah.id. Terima kasih sudah mengajukan ${mitra.type === 'verification' ? 'verifikasi identitas' : 'pendaftaran mitra'}. Kami ingin melanjutkan proses konfirmasi Anda.`)}`, '_blank')} className="w-full bg-green-50 hover:bg-green-500 text-green-600 hover:text-white border border-green-200 py-2 rounded-xl text-xs font-bold transition-all flex justify-center items-center gap-1.5">
                                    Follow Up WA
                                </button>
                                {mitra.email && (
                                    <a 
                                        href={`mailto:${mitra.email}?subject=${encodeURIComponent(`[RuangSinggah.id] Follow Up Pengajuan ${mitra.type === 'verification' ? 'Verifikasi Identitas' : 'Kemitraan Pemilik Kost'}`)}&body=${encodeURIComponent(`Halo ${mitra.name},

Kami dari Tim Admin RuangSinggah.id. 

Terima kasih atas pengajuan ${mitra.type === 'verification' ? 'verifikasi identitas KTP' : 'pendaftaran mitra pemilik kost'} Anda. Kami ingin melakukan konfirmasi dan menanyakan beberapa detail tambahan untuk mempercepat proses peninjauan pengajuan Anda.

Mohon hubungi kami kembali via email ini atau WhatsApp kami.

Salam hangat,
Tim Admin RuangSinggah.id`)}`} 
                                        className="w-full bg-orange-50 hover:bg-orange-500 text-orange-600 hover:text-white border border-orange-200 py-2 rounded-xl text-xs font-bold transition-all flex justify-center items-center gap-1.5 text-center justify-center decoration-none"
                                    >
                                        Follow Up Email
                                    </a>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );

    const renderActive = () => (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="relative w-full md:w-96">
                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                        type="text" 
                        placeholder="Cari mitra berdasarkan nama, email, atau HP..." 
                        className="w-full pl-11 pr-4 py-3 bg-white border border-gray-200 rounded-2xl text-sm font-bold outline-none focus:border-orange-500 shadow-sm"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredMitra.map((mitra: any) => (
                    <div key={mitra.id} className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-start justify-between gap-3 mb-4">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl overflow-hidden shrink-0 border border-emerald-200/50 shadow-xs">
                                        {mitra.photo_url ? (
                                            <img src={mitra.photo_url} className="w-full h-full object-cover" alt={mitra.name} />
                                        ) : (
                                            <Building2 size={22} />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="font-bold text-gray-900 leading-tight truncate">{mitra.name || mitra.display_name}</h3>
                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">Mitra Pemilik Kost</p>
                                    </div>
                                </div>
                                <span className="shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs flex items-center gap-1">
                                    <Home size={11} /> {mitra.propertyCount || 0} Kost
                                </span>
                            </div>

                            <div className="space-y-2 mb-6 text-xs transition-all bg-gray-50/60 p-3.5 rounded-xl border border-gray-100">
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-400 font-bold">VERIFIKASI KTP</span>
                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${
                                        mitra.verification_status === 'verified'
                                            ? 'bg-green-50 text-green-700 border-green-200'
                                            : mitra.verification_status === 'pending'
                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                            : 'bg-gray-100 text-gray-500 border-gray-200'
                                    }`}>
                                        {mitra.verification_status === 'verified' ? 'Terverifikasi' : mitra.verification_status === 'pending' ? 'Ditinjau' : 'Belum Verifikasi'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-400 font-bold">WHATSAPP</span>
                                    <span className="text-gray-900 font-black">{mitra.phone || '-'}</span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-400 font-bold">EMAIL</span>
                                    <span className="text-gray-900 font-black truncate max-w-[150px]">{mitra.email || '-'}</span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-gray-400 font-bold">TERDAFTAR</span>
                                    <span className="text-gray-900 font-black">
                                        {mitra.created_at ? new Date(mitra.created_at).toLocaleDateString('id-ID') : '-'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 pt-2 border-t border-gray-100">
                            <div className="flex gap-2">
                                <button 
                                    onClick={() => window.open(`https://wa.me/${mitra.phone}`, '_blank')}
                                    className="flex-1 py-2.5 bg-green-50 text-green-600 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-green-600 hover:text-white transition-all border border-green-100 cursor-pointer text-center"
                                >
                                    Chat
                                </button>
                                <button 
                                    onClick={() => onViewProfile && onViewProfile(mitra.id)}
                                    className="flex-1 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all border border-blue-100 cursor-pointer text-center shadow-xs"
                                >
                                    Detail & Properti
                                </button>
                            </div>
                            {onTransferProperty && (
                                <button 
                                    onClick={() => onTransferProperty(mitra)}
                                    className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-md shadow-emerald-100 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <ArrowLeftRight size={13} />
                                    Transfer Properti Baru
                                </button>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                                <button 
                                    onClick={() => onBlockUser && onBlockUser(mitra.id, mitra.name || mitra.display_name, mitra.status === 'blocked')}
                                    className={`flex items-center justify-center gap-1.5 p-2 rounded-xl transition-all border font-bold text-xs cursor-pointer ${
                                        mitra.status === 'blocked' 
                                        ? 'bg-green-50 text-green-600 border-green-100 hover:bg-green-600 hover:text-white' 
                                        : 'bg-red-50 text-red-600 border-red-100 hover:bg-red-600 hover:text-white'
                                    }`}
                                    title={mitra.status === 'blocked' ? 'Buka Blokir' : 'Blokir'}
                                >
                                    {mitra.status === 'blocked' ? <Unlock size={13} /> : <Lock size={13} />}
                                    <span className="text-[10px] font-black uppercase tracking-wider">
                                        {mitra.status === 'blocked' ? 'Buka Blokir' : 'Blokir'}
                                    </span>
                                </button>
                                <button 
                                    onClick={() => onDeleteUser && onDeleteUser(mitra.id, mitra.name || mitra.display_name)}
                                    className="flex items-center justify-center gap-1.5 p-2 bg-gray-50 text-gray-500 rounded-xl hover:bg-gray-900 hover:text-white transition-all border border-gray-100 text-xs font-bold cursor-pointer"
                                    title="Hapus User"
                                >
                                    <Trash2 size={13} />
                                    <span className="text-[10px] font-black uppercase tracking-wider">Hapus</span>
                                </button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );

    const renderBlocked = () => (
        <div className="space-y-6">
            <div className="flex justify-between items-center mb-2">
                <h2 className="text-xl font-black text-gray-900 uppercase tracking-tight">Akun Kemitraan Diblokir</h2>
            </div>
            <div className="bg-red-50 border border-red-100 rounded-xl p-4 flex gap-3 mb-2 items-center">
                <Lock size={18} className="text-red-500 shrink-0" />
                <p className="text-sm font-medium text-red-900">Daftar pengguna yang akses kemitraannya (owner) telah <strong>diblokir secara permanen</strong>. Anda dapat memulihkan akses mereka jika diperlukan.</p>
            </div>
            <div className="grid grid-cols-1 gap-4">
                {bannedMitra.length === 0 ? (
                    <div className="text-center py-20 bg-white border border-gray-100 rounded-2xl">
                        <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto mb-4">
                            <Unlock size={28} />
                        </div>
                        <h3 className="text-gray-900 font-bold mb-1">Tidak Ada Akun Diblokir</h3>
                        <p className="text-gray-500 text-sm">Semua mitra memiliki akses aktif dan bersih.</p>
                    </div>
                ) : (
                    bannedMitra.map((mitra: any) => (
                        <div key={mitra.id} className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row gap-6 hover:shadow-md transition-shadow">
                            {mitra.ktp_photo && (
                                <div className="w-full lg:w-60 shrink-0">
                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Dokumen KTP</p>
                                    <div 
                                        className="aspect-[3/2] rounded-xl border border-gray-100 overflow-hidden bg-gray-50 cursor-pointer group relative shadow-inner"
                                        onClick={() => openKtpLightbox(mitra.ktp_photo, mitra.name)}
                                    >
                                        <img src={mitra.ktp_photo} alt="KTP" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                                            <ZoomIn size={14} className="text-white" />
                                            <span className="text-white text-[10px] font-black uppercase tracking-widest">Perbesar KTP</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex-grow flex-1 text-left">
                                <div className="flex flex-wrap justify-between items-start gap-2 mb-3">
                                    <div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="font-bold px-2 py-0.5 rounded text-[10px] uppercase tracking-wider bg-red-100 text-red-700">
                                                Akses Diblokir
                                            </span>
                                            <span className="text-xs text-gray-400 font-medium">Banned: {new Date(mitra.updated_at || mitra.timestamp || new Date()).toLocaleDateString('id-ID')}</span>
                                        </div>
                                        <p className="font-medium text-gray-500 text-sm">Nama: <span className="font-black text-gray-900 text-base">{mitra.name}</span></p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                    <div>
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Email</p>
                                        <p className="font-bold text-gray-900 text-xs mt-0.5 truncate">{mitra.email || '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">No. WhatsApp</p>
                                        <p className="font-bold text-gray-900 text-xs mt-0.5">{mitra.phone || '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">No. KTP</p>
                                        <p className="font-bold text-gray-950 text-xs mt-0.5 tracking-wider">{mitra.ktp_number || '-'}</p>
                                    </div>
                                    <div className="col-span-2">
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Alasan Blokir / Penolakan</p>
                                        <p className="font-bold text-red-600 text-[11px] mt-0.5 leading-relaxed">{mitra.verification_notes || '-'}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2 sm:w-44 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-100 pt-3 lg:pt-0 lg:pl-5 justify-center">
                                <button 
                                    onClick={async () => {
                                        const confirmed = await showConfirm({
                                            title: `Pulihkan Akses: ${mitra.name}`,
                                            message: `Aktifkan kembali akses kemitraan untuk ${mitra.name}?`,
                                            confirmText: 'Pulihkan Akses',
                                            variant: 'primary',
                                        });
                                        if (confirmed) {
                                            try {
                                                await unbanMitraRequest(mitra.id);
                                                showToast.success('Akses Kemitraan berhasil dipulihkan!');
                                                loadMitraRequests();
                                                loadActiveMitra();
                                            } catch (err) {
                                                showToast.error('Gagal memulihkan akses: ' + (err instanceof Error ? err.message : 'Unknown error'));
                                            }
                                        }
                                    }} 
                                    className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest active:scale-95 flex justify-center items-center gap-1.5 shadow-md shadow-blue-100 cursor-pointer"
                                >
                                    Pulihkan Akses
                                </button>
                                <button onClick={() => window.open(`https://wa.me/${mitra.phone}`, '_blank')} className="w-full bg-green-50 hover:bg-green-500 text-green-600 hover:text-white border border-green-200 py-2.5 rounded-xl text-xs font-bold transition-all flex justify-center items-center gap-1.5 cursor-pointer">
                                    Hubungi WA
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center mb-2">
                <div>
                    <h2 className="text-2xl font-black text-gray-900 uppercase tracking-tight">Manajemen Mitra</h2>
                    <p className="text-gray-500 text-sm mt-1">Kelola pendaftaran dan status mitra pemilik kost.</p>
                </div>
            </div>

            <div className="bg-white/80 backdrop-blur-md p-1.5 rounded-2xl border border-gray-100 flex gap-1 shadow-sm sticky top-0 z-10 transition-all sm:w-fit">
                <button 
                    onClick={() => setTab('requests')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${tab === 'requests' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Antrean Pendaftar
                    {mitraRequests.length > 0 && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${tab === 'requests' ? 'bg-white text-orange-600' : 'bg-rose-500 text-white'}`}>
                            {mitraRequests.length}
                        </span>
                    )}
                </button>
                <button 
                    onClick={() => setTab('active')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${tab === 'active' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Mitra Aktif
                </button>
                <button 
                    onClick={() => setTab('blocked')}
                    className={`px-6 py-3 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${tab === 'blocked' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                    Akun Diblokir
                    {bannedMitra.length > 0 && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${tab === 'blocked' ? 'bg-white text-orange-600' : 'bg-rose-500 text-white'}`}>
                            {bannedMitra.length}
                        </span>
                    )}
                </button>
            </div>

            {loading ? (
                <div className="py-20 text-center font-bold text-gray-400 uppercase tracking-widest animate-pulse">Memuat Data...</div>
            ) : (
                tab === 'requests' ? renderRequests() : (tab === 'active' ? renderActive() : renderBlocked())
            )}

            {/* IN-APP KTP LIGHTBOX (ZOOM & ROTATE) */}
            {lightboxKtp && (
                <div
                    className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in"
                    onClick={() => setLightboxKtp(null)}
                >
                    <div className="absolute top-4 inset-x-4 flex items-center justify-between max-w-4xl mx-auto z-10" onClick={(e) => e.stopPropagation()}>
                        <div className="text-white">
                            <p className="text-[10px] font-black uppercase tracking-widest text-orange-300">Dokumen Verifikasi KTP</p>
                            <p className="text-sm font-black">{lightboxKtp.name || 'Calon Mitra'}</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setKtpRotation((r) => (r + 90) % 360)}
                                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
                                title="Putar 90 Derajat"
                            >
                                <RotateCw size={15} /> Putar
                            </button>
                            <button
                                type="button"
                                onClick={() => setKtpZoom((z) => !z)}
                                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
                                title="Perbesar / Normal"
                            >
                                <ZoomIn size={15} /> {ktpZoom ? 'Normal' : 'Zoom 1.5x'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setLightboxKtp(null)}
                                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer transition-colors"
                                title="Tutup"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>
                    <div
                        className="max-w-3xl max-h-[82vh] overflow-auto p-4 flex items-center justify-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <img
                            src={lightboxKtp.url}
                            alt="KTP Preview"
                            style={{ transform: `rotate(${ktpRotation}deg) scale(${ktpZoom ? 1.5 : 1})` }}
                            className="max-h-[75vh] w-auto object-contain rounded-2xl shadow-2xl border border-white/20 transition-transform duration-200"
                        />
                    </div>
                </div>
            )}

            {/* MODAL: MANUAL ADD MITRA */}
            {isAddingManualMitra && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={() => setIsAddingManualMitra(false)}>
                    <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm"></div>
                    <div className="bg-white w-full max-w-lg rounded-[3rem] shadow-2xl relative z-10 flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
                        <div className="p-10 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center group">
                            <div>
                                <h2 className="text-2xl font-black uppercase text-gray-900 tracking-tight">Tambah Mitra Manual</h2>
                                <p className="text-[10px] font-black text-orange-500 uppercase tracking-[0.2em] mt-2">Onboarding Offline</p>
                            </div>
                            <button onClick={() => setIsAddingManualMitra(false)} className="w-12 h-12 flex items-center justify-center bg-white border-2 border-gray-100 rounded-2xl text-gray-300 hover:text-red-500 hover:border-red-500 transition-all active:scale-90 shadow-sm cursor-pointer">
                                <X size={18} />
                            </button>
                        </div>
                        
                        <form onSubmit={handleManualMitraSubmit} className="flex-grow overflow-y-auto p-10 space-y-8">
                            <div className="grid grid-cols-2 gap-6">
                                <FormField label="Nama Lengkap" placeholder="Cth: Budi" value={manualMitraForm.name || ''} onChange={val => setManualMitraForm({...manualMitraForm, name: val})} />
                                <FormField label="No. WhatsApp" placeholder="62..." value={manualMitraForm.phone || ''} onChange={val => setManualMitraForm({...manualMitraForm, phone: val})} />
                                <div className="col-span-2">
                                    <FormField label="Email Akun" placeholder="Cth: budi@mail.com" value={manualMitraForm.email || ''} onChange={val => setManualMitraForm({...manualMitraForm, email: val})} />
                                </div>
                                <div className="col-span-2">
                                    <FormField label="Nama Kost / Properti" placeholder="Cth: Kost Mawar" value={manualMitraForm.propertyName || ''} onChange={val => setManualMitraForm({...manualMitraForm, propertyName: val})} />
                                </div>
                            </div>
                            <button type="submit" disabled={isSubmitting} className="w-full py-5 bg-orange-600 hover:bg-orange-700 text-white rounded-[2rem] text-xs font-black uppercase tracking-widest shadow-xl transition-all mt-4 flex items-center justify-center gap-2 cursor-pointer">
                                {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                {isSubmitting ? 'Mendaftarkan...' : 'Daftarkan Mitra'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

const FormField = ({ label, placeholder, value, onChange, type = "text" }: { label: string, placeholder?: string, value: string, onChange: (val: string) => void, type?: string }) => (
    <div className="space-y-2">
        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{label}</label>
        <input 
            required
            type={type} 
            className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-5 py-3.5 text-sm font-bold focus:ring-2 focus:ring-orange-500/20 outline-none transition-all placeholder:text-gray-300"
            placeholder={placeholder}
            value={value}
            onChange={e => onChange(e.target.value)}
        />
    </div>
);

export default MitraManagement;
