import React, { useState, useEffect } from 'react';
import { Receipt, Video, Share2, Phone, UserCheck } from 'lucide-react';

export interface KmExtraFieldsSectionProps {
    form: any;
    onChange: (updater: any) => void;
    showCaretaker?: boolean;
}

const FEE_COVERED_PRESETS = ['Listrik', 'Air', 'Kebersihan', 'Keamanan/Parkir', 'Sampah', 'WiFi'];

const formatCurrencyInput = (num?: number | string) => {
    const n = Number(num || 0);
    return n > 0 ? n.toLocaleString('id-ID') : '';
};

const parseCurrencyInput = (str: string) => {
    const clean = str.replace(/\D/g, '');
    return clean ? parseInt(clean, 10) : 0;
};

/**
 * Shared Step-1 fields for KostManager onboarding (Agen Survey & Super Admin)
 * to ensure 1:1 data parity with Self-Listing (biaya tambahan, video/sosmed, kontak PIC).
 */
export const KmExtraFieldsSection: React.FC<KmExtraFieldsSectionProps> = ({
    form,
    onChange,
    showCaretaker = true,
}) => {
    const hasFeeInitial = Number(form.additionalFeePrice || 0) > 0 || Boolean((form.additionalFeeName || '').trim());
    const [isFeeActive, setIsFeeActive] = useState<boolean>(hasFeeInitial);
    const [customFeeItem, setCustomFeeItem] = useState('');

    useEffect(() => {
        if (Number(form.additionalFeePrice || 0) > 0 || (form.additionalFeeName || '').trim()) {
            setIsFeeActive(true);
        }
    }, [form.additionalFeePrice, form.additionalFeeName]);

    const coveredList: string[] = (form.additionalFeeName || '')
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);

    const toggleCoveredItem = (item: string) => {
        const exists = coveredList.some((c) => c.toLowerCase() === item.toLowerCase());
        const next = exists
            ? coveredList.filter((c) => c.toLowerCase() !== item.toLowerCase())
            : [...coveredList, item];
        onChange((prev: any) => ({ ...prev, additionalFeeName: next.join(', ') }));
    };

    const videoUrl = Array.isArray(form.videoUrls) ? (form.videoUrls[0] || '') : (form.videoUrl || '');

    return (
        <div className="space-y-4">
            {/* Biaya Tambahan Bulanan Terstruktur */}
            <section className="flex flex-col gap-3 p-4 bg-white rounded-2xl border border-[#e0c0af] shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-orange-100 pb-2.5">
                    <div className="flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-[#ff7a00] shrink-0" />
                        <div>
                            <h4 className="text-[11px] font-bold text-[#584235] uppercase tracking-wider">
                                Biaya Tambahan Wajib Bulanan (Opsional)
                            </h4>
                            <p className="text-[10px] text-gray-500">
                                Tagihan rutin di luar harga sewa kamar (listrik/air/sampah/keamanan).
                            </p>
                        </div>
                    </div>
                    <div className="inline-flex p-1 bg-gray-100 rounded-xl shrink-0 self-start">
                        <button
                            type="button"
                            onClick={() => {
                                setIsFeeActive(false);
                                onChange((prev: any) => ({
                                    ...prev,
                                    additionalFeePrice: 0,
                                    additionalFeeName: '',
                                    additionalFeeStartsFrom: undefined,
                                }));
                            }}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                                !isFeeActive ? 'bg-white text-gray-800 shadow-xs' : 'text-gray-500'
                            }`}
                        >
                            Tidak Ada
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setIsFeeActive(true);
                                if (!form.additionalFeeStartsFrom) {
                                    onChange((prev: any) => ({ ...prev, additionalFeeStartsFrom: 'month_1' }));
                                }
                            }}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                                isFeeActive ? 'bg-[#ff7a00] text-white shadow-xs' : 'text-gray-500'
                            }`}
                        >
                            Ada Biaya Tambahan
                        </button>
                    </div>
                </div>

                {isFeeActive && (
                    <div className="space-y-3 pt-1">
                        <div>
                            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                                Nominal Biaya Tambahan (Rp / Bulan)
                            </label>
                            <div className="relative max-w-xs">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-gray-400">Rp</span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="50.000"
                                    value={formatCurrencyInput(form.additionalFeePrice)}
                                    onChange={(e) => {
                                        const val = parseCurrencyInput(e.target.value);
                                        onChange((prev: any) => ({ ...prev, additionalFeePrice: val }));
                                    }}
                                    className="w-full h-10 pl-9 pr-3 border border-[#e0c0af] rounded-xl text-xs font-black text-gray-900 bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block mb-1.5">
                                Cakupan Item Tagihan
                            </label>
                            <div className="flex flex-wrap gap-1.5 mb-2">
                                {FEE_COVERED_PRESETS.map((item) => {
                                    const active = coveredList.some((c) => c.toLowerCase() === item.toLowerCase());
                                    return (
                                        <button
                                            key={item}
                                            type="button"
                                            onClick={() => toggleCoveredItem(item)}
                                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                                active
                                                    ? 'bg-[#ff7a00] text-white shadow-2xs'
                                                    : 'bg-orange-50/70 text-[#584235] border border-orange-200 hover:bg-orange-100'
                                            }`}
                                        >
                                            {active ? '✓ ' : '+ '}
                                            {item}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="flex gap-1.5">
                                <input
                                    type="text"
                                    value={customFeeItem}
                                    onChange={(e) => setCustomFeeItem(e.target.value)}
                                    placeholder="Tambah item tagihan lain..."
                                    className="flex-1 h-8 px-3 border border-gray-200 rounded-lg text-[11px] bg-white outline-none focus:border-[#ff7a00]"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        const trimmed = customFeeItem.trim();
                                        if (!trimmed) return;
                                        if (!coveredList.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
                                            onChange((prev: any) => ({
                                                ...prev,
                                                additionalFeeName: [...coveredList, trimmed].join(', '),
                                            }));
                                        }
                                        setCustomFeeItem('');
                                    }}
                                    className="px-3 h-8 bg-[#ff7a00] text-white rounded-lg text-[10px] font-black cursor-pointer"
                                >
                                    +
                                </button>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            {[
                                { id: 'month_1', label: 'Mulai Bulan ke-1 (Saat Masuk)' },
                                { id: 'month_2', label: 'Mulai Bulan ke-2 (Perpanjangan)' },
                            ].map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => onChange((prev: any) => ({ ...prev, additionalFeeStartsFrom: opt.id }))}
                                    className={`flex-1 py-2 px-3 rounded-xl text-[10px] font-bold border transition-all cursor-pointer ${
                                        (form.additionalFeeStartsFrom || 'month_1') === opt.id
                                            ? 'border-[#ff7a00] bg-orange-50 text-[#ff7a00]'
                                            : 'border-gray-200 bg-gray-50 text-gray-600'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </section>

            {/* Video Promosi, Virtual Tour & Media Sosial */}
            <section className="flex flex-col gap-3 p-4 bg-white rounded-2xl border border-[#e0c0af] shadow-xs">
                <div className="flex items-center gap-2 border-b border-orange-100 pb-2">
                    <Video className="w-4 h-4 text-[#ff7a00] shrink-0" />
                    <h4 className="text-[11px] font-bold text-[#584235] uppercase tracking-wider">
                        Video Tour & Tautan Promosi Eksklusif (Opsional)
                    </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                            URL Video Tour / YouTube
                        </label>
                        <input
                            type="url"
                            value={videoUrl}
                            onChange={(e) =>
                                onChange((prev: any) => ({
                                    ...prev,
                                    videoUrls: e.target.value.trim() ? [e.target.value.trim()] : [],
                                }))
                            }
                            placeholder="https://youtube.com/watch?v=..."
                            className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                        />
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                            URL Virtual Tour 360 (Matterport/Kuula)
                        </label>
                        <input
                            type="url"
                            value={form.virtualTourUrl || ''}
                            onChange={(e) => onChange((prev: any) => ({ ...prev, virtualTourUrl: e.target.value }))}
                            placeholder="https://..."
                            className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                        />
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-1">
                            <Share2 className="w-3 h-3 text-pink-500" /> Instagram Reels / Post
                        </label>
                        <input
                            type="url"
                            value={form.instagramUrl || ''}
                            onChange={(e) => onChange((prev: any) => ({ ...prev, instagramUrl: e.target.value }))}
                            placeholder="https://instagram.com/..."
                            className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                        />
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-1">
                            <Share2 className="w-3 h-3 text-gray-800" /> TikTok Tour Link
                        </label>
                        <input
                            type="url"
                            value={form.tiktokUrl || ''}
                            onChange={(e) => onChange((prev: any) => ({ ...prev, tiktokUrl: e.target.value }))}
                            placeholder="https://tiktok.com/@..."
                            className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                        />
                    </div>
                </div>
            </section>

            {/* Kontak Penjaga / PIC Lapangan */}
            {showCaretaker && (
                <section className="flex flex-col gap-3 p-4 bg-white rounded-2xl border border-[#e0c0af] shadow-xs">
                    <div className="flex items-center gap-2 border-b border-orange-100 pb-2">
                        <UserCheck className="w-4 h-4 text-[#ff7a00] shrink-0" />
                        <h4 className="text-[11px] font-bold text-[#584235] uppercase tracking-wider">
                            Kontak Penjaga Kost / PIC Lapangan (Untuk Koordinasi Tim KM)
                        </h4>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                                Nama Penjaga / PIC
                            </label>
                            <input
                                type="text"
                                value={form.omnichannelContactName || ''}
                                onChange={(e) => onChange((prev: any) => ({ ...prev, omnichannelContactName: e.target.value }))}
                                placeholder="Contoh: Ibu Siti (Penjaga Kost)"
                                className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-1">
                                <Phone className="w-3 h-3 text-emerald-600" /> No. WhatsApp Penjaga / PIC
                            </label>
                            <input
                                type="tel"
                                value={form.omnichannelContactPhone || ''}
                                onChange={(e) => onChange((prev: any) => ({ ...prev, omnichannelContactPhone: e.target.value }))}
                                placeholder="08xxxxxxxxxx"
                                className="w-full h-9 px-3 border border-[#e0c0af] rounded-xl text-xs bg-[#f8f9ff] outline-none focus:border-[#ff7a00]"
                            />
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
};
