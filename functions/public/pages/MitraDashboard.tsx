import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import KostFormMitra from '../components/KostFormMitra';
import { Kost, Page, MitraPromoPopupSetting, KostManagerFeeSettings } from '../types';
import { FORMAT_CURRENCY, INDONESIAN_BANKS } from '../constants';
import { getOwnerProperties, getOwnerBookings, updateBookingStatus, confirmCheckIn, approveEarlyCheckIn, syncOverdueTenanciesAutoActivate } from '../userService';
import { resolveTenancyLifecycle } from '../utils/tenancyLifecycle';
import { getResidentStatus, getMitraPromoPopupSetting, getKostManagerFeeSettings, DEFAULT_KOSTMANAGER_FEE_SETTINGS } from '../adminService';
import { getMyChatSessions, ChatSession, getOrCreateChatSession, markMessagesAsRead } from '../chatService';
import { getCurrentDate, setMockDate, getMockDateStr, parseDateSafely } from '../utils/timeUtils';
import { createKostSlug } from '../utils/slugUtils';
import MitraKostPreviewModal from '../components/mitra/MitraKostPreviewModal';
import { notifyAdminWithdrawalRequest } from '../emailService';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer
} from 'recharts';
import {
    Zap, Home, ClipboardList, Wallet, User, Users, Compass,
    Plus, Edit, Eye, Check, MessageSquare, Search, Filter, MoreHorizontal, ArrowUpRight, ArrowDownRight, ArrowRight,
    Clock, LogOut, Bell, ChevronRight, TrendingUp, Menu, X, Landmark, CreditCard, Save,
    Briefcase, GraduationCap, Heart, MapPin, Trash2, FileText,
    Bed, Lock, Send, ShieldCheck, Sparkles, CheckCircle2, AlertCircle, Phone, Mail, Building2, Receipt,
    Printer, Share2, Download, Calendar, Wrench, AlertTriangle, Wind, Droplets, BedDouble, ZoomIn, RotateCw,
    Wifi, HelpCircle, Star
} from 'lucide-react';
import MitraProfile from './MitraProfile';
import ChatWindow from '../components/ChatWindow';
import { sendWhatsAppTemplate } from '../whatsappService';
import MitraTenantManagement from '../components/mitra/MitraTenantManagement';
import { MitraKmProgressPanel } from '../components/mitra/MitraKmProgressPanel';
import { showToast, showConfirm } from '../utils/uiFeedback';

interface MitraDashboardProps {
    uid: string;
    user?: any;
    onPageChange?: (page: Page) => void;
    onAddKost?: (newKost: Kost) => void;
    onEditKost?: (updatedKost: Kost) => void;
    onDeleteKost?: (id: string) => void;
    onLogout?: () => void;
}


// ── Dummy data ────────────────────────────────────────────────────────────────
const DUMMY_PROPERTIES: Kost[] = [
    {
        id: 'P1', ownerUid: 'dummy', title: 'Kost Orange Premium', description: 'Kost eksklusif dekat kampus',
        price: 1500000, facilities: ['WiFi', 'AC', 'Parkir'], address: 'Jl. Tebet Utara No. 22', city: 'Jakarta Selatan',
        area: 'Tebet', type: 'Campur', isVerified: true, rating: 4.8, status: 'published',
        location: { lat: -6.2088, lng: 106.8456 }, imageUrls: ['https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=400'],
        videoUrls: [], roomTypes: [], reviews: [], rules: [], campuses: [], publicFacilities: [],
        views: 842, createdAt: '2024-01-01', updatedAt: '2024-03-01'
    },
    {
        id: 'P2', ownerUid: 'dummy', title: 'Kost Sunrise Putera', description: 'Khusus putra, bersih dan aman',
        price: 900000, facilities: ['WiFi', 'Dapur Bersama', 'Laundry'], address: 'Jl. Mampang No. 10', city: 'Jakarta Selatan',
        area: 'Mampang', type: 'Putra', isVerified: false, rating: 4.3, status: 'published',
        location: { lat: -6.2350, lng: 106.8295 }, imageUrls: ['https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=400'],
        videoUrls: [], roomTypes: [], reviews: [], rules: [], campuses: [], publicFacilities: [],
        views: 398, createdAt: '2024-02-01', updatedAt: '2024-03-10'
    }
];

const DUMMY_BOOKINGS = [
    { id: 'B1', status: 'PENDING_APPROVAL', amount: 1500000, created_at: getCurrentDate().toISOString(), user: { name: 'Budi Santoso', email: 'budi@gmail.com', phone: '08123456789' }, metadata: { kostName: 'Kost Orange Premium', roomType: 'Kamar Standard', periodLabel: 'Per Bulan', startDate: '2026-04-01' } },
    { id: 'B2', status: 'AWAITING_PAYMENT', amount: 900000, created_at: getCurrentDate().toISOString(), user: { name: 'Siti Aminah', email: 'siti@gmail.com', phone: '08234567890' }, metadata: { kostName: 'Kost Sunrise Putera', roomType: 'Kamar Deluxe', periodLabel: 'Per 3 Bulan', startDate: '2026-04-15' } },
    { id: 'B3', status: 'PAID', amount: 1800000, created_at: new Date(getCurrentDate().getTime() - 7 * 86400000).toISOString(), user: { name: 'Andi Wijaya', email: 'andi@gmail.com', phone: '08345678901' }, metadata: { kostName: 'Kost Orange Premium', roomType: 'Kamar Premium', periodLabel: 'Per Bulan', startDate: '2026-03-01' } },
    { id: 'B4', status: 'PENDING_APPROVAL', amount: 900000, created_at: getCurrentDate().toISOString(), user: { name: 'Dewi Lestari', email: 'dewi@gmail.com', phone: '08456789012' }, metadata: { kostName: 'Kost Sunrise Putera', roomType: 'Kamar Standard', periodLabel: 'Per Bulan', startDate: '2026-04-10' } },
];

const DUMMY_CHATS: ChatSession[] = [
    { id: 'C1', user_id: 'u1', owner_id: 'dummy', last_message: 'Halo, apakah kamar masih ada pak?', last_message_at: new Date(getCurrentDate().getTime() - 1800000).toISOString(), created_at: '', updated_at: '', user: { name: 'Budi Santoso' }, property: { title: 'Kost Orange Premium' } } as any,
    { id: 'C2', user_id: 'u2', owner_id: 'dummy', last_message: 'Boleh survei besok jam 10?', last_message_at: new Date(getCurrentDate().getTime() - 3600000).toISOString(), created_at: '', updated_at: '', user: { name: 'Siti Aminah' }, property: { title: 'Kost Sunrise Putera' } } as any,
    { id: 'C3', user_id: 'u3', owner_id: 'dummy', last_message: 'Terima kasih sudah disetujui!', last_message_at: new Date(getCurrentDate().getTime() - 86400000).toISOString(), created_at: '', updated_at: '', user: { name: 'Andi Wijaya' }, property: { title: 'Kost Orange Premium' } } as any,
];

const CHART_DATA = [
    { day: 'Sen', views: 120 }, { day: 'Sel', views: 450 }, { day: 'Rab', views: 300 },
    { day: 'Kam', views: 500 }, { day: 'Jum', views: 800 }, { day: 'Sab', views: 1200 }, { day: 'Min', views: 950 }
];

type MenuKey = 'overview' | 'properties' | 'bookings' | 'tenants' | 'complaints' | 'chat' | 'wallet' | 'profile' | 'km_progress';

// ── Pilihan Cepat Bank & E-Wallet Populer (Standard E-Commerce / Fintech) ─────
const POPULAR_BANKS = [
    { name: 'BCA', label: 'BCA', badge: 'Bank' },
    { name: 'MANDIRI', label: 'Mandiri', badge: 'Bank' },
    { name: 'BRI', label: 'BRI', badge: 'Bank' },
    { name: 'BNI', label: 'BNI', badge: 'Bank' },
    { name: 'BSI (Bank Syariah Indonesia)', label: 'BSI Syariah', badge: 'Syariah' },
    { name: 'SEABANK', label: 'SeaBank', badge: 'Digital' },
    { name: 'BANK JAGO', label: 'Bank Jago', badge: 'Digital' },
    { name: 'GOPAY', label: 'GoPay', badge: 'E-Wallet' },
    { name: 'OVO', label: 'OVO', badge: 'E-Wallet' },
    { name: 'DANA', label: 'DANA', badge: 'E-Wallet' },
    { name: 'SHOPEEPAY', label: 'ShopeePay', badge: 'E-Wallet' },
];

const formatCurrencyInput = (val: string | number) => {
    const clean = String(val).replace(/\D/g, '');
    if (!clean) return '';
    return Number(clean).toLocaleString('id-ID');
};

const parseCurrencyInput = (val: string | number) => {
    const clean = String(val).replace(/\D/g, '');
    return clean ? parseInt(clean, 10) : 0;
};

// ── Sidebar Nav Item ──────────────────────────────────────────────────────────
const SideNavItem: React.FC<{ active: boolean; icon: React.ReactNode; label: string; badge?: number; onClick: () => void }> = ({ active, icon, label, badge, onClick }) => (
    <button
        onClick={onClick}
        className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all duration-300 group ${active
            ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/10'
            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
            }`}
    >
        <span className={`${active ? 'text-white' : 'text-gray-400 group-hover:text-orange-500'} transition-colors`}>{icon}</span>
        <span className="flex-1 text-left">{label}</span>
        {badge !== undefined && badge > 0 && (
            <span className="min-w-[20px] h-5 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
                {badge > 9 ? '9+' : badge}
            </span>
        )}
    </button>
);

// ── Bottom Nav (Mobile) ───────────────────────────────────────────────────────
const BottomNavItem: React.FC<{ active: boolean; icon: React.ReactNode; label: string; badge?: number; onClick: () => void }> = ({ active, icon, label, badge, onClick }) => (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 flex-1 py-3 transition-all ${active ? 'text-orange-600' : 'text-gray-600'}`}>
        <div className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${active ? 'bg-gradient-to-tr from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/20 scale-105' : 'bg-gray-50'}`}>
            {React.cloneElement(icon as React.ReactElement, { size: active ? 22 : 20 })}
            {badge !== undefined && badge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 border-2 border-white shadow-sm">
                    {badge > 9 ? '9+' : badge}
                </span>
            )}
        </div>
        <span className={`text-[10px] font-bold uppercase tracking-wider mt-0.5 ${active ? 'text-orange-600' : 'text-gray-500'}`}>{label}</span>
    </button>
);

// ── Main Component ────────────────────────────────────────────────────────────
const MitraDashboard: React.FC<MitraDashboardProps> = ({ uid, user, onPageChange, onLogout }) => {
    const navigate = useNavigate();

    const { "*": tab } = useParams();

    const getTargetMenu = (t: string | undefined): MenuKey => {
        if (!t) return 'overview';
        if (t.startsWith('profile/')) return 'profile';
        return (t as MenuKey) || 'overview';
    };

    const [activeMenu, setActiveMenu] = useState<MenuKey>(getTargetMenu(tab));

    // Sync state with URL — selalu sinkronkan saat tab berubah, termasuk saat tab kosong (fallback ke 'overview')
    useEffect(() => {
        const targetMenu = getTargetMenu(tab);
        if (targetMenu !== activeMenu) {
            setActiveMenu(targetMenu);
        }
    }, [tab]);

    const [bookingTab, setBookingTab] = useState<'pending' | 'awaiting_payment' | 'completed' | 'cancelled'>('pending');
    const [loading, setLoading] = useState(true);
    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
    const [properties, setProperties] = useState<Kost[]>([]);
    const [bookings, setBookings] = useState<any[]>([]);
    const [residentStatus, setResidentStatus] = useState<any[]>([]);
    const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
    const [activeChat, setActiveChat] = useState<ChatSession | null>(null);
    const [chatSearchQuery, setChatSearchQuery] = useState('');
    const [chatCategoryFilter, setChatCategoryFilter] = useState<'all' | 'resident' | 'inquirer'>('all');
    const [propertySearch, setPropertySearch] = useState('');
    const [propertyFilter, setPropertyFilter] = useState<'all' | 'published' | 'km' | 'self' | 'needs_setup' | 'review' | 'suspended'>('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [stats, setStats] = useState({ totalRevenue: 0, availableBalance: 0, pendingApprovals: 0, totalViews: 1240, ctr: 4.2, activeTenants: 0, availableRooms: 0 });
    const [showKostForm, setShowKostForm] = useState(false);
    const [editingKost, setEditingKost] = useState<Partial<Kost> | null>(null);
    const [previewingKost, setPreviewingKost] = useState<Kost | null>(null);
    const [promoPopupSetting, setPromoPopupSetting] = useState<MitraPromoPopupSetting | null>(null);
    const [showPromoPopup, setShowPromoPopup] = useState(false);
    const [kmRequests, setKmRequests] = useState<any[]>([]);
    const [mitraSubscriptionStatus, setMitraSubscriptionStatus] = useState<string>((user as any)?.subscription_status || 'regular');
    const [isStartingFresh, setIsStartingFresh] = useState(false);
    const [quickRoomModalKost, setQuickRoomModalKost] = useState<Kost | null>(null);
    const [updatingRoomKostId, setUpdatingRoomKostId] = useState<string | null>(null);
    const [complaints, setComplaints] = useState<any[]>([]);
    const [loadingComplaints, setLoadingComplaints] = useState<boolean>(false);
    const [complaintSearch, setComplaintSearch] = useState('');
    const [complaintStatusFilter, setComplaintStatusFilter] = useState<'ALL' | 'open' | 'in_progress' | 'resolved'>('ALL');
    const [complaintUrgencyFilter, setComplaintUrgencyFilter] = useState<'ALL' | 'NORMAL' | 'EMERGENCY'>('ALL');
    const [complaintPropertyFilter, setComplaintPropertyFilter] = useState<string>('ALL');
    const [updatingComplaintId, setUpdatingComplaintId] = useState<string | null>(null);
    const [previewComplaintPhotoUrl, setPreviewComplaintPhotoUrl] = useState<string | null>(null);
    const [activeTicketChatContext, setActiveTicketChatContext] = useState<any | null>(null);
    const [inlineComplaintNote, setInlineComplaintNote] = useState<{ [id: string]: string }>({});
    const draftStorageKey = useMemo(() => {
        const effectiveUid = uid || user?.id;
        return effectiveUid ? `kost_form_draft_${effectiveUid}` : 'kost_form_draft_guest';
    }, [uid, user?.id]);
    const [activeDraft, setActiveDraft] = useState<{
        form: Partial<Kost>;
        step: number;
        managementOption?: string;
        lastSaved?: string;
        draftPhotos?: any[];
    } | null>(null);

    const isVerified = user?.verification_status === 'verified';

    // Helper status permohonan KostManager yang telah selesai/inaktif/batal/ditutup
    const CLOSED_KM_STATUSES = useMemo(() => ['COMPLETED', 'ACTIVE', 'INACTIVE', 'CANCELLED', 'REJECTED', 'CLOSED', 'TERMINATED'], []);

    // Cek apakah mitra memiliki properti aktif yang dikelola KostManager (per-properti, tidak terpengaruh flag akun lama)
    const isKostManager = useMemo(() => {
        return properties.some((p: any) => p.is_managed === true || p.isManaged === true || p.managed_by === 'kostmanager' || p.kost_manager_status === 'ACTIVE' || p.kostManager?.status === 'ACTIVE' || (p as any)?.is_managed_active === true);
    }, [properties]);

    // Cek apakah ada permohonan KostManager yang sedang aktif dalam proses (bukan yang sudah inaktif/ditolak/dibatalkan/selesai)
    const hasPendingKmRequest = useMemo(() => {
        return kmRequests.some((r: any) => {
            const s = (r.status || '').toUpperCase();
            return s && !CLOSED_KM_STATUSES.includes(s);
        });
    }, [kmRequests, CLOSED_KM_STATUSES]);

    const activeKmRequest = useMemo(() => {
        return kmRequests.find((r: any) => {
            const s = (r.status || '').toUpperCase();
            return s && !CLOSED_KM_STATUSES.includes(s);
        }) || null;
    }, [kmRequests, CLOSED_KM_STATUSES]);

    const handleMenuChange = (menu: MenuKey) => {
        navigate(`${Page.DASHBOARD_MITRA}/${menu}`);
    };

    const handleClosePromoPopup = useCallback(() => {
        setShowPromoPopup(false);
        try {
            sessionStorage.setItem('km_promo_popup_closed_session', 'true');
        } catch { }
    }, []);

    const handleLogoutWithCleanup = useCallback(async () => {
        try {
            sessionStorage.removeItem('km_promo_popup_closed_session');
        } catch { }
        if (onLogout) {
            onLogout();
        } else {
            try {
                await supabase.auth.signOut();
            } catch (e) {
                console.error('Logout error:', e);
            } finally {
                window.location.href = '/';
            }
        }
    }, [onLogout]);

    // Load promo popup setting on mount (hanya jika identitas terverifikasi dan bukan KostManager)
    useEffect(() => {
        if (isKostManager || !isVerified) {
            setShowPromoPopup(false);
            return;
        }

        getMitraPromoPopupSetting().then(setting => {
            setPromoPopupSetting(setting);
        }).catch(err => console.warn('Could not load promo popup setting:', err));

        getKostManagerFeeSettings().then(feeSet => {
            setKmFeeSettings(feeSet);
        }).catch(err => console.warn('Could not load KM fee setting:', err));
    }, [isKostManager, isVerified]);

    // Pop-up iklan promosi KostManager HANYA boleh muncul jika:
    // 1. Identitas mitra SUDAH terverifikasi resmi (isVerified)
    // 2. Mitra BUKAN KostManager aktif (isKostManager === false)
    // 3. Data sudah selesai dimuat (!loading)
    // 4. Berada pada tab yang relevan (overview / properties)
    // 5. Pengguna BELUM pernah menutup pop-up pada sesi penjelajahan ini (anti-spam sessionStorage)
    useEffect(() => {
        if (!isVerified || isKostManager) {
            setShowPromoPopup(false);
            return;
        }

        let isDismissed = false;
        try {
            isDismissed = sessionStorage.getItem('km_promo_popup_closed_session') === 'true';
        } catch { }

        if (!loading && !isDismissed && (activeMenu === 'overview' || activeMenu === 'properties')) {
            setShowPromoPopup(true);
        } else {
            setShowPromoPopup(false);
        }
    }, [activeMenu, isKostManager, isVerified, loading]);

    // Handle Escape key for popup
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                handleClosePromoPopup();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleClosePromoPopup]);

    const checkDraft = useCallback(() => {
        try {
            const raw = localStorage.getItem(draftStorageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.form && (parsed.form.title || parsed.form.address || parsed.form.price || parsed.step > 0 || (parsed.form.roomTypes && parsed.form.roomTypes.length > 0))) {
                    setActiveDraft(parsed);
                    return;
                }
            }
        } catch { }
        setActiveDraft(null);
    }, [draftStorageKey]);

    useEffect(() => {
        checkDraft();
        const handleDraftSync = () => checkDraft();
        window.addEventListener('kost_draft_updated', handleDraftSync);
        window.addEventListener('storage', handleDraftSync);
        return () => {
            window.removeEventListener('kost_draft_updated', handleDraftSync);
            window.removeEventListener('storage', handleDraftSync);
        };
    }, [checkDraft]);

    const handleDeleteDraft = async (e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const confirmed = await showConfirm({
            title: 'Hapus Draft Pendaftaran',
            message: 'Apakah Anda yakin ingin menghapus draft pendaftaran kost ini? Data formulir yang belum disimpan akan dibersihkan.',
            confirmText: 'Hapus Draft',
            variant: 'danger',
        });
        if (confirmed) {
            try {
                localStorage.removeItem(draftStorageKey);
                setActiveDraft(null);
                window.dispatchEvent(new Event('kost_draft_updated'));
                showToast.info('Draft pendaftaran berhasil dihapus.');
            } catch { }
        }
    };

    const handleResumeDraft = () => {
        if (checkVerification()) {
            setEditingKost(null);
            setIsStartingFresh(false);
            setShowKostForm(true);
        }
    };

    const [dynamicChartData, setDynamicChartData] = useState<any[]>(CHART_DATA);

    // Withdrawal State
    const [withdrawalHistory, setWithdrawalHistory] = useState<any[]>([]);
    const [isWithdrawing, setIsWithdrawing] = useState(false);
    const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);
    const [withdrawAmount, setWithdrawAmount] = useState('');
    const [isLoadingWallet, setIsLoadingWallet] = useState(false);

    // Withdrawal Bank Info State
    const [withdrawalAccount, setWithdrawalAccount] = useState({
        bank_name: user?.bank_name || 'BCA',
        bank_account: user?.bank_account || '123 - 4567 - 8890',
        bank_account_name: user?.bank_account_name || user?.displayName || user?.name || '-'
    });
    const [isEditingBank, setIsEditingBank] = useState(false);
    const [isSavingBank, setIsSavingBank] = useState(false);
    const [editForm, setEditForm] = useState({ ...withdrawalAccount });
    const [isTestingWa, setIsTestingWa] = useState(false);
    const [testWaPhone, setTestWaPhone] = useState('');
    const [selectedBookingForProfile, setSelectedBookingForProfile] = useState<any | null>(null);
    const [selectedUserForProfile, setSelectedUserForProfile] = useState<any | null>(null);
    const [rejectingBooking, setRejectingBooking] = useState<any | null>(null);
    const [selectedRejectReason, setSelectedRejectReason] = useState<string>('Kamar sudah terisi oleh penyewa offline');
    const [customRejectReason, setCustomRejectReason] = useState<string>('');
    const [isSubmittingReject, setIsSubmittingReject] = useState<boolean>(false);
    const [approvingBooking, setApprovingBooking] = useState<any | null>(null);
    const [isSubmittingApprove, setIsSubmittingApprove] = useState<boolean>(false);
    const [selectedWithdrawalDetail, setSelectedWithdrawalDetail] = useState<any | null>(null);

    // --- KOSTMANAGER SMART AUTO-PILOT STATE ---
    const [selectedKmForRooms, setSelectedKmForRooms] = useState<Kost | null>(null);
    const [showKmRoomTracker, setShowKmRoomTracker] = useState(false);
    const [selectedKmForRequest, setSelectedKmForRequest] = useState<Kost | null>(null);
    const [showKmRequestModal, setShowKmRequestModal] = useState(false);
    const [requestTab, setRequestTab] = useState<'hold' | 'price' | 'maintenance' | 'contact'>('hold');
    const [requestRoomNumber, setRequestRoomNumber] = useState('');
    const [requestNotes, setRequestNotes] = useState('');
    const [requestTargetPrice, setRequestTargetPrice] = useState('');
    const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

    // --- LAPORAN KEUANGAN BULANAN PER PROPERTI STATE ---
    const [selectedKostForFinance, setSelectedKostForFinance] = useState<Kost | null>(null);
    const [financeMonth, setFinanceMonth] = useState<number>(() => new Date().getMonth());
    const [financeYear, setFinanceYear] = useState<number>(() => new Date().getFullYear());
    const [kmFeeSettings, setKmFeeSettings] = useState<KostManagerFeeSettings>(DEFAULT_KOSTMANAGER_FEE_SETTINGS);

    // --- PANDUAN MULAI CEPAT (QUICK START GUIDE) STATE ---
    const [hasViewedListing, setHasViewedListing] = useState<boolean>(() => {
        try {
            return localStorage.getItem(`mitra_viewed_listing_${uid || 'guest'}`) === 'true';
        } catch {
            return false;
        }
    });
    const [tourCompleted, setTourCompleted] = useState<boolean>(() => {
        try {
            return localStorage.getItem(`mitra_tour_completed_${uid || 'guest'}`) === 'true';
        } catch {
            return false;
        }
    });
    const [isGuideDismissed, setIsGuideDismissed] = useState<boolean>(() => {
        try {
            return localStorage.getItem(`mitra_tour_dismissed_${uid || 'guest'}`) === 'true';
        } catch {
            return false;
        }
    });

    useEffect(() => {
        try {
            const isCompleted = localStorage.getItem(`mitra_tour_completed_${uid || 'guest'}`) === 'true';
            const isDismissed = localStorage.getItem(`mitra_tour_dismissed_${uid || 'guest'}`) === 'true';
            setTourCompleted(isCompleted);
            setIsGuideDismissed(isDismissed);
            setHasViewedListing(localStorage.getItem(`mitra_viewed_listing_${uid || 'guest'}`) === 'true');
        } catch { }
    }, [uid]);

    const handleViewListing = () => {
        if (properties.length > 0) {
            setPreviewingKost(properties[0]);
        } else {
            navigate(Page.LISTINGS);
        }
        setHasViewedListing(true);
        try {
            localStorage.setItem(`mitra_viewed_listing_${uid || 'guest'}`, 'true');
        } catch { }
    };

    const handleDismissGuide = () => {
        setIsGuideDismissed(true);
        try {
            localStorage.setItem(`mitra_tour_dismissed_${uid || 'guest'}`, 'true');
        } catch { }
    };

    const handleOpenGuide = () => {
        setIsGuideDismissed(false);
        try {
            localStorage.removeItem(`mitra_tour_dismissed_${uid || 'guest'}`);
        } catch { }
    };

    const handleCompleteTour = () => {
        try {
            localStorage.setItem(`mitra_tour_completed_${uid || 'guest'}`, 'true');
            localStorage.setItem(`mitra_tour_dismissed_${uid || 'guest'}`, 'true');
        } catch { }
        setTourCompleted(true);
        setIsGuideDismissed(true);
    };

    const handleSubmitKmRequest = async () => {
        if (!selectedKmForRequest) return;
        if (requestTab === 'hold' && !requestRoomNumber) {
            showToast.warning('Silakan pilih nomor kamar yang ingin di-hold/kunci.');
            return;
        }
        if (requestTab === 'price' && (!requestTargetPrice || !requestNotes)) {
            showToast.warning('Silakan masukkan harga baru dan alasan penyesuaian.');
            return;
        }
        if (requestTab === 'maintenance' && !requestNotes) {
            showToast.warning('Silakan jelaskan detail perbaikan atau kendala fasilitas.');
            return;
        }

        setIsSubmittingRequest(true);
        try {
            showToast.success('Permintaan Anda berhasil dikirim ke Tim KostManager RuangSinggah! Tim kami akan segera menindaklanjuti.');
            setShowKmRequestModal(false);
            setRequestNotes('');
            setRequestRoomNumber('');
            setRequestTargetPrice('');
        } catch (e: any) {
            showToast.error('Gagal mengirim permintaan: ' + e.message);
        } finally {
            setIsSubmittingRequest(false);
        }
    };

    const handleTestWhatsApp = async () => {
        if (!testWaPhone) {
            showToast.warning('Masukkan nomor WhatsApp (format 628xxx).');
            return;
        }
        setIsTestingWa(true);
        try {
            const res = await sendWhatsAppTemplate({
                to: testWaPhone,
                templateName: 'hello_world'
            });
            if (res.success) {
                showToast.success('Berhasil! Silakan cek pesan WhatsApp Anda.');
            } else {
                showToast.error('Gagal: ' + (res.error?.error?.message || 'Error tidak diketahui'));
            }
        } catch (err: any) {
            showToast.error('Error: ' + err.message);
        } finally {
            setIsTestingWa(false);
        }
    };

    const saveWithdrawalAccount = async () => {
        if (!editForm.bank_name || !editForm.bank_account || !editForm.bank_account_name) {
            showToast.warning('Mohon lengkapi nama bank, nomor rekening, dan nama pemilik rekening.');
            return;
        }
        if (editForm.bank_account.replace(/\D/g, '').length < 4) {
            showToast.warning('Nomor rekening tidak valid. Mohon periksa kembali.');
            return;
        }
        setIsSavingBank(true);
        try {
            const cleanAccount = editForm.bank_account.trim();
            const cleanName = editForm.bank_account_name.trim().toUpperCase();
            const { error } = await supabase.from('user_bank_accounts').upsert({
                user_id: uid,
                bank_name: editForm.bank_name,
                bank_account: cleanAccount,
                bank_account_name: cleanName,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });
            if (error) throw error;

            // Also trigger auth metadata update to sync with App.tsx
            await supabase.auth.updateUser({
                data: {
                    bank_name: editForm.bank_name,
                    bank_account: cleanAccount,
                    bank_account_name: cleanName
                }
            });

            setWithdrawalAccount({
                bank_name: editForm.bank_name,
                bank_account: cleanAccount,
                bank_account_name: cleanName
            });
            setIsEditingBank(false);
            showToast.success('Rekening penarikan berhasil disimpan & terhubung!');
        } catch (e: any) {
            showToast.error('Gagal menyimpan rekening: ' + e.message);
        } finally {
            setIsSavingBank(false);
        }
    };

    const checkVerification = () => {
        if (!isVerified) {
            showToast.warning('Akses Dibatasi! Anda harus memverifikasi identitas terlebih dahulu sebelum menambah atau mengelola unit kost.');
            handleMenuChange('profile');
            return false;
        }
        return true;
    };

    const loadData = async (silent = false) => {
        if (!uid) return;
        if (!silent) setLoading(true);
        try {
            const [propsData, rawBookingsData, statusRecords, chatData, withdrawalRequestsData, kmRequestsData, mitraData] = await Promise.all([
                getOwnerProperties(uid),
                getOwnerBookings(uid),
                getResidentStatus(uid),
                getMyChatSessions(uid, 'owner'),
                supabase.from('withdrawal_requests').select('*').eq('agent_id', uid).order('created_at', { ascending: false }),
                supabase.from('kostmanager_requests').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
                supabase.from('mitra').select('subscription_status').eq('user_id', uid).maybeSingle()
            ]);

            if (mitraData?.data?.subscription_status) {
                setMitraSubscriptionStatus(mitraData.data.subscription_status);
            }

            // GROUPING LOGIC: Group split transactions (Rent + Facility) into one card for the Owner
            const groupedBookingsMap = new Map<string, any>();

            // First pass: map all booking_session_ids to the main transaction ID
            const sessionToParentMap = new Map<string, string>();
            rawBookingsData.forEach((b: any) => {
                const bMeta = typeof b.metadata === 'string' ? JSON.parse(b.metadata) : (b.metadata || {});
                if (bMeta.booking_session_id && (b.product_type === 'kost_booking' || b.product_type === 'perpanjangan_sewa')) {
                    sessionToParentMap.set(bMeta.booking_session_id, b.id);
                }
            });

            rawBookingsData.forEach((b: any) => {
                const bMeta = typeof b.metadata === 'string' ? JSON.parse(b.metadata) : (b.metadata || {});

                // Determine the "True Parent ID" for this transaction
                // 1. If it has a booking_session_id that we mapped to a parent
                // 2. If it has a direct parent_order_id
                // 3. Fallback to its own ID
                const trueParentId = (bMeta.booking_session_id ? sessionToParentMap.get(bMeta.booking_session_id) : null)
                    || bMeta.parent_order_id
                    || b.id;

                if (!groupedBookingsMap.has(trueParentId)) {
                    groupedBookingsMap.set(trueParentId, {
                        ...b,
                        all_transactions: [b],
                        total_amount: Number(b.amount || 0)
                    });
                } else {
                    const existing = groupedBookingsMap.get(trueParentId);
                    existing.all_transactions.push(b);
                    existing.total_amount += Number(b.amount || 0);

                    // Priority for main display info: 'kost_booking' or 'perpanjangan_sewa'
                    const isMainProduct = ['kost_booking', 'perpanjangan_sewa', 'rent', 'kost'].includes(b.product_type);
                    if (isMainProduct) {
                        existing.id = b.id; // Ensure head ID is the Rent ID
                        existing.product_type = b.product_type;
                        existing.metadata = { ...existing.metadata, ...bMeta };
                        existing.amount = b.amount;
                    }
                }
            });

            const bookingsData = Array.from(groupedBookingsMap.values()).map(group => ({
                ...group,
                amount: group.total_amount // UI expects 'amount' to be the total
            }));

            const withdrawals = withdrawalRequestsData.data || [];
            setWithdrawalHistory(withdrawals);

            setProperties(propsData);
            setBookings(bookingsData);
            setResidentStatus(statusRecords);
            syncOverdueTenanciesAutoActivate(statusRecords || []).catch(() => {});

            // Filter sesi chat: Pesan terkait properti KostManager dikelola oleh CS KostManager (tidak masuk ke Mitra)
            const kmPropIds = new Set(
                (propsData || [])
                    .filter((p: any) => p.is_managed === true || p.isManaged === true || p.kost_manager_status === 'ACTIVE' || p.kostManager?.status === 'ACTIVE')
                    .map((p: any) => p.id)
            );
            const nonKmChatSessions = (chatData || []).filter((s: any) => !kmPropIds.has(s.property_id));
            setChatSessions(nonKmChatSessions);

            setKmRequests(kmRequestsData.data || []);

            // Ambil seluruh tiket kendala kamar untuk seluruh properti milik mitra
            const allPropIds = (propsData || []).map((p: any) => p.id).filter(Boolean);
            if (allPropIds.length > 0) {
                try {
                    const { data: compData, error: compErr } = await supabase
                        .from('complaints')
                        .select('*')
                        .in('kost_id', allPropIds)
                        .order('created_at', { ascending: false });
                    if (!compErr && compData) {
                        setComplaints(compData);
                    }
                } catch (cErr) {
                    console.warn('[MitraDashboard] Error loading complaints:', cErr);
                }
            }

            // --- TIME TRAVEL SYNCED ANALYTICS ---
            const now = getCurrentDate();
            const currentMonth = now.getMonth();
            const currentYear = now.getFullYear();

            // 1. All-time paid revenue
            const allTimeRevenue = bookingsData
                .filter(b => ['PAID', 'COMPLETED'].includes((b.status || '').toUpperCase()))
                .reduce((a, b) => a + (b.amount || 0), 0);

            // 2. Total withdrawn
            const totalWithdrawn = withdrawals
                .filter(w => w.status !== 'rejected')
                .reduce((a, w) => a + Number(w.amount || 0), 0);

            // 3. Available balance
            const availableBalance = Math.max(0, allTimeRevenue - totalWithdrawn);

            // 4. Views (Total views from properties)
            const totalViews = propsData.reduce((a: number, p: any) => {
                const pViews = Number(p.views || (p.metadata && p.metadata.views) || (p.metadata && p.metadata.daily_views ? Object.values(p.metadata.daily_views).reduce((sum: number, val: any) => sum + Number(val || 0), 0) : 0) || 0);
                return a + pViews;
            }, 0);

            // 5. Active Tenants (Hanya menghitung fase ACTIVE_LEASE: sudah handover manual / auto-activate / penghuni survey)
            const activeCount = statusRecords.filter(r => {
                const lc = resolveTenancyLifecycle(r, now);
                if (!lc.isActiveLease) return false;
                const daysLeft = r.end_date ? Math.ceil((new Date(r.end_date).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : 0;
                return daysLeft >= 0;
            }).length;

            // 6. Available Rooms Listed by Owner (Across all properties and room types)
            const totalAvailableRooms = propsData.reduce((total: number, p: any) => {
                const roomTypes = p.roomTypes || p.room_types || [];
                if (Array.isArray(roomTypes) && roomTypes.length > 0) {
                    const pAvail = roomTypes.reduce((sum: number, rt: any) => {
                        const count = rt.availableRoomCount ?? rt.available_rooms ?? (rt.isAvailable !== false ? 1 : 0);
                        return sum + Math.max(0, Number(count) || 0);
                    }, 0);
                    return total + pAvail;
                }
                return total + Math.max(0, Number(p.availableRooms || p.available_rooms || 0));
            }, 0);

            // 6. Dynamic Chart Data (Last 7 Days Views Trend)
            const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
            const last7DaysData = [];
            for (let i = 6; i >= 0; i--) {
                const d = new Date(now);
                d.setDate(d.getDate() - i);
                const dayLabel = days[d.getDay()];
                const dateKey = d.toISOString().split('T')[0];

                let dayViews = 0;
                propsData.forEach((p: any) => {
                    const meta = p.metadata || {};
                    const dv = meta.daily_views || {};
                    dayViews += Number(dv[dateKey] || 0);
                });

                last7DaysData.push({ day: dayLabel, views: dayViews });
            }
            setDynamicChartData(last7DaysData);

            // 7. Click-Through Rate (CTR) Calculation: (Bookings + Chat Inquiries) / Total Views
            const totalInteractions = bookingsData.length + nonKmChatSessions.length;
            const computedCtr = totalViews > 0
                ? parseFloat(((totalInteractions / totalViews) * 100).toFixed(1))
                : (totalInteractions > 0 ? 100 : 0);

            setStats({
                totalRevenue: allTimeRevenue,
                availableBalance: availableBalance,
                pendingApprovals: bookingsData.filter(b => (b.status || '').toUpperCase() === 'PENDING_APPROVAL' && !kmPropIds.has(b.product_id)).length,
                totalViews: totalViews,
                activeTenants: activeCount,
                availableRooms: totalAvailableRooms,
                ctr: computedCtr
            });
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        localStorage.setItem('portal_view', 'owner');
        if (user) {
            setWithdrawalAccount({
                bank_name: user.bank_name || 'BCA',
                bank_account: user.bank_account || '123 - 4567 - 8890',
                bank_account_name: user.bank_account_name || user.displayName || user.name || '-'
            });
            setEditForm({
                bank_name: user.bank_name || 'BCA',
                bank_account: user.bank_account || '123 - 4567 - 8890',
                bank_account_name: user.bank_account_name || user.displayName || user.name || '-'
            });
        }
        loadData(true);

        // Real-time subscriptions
        if (uid) {
            const sessionsChannel = supabase
                .channel('mitra-chat-sessions')
                .on('postgres_changes', {
                    event: '*',
                    schema: 'public',
                    table: 'chat_sessions',
                    filter: `owner_id=eq.${uid}`
                }, () => {
                    loadData(true);
                })
                .subscribe();

            const statusChannel = supabase
                .channel('mitra-resident-status')
                .on('postgres_changes', {
                    event: '*',
                    schema: 'public',
                    table: 'resident_status'
                }, () => {
                    console.log('Resident status change detected');
                    loadData(true);
                })
                .subscribe();

            return () => {
                supabase.removeChannel(sessionsChannel);
                supabase.removeChannel(statusChannel);
            };
        }
    }, [uid, user]);

    const getBookingSlaInfo = (createdAtStr?: string) => {
        if (!createdAtStr) return { label: 'Batas Konfirmasi: 24 Jam', isUrgent: false, isExpired: false };
        const createdTime = new Date(createdAtStr).getTime();
        if (isNaN(createdTime)) return { label: 'Batas Konfirmasi: 24 Jam', isUrgent: false, isExpired: false };
        const MAX_SLA_MS = 24 * 60 * 60 * 1000;
        const expiryTime = createdTime + MAX_SLA_MS;
        const simTime = getCurrentDate().getTime();
        const wallTime = Date.now();
        const now = simTime < createdTime ? wallTime : simTime;
        const effectiveNow = Math.max(now, createdTime);
        const diffMs = expiryTime - effectiveNow;
        
        if (diffMs <= 0 || (expiryTime - Math.max(simTime, wallTime)) <= 0) {
            return { label: 'Waktu Respon Berakhir (24 Jam)', isUrgent: true, isExpired: true };
        }
        const safeDiffMs = Math.min(MAX_SLA_MS, Math.max(0, diffMs));
        const hours = Math.floor(safeDiffMs / (1000 * 60 * 60));
        const minutes = Math.floor((safeDiffMs % (1000 * 60 * 60)) / (1000 * 60));
        const isUrgent = hours < 6;
        const label = hours > 0 
            ? `Sisa Respon: ${hours} Jam ${minutes} Menit` 
            : `Sisa Respon: ${minutes} Menit (Mendesak)`;
        return { label, isUrgent, isExpired: false, hours, minutes };
    };

    const handleApprove = (group: any) => {
        setApprovingBooking(group);
    };

    const handleConfirmApprove = async () => {
        if (!approvingBooking) return;
        try {
            setIsSubmittingApprove(true);
            const transactions = approvingBooking.all_transactions || [approvingBooking];
            await Promise.all(transactions.map((t: any) => updateBookingStatus(t.id, 'AWAITING_PAYMENT')));
            await loadData();
            setApprovingBooking(null);
        } catch (err: any) {
            console.error('Gagal menyetujui pesanan:', err);
            showToast.error('Gagal menyetujui: ' + (err.message || 'Terjadi kesalahan'));
        } finally {
            setIsSubmittingApprove(false);
        }
    };

    const openRejectModal = (group: any) => {
        setRejectingBooking(group);
        setSelectedRejectReason('Kamar sudah terisi oleh penyewa offline');
        setCustomRejectReason('');
    };

    const handleConfirmReject = async () => {
        if (!rejectingBooking) return;
        const finalReason = selectedRejectReason === 'Lainnya' 
            ? (customRejectReason.trim() || 'Alasan penolakan tidak dicantumkan') 
            : selectedRejectReason;

        try {
            setIsSubmittingReject(true);
            const transactions = rejectingBooking.all_transactions || [rejectingBooking];
            await Promise.all(transactions.map((t: any) => 
                updateBookingStatus(t.id, 'REJECTED', { rejection_reason: finalReason })
            ));
            await loadData();
            setRejectingBooking(null);
            showToast.info('Pengajuan sewa telah ditolak dengan alasan: ' + finalReason);
        } catch (err: any) {
            showToast.error('Gagal menolak pesanan: ' + err.message);
        } finally {
            setIsSubmittingReject(false);
        }
    };

    const handleOwnerConfirmHandover = async (booking: any) => {
        const bMeta = booking.metadata || {};
        const plannedStart = booking.start_date || bMeta.startDate;
        const nowObj = getCurrentDate();
        const todayStr = nowObj.toISOString().split('T')[0];
        const isEarly = Boolean(plannedStart && todayStr < plannedStart);

        const formatD = (dStr: string) => {
            const d = new Date(dStr);
            return isNaN(d.getTime()) ? dStr : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
        };

        const confirmed = await showConfirm({
            title: 'Konfirmasi Serah Terima Kunci',
            message: isEarly
                ? `Calon penghuni dijadwalkan masuk tanggal ${formatD(plannedStart)}. Menyerahkan kunci hari ini (${formatD(todayStr)}) akan memajukan masa sewa penyewa mulai hari ini.`
                : `Konfirmasi bahwa Anda telah menyerahkan kunci kamar fisik kepada calon penghuni (${booking.user?.name || 'Penghuni'})?`,
            details: isEarly ? 'Jatuh tempo sewa dan perpanjangan berikutnya akan disesuaikan secara proporsional.' : undefined,
            confirmText: 'Ya, Serahkan Kunci',
            variant: isEarly ? 'warning' : 'primary',
        });
        if (!confirmed) return;
        try {
            setLoading(true);
            const targetId = booking.resident_status_id || booking.id;
            const res = await confirmCheckIn(targetId, 'owner', 'Kunci diserahkan langsung oleh pemilik kost');
            if (res.success) {
                if ((res as any).isEarly) {
                    showToast.success(`Serah terima kunci dicatat! Masa sewa dimajukan menjadi ${formatD((res as any).newStartDate)} s/d ${formatD((res as any).newEndDate)}.`);
                } else {
                    showToast.success('Serah terima kunci kamar berhasil dicatat. Status sewa kini aktif.');
                }
                await loadData();
            } else {
                showToast.error('Gagal serah terima: ' + (res.error || 'Terjadi kesalahan'));
            }
        } catch (err: any) {
            showToast.error('Terjadi kesalahan: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleApproveEarlyCheckIn = async (booking: any) => {
        const proposedDate = booking.metadata?.early_checkin_proposed_date;
        if (!proposedDate) {
            showToast.warning('Tanggal early check-in tidak valid.');
            return;
        }
        const confirmed = await showConfirm({
            title: 'Setujui Masuk Lebih Awal',
            message: `Setujui pemajuan tanggal masuk menjadi ${proposedDate}?`,
            details: 'Tanggal mulai dan selesai sewa akan otomatis diperbarui. Serah terima kunci tetap dilakukan saat penyewa tiba di kost.',
            confirmText: 'Ya, Setujui',
            variant: 'primary',
        });
        if (!confirmed) return;
        try {
            setLoading(true);
            const targetId = booking.resident_status_id || booking.id;
            const res = await approveEarlyCheckIn(targetId, proposedDate);
            if (res.success) {
                showToast.success(`Permintaan masuk lebih awal disetujui! Periode baru: ${res.newStartDate} s/d ${res.newEndDate}.`);
                await loadData();
            } else {
                showToast.error('Gagal menyetujui: ' + (res.error || 'Terjadi kesalahan'));
            }
        } catch (err: any) {
            showToast.error('Terjadi kesalahan: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteKost = async (id: string) => {
        const confirmed = await showConfirm({
            title: 'Hapus Kost Permanen',
            message: 'Apakah Anda yakin ingin menghapus kost ini secara permanen? Tindakan ini tidak dapat dibatalkan.',
            confirmText: 'Ya, Hapus Kost',
            variant: 'danger',
        });
        if (!confirmed) return;
        try {
            setLoading(true);
            const { error } = await supabase
                .from('properties')
                .delete()
                .eq('id', id);
            if (error) throw error;

            showToast.success('Kost berhasil dihapus.');
            await loadData();
        } catch (err: any) {
            showToast.error('Gagal menghapus kost: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleWithdraw = async () => {
        const available = stats.availableBalance;
        const requestedAmount = withdrawAmount ? parseCurrencyInput(withdrawAmount) : available;
        
        if (requestedAmount < 10000) {
            showToast.warning('Nominal minimal penarikan adalah Rp 10.000');
            return;
        }
        if (requestedAmount > available) {
            showToast.warning(`Nominal penarikan (${FORMAT_CURRENCY(requestedAmount)}) melebihi saldo tersedia (${FORMAT_CURRENCY(available)}).`);
            return;
        }
        if (!withdrawalAccount.bank_name || !withdrawalAccount.bank_account || !withdrawalAccount.bank_account_name) {
            showToast.warning('Silakan lengkapi dan simpan data rekening Anda terlebih dahulu.');
            return;
        }
        setIsWithdrawing(true);
        try {
            // Re-verify fresh pending withdrawals in DB to prevent duplicate/concurrent withdrawal race conditions
            const { data: freshWds, error: freshErr } = await supabase
                .from('withdrawal_requests')
                .select('id, status, amount')
                .eq('agent_id', uid);
            if (freshErr) throw freshErr;

            const hasPending = (freshWds || []).some((w: any) => String(w.status || '').toLowerCase() === 'pending');
            if (hasPending) {
                showToast.warning('Masih ada pengajuan penarikan berstatus Menunggu yang sedang diproses Admin.');
                await loadData(true);
                return;
            }

            const committedAmount = (freshWds || [])
                .filter((w: any) => String(w.status || '').toLowerCase() !== 'rejected')
                .reduce((acc: number, w: any) => acc + Number(w.amount || 0), 0);
            const allTimeRevenue = (bookings || [])
                .filter((b: any) => ['PAID', 'COMPLETED'].includes((b.status || '').toUpperCase()))
                .reduce((acc: number, b: any) => acc + Number(b.amount || 0), 0);
            const freshAvailable = Math.max(0, allTimeRevenue - committedAmount);
            if (requestedAmount > freshAvailable) {
                showToast.warning(`Saldo tersedia terbaru (${FORMAT_CURRENCY(freshAvailable)}) tidak mencukupi untuk penarikan ini.`);
                await loadData(true);
                return;
            }

            const basePayload = {
                agent_id: uid,
                amount: requestedAmount,
                bank_name: withdrawalAccount.bank_name,
                bank_account: withdrawalAccount.bank_account,
                bank_account_name: withdrawalAccount.bank_account_name,
                status: 'pending'
            };
            const idempotencyKey = `wd-mitra-${uid.slice(0, 8)}-${Date.now()}`;
            let insertRes = await supabase
                .from('withdrawal_requests')
                .insert([{ ...basePayload, idempotency_key: idempotencyKey }]);

            if (insertRes.error && /column .* does not exist|Could not find the/i.test(insertRes.error.message || '')) {
                insertRes = await supabase.from('withdrawal_requests').insert([basePayload]);
            }
            if (insertRes.error) throw insertRes.error;

            showToast.success(`Pengajuan penarikan dana sebesar ${FORMAT_CURRENCY(requestedAmount)} berhasil dikirim! Diproses maksimal 1x24 jam kerja.`);
            setShowWithdrawConfirm(false);
            setWithdrawAmount('');
            await loadData();

            notifyAdminWithdrawalRequest({
                agent_id: uid,
                agent_name: user?.displayName || user?.name || 'Mitra (Owner)',
                amount: requestedAmount,
                bank_name: withdrawalAccount.bank_name,
                bank_account: withdrawalAccount.bank_account,
                bank_account_name: withdrawalAccount.bank_account_name
            });
        } catch (error: any) {
            console.error('Error submitting withdrawal:', error);
            showToast.error('Gagal mengirim pengajuan penarikan: ' + error.message);
        } finally {
            setIsWithdrawing(false);
        }
    };

    const kmPropIds = new Set(
        (properties || [])
            .filter((p: any) => p.is_managed === true || p.isManaged === true || p.kost_manager_status === 'ACTIVE' || p.kostManager?.status === 'ACTIVE')
            .map((p: any) => p.id)
    );

    const filteredBookings = bookings.filter(b => {
        const s = (b.status || '').toUpperCase();
        const isKm = kmPropIds.has(b.product_id);
        if (bookingTab === 'pending') return s === 'PENDING_APPROVAL' && !isKm;
        if (bookingTab === 'awaiting_payment') return s === 'AWAITING_PAYMENT';
        if (bookingTab === 'completed') return s === 'PAID' || s === 'COMPLETED';
        if (bookingTab === 'cancelled') return ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(s);
        return false;
    });

    const pendingCount = bookings.filter(b => (b.status || '').toUpperCase() === 'PENDING_APPROVAL' && !kmPropIds.has(b.product_id)).length;
    const chatUnreadCount = (chatSessions || []).reduce((acc, s) => acc + (s.unread_count || 0), 0);

    const NAV_ITEMS: { key: MenuKey; icon: React.ReactNode; label: string; badge?: number }[] = [
        { key: 'overview', icon: <Zap size={20} />, label: 'Beranda' },
        { key: 'properties', icon: <Home size={20} />, label: 'Kelola Kost', badge: properties.filter((p: any) => p.status !== 'published' && !p.isManaged && (p as any).metadata?.km_requires_self_setup === true).length },
        { key: 'km_progress', icon: <Sparkles size={20} />, label: 'Program KM', badge: kmRequests.filter((r: any) => !CLOSED_KM_STATUSES.includes((r.status || '').toUpperCase())).length },
        { key: 'bookings', icon: <ClipboardList size={20} />, label: 'Pesanan', badge: pendingCount },
        { key: 'tenants', icon: <Users size={20} />, label: 'Penghuni Aktif', badge: stats.activeTenants },
        { key: 'complaints', icon: <Wrench size={20} />, label: 'Kendala Hunian', badge: complaints.filter(c => c.status === 'open').length },
        { key: 'chat', icon: <MessageSquare size={20} />, label: 'Pesan', badge: chatUnreadCount },
        { key: 'wallet', icon: <Wallet size={20} />, label: 'Dompet' },
        { key: 'profile', icon: <User size={20} />, label: 'Profil' },
    ];


    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
            </div>
        );
    }

    const fetchMitraComplaints = async () => {
        const propIds = properties.map(p => p.id).filter(Boolean);
        if (propIds.length === 0) return;
        setLoadingComplaints(true);
        try {
            const { data, error } = await supabase
                .from('complaints')
                .select('*')
                .in('kost_id', propIds)
                .order('created_at', { ascending: false });
            if (!error && data) {
                setComplaints(data);
            }
        } catch (err) {
            console.error('Error fetching complaints:', err);
        } finally {
            setLoadingComplaints(false);
        }
    };

    const handleUpdateComplaintStatus = async (id: string, newStatus: string, adminNotes?: string) => {
        setUpdatingComplaintId(id);
        try {
            const updatePayload: any = {
                status: newStatus,
                updated_at: new Date().toISOString()
            };
            if (adminNotes !== undefined) {
                updatePayload.admin_notes = adminNotes;
            }

            const { error } = await supabase
                .from('complaints')
                .update(updatePayload)
                .eq('id', id);

            if (error) throw error;

            setComplaints(prev => prev.map(c => c.id === id ? { ...c, ...updatePayload } : c));
        } catch (err: any) {
            console.error('Error updating complaint status:', err);
            showToast.error(`Gagal memperbarui status: ${err?.message || 'Koneksi bermasalah'}`);
        } finally {
            setUpdatingComplaintId(null);
        }
    };

    const handleStartComplaintChat = async (c: any) => {
        if (!user || !c.user_id) return;
        try {
            const session = await getOrCreateChatSession(c.user_id, uid, c.kost_id, c.user_name || c.user_full_name || 'Penghuni');
            
            let ticketPhoto = '';
            if (c.photo_url) {
                const trimmed = c.photo_url.trim();
                if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        if (Array.isArray(parsed) && parsed.length > 0) ticketPhoto = parsed[0];
                    } catch {}
                } else if (trimmed.includes('|||')) {
                    ticketPhoto = trimmed.split('|||')[0].trim();
                } else {
                    ticketPhoto = trimmed;
                }
            }

            const ticketCtx = {
                id: c.id,
                title: c.title,
                category: c.category,
                urgency: c.urgency,
                status: c.status,
                roomNumber: c.room_number,
                kostName: c.kost_name,
                photoUrl: ticketPhoto
            };

            // Attach tenant real name to session
            (session as any).complaint_user_name = c.user_name || c.user_full_name;
            if (!session.user || session.user.name === 'Calon Penghuni') {
                session.user = {
                    name: c.user_name || c.user_full_name || 'Penghuni',
                    photo_url: session.user?.photo_url || ''
                };
            }

            setActiveTicketChatContext(ticketCtx);
            handleSelectChat(session);
            handleMenuChange('chat');
        } catch (err: any) {
            console.error('Error opening chat for complaint:', err);
            showToast.error(`Gagal membuka chat: ${err?.message || 'Koneksi bermasalah'}`);
        }
    };

    const handleSelectChat = (session: ChatSession) => {
        setActiveChat(session);
        // Instant optimistic unread reset for this session
        setChatSessions(prev => prev.map(s => s.id === session.id ? { ...s, unread_count: 0 } : s));
        markMessagesAsRead(session.id, 'owner', uid);
    };

    const handleStartChat = async (tenantId: string, kostId: string) => {
        try {
            const session = await getOrCreateChatSession(tenantId, uid, kostId);
            handleSelectChat(session);
            handleMenuChange('chat');
        } catch (e: any) {
            showToast.error('Gagal memulai percakapan: ' + e.message);
        }
    };

    const handlePromoNavigate = (url?: string) => {
        handleClosePromoPopup();
        if (url && url.startsWith('http')) {
            window.open(url, '_blank');
            return;
        }
        if (!isVerified) {
            showToast.warning('Syarat Mendaftar KostManager: Selesaikan verifikasi identitas KTP terlebih dahulu sebelum mendaftar.');
            navigate(`${Page.DASHBOARD_MITRA}/profile?edit=true&step=2`);
            return;
        }
        const target = url ? (url === '/kost-manager' ? Page.KOSTMANAGER : url) : Page.KOSTMANAGER;
        if (onPageChange) {
            onPageChange(target as Page);
        } else {
            navigate(target);
        }
    };

    const renderKostManagerBanner = () => {
        const kmPropsCount = properties.filter((p: any) => p.isManaged || p.is_managed || p.managed_by === 'kostmanager').length;
        const selfPropsCount = properties.filter((p: any) => !(p.isManaged || p.is_managed || p.managed_by === 'kostmanager')).length;
        const hasKmActive = kmPropsCount > 0;

        // KASUS 1: ADA PROPERTI AKTIF DIKELOLA KOSTMANAGER (Baik penuh maupun campuran dengan Kost Biasa)
        if (hasKmActive) {
            return (
                <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 rounded-3xl p-5 lg:p-6 relative overflow-hidden shadow-md border border-emerald-500/20 text-white">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white rounded-full mix-blend-overlay filter blur-2xl opacity-10 -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
                    <div className="relative z-10 flex flex-col md:flex-row gap-4 items-center justify-between">
                        <div className="text-left flex-1">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white/20 rounded-full mb-2 shadow-sm backdrop-blur-sm">
                                <Sparkles size={11} className="text-amber-300 animate-pulse" fill="currentColor" />
                                <span className="text-[9px] font-black uppercase tracking-widest text-amber-200">
                                    {selfPropsCount > 0 ? `${kmPropsCount} Properti Auto-Pilot • ${selfPropsCount} Kost Mandiri` : 'KostManager Auto-Pilot Aktif'}
                                </span>
                            </div>
                            <h3 className="text-base lg:text-lg font-black tracking-tight leading-tight">
                                {selfPropsCount > 0
                                    ? 'Properti KostManager Anda Dikelola Penuh oleh RuangSinggah'
                                    : 'Properti Anda Dikelola Penuh oleh RuangSinggah'}
                            </h3>
                            <p className="text-xs text-emerald-100 leading-relaxed max-w-2xl mt-1 font-medium font-sans">
                                Status kamar, foto terverifikasi, dan promosi properti Auto-Pilot dikelola profesional. {selfPropsCount > 0 ? 'Anda juga dapat mengupgrade kost biasa lainnya kapan saja.' : 'Pantau okupansi kamar dan ajukan request kapan saja.'}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2 w-full md:w-auto">
                            <button
                                onClick={() => handleMenuChange('properties')}
                                className="bg-white hover:bg-emerald-50 text-emerald-800 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-transform active:scale-95 shadow-md shrink-0 flex items-center justify-center gap-1.5 flex-1 md:flex-initial cursor-pointer"
                            >
                                <Eye size={14} /> Pantau Properti
                            </button>
                            <button
                                onClick={() => handlePromoNavigate(Page.KOSTMANAGER)}
                                className="bg-amber-400 hover:bg-amber-300 text-amber-950 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-transform active:scale-95 shadow-md shrink-0 flex items-center justify-center gap-1.5 flex-1 md:flex-initial cursor-pointer"
                            >
                                <Zap size={13} fill="currentColor" /> {selfPropsCount > 0 ? 'Upgrade Kost Lain' : 'Tambah Kost KM'}
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        // KASUS 2: SEDANG DALAM PROSES PENGAJUAN / ONBOARDING KOSTMANAGER
        if (hasPendingKmRequest && activeKmRequest) {
            return (
                <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 rounded-3xl p-5 lg:p-6 relative overflow-hidden shadow-md border border-amber-400/30 text-white">
                    <div className="relative z-10 flex flex-col md:flex-row gap-4 items-center justify-between">
                        <div className="text-left flex-1">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white/20 rounded-full mb-2 shadow-sm backdrop-blur-sm">
                                <Clock size={11} className="text-white animate-pulse" />
                                <span className="text-[9px] font-black uppercase tracking-widest text-amber-100">Upgrade KostManager Sedang Diproses</span>
                            </div>
                            <h3 className="text-base lg:text-lg font-black tracking-tight leading-tight">
                                Permohonan Onboarding: {activeKmRequest.kost_name || 'Properti Anda'}
                            </h3>
                            <p className="text-xs text-orange-100 leading-relaxed max-w-2xl mt-1 font-medium font-sans">
                                Pengajuan Anda sedang dalam tahap verifikasi atau penjadwalan survei lapangan oleh tim agen RuangSinggah.
                            </p>
                        </div>
                        <div className="flex gap-2 w-full md:w-auto">
                            <button
                                onClick={() => navigate('/dashboard-mitra/profile/km-progress')}
                                className="bg-white hover:bg-orange-50 text-orange-800 px-5 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-transform active:scale-95 shadow-md shrink-0 flex items-center justify-center gap-1.5 w-full md:w-auto cursor-pointer"
                            >
                                <TrendingUp size={14} /> Pantau Progress
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        // KASUS 3: BANNER PROMOSI & PENAWARAN OTOMATIS KOSTMANAGER (RASIO 16:9 RAMPING & HEMAT RUANG)
        return (
            <div className="relative w-full aspect-[16/9] sm:aspect-auto sm:min-h-[170px] bg-gradient-to-r from-orange-600 via-amber-600 to-rose-600 rounded-3xl p-3.5 sm:p-5 lg:p-6 overflow-hidden shadow-lg shadow-orange-500/10 border border-orange-400/30 text-white animate-in fade-in duration-500 flex flex-col justify-between">
                {/* Decorative Glow Orbs */}
                <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none -mr-10 -mt-10"></div>
                <div className="absolute bottom-0 left-1/3 w-40 h-40 bg-amber-400/10 rounded-full blur-2xl pointer-events-none"></div>

                {/* Top Section: Category Badge */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white/20 rounded-full shadow-2xs backdrop-blur-md border border-white/20">
                        <Sparkles size={11} className="text-amber-300 animate-pulse" />
                        <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-amber-200">
                            Solusi Auto-Pilot • KostManager
                        </span>
                    </div>
                </div>

                {/* Middle Section: Title & Subtitle */}
                <div className="relative z-10 my-auto py-1">
                    <h3 className="text-sm sm:text-base lg:text-xl font-black tracking-tight leading-snug text-white line-clamp-2">
                        Capek Kelola Kost Sendiri? Serahkan Operasional ke KostManager!
                    </h3>
                    <p className="text-[10px] sm:text-xs text-orange-100/90 leading-snug max-w-2xl mt-1 font-medium line-clamp-2">
                        Terima beres tanpa repot! Pengelolaan hunian, tagihan otomatis via WhatsApp & pemasaran prioritas.
                    </p>
                </div>

                {/* Bottom Section: Compact Feature Tags & CTA Button */}
                <div className="relative z-10 flex items-center justify-between gap-2 pt-1">
                    <div className="hidden xs:flex sm:flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-black/15 backdrop-blur-sm rounded-lg text-[9px] sm:text-[10px] font-bold text-white border border-white/10">
                            <ShieldCheck size={11} className="text-amber-300 shrink-0" />
                            <span className="truncate">Kamar Terima Beres</span>
                        </div>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-black/15 backdrop-blur-sm rounded-lg text-[9px] sm:text-[10px] font-bold text-white border border-white/10">
                            <Zap size={11} className="text-amber-300 shrink-0" />
                            <span className="truncate">Tagihan WA Otomatis</span>
                        </div>
                        <div className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 bg-black/15 backdrop-blur-sm rounded-lg text-[9px] sm:text-[10px] font-bold text-white border border-white/10">
                            <TrendingUp size={11} className="text-amber-300 shrink-0" />
                            <span>Pemasaran Prioritas</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => handlePromoNavigate(Page.KOSTMANAGER)}
                        className="ml-auto bg-white hover:bg-orange-50 active:scale-95 text-orange-700 hover:text-orange-800 font-black px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-[10px] sm:text-xs uppercase tracking-wider transition-all shadow-md shadow-orange-950/20 flex items-center justify-center gap-1.5 group cursor-pointer shrink-0"
                    >
                        <span>Pelajari & Ajukan</span>
                        <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform text-orange-600" />
                    </button>
                </div>
            </div>
        );
    };

    const getActiveResidentsCount = (propId: string, roomTypeName?: string) => {
        return residentStatus.filter(r => {
            const isMatchKost = r.kost_id === propId || r.property_id === propId;
            if (!isMatchKost) return false;
            // Baik ACTIVE maupun UPCOMING (sudah lunas & terjadwal) tetap mengunci kuota kamar agar tidak double-booking
            const isActiveOrReserved = ['ACTIVE', 'UPCOMING'].includes((r.status || '').toUpperCase());
            if (!isActiveOrReserved) return false;
            if (!roomTypeName) return true;
            const rType = (r.room_type || r.metadata?.roomType || r.metadata?.roomNumber || '').trim().toLowerCase();
            const targetType = roomTypeName.trim().toLowerCase();
            return rType === targetType || rType.includes(targetType) || targetType.includes(rType);
        }).length;
    };

    const handleQuickUpdateRooms = async (kostId: string, newAvailableCount: number, roomTypeIndex: number = 0) => {
        const targetKost = properties.find(p => p.id === kostId);
        if (!targetKost) return;

        const safeCount = Math.max(0, newAvailableCount);
        let updatedRoomTypes = [...(targetKost.roomTypes || [])];
        const isKm = Boolean(targetKost.is_managed || targetKost.isManaged);

        const sanitizeRoomObject = (rm: any) => {
            const nextStatus = safeCount > 0 ? 'Kosong' : 'Penuh';
            const occForType = getActiveResidentsCount(kostId, rm.name);
            const totalForType = safeCount + occForType;
            const res = {
                ...rm,
                totalRooms: totalForType,
                availableRoomCount: safeCount,
                isAvailable: safeCount > 0,
                status: nextStatus
            };
            if (!isKm && safeCount > 0) {
                // Bersihkan sampah metadata penyewa lama dari room_types Kost Biasa
                delete res.residentName;
                delete res.residentPhone;
                delete res.residentEmail;
                delete res.startDate;
                delete res.endDate;
                delete res.occupant_name;
                delete res.occupant_phone;
            }
            return res;
        };

        if (updatedRoomTypes.length === 0) {
            updatedRoomTypes = [sanitizeRoomObject({
                name: 'Kamar Standard',
                size: '3x3',
                price: targetKost.price || 0,
                features: [],
                roomFacilities: [],
                bathroomFacilities: []
            })];
        } else if (updatedRoomTypes[roomTypeIndex]) {
            updatedRoomTypes[roomTypeIndex] = sanitizeRoomObject(updatedRoomTypes[roomTypeIndex]);
        } else {
            updatedRoomTypes[0] = sanitizeRoomObject(updatedRoomTypes[0]);
        }

        // Calculate total capacity across all room types
        const calcTotalRooms = updatedRoomTypes.reduce((acc: number, rm: any) => {
            const occ = getActiveResidentsCount(kostId, rm.name);
            const cap = Number(rm.totalRooms ?? (((rm.availableRoomCount ?? 0) + occ) || 1));
            return acc + cap;
        }, 0);

        // Optimistic UI update
        const newProperties = properties.map(p => p.id === kostId ? { ...p, roomTypes: updatedRoomTypes, total_rooms: calcTotalRooms } : p);
        setProperties(newProperties);
        if (quickRoomModalKost && quickRoomModalKost.id === kostId) {
            setQuickRoomModalKost({ ...quickRoomModalKost, roomTypes: updatedRoomTypes, total_rooms: calcTotalRooms });
        }
        setUpdatingRoomKostId(kostId);

        try {
            const { error } = await supabase
                .from('properties')
                .update({
                    room_types: updatedRoomTypes,
                    total_rooms: calcTotalRooms,
                    updated_at: new Date().toISOString()
                })
                .eq('id', kostId);

            if (error) throw error;
        } catch (err: any) {
            console.error('Error updating available rooms:', err);
            showToast.error('Gagal memperbarui jumlah kamar: ' + err.message);
            loadData();
        } finally {
            setTimeout(() => setUpdatingRoomKostId(null), 500);
        }
    };

    const inTx = bookings
        .filter(b => ['PAID', 'COMPLETED'].includes((b.status || '').toUpperCase()))
        .map(b => ({
            id: `in-${b.id}`,
            date: new Date(b.created_at),
            type: 'IN',
            title: b.metadata?.kostName || b.property?.title || 'Sewa Kost',
            amount: b.amount,
            status: 'approved'
        }));

    const outTx = withdrawalHistory.map(w => ({
        id: `out-${w.id}`,
        rawId: w.id,
        date: new Date(w.created_at),
        type: 'OUT',
        title: `Penarikan ke ${w.bank_name || 'Bank'}`,
        amount: Number(w.amount),
        status: w.status,
        bank_name: w.bank_name,
        bank_account: w.bank_account,
        bank_account_name: w.bank_account_name
    }));

    const allTransactions = [...inTx, ...outTx]
        .sort((a, b) => b.date.getTime() - a.date.getTime());

    const render = (
        <div className="min-h-screen bg-gray-50 font-sans flex">

            {/* ── DESKTOP SIDEBAR ───────────────────────────────────────────── */}
            <aside className="hidden lg:flex w-64 xl:w-72 shrink-0 flex-col bg-white border-r border-gray-100 fixed top-20 left-0 h-[calc(100vh-5rem)] z-30">
                {/* User Info */}
                <div className="px-4 py-5 border-b border-gray-50">
                    <div className="flex items-center gap-3 p-3 bg-gray-50/50 rounded-2xl border border-gray-100/40">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-md shadow-orange-500/10">
                            {user?.displayName?.charAt(0) || user?.email?.charAt(0) || 'M'}
                        </div>
                        <div className="overflow-hidden">
                            <p className="text-sm font-bold text-gray-900 truncate">{user?.displayName || 'Pemilik Kost'}</p>
                            <p className={`text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1 ${isVerified ? 'text-green-500' : 'text-orange-500'}`}>
                                {isVerified ? 'Mitra Terverifikasi ✓' : user?.verification_status === 'pending' ? 'Sedang Ditinjau' : 'Belum Verifikasi'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Nav Items */}
                <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
                    <p className="text-[9px] font-black text-gray-300 uppercase tracking-[0.2em] px-4 mb-3">Menu Utama</p>
                    {NAV_ITEMS.map(item => (
                        <SideNavItem
                            key={item.key}
                            active={activeMenu === item.key}
                            icon={item.icon}
                            label={item.label}
                            badge={item.badge}
                            onClick={() => handleMenuChange(item.key)}
                        />
                    ))}
                </nav>

                {/* Logout Option */}
                <div className="p-4 border-t border-gray-50">
                    <button
                        onClick={handleLogoutWithCleanup}
                        className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                        <LogOut size={18} />
                        Keluar Akun
                    </button>
                </div>


            </aside>

            {/* ── MOBILE OVERLAY SIDEBAR ───────────────────────────────────── */}
            {mobileSidebarOpen && (
                <div className="lg:hidden fixed inset-0 z-[100] flex">
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setMobileSidebarOpen(false)} />
                    <aside className="relative w-72 bg-white h-full flex flex-col shadow-2xl z-10">
                        <div className="p-5 border-b border-gray-50 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center text-white font-black text-sm">
                                    <Home size={18} fill="currentColor" />
                                </div>
                                <div className="flex flex-col">
                                    <p className="text-xs font-black text-gray-900 leading-none tracking-tight uppercase">
                                        <span className="text-orange-500">RuangSinggah</span>.id
                                    </p>
                                    <p className="text-[8px] font-black text-orange-500 uppercase tracking-widest mt-0.5">Mitra Dashboard</p>
                                </div>
                            </div>
                            <button onClick={() => setMobileSidebarOpen(false)} className="p-2 rounded-xl hover:bg-gray-50">
                                <X size={20} className="text-gray-400" />
                            </button>
                        </div>
                        <div className="px-5 py-4 border-b border-gray-50">
                            <div className="flex items-center gap-3 p-3 bg-orange-50 rounded-2xl border border-orange-100">
                                <div className="w-10 h-10 rounded-full bg-orange-500 flex items-center justify-center text-white font-black text-sm">
                                    {user?.displayName?.charAt(0) || 'M'}
                                </div>
                                <div>
                                    <p className="text-sm font-black text-gray-900">{user?.displayName || 'Pemilik Kost'}</p>
                                    <p className="text-[10px] font-bold text-orange-500">Mitra Aktif ✓</p>
                                </div>
                            </div>
                        </div>
                        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
                            {NAV_ITEMS.map(item => (
                                <SideNavItem
                                    key={item.key}
                                    active={activeMenu === item.key}
                                    icon={item.icon}
                                    label={item.label}
                                    badge={item.badge}
                                    onClick={() => { handleMenuChange(item.key); setMobileSidebarOpen(false); }}
                                />
                            ))}
                        </nav>

                        <div className="p-4 border-t border-gray-50">
                            <button
                                onClick={() => { handleLogoutWithCleanup(); setMobileSidebarOpen(false); }}
                                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                                <LogOut size={18} />
                                Keluar Akun
                            </button>
                        </div>


                    </aside>
                </div>
            )}

            <div className="flex-1 lg:ml-64 xl:ml-72 flex flex-col min-h-screen overflow-x-hidden">

                {/* Mobile Top Header Bar with Hamburger Menu & Floating Messenger Chat Button */}
                <header className="lg:hidden fixed top-0 inset-x-0 h-16 bg-white/90 backdrop-blur-md border-b border-gray-100/80 flex items-center justify-between px-4 z-40 shadow-xs transition-all">
                    <button
                        onClick={() => setMobileSidebarOpen(true)}
                        className="p-2 rounded-xl hover:bg-gray-100/80 text-gray-600 focus:outline-none active:scale-95 transition-all cursor-pointer"
                        aria-label="Buka Menu Sidebar"
                    >
                        <Menu size={22} />
                    </button>
                    <div className="flex flex-col items-center">
                        <span className="text-xs font-black text-gray-950 leading-none">
                            <span className="text-orange-500">RuangSinggah</span>.id
                        </span>
                        <span className="text-[8px] font-black text-orange-500 uppercase tracking-widest mt-0.5">Mitra Dashboard</span>
                    </div>
                    <button
                        onClick={() => handleMenuChange('chat')}
                        className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 ${activeMenu === 'chat' ? 'bg-orange-50 text-orange-600' : 'text-gray-700 hover:bg-gray-100/80'}`}
                        title="Pesan / Chat Masuk"
                        aria-label="Pesan / Chat Masuk"
                    >
                        <MessageSquare size={20} strokeWidth={2.2} />
                        {chatUnreadCount > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white shadow-xs animate-pulse">
                                {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
                            </span>
                        )}
                    </button>
                </header>

                {/* ── PAGE CONTENT ─────────────────────────────────────────── */}
                <main className="flex-1 p-4 pt-20 lg:p-8 pb-28 lg:pb-8 overflow-y-auto overflow-x-hidden">


                    {/* BERANDA */}
                    {activeMenu === 'overview' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            {/* Greeting — Mobile only */}
                            <div className="lg:hidden bg-gradient-to-br from-gray-900 to-gray-800 rounded-3xl p-5 text-white">
                                <p className="text-xs font-bold text-white/50 uppercase tracking-widest">Selamat Datang Kembali</p>
                                <h2 className="text-xl font-black mt-1 tracking-tight">{user?.displayName || 'Pemilik Kost'} 👋</h2>
                                <div className="flex items-center gap-2 mt-3">
                                    <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                                    <p className="text-xs font-bold text-white/60">{pendingCount} pesanan menunggu persetujuan</p>
                                </div>
                            </div>

                            {/* Verification Banner — Imitated from Agent Dashboard */}
                            {!isVerified && (
                                <div className="bg-gradient-to-r from-amber-500/[0.08] via-orange-500/[0.04] to-amber-500/[0.02] border border-amber-200/90 rounded-3xl p-5 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
                                    <div className="flex items-center gap-4 text-left w-full md:w-auto">
                                        <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-300/50 text-amber-600 flex items-center justify-center shrink-0 shadow-xs">
                                            {user?.verification_status === 'pending' ? (
                                                <Clock size={22} className="text-amber-600" />
                                            ) : (
                                                <AlertCircle size={22} className="text-orange-600" />
                                            )}
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-amber-950 font-black uppercase text-[11px] tracking-widest">
                                                    {user?.verification_status === 'pending' ? 'Verifikasi Sedang Ditinjau' : 'Identitas Belum Lengkap'}
                                                </h4>
                                                {user?.verification_status === 'pending' && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black uppercase tracking-wider">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                                        Reviewing
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-amber-900/70 text-xs font-medium mt-0.5 leading-snug">
                                                {user?.verification_status === 'pending'
                                                    ? 'Data verifikasi identitas Anda sedang diproses oleh sistem. Silakan periksa kembali kelengkapan dokumen apabila ada data yang perlu disesuaikan.'
                                                    : 'Verifikasi KTP Anda sekarang untuk mulai mempublikasikan iklan kost.'}
                                            </p>
                                        </div>
                                    </div>
                                    {user?.verification_status !== 'pending' ? (
                                        <button
                                            onClick={() => handleMenuChange('profile')}
                                            className="bg-orange-500 hover:bg-orange-600 text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md shadow-orange-500/20 shrink-0 w-full md:w-auto text-center cursor-pointer"
                                        >
                                            Verifikasi Sekarang
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => handleMenuChange('profile')}
                                            className="bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md shadow-amber-200 shrink-0 w-full md:w-auto text-center cursor-pointer"
                                        >
                                            Periksa Kelengkapan Data
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* KostManager Status / Promo Upsell Banner */}
                            {renderKostManagerBanner()}

                            {/* ── ALUR PEMILIK KOST (TIMELINE) & PANDUAN MULAI CEPAT ── */}
                            {(() => {
                                const isKmManaged = properties.some((p: any) => p.isManaged || p.is_managed);
                                const hasBankConfigured = Boolean(
                                    withdrawalAccount.bank_name &&
                                    withdrawalAccount.bank_account &&
                                    withdrawalAccount.bank_account !== '123 - 4567 - 8890' &&
                                    withdrawalAccount.bank_account_name &&
                                    withdrawalAccount.bank_account_name !== '-'
                                );
                                const step1Done = Boolean(isVerified);
                                const step2Done = step1Done && properties.length > 0;
                                const step3Done = step2Done && (hasViewedListing || isKmManaged || stats.totalViews > 0);
                                const step4Done = step2Done && (hasBankConfigured || bookings.length > 0 || stats.totalRevenue > 0);

                                const completedStepsCount = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
                                const progressPercent = Math.round((completedStepsCount / 4) * 100);
                                const allStepsDone = completedStepsCount === 4;

                                // Jika seluruh 4 langkah sudah selesai (100%), atau tourCompleted, sembunyikan total dari dashboard
                                if (allStepsDone || tourCompleted) {
                                    return null;
                                }

                                if (isGuideDismissed) {
                                    return (
                                        <div className="bg-gradient-to-r from-orange-50/80 via-amber-50/50 to-orange-50/30 border border-orange-200/80 rounded-3xl p-4 lg:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm hover:border-orange-300 transition-all">
                                            <div className="flex items-center gap-3.5">
                                                <div className="w-11 h-11 rounded-2xl bg-orange-500 text-white flex items-center justify-center font-black shadow-md shadow-orange-500/20 shrink-0">
                                                    <Compass size={22} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <h4 className="text-sm font-black text-gray-900">Alur Pemasaran Kost RuangSinggah</h4>
                                                        <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-100 text-orange-700">
                                                            {completedStepsCount}/4 Langkah ({progressPercent}%)
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-500 mt-0.5">
                                                        Pelajari alur praktis mulai dari verifikasi identitas, upload unit kost, hingga pencairan uang sewa.
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleOpenGuide}
                                                className="w-full sm:w-auto px-5 py-2.5 bg-white hover:bg-orange-50 text-orange-600 border border-orange-200 hover:border-orange-300 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                                            >
                                                <Compass size={14} /> Buka Panduan Alur
                                            </button>
                                        </div>
                                    );
                                }

                                return (
                                    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
                                        <div className="bg-white border-2 border-orange-200/80 rounded-3xl p-6 lg:p-7 shadow-md shadow-orange-500/5 relative overflow-hidden">
                                            {/* Decorative background element */}
                                            <div className="absolute -top-10 -right-10 w-48 h-48 bg-orange-100/60 rounded-full blur-3xl opacity-60 pointer-events-none"></div>

                                            {/* Header & Dismiss Button */}
                                            <div className="flex items-start justify-between relative z-10 mb-4">
                                                <div>
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <div className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                                                            <Compass size={16} />
                                                        </div>
                                                        <h3 className="text-lg font-black text-gray-900 tracking-tight">Alur Pemasaran Kost Mitra Baru</h3>
                                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-100 text-orange-700">
                                                            {completedStepsCount}/4 Langkah ({progressPercent}%)
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-500">
                                                        Ikuti 4 tahapan praktis berikut agar kost Anda segera tayang di katalog marketplace dan menghasilkan sewa maksimal.
                                                    </p>
                                                </div>
                                                <button
                                                    onClick={handleDismissGuide}
                                                    className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-2"
                                                    title="Minimalkan Panduan (Dapat dibuka kembali kapan saja)"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </div>

                                            {/* Progress Bar */}
                                            <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden mb-6 relative z-10">
                                                <div
                                                    className="h-full bg-gradient-to-r from-orange-500 via-amber-500 to-emerald-500 rounded-full transition-all duration-700"
                                                    style={{ width: `${progressPercent}%` }}
                                                />
                                            </div>

                                            {/* Steps Grid (Interactive Clickable Cards) */}
                                            <div className="relative z-10">
                                                {/* Connecting Line (Desktop) */}
                                                <div className="hidden lg:block absolute top-[24px] left-12 right-12 h-0.5 bg-gray-100 z-0" />

                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative z-10">
                                                    {/* Step 1 */}
                                                    <button
                                                        onClick={() => handleMenuChange('profile')}
                                                        className={`p-4 rounded-2xl border text-left transition-all flex lg:flex-col items-center lg:items-center gap-3.5 cursor-pointer group ${step1Done
                                                            ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50/80'
                                                            : 'bg-orange-50/60 border-orange-300 hover:bg-orange-100/70 ring-2 ring-orange-200'
                                                            }`}
                                                    >
                                                        <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0 transition-transform group-hover:scale-110 shadow-sm ${step1Done ? 'bg-emerald-500 text-white shadow-emerald-500/20' : 'bg-orange-500 text-white'
                                                            }`}>
                                                            {step1Done ? <Check size={20} /> : '1'}
                                                        </div>
                                                        <div className="lg:text-center min-w-0">
                                                            <p className={`text-xs font-black uppercase tracking-tight ${step1Done ? 'text-gray-900' : 'text-orange-600'}`}>
                                                                1. Verifikasi Identitas
                                                            </p>
                                                            <p className="text-[10px] text-gray-500 mt-1 leading-tight">
                                                                {step1Done ? 'Identitas terverifikasi ✓' : 'Upload KTP pemilik kost'}
                                                            </p>
                                                        </div>
                                                    </button>

                                                    {/* Step 2 */}
                                                    <button
                                                        onClick={() => { if (checkVerification()) handleMenuChange('properties'); }}
                                                        className={`p-4 rounded-2xl border text-left transition-all flex lg:flex-col items-center lg:items-center gap-3.5 cursor-pointer group ${step2Done
                                                            ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50/80'
                                                            : (step1Done ? 'bg-orange-50/60 border-orange-300 hover:bg-orange-100/70 ring-2 ring-orange-200' : 'bg-gray-50/60 border-gray-100 opacity-60')
                                                            }`}
                                                    >
                                                        <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0 transition-transform group-hover:scale-110 shadow-sm ${step2Done ? 'bg-emerald-500 text-white shadow-emerald-500/20' : (step1Done ? 'bg-orange-500 text-white' : 'bg-gray-200 text-gray-500')
                                                            }`}>
                                                            {step2Done ? <Check size={20} /> : '2'}
                                                        </div>
                                                        <div className="lg:text-center min-w-0">
                                                            <p className={`text-xs font-black uppercase tracking-tight ${step2Done ? 'text-gray-900' : (step1Done ? 'text-orange-600' : 'text-gray-500')}`}>
                                                                2. Upload & Kelola Kost
                                                            </p>
                                                            <p className="text-[10px] text-gray-500 mt-1 leading-tight">
                                                                {step2Done ? `${properties.length} unit kost terdaftar ✓` : 'Isi tarif, kamar & foto'}
                                                            </p>
                                                        </div>
                                                    </button>

                                                    {/* Step 3 */}
                                                    <button
                                                        onClick={handleViewListing}
                                                        className={`p-4 rounded-2xl border text-left transition-all flex lg:flex-col items-center lg:items-center gap-3.5 cursor-pointer group ${step3Done
                                                            ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50/80'
                                                            : (step2Done ? 'bg-blue-50/60 border-blue-300 hover:bg-blue-100/70 ring-2 ring-blue-200' : 'bg-gray-50/60 border-gray-100 opacity-60')
                                                            }`}
                                                    >
                                                        <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0 transition-transform group-hover:scale-110 shadow-sm ${step3Done ? 'bg-emerald-500 text-white shadow-emerald-500/20' : (step2Done ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-500')
                                                            }`}>
                                                            {step3Done ? <Check size={20} /> : '3'}
                                                        </div>
                                                        <div className="lg:text-center min-w-0">
                                                            <p className={`text-xs font-black uppercase tracking-tight ${step3Done ? 'text-gray-900' : (step2Done ? 'text-blue-600' : 'text-gray-500')}`}>
                                                                3. Tayang di Marketplace
                                                            </p>
                                                            <p className="text-[10px] text-gray-500 mt-1 leading-tight">
                                                                {step3Done ? 'Listing aktif & siap dicari ✓' : 'Cek tampilan katalog (POV User)'}
                                                            </p>
                                                        </div>
                                                    </button>

                                                    {/* Step 4 */}
                                                    <button
                                                        onClick={() => handleMenuChange(hasBankConfigured ? 'bookings' : 'wallet')}
                                                        className={`p-4 rounded-2xl border text-left transition-all flex lg:flex-col items-center lg:items-center gap-3.5 cursor-pointer group ${step4Done
                                                            ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50/80'
                                                            : (step2Done ? 'bg-purple-50/60 border-purple-300 hover:bg-purple-100/70 ring-2 ring-purple-200' : 'bg-gray-50/60 border-gray-100 opacity-60')
                                                            }`}
                                                    >
                                                        <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0 transition-transform group-hover:scale-110 shadow-sm ${step4Done ? 'bg-emerald-500 text-white shadow-emerald-500/20' : (step2Done ? 'bg-purple-600 text-white' : 'bg-gray-200 text-gray-500')
                                                            }`}>
                                                            {step4Done ? <Check size={20} /> : '4'}
                                                        </div>
                                                        <div className="lg:text-center min-w-0">
                                                            <p className={`text-xs font-black uppercase tracking-tight ${step4Done ? 'text-gray-900' : (step2Done ? 'text-purple-600' : 'text-gray-500')}`}>
                                                                4. Rekening &amp; Terima Sewa
                                                            </p>
                                                            <p className="text-[10px] text-gray-500 mt-1 leading-tight">
                                                                {step4Done ? 'Rekening penarikan siap' : 'Atur rekening bank pencairan dana'}
                                                            </p>
                                                        </div>
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Action Button CTA */}
                                            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 relative z-10">
                                                {!step1Done ? (
                                                    <button
                                                        onClick={() => handleMenuChange('profile')}
                                                        className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white px-8 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-transform active:scale-95 shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 cursor-pointer"
                                                    >
                                                        <User size={15} /> Langkah 1: Verifikasi Identitas Sekarang
                                                    </button>
                                                ) : !step2Done ? (
                                                    <button
                                                        onClick={() => handleMenuChange('properties')}
                                                        className="w-full sm:w-auto bg-gray-900 hover:bg-black text-white px-8 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-transform active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                                                    >
                                                        <Plus size={15} /> Langkah 2: Mulai Upload Kost Sekarang
                                                    </button>
                                                ) : !step3Done ? (
                                                    <button
                                                        onClick={handleViewListing}
                                                        className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-8 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-transform active:scale-95 shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer"
                                                    >
                                                        <Eye size={15} /> Langkah 3: Lihat Listing Saya (POV User)
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={handleCompleteTour}
                                                        className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-8 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-transform active:scale-95 shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer"
                                                    >
                                                        <Check size={16} /> Selesaikan Panduan & Minimalkan
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}


                            {/* Stat Cards — 2 col on mobile, 3 col on desktop */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5">

                                <StatCard label="Kunjungan" value={`${stats.totalViews.toLocaleString()}`} sub="Total views kost" icon={<Eye size={18} className="text-blue-500" />} color="blue" />
                                <StatCard label="Kamar Siap Sewa" value={`${stats.availableRooms || 0}`} sub="Kamar kosong dipasarkan" icon={<Bed size={18} className="text-indigo-500" />} color="indigo" />
                                <StatCard label="Pendapatan" value={FORMAT_CURRENCY(stats.totalRevenue)} sub="Total diterima" icon={<Wallet size={18} className="text-green-500" />} color="green" />
                                <StatCard label="Permintaan" value={`${pendingCount}`} sub="Butuh persetujuan" icon={<ClipboardList size={18} className="text-orange-500" />} color="orange" alert={pendingCount > 0} />
                            </div>

                            {/* Charts — 2 col on desktop, full on mobile */}
                            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
                                {/* Area chart */}
                                <div className="lg:col-span-3 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
                                    <div className="flex items-center justify-between mb-6">
                                        <h3 className="font-black text-gray-900 text-sm">Tren Kunjungan</h3>
                                        <span className="text-[10px] font-bold text-gray-400 bg-gray-50 px-3 py-1.5 rounded-full">7 Hari Terakhir</span>
                                    </div>
                                    <div className="h-48">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <AreaChart data={dynamicChartData}>
                                                <defs>
                                                    <linearGradient id="gViews" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.12} />
                                                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                                                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94A3B8', fontWeight: 700 }} />
                                                <YAxis hide />
                                                <RechartsTooltip 
                                                    contentStyle={{ borderRadius: 12, border: '1px solid #F1F5F9', boxShadow: '0 4px 20px rgba(0,0,0,0.08)', fontSize: 12 }} 
                                                    formatter={(val: any) => [`${val} Views`, 'Kunjungan']} 
                                                />
                                                <Area type="monotone" dataKey="views" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#gViews)" />
                                            </AreaChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>

                                {/* Property comparison */}
                                <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
                                    <h3 className="font-black text-gray-900 text-sm mb-6">Performa Kost</h3>
                                    <div className="space-y-5">
                                        {[...properties].sort((a, b) => {
                                            const aViews = Number(a.views || (a.metadata && a.metadata.views) || 0);
                                            const bViews = Number(b.views || (b.metadata && b.metadata.views) || 0);
                                            return bViews - aViews;
                                        }).slice(0, 4).map(p => {
                                            const pViews = Number(p.views || (p.metadata && p.metadata.views) || (p.metadata && p.metadata.daily_views ? Object.values(p.metadata.daily_views).reduce((sum: number, val: any) => sum + Number(val || 0), 0) : 0) || 0);
                                            const pct = Math.min(100, Math.round((pViews / Math.max(1, stats.totalViews)) * 100));
                                            return (
                                                <div key={p.id}>
                                                    <div className="flex items-center justify-between mb-2">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-8 h-8 rounded-xl bg-gray-100 overflow-hidden shrink-0">
                                                                <img src={p.imageUrls[0] as string} className="w-full h-full object-cover" alt="" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                                                            </div>
                                                            <p className="text-xs font-black text-gray-900 truncate max-w-[120px]">{p.title}</p>
                                                        </div>
                                                        <p className="text-xs font-bold text-gray-500">{pViews.toLocaleString()} views</p>
                                                    </div>
                                                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                                        <div className="h-full bg-orange-400 rounded-full transition-all duration-1000" style={{ width: `${Math.max(pct, pViews > 0 ? 8 : 0)}%` }} />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {properties.length === 0 && (
                                            <p className="text-xs text-gray-400 font-bold text-center py-4">Belum ada listing kost</p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Recent Bookings Shortcut */}
                            {pendingCount > 0 && (
                                <div className="bg-orange-50 border border-orange-100 rounded-3xl p-5 flex items-center justify-between">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 rounded-2xl bg-orange-500 flex items-center justify-center text-white shadow-lg shadow-orange-100 shrink-0">
                                            <ClipboardList size={22} />
                                        </div>
                                        <div>
                                            <p className="font-black text-gray-900 text-sm">Ada {pendingCount} pesanan baru!</p>
                                            <p className="text-xs text-gray-500 font-bold mt-0.5">Segera setujui atau tolak permintaan sewa</p>
                                        </div>
                                    </div>
                                    <button onClick={() => handleMenuChange('bookings')} className="h-10 px-5 bg-orange-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-orange-100 flex items-center gap-2 shrink-0">
                                        Lihat <ChevronRight size={14} />
                                    </button>
                                </div>
                            )}

                            {/* Unfinished Draft Shortcut Banner */}
                            {activeDraft && (
                                <div className="bg-amber-50/90 border border-amber-200 rounded-3xl p-5 flex items-center justify-between shadow-xs">
                                    <div className="flex items-center gap-4 min-w-0">
                                        <div className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center text-white shadow-md shadow-amber-200 shrink-0">
                                            <Clock size={22} />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <p className="font-black text-gray-900 text-sm truncate">
                                                    Draft: {activeDraft.form?.title || 'Pendaftaran Kost Belum Selesai'}
                                                </p>
                                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-200/80 text-amber-800 shrink-0">
                                                    Langkah {(activeDraft.step || 0) + 1} dari 6
                                                </span>
                                            </div>
                                            <p className="text-xs text-amber-800/80 font-medium mt-0.5 truncate">
                                                Data pengisian tersimpan otomatis. Klik untuk melanjutkan pengisian kost Anda.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={handleResumeDraft}
                                        className="h-10 px-4 sm:px-5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md shadow-orange-500/20 flex items-center gap-2 shrink-0 cursor-pointer active:scale-95 transition-all ml-3"
                                    >
                                        <span>Lanjutkan</span> <ChevronRight size={14} />
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* KOST SAYA */}
                    {activeMenu === 'properties' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            {/* KostManager Status / Promo Upsell Banner */}
                            {renderKostManagerBanner()}

                            {(() => {
                                const isPublishedStatus = (p: any) => p.status === 'published' || (Boolean(p.isManaged) && p.status === 'active');
                                const publishedCount = properties.filter(isPublishedStatus).length;
                                const kmCount = properties.filter(p => Boolean(p.isManaged)).length;
                                const selfCount = properties.filter(p => !p.isManaged).length;
                                const needsSetupCount = properties.filter(p => !p.isManaged && p.status !== 'suspended' && (p as any).metadata?.km_requires_self_setup === true).length;
                                const inReviewCount = properties.filter(p => !isPublishedStatus(p) && p.status !== 'suspended' && (p as any).metadata?.km_requires_self_setup !== true).length;
                                const suspendedCount = properties.filter(p => p.status === 'suspended').length;

                                const filterChips: { key: typeof propertyFilter; label: string; count: number }[] = [
                                    { key: 'all', label: 'Semua', count: properties.length },
                                    { key: 'published', label: 'Tayang', count: publishedCount },
                                    { key: 'km', label: 'KostManager', count: kmCount },
                                    { key: 'self', label: 'Kost Mandiri', count: selfCount },
                                    ...(needsSetupCount > 0 ? [{ key: 'needs_setup' as const, label: 'Perlu Dilengkapi', count: needsSetupCount }] : []),
                                    ...(inReviewCount > 0 ? [{ key: 'review' as const, label: 'Revisi / Review', count: inReviewCount }] : []),
                                    ...(suspendedCount > 0 ? [{ key: 'suspended' as const, label: 'Ditangguhkan', count: suspendedCount }] : []),
                                ];

                                return (
                                    <div className="space-y-3.5">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <h3 className="font-black text-gray-900 text-lg">Kost Saya</h3>
                                                <div className="flex items-center gap-2 mt-0.5 flex-wrap text-xs">
                                                    <span className="font-black text-emerald-600 uppercase tracking-wider">
                                                        {publishedCount} Properti Tayang
                                                    </span>
                                                    {needsSetupCount > 0 && (
                                                        <span className="font-black text-slate-700 uppercase tracking-wider flex items-center gap-1">
                                                            • {needsSetupCount} Perlu Dilengkapi
                                                        </span>
                                                    )}
                                                    {inReviewCount > 0 && (
                                                        <span className="font-black text-amber-600 uppercase tracking-wider flex items-center gap-1">
                                                            • {inReviewCount} Menunggu Review
                                                        </span>
                                                    )}
                                                    {suspendedCount > 0 && (
                                                        <span className="font-black text-rose-600 uppercase tracking-wider flex items-center gap-1">
                                                            • {suspendedCount} Ditangguhkan
                                                        </span>
                                                    )}
                                                    {activeDraft && (
                                                        <span className="font-bold text-gray-400 uppercase tracking-wider">
                                                            • 1 Draft Pengisian
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    if (checkVerification()) {
                                                        setEditingKost(null);
                                                        setIsStartingFresh(false);
                                                        setShowKostForm(true);
                                                    }
                                                }}
                                                className="h-11 px-5 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-orange-100 flex items-center gap-2 active:scale-95 transition-transform cursor-pointer"
                                            >
                                                <Plus size={16} strokeWidth={3} /> Tambah
                                            </button>
                                        </div>

                                        {/* Search & Quick Filter Bar */}
                                        {properties.length > 0 && (
                                            <div className="bg-white p-3 rounded-2xl border border-gray-100 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                                                <div className="relative flex-1 min-w-0">
                                                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                                    <input
                                                        type="text"
                                                        value={propertySearch}
                                                        onChange={(e) => setPropertySearch(e.target.value)}
                                                        placeholder="Cari nama kost atau alamat..."
                                                        className="w-full pl-10 pr-8 py-2 bg-gray-50 border border-gray-200/80 rounded-xl text-xs font-bold text-gray-800 focus:bg-white focus:border-orange-500 outline-none transition-all"
                                                    />
                                                    {propertySearch && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPropertySearch('')}
                                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                                                        >
                                                            <X size={13} />
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:pb-0">
                                                    {filterChips.map((chip) => (
                                                        <button
                                                            key={chip.key}
                                                            type="button"
                                                            onClick={() => setPropertyFilter(chip.key)}
                                                            className={`px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer border ${
                                                                propertyFilter === chip.key
                                                                    ? 'bg-gray-900 text-white border-gray-900 shadow-xs'
                                                                    : 'bg-gray-50 text-gray-600 border-gray-200/80 hover:bg-gray-100'
                                                            }`}
                                                        >
                                                            <span>{chip.label}</span>
                                                            <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                                                                propertyFilter === chip.key ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'
                                                            }`}>
                                                                {chip.count}
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                                {/* ── KARTU DRAFT KHUSUS (COMPACT MODERN STANDARD) ── */}
                                {activeDraft && (
                                    <div className="bg-gradient-to-br from-amber-50/70 via-white to-orange-50/30 rounded-3xl border-2 border-dashed border-amber-300 p-4 sm:p-5 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 group flex flex-col justify-between relative">
                                        {/* Top Header Row: Badges & Delete Button */}
                                        <div className="flex items-center justify-between gap-2 mb-3">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500 text-white shadow-xs animate-pulse">
                                                    <Clock size={11} /> Draft
                                                </span>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100/90 text-amber-800 border border-amber-200/80">
                                                    <Sparkles size={11} className="text-amber-600" /> Langkah {(activeDraft.step || 0) + 1} dari 6
                                                </span>
                                            </div>
                                            <button
                                                onClick={handleDeleteDraft}
                                                className="w-8 h-8 rounded-xl bg-white/80 border border-amber-200 text-gray-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                                                title="Hapus Draft Pendaftaran"
                                                aria-label="Hapus Draft Pendaftaran"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>

                                        {/* Content Row: Thumbnail & Info */}
                                        <div className="flex items-start gap-3.5 sm:gap-4">
                                            {/* Thumbnail */}
                                            <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-2xl bg-amber-100/70 border border-amber-200/80 overflow-hidden shrink-0 flex items-center justify-center relative shadow-xs">
                                                {activeDraft.form?.imageUrls && activeDraft.form.imageUrls.length > 0 ? (
                                                    <img src={activeDraft.form.imageUrls[0] as string} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" alt="" />
                                                ) : activeDraft.draftPhotos && activeDraft.draftPhotos.length > 0 ? (
                                                    <img src={activeDraft.draftPhotos[0].preview} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" alt="" />
                                                ) : (
                                                    <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center text-amber-500 shadow-2xs border border-amber-200/60">
                                                        <FileText size={18} />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Info */}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5 text-[9px] font-black text-amber-600 uppercase tracking-widest">
                                                    <span>● Form Dalam Pengisian</span>
                                                </div>
                                                <h4 className="font-black text-gray-900 uppercase tracking-tight text-sm sm:text-base truncate group-hover:text-orange-500 transition-colors mt-0.5">
                                                    {activeDraft.form?.title || '(Draft Kost Tanpa Judul)'}
                                                </h4>
                                                <p className="text-xs font-semibold text-gray-400 flex items-center gap-1 truncate mt-0.5">
                                                    <MapPin size={12} className="text-amber-500 shrink-0" />
                                                    {activeDraft.form?.address || activeDraft.form?.city || 'Lokasi belum ditentukan'}
                                                </p>

                                                {/* Progress Bar & Saved Time */}
                                                <div className="mt-2.5">
                                                    <div className="flex items-center justify-between text-[10px] font-bold text-gray-400 mb-1">
                                                        <span className="flex items-center gap-1 text-emerald-600 font-bold">
                                                            <CheckCircle2 size={11} /> {activeDraft.lastSaved ? `Tersimpan ${new Date(activeDraft.lastSaved).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : 'Tersimpan otomatis'}
                                                        </span>
                                                        <span className="text-amber-800 font-black">{Math.round(((activeDraft.step || 0) + 1) / 6 * 100)}%</span>
                                                    </div>
                                                    <div className="h-1.5 w-full bg-amber-100 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-500"
                                                            style={{ width: `${Math.round(((activeDraft.step || 0) + 1) / 6 * 100)}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Action Button */}
                                        <button
                                            onClick={handleResumeDraft}
                                            className="w-full mt-3.5 h-10 sm:h-11 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 active:scale-95 cursor-pointer"
                                        >
                                            <ArrowRight size={15} /> Lanjutkan Edit
                                        </button>
                                    </div>
                                )}

                                {/* Properti Aktif */}
                                {(() => {
                                    const q = propertySearch.trim().toLowerCase();
                                    const isPub = (prop: any) => prop.status === 'published' || (Boolean(prop.isManaged) && prop.status === 'active');
                                    const filteredProperties = properties.filter(prop => {
                                        if (q) {
                                            const hay = `${prop.title || ''} ${prop.address || ''} ${prop.city || ''} ${prop.area || ''}`.toLowerCase();
                                            if (!hay.includes(q)) return false;
                                        }
                                        if (propertyFilter === 'published') return isPub(prop);
                                        if (propertyFilter === 'km') return Boolean(prop.isManaged);
                                        if (propertyFilter === 'self') return !prop.isManaged;
                                        if (propertyFilter === 'needs_setup') return !prop.isManaged && prop.status !== 'suspended' && (prop as any).metadata?.km_requires_self_setup === true;
                                        if (propertyFilter === 'review') return !isPub(prop) && prop.status !== 'suspended' && (prop as any).metadata?.km_requires_self_setup !== true;
                                        if (propertyFilter === 'suspended') return prop.status === 'suspended';
                                        return true;
                                    });

                                    if (filteredProperties.length === 0 && properties.length > 0) {
                                        return (
                                            <div className="col-span-full py-12 px-4 text-center bg-gray-50/70 border border-dashed border-gray-200 rounded-3xl flex flex-col items-center justify-center">
                                                <div className="w-12 h-12 rounded-2xl bg-white border border-gray-200 text-gray-400 flex items-center justify-center mb-3 shadow-2xs">
                                                    <Search size={22} />
                                                </div>
                                                <p className="text-sm font-black text-gray-800 uppercase tracking-tight">Tidak Ada Kost yang Cocok</p>
                                                <p className="text-xs text-gray-500 font-medium mt-1 mb-4">Coba ubah kata kunci pencarian atau pilih filter status lainnya.</p>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setPropertySearch('');
                                                        setPropertyFilter('all');
                                                    }}
                                                    className="px-4 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                                                >
                                                    Reset Filter
                                                </button>
                                            </div>
                                        );
                                    }

                                    return filteredProperties.map(p => {
                                        const isKm = Boolean(p.isManaged);
                                        let totalRooms = 0;
                                        let availRooms = 0;

                                        if (isKm) {
                                            totalRooms = p.roomTypes?.length || 0;
                                            availRooms = p.roomTypes?.filter((r: any) => r.isAvailable !== false && r.status?.toLowerCase() !== 'terisi' && r.status?.toLowerCase() !== 'penuh')?.length || 0;
                                        } else {
                                            // Regular kost: sum capacity across all room types dynamically
                                            (p.roomTypes || []).forEach((rt: any) => {
                                                const occForType = getActiveResidentsCount(p.id, rt.name);
                                                const typeCapacity = Number(rt.totalRooms ?? rt.roomCount ?? rt.totalCount ?? rt.quantity ?? (((rt.availableRoomCount ?? 0) + occForType) || 1));
                                                let typeAvail = Math.max(0, typeCapacity - occForType);
                                                if (rt.availableRoomCount !== undefined && rt.availableRoomCount !== null) {
                                                    const stored = Number(rt.availableRoomCount);
                                                    if (!isNaN(stored)) typeAvail = Math.min(typeAvail, stored);
                                                }
                                                totalRooms += typeCapacity;
                                                availRooms += typeAvail;
                                            });
                                            if (totalRooms === 0) totalRooms = Number(p.totalRooms || p.roomTypes?.length || 1);
                                        }
                                        const occupiedRooms = Math.max(0, totalRooms - availRooms);
                                        const occRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

                                        const linkedKmReq = kmRequests.find((r: any) => r.property_id === p.id || (r.kost_name && p.title && r.kost_name.toLowerCase() === p.title.toLowerCase()));
                                        const ongoingKmReq = kmRequests.find((r: any) => r.property_id === p.id && !CLOSED_KM_STATUSES.includes((r.status || '').toUpperCase()));
                                        const kmExpIso = (p as any).metadata?.km_expired_at || linkedKmReq?.transaction?.metadata?.km_expired_at || linkedKmReq?.expires_at || linkedKmReq?.active_until;
                                        const kmDaysLeft = kmExpIso ? Math.ceil((new Date(kmExpIso).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;

                                        return (
                                            <div key={p.id} className={`bg-white rounded-3xl border overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group ${isKm ? 'border-orange-200 ring-1 ring-orange-100' : 'border-gray-100'}`}>
                                                <div className="relative h-52">
                                                    <img src={p.imageUrls[0] as string} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" alt="" />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />

                                                    {/* Badges */}
                                                    <div className="absolute top-4 left-4 flex flex-col gap-1.5 items-start">
                                                        {isKm && (
                                                            <span className="px-3 py-1 bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-full text-[9px] font-black uppercase tracking-widest shadow-md flex items-center gap-1 border border-orange-300">
                                                                <Sparkles size={11} className="text-white" /> KostManager Auto-Pilot
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="absolute top-4 right-4">
                                                        {(p.status === 'published' || (isKm && p.status === 'active')) ? (
                                                            <span className="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-500 text-white border border-emerald-400 shadow-md flex items-center gap-1">
                                                                <CheckCircle2 size={11} /> Tayang Publik
                                                            </span>
                                                        ) : p.status === 'suspended' ? (
                                                            <span className="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-rose-500 text-white border border-rose-400 shadow-md flex items-center gap-1">
                                                                <AlertCircle size={11} /> Ditangguhkan
                                                            </span>
                                                        ) : ((p as any).metadata?.km_requires_self_setup === true) ? (
                                                            <span className="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-slate-800 text-white border border-slate-600 shadow-md flex items-center gap-1">
                                                                <Edit size={11} /> Perlu Dilengkapi
                                                            </span>
                                                        ) : ((p as any).revisionNotes || (p as any).metadata?.revision_notes) ? (
                                                            <span className="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-amber-500 text-white border border-amber-400 shadow-md flex items-center gap-1">
                                                                <AlertCircle size={11} /> Perlu Revisi
                                                            </span>
                                                        ) : (
                                                            <span className="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-amber-500 text-white border border-amber-400 shadow-md flex items-center gap-1 animate-pulse">
                                                                <Clock size={11} /> Sedang Ditinjau
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                                                        <p className="text-[10px] font-bold opacity-80">{p.views || 0} views</p>
                                                        {isKm && (
                                                            <span className="text-[10px] font-black bg-black/60 backdrop-blur-md px-2.5 py-0.5 rounded-lg border border-white/20">
                                                                Okupansi {occRate}%
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="p-5">
                                                    <h4 className="font-black text-gray-900 uppercase tracking-tight truncate group-hover:text-orange-500 transition-colors text-base">
                                                        {p.title}
                                                    </h4>

                                                    <p className="text-xs font-bold text-gray-400 mt-1 flex items-center gap-1 uppercase tracking-widest truncate">
                                                        <MapPin size={12} className="text-orange-400 shrink-0" /> {p.address || p.city}
                                                    </p>

                                                    {isKm ? (
                                                        <div className="mt-4 p-3 bg-orange-50/70 border border-orange-200/60 rounded-2xl space-y-2">
                                                            <div className="flex items-center justify-between text-xs">
                                                                <span className="font-bold text-orange-950 flex items-center gap-1.5">
                                                                    <Bed size={13} className="text-orange-600" />
                                                                    Ketersediaan Unit
                                                                </span>
                                                                <span className="font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full text-[10px]">
                                                                    {availRooms} dari {totalRooms} Kamar Kosong
                                                                </span>
                                                            </div>
                                                            {kmExpIso && (
                                                                <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-orange-200/50">
                                                                    <span className="font-bold text-orange-900/80 flex items-center gap-1">
                                                                        <Calendar size={11} className="text-orange-500" />
                                                                        Berakhir {new Date(kmExpIso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                                    </span>
                                                                    {kmDaysLeft !== null && (
                                                                        <span className={`px-2 py-0.5 rounded-full font-black uppercase tracking-wider ${
                                                                            kmDaysLeft <= 0
                                                                                ? 'bg-rose-100 text-rose-700'
                                                                                : kmDaysLeft <= 14
                                                                                ? 'bg-amber-100 text-amber-800'
                                                                                : 'bg-emerald-100 text-emerald-700'
                                                                        }`}>
                                                                            {kmDaysLeft <= 0 ? 'Masa Aktif Habis' : `Sisa ${kmDaysLeft} hr`}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}
                                                            <p className="text-[10px] text-orange-800/80 font-medium leading-relaxed">
                                                                Dikelola secara Auto-Pilot. Bebas dari repot penagihan sewa & administrasi.
                                                            </p>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="grid grid-cols-2 gap-3 mt-4">
                                                                <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                                                    <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Harga/Bulan</p>
                                                                    <p className="text-xs font-black text-green-600 mt-0.5">{FORMAT_CURRENCY(p.price)}</p>
                                                                </div>
                                                                <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                                                    <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Rating</p>
                                                                    <p className="text-xs font-black text-gray-900 mt-0.5 inline-flex items-center gap-1">
                                                                        <Star size={12} className="text-amber-500 fill-amber-500" /> {p.rating || '-'}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                        {/* ── KENDALI CEPAT KAMAR TERSEDIA ── */}
                                                        <div className="mt-3.5 p-3 bg-slate-50 border border-slate-200/80 rounded-2xl shadow-2xs">
                                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                                <div className="flex items-center gap-1.5">
                                                                    <Bed size={13} className="text-orange-500" />
                                                                    <span className="text-[10px] font-black text-gray-800 uppercase tracking-wider">Kamar Tersedia</span>
                                                                </div>
                                                                {availRooms > 0 ? (
                                                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                                        {availRooms} Kosong
                                                                    </span>
                                                                ) : (
                                                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1">
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                                                                        Penuh
                                                                    </span>
                                                                )}
                                                            </div>

                                                            {p.roomTypes && p.roomTypes.length > 1 ? (
                                                                <div className="space-y-1.5">
                                                                    <div className="text-[10px] text-gray-500 font-semibold flex items-center justify-between px-0.5">
                                                                        <span>{p.roomTypes.length} Tipe Kamar</span>
                                                                        <span className="text-orange-600 font-bold">{availRooms} Siap Huni</span>
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setQuickRoomModalKost(p)}
                                                                        className="w-full py-2 px-3 bg-white hover:bg-orange-50 text-orange-600 border border-orange-200 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-98 cursor-pointer"
                                                                    >
                                                                        <Zap size={12} fill="currentColor" /> Atur Ketersediaan Jumlah Kamar
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <div className="flex items-center justify-between gap-2 bg-white p-1.5 rounded-xl border border-slate-200/60 shadow-2xs">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleQuickUpdateRooms(p.id, (p.roomTypes?.[0]?.availableRoomCount ?? (p.roomTypes?.[0]?.isAvailable !== false ? 1 : 0)) - 1, 0)}
                                                                        disabled={(p.roomTypes?.[0]?.availableRoomCount ?? (p.roomTypes?.[0]?.isAvailable !== false ? 1 : 0)) <= 0 || updatingRoomKostId === p.id}
                                                                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-orange-100 text-gray-700 hover:text-orange-600 disabled:opacity-30 disabled:hover:bg-slate-100 disabled:hover:text-gray-700 font-black text-sm flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed select-none"
                                                                        title="Kurangi 1 Kamar Kosong"
                                                                    >
                                                                        -
                                                                    </button>

                                                                    <div className="flex-1 flex flex-col items-center justify-center">
                                                                        <span className="text-sm font-black text-gray-900 leading-tight">
                                                                            {p.roomTypes?.[0]?.availableRoomCount ?? (p.roomTypes?.[0]?.isAvailable !== false ? 1 : 0)} <span className="text-[10px] font-bold text-gray-500">Kamar</span>
                                                                        </span>
                                                                        <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">
                                                                            {updatingRoomKostId === p.id ? 'Menyimpan...' : 'Siap Disewa'}
                                                                        </span>
                                                                    </div>

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleQuickUpdateRooms(p.id, (p.roomTypes?.[0]?.availableRoomCount ?? (p.roomTypes?.[0]?.isAvailable !== false ? 1 : 0)) + 1, 0)}
                                                                        disabled={updatingRoomKostId === p.id}
                                                                        className="w-8 h-8 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-black text-sm flex items-center justify-center transition-all shadow-xs shadow-orange-500/20 active:scale-95 cursor-pointer disabled:opacity-50 select-none"
                                                                        title="Tambah 1 Kamar Kosong"
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </>
                                                )}

                                                {/* Info Banner Khusus Properti Eks-KostManager Baru yang Harus Dilengkapi Sendiri oleh Mitra */}
                                                {p.status !== 'published' && !isKm && p.status !== 'suspended' && (p as any).metadata?.km_requires_self_setup === true ? (
                                                    <div className="mt-3.5 p-3.5 bg-slate-50 border border-slate-300 rounded-2xl flex items-start gap-2.5 shadow-xs">
                                                        <div className="w-7 h-7 rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                                                            <Edit size={15} />
                                                        </div>
                                                        <div className="space-y-2 flex-1">
                                                            <div className="space-y-1">
                                                                <p className="font-black text-slate-900 text-xs uppercase tracking-wide">
                                                                    Layanan KostManager Berakhir
                                                                </p>
                                                                <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
                                                                    Seluruh foto, deskripsi, dan data eksklusif tim surveyor telah ditarik. Lengkapi profil &amp; foto versi Anda agar dapat tayang kembali sebagai Kost Biasa.
                                                                </p>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    if (checkVerification()) {
                                                                        setEditingKost(p);
                                                                        setShowKostForm(true);
                                                                    }
                                                                }}
                                                                className="w-full py-2 px-3 bg-slate-900 hover:bg-black text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                                                            >
                                                                <Edit size={12} /> Lengkapi Data &amp; Foto Sekarang
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : p.status !== 'published' && !(isKm && p.status === 'active') && p.status !== 'suspended' && ((p as any).revisionNotes || (p as any).metadata?.revision_notes) ? (
                                                    <div className="mt-3.5 p-3.5 bg-amber-50/90 border border-amber-300 rounded-2xl flex items-start gap-2.5 shadow-xs">
                                                        <div className="w-7 h-7 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                                                            <AlertCircle size={15} />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <p className="font-black text-amber-950 text-xs uppercase tracking-wide">
                                                                    Perlu Revisi dari Admin
                                                                </p>
                                                                <span className="px-1.5 py-0.5 bg-amber-200/80 text-amber-900 rounded text-[9px] font-black uppercase tracking-wider">
                                                                    Catatan Evaluasi
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] text-amber-900 font-semibold leading-relaxed">
                                                                {(p as any).revisionNotes || (p as any).metadata?.revision_notes}
                                                            </p>
                                                            <p className="text-[10px] text-amber-700/90 mt-1">
                                                                Silakan klik tombol <strong>Edit</strong> untuk memperbaiki data yang diminta, lalu ajukan kembali.
                                                            </p>
                                                        </div>
                                                    </div>
                                                ) : p.status !== 'published' && !(isKm && p.status === 'active') && p.status !== 'suspended' ? (
                                                    <div className="mt-3.5 p-3.5 bg-gradient-to-br from-amber-50/90 via-orange-50/40 to-amber-50/90 border border-amber-200/80 rounded-2xl flex items-start gap-2.5 shadow-xs">
                                                        <div className="w-7 h-7 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                                                            <Clock size={15} className="animate-pulse" />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <p className="font-black text-amber-950 text-xs uppercase tracking-wide">
                                                                    Tahap Peninjauan Admin
                                                                </p>
                                                                <span className="px-1.5 py-0.5 bg-amber-200/80 text-amber-900 rounded text-[9px] font-black uppercase tracking-wider">
                                                                    Estimasi 1×24 Jam
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] text-amber-900/90 font-medium leading-relaxed">
                                                                Listing Anda telah berhasil diajukan dan sedang diverifikasi oleh tim RuangSinggah. Listing akan <strong>otomatis tayang di pencarian publik</strong> setelah disetujui.
                                                            </p>
                                                        </div>
                                                    </div>
                                                ) : null}

                                                {/* Info Banner Khusus Properti Ditangguhkan */}
                                                {p.status === 'suspended' && (
                                                    <div className="mt-3.5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 shadow-xs">
                                                        <div className="w-7 h-7 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
                                                            <AlertCircle size={15} />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <p className="font-black text-rose-950 text-xs uppercase tracking-wide">
                                                                Listing Ditangguhkan
                                                            </p>
                                                            <p className="text-[11px] text-rose-900/90 font-medium leading-relaxed">
                                                                {(p as any).metadata?.suspend_reason || 'Listing memerlukan perbaikan data. Silakan klik tombol edit untuk memperbarui data kost Anda.'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Action Buttons */}
                                                {isKm ? (
                                                    <div className="space-y-2 mt-4">
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedKmForRooms(p);
                                                                    setShowKmRoomTracker(true);
                                                                }}
                                                                className="h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-md shadow-orange-500/20 active:scale-95 cursor-pointer"
                                                            >
                                                                <Eye size={14} /> Pantau Kamar
                                                            </button>
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedKmForRequest(p);
                                                                    setShowKmRequestModal(true);
                                                                }}
                                                                className="h-11 rounded-xl bg-gray-900 hover:bg-black text-white font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                                                            >
                                                                <Send size={13} /> Request Aksi
                                                            </button>
                                                        </div>
                                                        <button
                                                            onClick={() => {
                                                                setSelectedKostForFinance(p);
                                                                setFinanceMonth(new Date().getMonth());
                                                                setFinanceYear(new Date().getFullYear());
                                                            }}
                                                            className="w-full h-11 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                                                        >
                                                            <FileText size={14} /> Laporan Keuangan Kost
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => navigate(`${Page.KOSTMANAGER}?propertyId=${p.id}&renew=true`)}
                                                            className="w-full h-10 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 font-black text-[11px] uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                                                        >
                                                            <Calendar size={13} /> Perpanjang Paket KM
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="space-y-2 mt-4">
                                                        <div className="flex gap-2">
                                                            <button
                                                                onClick={() => setPreviewingKost(p)}
                                                                className="flex-1 h-11 rounded-xl bg-gray-50 text-gray-700 font-bold text-xs hover:bg-gray-100 transition-colors border border-gray-100 flex items-center justify-center gap-1 cursor-pointer"
                                                            >
                                                                <Eye size={14} /> Preview
                                                            </button>
                                                            <button
                                                                onClick={() => {
                                                                    if (checkVerification()) {
                                                                        setEditingKost(p);
                                                                        setShowKostForm(true);
                                                                    }
                                                                }}
                                                                className="w-11 h-11 rounded-xl bg-gray-900 text-white flex items-center justify-center hover:bg-orange-500 transition-colors shadow-md cursor-pointer"
                                                                title="Edit Kost"
                                                            >
                                                                <Edit size={16} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteKost(p.id)}
                                                                className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center hover:bg-rose-500 hover:text-white transition-colors shadow-sm cursor-pointer"
                                                                title="Hapus Kost"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </div>
                                                        <button
                                                            onClick={() => {
                                                                setSelectedKostForFinance(p);
                                                                setFinanceMonth(new Date().getMonth());
                                                                setFinanceYear(new Date().getFullYear());
                                                            }}
                                                            className="w-full h-10 rounded-xl bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-200 font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                                                        >
                                                            <FileText size={14} /> Laporan Keuangan Kost
                                                        </button>
                                                        {p.status === 'published' && (
                                                            ongoingKmReq ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleMenuChange('km_progress')}
                                                                    className="w-full h-9 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-black text-[10px] uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                                                                >
                                                                    <Clock size={12} /> Pantau Pengajuan KM
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        if (checkVerification()) {
                                                                            navigate(`${Page.KOSTMANAGER}?propertyId=${p.id}`);
                                                                        }
                                                                    }}
                                                                    className="w-full h-9 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 font-black text-[10px] uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                                                                >
                                                                    <Zap size={12} fill="currentColor" /> Upgrade ke KostManager
                                                                </button>
                                                            )
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                });
                            })()}

                                {/* Empty State if no properties and no draft */}
                                {properties.length === 0 && !activeDraft && (
                                    <div className="col-span-full py-16 px-4 text-center bg-gray-50/60 border-2 border-dashed border-gray-200 rounded-3xl flex flex-col items-center justify-center">
                                        <div className="w-16 h-16 rounded-3xl bg-orange-100/60 text-orange-600 flex items-center justify-center mb-4">
                                            <Home size={30} />
                                        </div>
                                        <h4 className="text-base font-black text-gray-800 uppercase tracking-tight">Belum Ada Kost yang Didaftarkan</h4>
                                        <p className="text-xs text-gray-500 font-medium max-w-sm mt-1 mb-5">
                                            Mulai daftarkan properti kost Anda untuk menjangkau ribuan calon penyewa di RuangSinggah.
                                        </p>
                                        <button
                                            onClick={() => {
                                                if (checkVerification()) {
                                                    setEditingKost(null);
                                                    setIsStartingFresh(false);
                                                    setShowKostForm(true);
                                                }
                                            }}
                                            className="h-11 px-6 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-md shadow-orange-500/20 flex items-center gap-2 active:scale-95 transition-transform cursor-pointer"
                                        >
                                            <Plus size={16} strokeWidth={3} /> Daftarkan Kost Pertama
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* PESANAN */}
                    {activeMenu === 'bookings' && (
                        <div className="space-y-5 animate-in fade-in duration-300">
                            <div>
                                <h3 className="font-black text-gray-900 text-lg">Manajemen Pesanan</h3>
                                <p className="text-xs text-gray-400 font-bold mt-0.5 uppercase tracking-widest">Kelola semua permintaan sewa</p>
                            </div>

                            {/* Tabs - Modern Smooth Segmented Pill Bar with Anti-Wrap & Clean Badge */}
                            <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-slate-100/80 rounded-2xl overflow-x-auto no-scrollbar border border-slate-200/50">
                                {[
                                    { key: 'pending', label: 'Permintaan', count: pendingCount },
                                    { key: 'awaiting_payment', label: 'Tunggu Bayar', count: bookings.filter(b => (b.status || '').toUpperCase() === 'AWAITING_PAYMENT').length },
                                    { key: 'completed', label: 'Selesai', count: bookings.filter(b => ['PAID', 'COMPLETED'].includes((b.status || '').toUpperCase())).length },
                                    { key: 'cancelled', label: 'Batal / Kadaluarsa', count: bookings.filter(b => ['CANCELLED', 'REJECTED', 'EXPIRED'].includes((b.status || '').toUpperCase())).length },
                                ].map(tab => {
                                    const isActive = bookingTab === tab.key;
                                    return (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            onClick={() => setBookingTab(tab.key as any)}
                                            className={`px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                                                isActive
                                                    ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                                                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/50'
                                            }`}
                                        >
                                            <span>{tab.label}</span>
                                            {tab.count > 0 && (
                                                <span className={`min-w-[18px] h-[18px] rounded-full text-[10px] font-black flex items-center justify-center px-1.5 ${
                                                    isActive 
                                                        ? 'bg-orange-500 text-white shadow-xs' 
                                                        : 'bg-slate-200 text-slate-600'
                                                }`}>
                                                    {tab.count}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Booking Cards */}
                            <div className="space-y-3">
                                {filteredBookings.map(b => (
                                    <div key={b.id} className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-md transition-all group/card">
                                        <div className="flex flex-col lg:flex-row gap-6">
                                            {/* Kost Preview Image */}
                                            <div className="w-full lg:w-48 h-32 rounded-2xl bg-gray-100 overflow-hidden shrink-0 relative">
                                                {(b.property?.image_urls?.[0]) ? (
                                                    <img
                                                        src={b.property.image_urls[0]}
                                                        className="w-full h-full object-cover group-hover/card:scale-110 transition-transform duration-700"
                                                        alt=""
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).style.display = 'none';
                                                            (e.target as HTMLImageElement).parentElement!.classList.add('flex', 'flex-col', 'items-center', 'justify-center');
                                                        }}
                                                    />
                                                ) : (
                                                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-300">
                                                        <Home size={24} className="mb-1" />
                                                        <span className="text-[8px] font-black uppercase">No Image</span>
                                                    </div>
                                                )}
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
                                            </div>

                                            <div className="flex-1 flex flex-col sm:flex-row justify-between gap-6">
                                                <div className="flex-1 space-y-4">
                                                    {/* Applicant Info Header - PRIORITIZED WITH PROFILE BUTTON & PRE-APPROVAL CHAT */}
                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-gray-100">
                                                        <div className="flex items-center gap-4">
                                                            <button
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); setSelectedBookingForProfile(b); }}
                                                                className="w-14 h-14 sm:w-16 sm:h-16 rounded-[1.25rem] bg-orange-500 flex items-center justify-center text-white font-black text-2xl shadow-lg shadow-orange-500/20 hover:scale-105 active:scale-95 transition-all overflow-hidden shrink-0 border-2 border-white relative group cursor-pointer"
                                                                title="Klik untuk melihat profil lengkap calon penghuni"
                                                            >
                                                                {/* Layer 1: Initials */}
                                                                <span className="absolute inset-0 flex items-center justify-center drop-shadow-sm pointer-events-none">
                                                                    {b.user?.name?.charAt(0) || 'U'}
                                                                </span>

                                                                {/* Layer 2: Image */}
                                                                {b.user?.photo_url && (
                                                                    <img
                                                                        src={b.user.photo_url}
                                                                        className="absolute inset-0 w-full h-full object-cover z-10 transition-opacity duration-300"
                                                                        alt=""
                                                                        onError={(e) => {
                                                                            e.currentTarget.style.display = 'none';
                                                                        }}
                                                                    />
                                                                )}
                                                            </button>
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => { e.stopPropagation(); setSelectedBookingForProfile(b); }}
                                                                        className="font-black text-gray-900 text-xl sm:text-2xl tracking-tight hover:text-orange-500 transition-colors text-left truncate max-w-full leading-tight cursor-pointer"
                                                                    >
                                                                        {b.user?.name || b.metadata?.tenantName || 'Calon Penyewa'}
                                                                    </button>
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                        <ShieldCheck size={11} className="text-emerald-600" />
                                                                        Terverifikasi
                                                                    </span>
                                                                </div>

                                                                {/* Subtitle Info Calon (Pekerjaan / Instansi / Gender) */}
                                                                <div className="flex items-center gap-2 mt-1 flex-wrap text-gray-500 text-[11px] font-medium">
                                                                    {b.user?.occupation && (
                                                                        <span className="flex items-center gap-1 font-semibold text-gray-700">
                                                                            <Briefcase size={12} className="text-gray-400" />
                                                                            {b.user.occupation}
                                                                        </span>
                                                                    )}
                                                                    {b.user?.institution && (
                                                                        <>
                                                                            <span className="text-gray-300">•</span>
                                                                            <span className="flex items-center gap-1">
                                                                                <GraduationCap size={12} className="text-gray-400" />
                                                                                {b.user.institution}
                                                                            </span>
                                                                        </>
                                                                    )}
                                                                    {b.user?.gender && (
                                                                        <>
                                                                            <span className="text-gray-300">•</span>
                                                                            <span className="text-gray-600 font-semibold">{b.user.gender}</span>
                                                                        </>
                                                                    )}
                                                                </div>

                                                                {/* Property & Code Tag */}
                                                                <div className="flex flex-wrap items-center gap-2 mt-2">
                                                                    <span className="px-2.5 py-0.5 bg-orange-50 text-orange-600 rounded-lg text-[9px] font-black uppercase tracking-widest border border-orange-100">
                                                                        {b.property?.title}
                                                                    </span>
                                                                    {kmPropIds.has(b.product_id) && (
                                                                        <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-100 text-orange-700 border border-orange-200">
                                                                            ⚡ Dikelola KostManager
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10px] font-bold text-gray-300 uppercase tracking-widest">
                                                                        #{b.id.substring(0, 6)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Action Button Row: DEDICATED PROFILE BUTTON & PRE-APPROVAL CHAT */}
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {/* TOMBOL KHUSUS LIHAT PROFIL (Sesuai Permintaan User) */}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); setSelectedBookingForProfile(b); }}
                                                                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-[11px] transition-all active:scale-95 border border-slate-200/80 cursor-pointer shadow-sm"
                                                                title="Buka profil lengkap calon penghuni"
                                                            >
                                                                <User size={13} className="text-slate-600" />
                                                                <span>Lihat Profil</span>
                                                            </button>

                                                            {/* TOMBOL CHAT / TANYA CALON PENGHUNI (Pre-approval inquiry & standard chat) */}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    const targetUserId = b.user_id || b.user?.id;
                                                                    if (targetUserId) {
                                                                        handleStartChat(targetUserId, b.product_id);
                                                                    } else {
                                                                        handleMenuChange('chat');
                                                                    }
                                                                }}
                                                                className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-xl font-bold text-[11px] border border-blue-200/70 transition-all active:scale-95 cursor-pointer shadow-sm group"
                                                                title="Kirim pesan langsung ke calon penghuni"
                                                            >
                                                                <MessageSquare size={13} className="group-hover:rotate-12 transition-transform" />
                                                                <span>Tanya Calon</span>
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {/* Booking Details Grid */}
                                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-gray-50/50 p-4 rounded-2xl border border-gray-50">
                                                        <div>
                                                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Paket Sewa</p>
                                                            <p className="text-xs font-black text-gray-700">{b.metadata?.periodLabel || '-'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Tipe Kamar</p>
                                                            <p className="text-xs font-black text-gray-700 truncate">{b.metadata?.roomType || '-'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Penghuni</p>
                                                            <p className="text-xs font-black text-gray-700">{b.metadata?.occupantCount || 1} Orang</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Tgl Masuk</p>
                                                            <p className="text-xs font-black text-gray-700">{b.metadata?.startDate || '-'}</p>
                                                        </div>
                                                        {b.metadata?.checkInEta && (
                                                            <div>
                                                                <p className="text-[9px] font-black text-orange-500 uppercase tracking-widest mb-1">ETA Tiba</p>
                                                                <p className="text-xs font-black text-orange-700 truncate max-w-[120px]">{b.metadata.checkInEta}</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Actions & Price */}
                                                <div className="flex flex-col items-end justify-between min-w-[140px]">
                                                    <div className="text-right w-full">
                                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Total Tagihan</p>
                                                        <p className="text-xl font-black text-orange-600">{FORMAT_CURRENCY(b.amount)}</p>
                                                    </div>

                                                    <div className="w-full mt-4">
                                                        {bookingTab === 'pending' && (() => {
                                                            const sla = getBookingSlaInfo(b.created_at);
                                                            return (
                                                                <div className="flex flex-col gap-2.5 w-full">
                                                                    {/* Dynamic SLA Countdown Badge */}
                                                                    <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[10px] font-bold ${
                                                                        sla.isUrgent 
                                                                            ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse' 
                                                                            : 'bg-amber-50 text-amber-900 border-amber-200'
                                                                    }`}>
                                                                        <Clock size={13} className={sla.isUrgent ? 'text-rose-600 shrink-0' : 'text-amber-600 shrink-0'} />
                                                                        <span className="tracking-wide">{sla.label}</span>
                                                                    </div>

                                                                    {/* Action Buttons: Setujui (Emerald) & Tolak (Slate outline) */}
                                                                    <div className="grid grid-cols-2 gap-2 mt-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openRejectModal(b)}
                                                                            className="h-11 rounded-xl border border-slate-200 bg-white text-slate-600 font-bold text-xs uppercase tracking-wider hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/70 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                                                                        >
                                                                            <X size={14} />
                                                                            <span>Tolak</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleApprove(b)}
                                                                            className="h-11 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/20 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                                                                        >
                                                                            <CheckCircle2 size={15} />
                                                                            <span>Setujui</span>
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })()}
                                                        {bookingTab === 'awaiting_payment' && (
                                                            <div className="flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-orange-50 text-orange-600 border border-orange-100 w-full animate-pulse">
                                                                <Clock size={16} />
                                                                <span className="text-[10px] font-black uppercase tracking-widest">Tunggu Bayar</span>
                                                            </div>
                                                        )}
                                                        {bookingTab === 'cancelled' && (
                                                            <div className="flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl bg-gray-100 text-gray-500 border border-gray-200 w-full text-[9px] font-black uppercase tracking-wider">
                                                                <X size={13} />
                                                                <span>{b.status === 'REJECTED' ? 'Ditolak Pemilik' : (b.status === 'EXPIRED' ? 'Kadaluarsa' : 'Dibatalkan')}</span>
                                                            </div>
                                                        )}
                                                        {bookingTab === 'completed' && (() => {
                                                            const isKmBooking = kmPropIds.has(b.product_id);
                                                            if (isKmBooking) {
                                                                return (
                                                                    <div className="flex items-center justify-center gap-1.5 h-11 px-3 rounded-xl border bg-indigo-50 text-indigo-700 border-indigo-100 w-full text-[9px] font-black uppercase tracking-wider" title="Check-in & pengelolaan kamar ditangani Tim KostManager">
                                                                        <ShieldCheck size={14} className="text-indigo-600" />
                                                                        <span>Auto-Pilot KostManager</span>
                                                                    </div>
                                                                );
                                                            }

                                                            const lifecycle = resolveTenancyLifecycle(b, getCurrentDate());
                                                            const isHandoverDone = lifecycle.isHandoverDone;
                                                            const isAutoActivated = lifecycle.isAutoActivated && !lifecycle.isManualHandover;
                                                            const isEarlyRequested = Boolean(b.metadata?.early_checkin_requested && !b.metadata?.early_checkin_approved);

                                                            if (isEarlyRequested) {
                                                                return (
                                                                    <div className="flex flex-col gap-1.5 w-full">
                                                                        <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[10px]">
                                                                            <span className="font-black block uppercase text-[9px] text-amber-700">⚡ Permintaan Masuk Awal:</span>
                                                                            <span className="font-bold text-xs">{b.metadata?.early_checkin_proposed_date}</span>
                                                                            {b.metadata?.early_checkin_reason && (
                                                                                <p className="italic text-gray-500 text-[9px] mt-0.5 line-clamp-2">"{b.metadata.early_checkin_reason}"</p>
                                                                            )}
                                                                        </div>
                                                                        <button
                                                                            onClick={() => handleApproveEarlyCheckIn(b)}
                                                                            className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-[9.5px] uppercase tracking-wider shadow-sm active:scale-95 transition-all cursor-pointer"
                                                                        >
                                                                            ACC Masuk Lebih Awal
                                                                        </button>
                                                                    </div>
                                                                );
                                                            }

                                                            if (!isHandoverDone) {
                                                                return (
                                                                    <button
                                                                        onClick={() => handleOwnerConfirmHandover(b)}
                                                                        className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-[9.5px] uppercase tracking-wider shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                                                                    >
                                                                        <Check size={14} />
                                                                        <span>Serah Terima Kunci</span>
                                                                    </button>
                                                                );
                                                            }

                                                            return (
                                                                <div className={`flex items-center justify-center gap-1.5 h-11 px-3 rounded-xl border w-full text-[9px] font-black uppercase tracking-wider ${isAutoActivated ? 'bg-sky-50 text-sky-700 border-sky-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100'}`}>
                                                                    {isAutoActivated ? <Zap size={14} className="text-sky-600" /> : <Check size={14} className="text-emerald-600" />}
                                                                    <span>{isAutoActivated ? 'Aktif Otomatis' : 'Kunci Diserahkan'}</span>
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                                {filteredBookings.length === 0 && (
                                    <div className="py-20 text-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
                                        <ClipboardList size={40} className="mx-auto text-gray-200 mb-3" />
                                        <p className="font-black text-gray-300 text-sm uppercase tracking-widest">Tidak ada pesanan</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* PENGHUNI AKTIF */}
                    {activeMenu === 'tenants' && (
                        <div className="animate-in fade-in duration-300">
                            <MitraTenantManagement
                                residentStatus={residentStatus}
                                properties={properties}
                                bookings={bookings}
                                refreshData={loadData}
                                onViewUserProfile={(userData) => setSelectedUserForProfile(userData)}
                                onStartChat={handleStartChat}
                            />
                        </div>
                    )}

                                        {/* KENDALA HUNIAN / TIKET KOMPLAIN (MITRA DASHBOARD) */}
                    {activeMenu === 'complaints' && (() => {
                        const openCount = complaints.filter(c => c.status === 'open').length;
                        const inProgressCount = complaints.filter(c => c.status === 'in_progress').length;
                        const resolvedCount = complaints.filter(c => c.status === 'resolved' || c.status === 'closed').length;
                        const emergencyCount = complaints.filter(c => c.urgency === 'EMERGENCY').length;

                        const filteredComplaints = complaints.filter(c => {
                            if (complaintPropertyFilter !== 'ALL' && c.kost_id !== complaintPropertyFilter) return false;
                            if (complaintStatusFilter === 'open' && c.status !== 'open') return false;
                            if (complaintStatusFilter === 'in_progress' && c.status !== 'in_progress') return false;
                            if (complaintStatusFilter === 'resolved' && c.status !== 'resolved' && c.status !== 'closed') return false;
                            if (complaintUrgencyFilter !== 'ALL' && c.urgency !== complaintUrgencyFilter) return false;

                            if (complaintSearch.trim()) {
                                const q = complaintSearch.toLowerCase().trim();
                                const idMatch = (c.id || '').toLowerCase().includes(q);
                                const userMatch = (c.user_name || '').toLowerCase().includes(q);
                                const titleMatch = (c.title || '').toLowerCase().includes(q);
                                const descMatch = (c.description || '').toLowerCase().includes(q);
                                const roomMatch = (c.room_number || '').toLowerCase().includes(q);
                                const kostMatch = (c.kost_name || '').toLowerCase().includes(q);
                                if (!idMatch && !userMatch && !titleMatch && !descMatch && !roomMatch && !kostMatch) return false;
                            }
                            return true;
                        });

                        const getCategoryIcon = (catName: string) => {
                            const c = (catName || '').toLowerCase();
                            if (c.includes('ac') || c.includes('ventilasi')) return <Wind size={14} className="text-sky-500" />;
                            if (c.includes('pipa') || c.includes('air') || c.includes('sanitasi')) return <Droplets size={14} className="text-blue-500" />;
                            if (c.includes('listrik') || c.includes('lampu')) return <Zap size={14} className="text-amber-500" />;
                            if (c.includes('furnitur') || c.includes('kasur')) return <BedDouble size={14} className="text-indigo-500" />;
                            if (c.includes('wifi') || c.includes('internet')) return <Wifi size={14} className="text-violet-500" />;
                            if (c.includes('bersih')) return <Sparkles size={14} className="text-emerald-500" />;
                            if (c.includes('kunci') || c.includes('aman')) return <ShieldCheck size={14} className="text-teal-500" />;
                            return <HelpCircle size={14} className="text-slate-500" />;
                        };

                        return (
                            <div className="space-y-6 animate-in fade-in duration-300 pb-16">
                                {/* Header Bar */}
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 sm:p-6 rounded-3xl border border-gray-100 shadow-xs">
                                    <div className="flex items-center gap-3.5">
                                        <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-600 shrink-0">
                                            <Wrench size={24} />
                                        </div>
                                        <div>
                                            <h2 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight">
                                                Pusat Kendala & Pemeliharaan Hunian
                                            </h2>
                                            <p className="text-xs text-gray-500 font-semibold mt-0.5">
                                                Tindak lanjuti laporan kerusakan kamar dari penghuni aktif secara tepat waktu tanpa perantara.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={fetchMitraComplaints}
                                        disabled={loadingComplaints}
                                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-xs font-bold text-gray-700 transition-all active:scale-95 cursor-pointer disabled:opacity-50 self-start sm:self-auto shrink-0 shadow-xs"
                                    >
                                        <RotateCw size={14} className={loadingComplaints ? 'animate-spin text-orange-500' : 'text-gray-500'} />
                                        <span>{loadingComplaints ? 'Memuat...' : 'Segarkan Data'}</span>
                                    </button>
                                </div>

                                {/* KPI Metrics Cards */}
                                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
                                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-center text-gray-600 shrink-0">
                                            <FileText size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Laporan</p>
                                            <p className="text-lg font-black text-gray-900 leading-tight">{complaints.length}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-4 rounded-2xl border border-amber-100/80 shadow-xs flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0 relative">
                                            <Clock size={18} />
                                            {openCount > 0 && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />}
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Perlu Tindakan</p>
                                            <p className="text-lg font-black text-amber-900 leading-tight">{openCount}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-4 rounded-2xl border border-blue-100/80 shadow-xs flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                                            <Wrench size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">Sedang Diproses</p>
                                            <p className="text-lg font-black text-blue-900 leading-tight">{inProgressCount}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-4 rounded-2xl border border-emerald-100/80 shadow-xs flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                                            <CheckCircle2 size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Selesai / Teratasi</p>
                                            <p className="text-lg font-black text-emerald-900 leading-tight">{resolvedCount}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white p-4 rounded-2xl border border-rose-100/80 shadow-xs flex items-center gap-3 col-span-2 lg:col-span-1">
                                        <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shrink-0">
                                            <AlertTriangle size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-rose-700 uppercase tracking-wider">Tiket Darurat</p>
                                            <p className="text-lg font-black text-rose-900 leading-tight">{emergencyCount}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Filter Toolbar */}
                                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3.5">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        {/* Search Input */}
                                        <div className="sm:col-span-2 relative">
                                            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                            <input
                                                type="text"
                                                value={complaintSearch}
                                                onChange={(e) => setComplaintSearch(e.target.value)}
                                                placeholder="Cari nomor tiket, nama penghuni, nomor kamar, atau kendala..."
                                                className="w-full h-11 pl-10 pr-4 bg-gray-50/80 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-gray-400 placeholder:font-normal"
                                            />
                                        </div>

                                        {/* Property Filter */}
                                        <div>
                                            <select
                                                value={complaintPropertyFilter}
                                                onChange={(e) => setComplaintPropertyFilter(e.target.value)}
                                                className="w-full h-11 px-3.5 bg-gray-50/80 border border-gray-200 rounded-xl text-xs font-bold text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer"
                                            >
                                                <option value="ALL">Semua Properti Kost ({properties.length})</option>
                                                {properties.map(p => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.title || p.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {/* Status & Urgency Pills */}
                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[10px] font-bold text-gray-400 uppercase mr-1">Status:</span>
                                            {[
                                                { id: 'ALL', label: `Semua (${complaints.length})` },
                                                { id: 'open', label: `Menunggu Tindakan (${openCount})` },
                                                { id: 'in_progress', label: `Sedang Diproses (${inProgressCount})` },
                                                { id: 'resolved', label: `Selesai (${resolvedCount})` }
                                            ].map(st => (
                                                <button
                                                    key={st.id}
                                                    type="button"
                                                    onClick={() => setComplaintStatusFilter(st.id as any)}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                        complaintStatusFilter === st.id
                                                            ? 'bg-orange-500 text-white shadow-xs'
                                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200/80'
                                                    }`}
                                                >
                                                    {st.label}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-gray-400 uppercase mr-1">Urgensi:</span>
                                            {[
                                                { id: 'ALL', label: 'Semua' },
                                                { id: 'NORMAL', label: 'Standar' },
                                                { id: 'EMERGENCY', label: 'Darurat' }
                                            ].map(ug => (
                                                <button
                                                    key={ug.id}
                                                    type="button"
                                                    onClick={() => setComplaintUrgencyFilter(ug.id as any)}
                                                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                        complaintUrgencyFilter === ug.id
                                                            ? (ug.id === 'EMERGENCY' ? 'bg-rose-600 text-white shadow-xs' : 'bg-slate-800 text-white shadow-xs')
                                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200/80'
                                                    }`}
                                                >
                                                    {ug.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* List of Complaints */}
                                {loadingComplaints ? (
                                    <div className="bg-white rounded-3xl p-12 text-center border border-gray-100 shadow-xs space-y-3">
                                        <div className="w-8 h-8 border-3 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
                                        <p className="text-xs font-bold text-gray-500">Memuat tiket kendala hunian...</p>
                                    </div>
                                ) : filteredComplaints.length === 0 ? (
                                    <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-gray-200 shadow-xs space-y-3">
                                        <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100 shadow-xs">
                                            <ShieldCheck size={28} />
                                        </div>
                                        <h4 className="text-base font-black text-gray-900">Tidak Ada Laporan Kendala</h4>
                                        <p className="text-xs text-gray-500 max-w-sm mx-auto leading-relaxed">
                                            {complaints.length === 0
                                                ? 'Seluruh fasilitas kamar hunian Anda terpantau aman dan prima. Belum ada keluhan yang dilaporkan oleh penghuni.'
                                                : 'Tidak ada tiket kendala yang cocok dengan filter pencarian yang Anda pilih saat ini.'}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {filteredComplaints.map(c => {
                                            const photoList = (() => {
                                                if (!c.photo_url) return [];
                                                const trimmed = c.photo_url.trim();
                                                if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
                                                    try {
                                                        const parsed = JSON.parse(trimmed);
                                                        if (Array.isArray(parsed)) return parsed.filter(Boolean);
                                                    } catch {}
                                                }
                                                if (trimmed.includes('|||')) {
                                                    return trimmed.split('|||').map((s: string) => s.trim()).filter(Boolean);
                                                }
                                                return [trimmed];
                                            })();

                                            const isOpen = c.status === 'open';
                                            const isInProgress = c.status === 'in_progress';
                                            const isResolved = c.status === 'resolved' || c.status === 'closed';
                                            const isEmergency = c.urgency === 'EMERGENCY';
                                            const dateFormatted = new Date(c.created_at).toLocaleDateString('id-ID', {
                                                day: 'numeric',
                                                month: 'short',
                                                year: 'numeric',
                                                hour: '2-digit',
                                                minute: '2-digit'
                                            });

                                            const isUpdating = updatingComplaintId === c.id;

                                            return (
                                                <div key={c.id} className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-xs space-y-4 hover:border-gray-200 transition-all">
                                                    {/* Top Row: Ticket ID, Location, Urgency, Status */}
                                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-100 pb-3.5">
                                                        <div className="flex items-center gap-2.5 flex-wrap">
                                                            <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-lg bg-gray-100 text-gray-700">
                                                                #TKT-{c.id.substring(0, 6).toUpperCase()}
                                                            </span>
                                                            <span className="text-xs font-bold text-gray-500 flex items-center gap-1">
                                                                <Clock size={12} className="text-gray-400" />
                                                                <span>{dateFormatted}</span>
                                                            </span>
                                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">
                                                                <Building2 size={12} className="text-slate-600" />
                                                                <span>{c.kost_name}</span>
                                                                <span>&bull;</span>
                                                                <span className="text-orange-600">Kamar {c.room_number}</span>
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {isEmergency ? (
                                                                <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black px-2.5 py-1 rounded-lg uppercase tracking-wider flex items-center gap-1 animate-pulse">
                                                                    <AlertTriangle size={11} className="text-rose-600" />
                                                                    <span>Darurat</span>
                                                                </span>
                                                            ) : (
                                                                <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-1 rounded-lg uppercase tracking-wider">
                                                                    Standar
                                                                </span>
                                                            )}

                                                            <span className={`text-[10px] font-bold px-3 py-1 rounded-lg uppercase tracking-wider border flex items-center gap-1.5 ${
                                                                isOpen ? 'bg-amber-50 text-amber-800 border-amber-200' :
                                                                isInProgress ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                                                'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            }`}>
                                                                {isOpen ? (
                                                                    <>
                                                                        <Clock size={11} className="text-amber-600" />
                                                                        <span>Menunggu Tindakan</span>
                                                                    </>
                                                                ) : isInProgress ? (
                                                                    <>
                                                                        <Wrench size={11} className="text-blue-600 animate-spin" />
                                                                        <span>Sedang Ditangani</span>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <CheckCircle2 size={11} className="text-emerald-600" />
                                                                        <span>Selesai</span>
                                                                    </>
                                                                )}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Tenant Info & In-App Chat Action (NO WHATSAPP!) */}
                                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 bg-gray-50/70 rounded-2xl border border-gray-100">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                                                                {(c.user_name || 'P').charAt(0).toUpperCase()}
                                                            </div>
                                                            <div>
                                                                <p className="text-xs font-black text-gray-900 leading-tight">
                                                                    {c.user_name || 'Penghuni Kamar'}
                                                                </p>
                                                                <p className="text-[10px] text-gray-500 font-semibold mt-0.5">
                                                                    Penghuni Aktif Unit
                                                                </p>
                                                            </div>
                                                        </div>

                                                        {/* In-App Chat Direct Button with Pinned Ticket Context */}
                                                        <button
                                                            type="button"
                                                            onClick={() => handleStartComplaintChat(c)}
                                                            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs shadow-orange-500/20 active:scale-95 cursor-pointer self-start sm:self-auto"
                                                            title="Buka percakapan in-app dengan penghuni terkait tiket ini"
                                                        >
                                                            <MessageSquare size={13} />
                                                            <span>Chat Penghuni di RuangSinggah</span>
                                                        </button>
                                                    </div>

                                                    {/* Problem Description & Category */}
                                                    <div className="space-y-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-orange-50 border border-orange-100 text-[10px] font-bold text-orange-800 uppercase tracking-wider">
                                                                {getCategoryIcon(c.category)}
                                                                <span>{c.category}</span>
                                                            </span>
                                                            <h4 className="text-sm font-black text-gray-900 leading-snug">
                                                                {c.title}
                                                            </h4>
                                                        </div>
                                                        <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-line bg-gray-50/60 p-3.5 rounded-2xl border border-gray-100">
                                                            {c.description}
                                                        </p>
                                                    </div>

                                                    {/* Photo proofs */}
                                                    {photoList.length > 0 && (
                                                        <div className="space-y-1.5">
                                                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider block">
                                                                Foto Bukti Kerusakan ({photoList.length} Foto WebP)
                                                            </span>
                                                            <div className="flex items-center gap-2.5 flex-wrap">
                                                                {photoList.map((url: string, idx: number) => (
                                                                    <div
                                                                        key={idx}
                                                                        onClick={() => setPreviewComplaintPhotoUrl(url)}
                                                                        className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-slate-900 border border-gray-200 cursor-pointer group shrink-0 shadow-xs"
                                                                        title="Klik untuk memperbesar"
                                                                    >
                                                                        <img src={url} alt={`Bukti ${idx + 1}`} className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                                                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                                                            <ZoomIn size={16} />
                                                                        </div>
                                                                        <div className="absolute bottom-1 left-1 bg-black/70 backdrop-blur-md px-1.5 py-0.5 rounded text-[8px] font-bold text-white">
                                                                            Foto {idx + 1}
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Catatan Respon Mitra & Action Buttons */}
                                                    <div className="pt-2 border-t border-gray-100 space-y-3">
                                                        {/* Inline Response Note */}
                                                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                                            <input
                                                                type="text"
                                                                value={inlineComplaintNote[c.id] !== undefined ? inlineComplaintNote[c.id] : (c.admin_notes || '')}
                                                                onChange={(e) => setInlineComplaintNote({ ...inlineComplaintNote, [c.id]: e.target.value })}
                                                                placeholder="Tulis catatan respon / jadwal teknisi (terlihat oleh penghuni)..."
                                                                className="flex-1 h-10 px-3.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-gray-400"
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={isUpdating}
                                                                onClick={() => {
                                                                    const note = inlineComplaintNote[c.id] !== undefined ? inlineComplaintNote[c.id] : (c.admin_notes || '');
                                                                    handleUpdateComplaintStatus(c.id, c.status, note);
                                                                }}
                                                                className="h-10 px-3.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-all active:scale-95 cursor-pointer shrink-0"
                                                            >
                                                                Simpan Catatan
                                                            </button>
                                                        </div>

                                                        {/* Status Update Buttons */}
                                                        <div className="flex items-center justify-end gap-2 flex-wrap">
                                                            {isOpen && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isUpdating}
                                                                        onClick={() => handleUpdateComplaintStatus(c.id, 'in_progress', inlineComplaintNote[c.id] || c.admin_notes)}
                                                                        className="px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-xs"
                                                                    >
                                                                        <Wrench size={13} className={isUpdating ? 'animate-spin' : ''} />
                                                                        <span>Mulai Tangani (Proses)</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isUpdating}
                                                                        onClick={() => handleUpdateComplaintStatus(c.id, 'resolved', inlineComplaintNote[c.id] || c.admin_notes)}
                                                                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-xs shadow-emerald-600/20"
                                                                    >
                                                                        <CheckCircle2 size={13} />
                                                                        <span>Tandai Selesai</span>
                                                                    </button>
                                                                </>
                                                            )}

                                                            {isInProgress && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isUpdating}
                                                                        onClick={() => handleUpdateComplaintStatus(c.id, 'open', inlineComplaintNote[c.id] || c.admin_notes)}
                                                                        className="px-3.5 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-all active:scale-95 cursor-pointer"
                                                                    >
                                                                        <span>Kembalikan ke Menunggu</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isUpdating}
                                                                        onClick={() => handleUpdateComplaintStatus(c.id, 'resolved', inlineComplaintNote[c.id] || c.admin_notes)}
                                                                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-xs shadow-emerald-600/20"
                                                                    >
                                                                        <CheckCircle2 size={13} />
                                                                        <span>Tandai Selesai</span>
                                                                    </button>
                                                                </>
                                                            )}

                                                            {isResolved && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isUpdating}
                                                                    onClick={() => handleUpdateComplaintStatus(c.id, 'in_progress', inlineComplaintNote[c.id] || c.admin_notes)}
                                                                    className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                                                                >
                                                                    <RotateCw size={13} />
                                                                    <span>Buka Kembali Tiket Kendala</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Modal Zoom Foto Bukti */}
                                {previewComplaintPhotoUrl && (
                                    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
                                        <div className="relative max-w-2xl max-h-[85vh] flex flex-col items-center">
                                            <button
                                                onClick={() => setPreviewComplaintPhotoUrl(null)}
                                                className="absolute -top-12 right-0 bg-white/20 hover:bg-white/40 text-white rounded-full p-2.5 transition-all shadow-lg active:scale-95 cursor-pointer"
                                                title="Tutup Pratinjau"
                                            >
                                                <X className="w-6 h-6" />
                                            </button>
                                            <img
                                                src={previewComplaintPhotoUrl}
                                                alt="Preview Bukti Kerusakan"
                                                className="max-h-[80vh] w-auto max-w-full rounded-2xl shadow-2xl object-contain border border-white/10"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })()}


                    {/* CHAT */}
                    {activeMenu === 'chat' && (
                        <div className={`animate-in fade-in duration-300 flex flex-col ${
                            activeChat 
                                ? 'h-[calc(100dvh-5.5rem)] sm:h-[calc(100vh-8.5rem)] sm:min-h-[640px]' 
                                : 'h-[calc(100vh-8.5rem)] min-h-[640px]'
                        }`}>
                            {/* Outer Header: Sembunyikan di mobile jika sedang membuka percakapan aktif */}
                            <div className={`${activeChat ? 'hidden sm:flex' : 'flex'} mb-4 flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0`}>
                                <div>
                                    <h3 className="font-black text-gray-900 text-lg">Pesan & Diskusi</h3>
                                    <p className="text-xs text-gray-400 font-bold mt-0.5 uppercase tracking-widest">Komunikasi dengan penghuni</p>
                                </div>
                                {chatUnreadCount > 0 && (
                                    <span className="self-start sm:self-auto bg-rose-50 border border-rose-200 text-rose-600 text-xs font-black px-3.5 py-1.5 rounded-full flex items-center gap-1.5 shadow-sm">
                                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                                        {chatUnreadCount} Pesan Belum Dibaca
                                    </span>
                                )}
                            </div>
                            <div className={`flex-1 bg-white sm:rounded-3xl sm:border border-gray-100 sm:shadow-sm flex overflow-hidden ${activeChat ? 'rounded-2xl border' : 'rounded-3xl border shadow-sm'}`}>
                                {/* Sidebar list */}
                                <div className={`${activeChat ? 'hidden sm:flex' : 'flex'} w-full sm:w-80 md:w-96 lg:w-[360px] xl:w-[380px] shrink-0 flex-col border-r border-gray-100 bg-white`}>
                                    <div className="p-4 border-b border-gray-100 bg-white space-y-2.5">
                                        <div className="relative">
                                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                            <input
                                                type="text"
                                                value={chatSearchQuery}
                                                onChange={(e) => setChatSearchQuery(e.target.value)}
                                                placeholder="Cari percakapan..."
                                                className="w-full h-11 bg-gray-50/80 rounded-2xl pl-10 pr-4 text-xs font-bold text-gray-900 border border-gray-100 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all placeholder:text-gray-400"
                                            />
                                        </div>
                                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                            {[
                                                { id: 'all', label: 'Semua' },
                                                { id: 'resident', label: 'Penghuni' },
                                                { id: 'inquirer', label: 'Calon Penyewa' }
                                            ].map(f => (
                                                <button
                                                    key={f.id}
                                                    type="button"
                                                    onClick={() => setChatCategoryFilter(f.id as any)}
                                                    className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                                                        chatCategoryFilter === f.id
                                                            ? 'bg-gray-900 text-white shadow-2xs'
                                                            : 'bg-gray-50 text-gray-500 border border-gray-100 hover:bg-gray-100'
                                                    }`}
                                                >
                                                    {f.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
                                        {(() => {
                                            const activeResKeys = new Set(
                                                (residentStatus || [])
                                                    .filter((r: any) => ['ACTIVE', 'UPCOMING'].includes((r.status || '').toUpperCase()))
                                                    .map((r: any) => `${r.user_id}_${r.kost_id}`)
                                            );
                                            const filteredSessions = chatSessions.filter(session => {
                                                const tenantName = session.user?.name || '';
                                                const propTitle = (session as any).property?.title || '';
                                                const lastMsg = session.last_message || '';
                                                const isRes = activeResKeys.has(`${session.user_id}_${session.property_id}`);
                                                if (chatCategoryFilter === 'resident' && !isRes) return false;
                                                if (chatCategoryFilter === 'inquirer' && isRes) return false;
                                                const q = chatSearchQuery.toLowerCase().trim();
                                                return !q || tenantName.toLowerCase().includes(q) || propTitle.toLowerCase().includes(q) || lastMsg.toLowerCase().includes(q);
                                            });

                                            if (filteredSessions.length === 0) {
                                                return (
                                                    <div className="p-12 text-center">
                                                        <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-3 text-gray-300">
                                                            <MessageSquare size={26} />
                                                        </div>
                                                        <p className="text-xs font-bold text-gray-400">
                                                            {chatSearchQuery ? 'Tidak ada percakapan yang cocok' : 'Belum ada pesan masuk'}
                                                        </p>
                                                    </div>
                                                );
                                            }

                                            return filteredSessions.map(session => {
                                                const ts = session.last_message_at ? new Date(session.last_message_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
                                                const hasUnread = Boolean(session.unread_count && session.unread_count > 0);
                                                const isSelected = activeChat?.id === session.id;
                                                return (
                                                    <button
                                                        key={session.id}
                                                        onClick={() => handleSelectChat(session)}
                                                        className={`w-full p-4 flex items-start gap-3.5 hover:bg-orange-50/30 transition-all text-left cursor-pointer ${
                                                            isSelected 
                                                                ? 'bg-orange-50/60 border-l-4 border-l-orange-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.02)]' 
                                                                : ''
                                                        }`}
                                                    >
                                                        <div className="relative shrink-0">
                                                            <div className="w-11 h-11 rounded-2xl bg-orange-100 flex items-center justify-center text-orange-600 font-black text-sm shadow-sm overflow-hidden">
                                                                {session.user?.photo_url ? (
                                                                    <img src={session.user.photo_url} alt="" className="w-full h-full object-cover" />
                                                                ) : (
                                                                    session.user?.name?.charAt(0)?.toUpperCase() || '?'
                                                                )}
                                                            </div>
                                                            {hasUnread && (
                                                                <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full border-2 border-white shadow-sm" />
                                                            )}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex justify-between items-baseline mb-0.5">
                                                                <div className="flex items-center gap-1.5 min-w-0 pr-1">
                                                                    <p className="text-xs font-black text-gray-900 truncate">{session.user?.name || 'Calon Penghuni'}</p>
                                                                    {hasUnread && (
                                                                        <span className="min-w-[18px] h-[18px] bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center px-1 shrink-0 shadow-sm animate-pulse">
                                                                            {(session.unread_count || 0) > 9 ? '9+' : session.unread_count}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <span className="text-[10px] font-bold text-gray-400 shrink-0">{ts}</span>
                                                            </div>
                                                            <p className="text-[10px] font-bold text-orange-500 uppercase tracking-wide truncate">{(session as any).property?.title}</p>
                                                            <p className={`text-[11px] truncate mt-0.5 ${hasUnread ? 'text-gray-900 font-bold' : 'text-gray-400'}`}>{session.last_message || 'Belum ada pesan'}</p>
                                                        </div>
                                                    </button>
                                                );
                                            });
                                        })()}
                                    </div>
                                </div>

                                {/* Chat area */}
                                <div className={`${activeChat ? 'fixed inset-0 z-50 bg-white flex flex-col sm:static sm:z-auto sm:flex sm:flex-1 sm:flex-col' : 'hidden sm:flex flex-1 flex-col bg-white'}`}>
                                    {activeChat ? (
                                        <div className="flex-1 overflow-hidden flex flex-col h-full">
                                            <ChatWindow
                                                session={activeChat}
                                                currentUser={user}
                                                onClose={() => {
                                                    setActiveChat(null);
                                                    setActiveTicketChatContext(null);
                                                }}
                                                propertyName={(activeChat as any).property?.title || activeTicketChatContext?.kostName}
                                                contactName={
                                                    (activeChat as any).complaint_user_name || 
                                                    (activeChat.user?.name && activeChat.user?.name !== 'Calon Penghuni' ? activeChat.user.name : undefined)
                                                }
                                                isEmbedded={true}
                                                ticketContext={activeTicketChatContext || undefined}
                                                onMessagesRead={() => {
                                                    setChatSessions(prev => prev.map(s => s.id === activeChat.id ? { ...s, unread_count: 0 } : s));
                                                }}
                                            />
                                        </div>
                                    ) : (
                                        <div className="flex-1 flex items-center justify-center text-center p-8 bg-slate-50/40">
                                            <div className="max-w-sm">
                                                <div className="w-20 h-20 rounded-3xl bg-orange-50 flex items-center justify-center mx-auto mb-4 text-orange-500 border border-orange-100 shadow-sm">
                                                    <MessageSquare size={36} />
                                                </div>
                                                <h4 className="font-black text-gray-900 text-base tracking-tight">Pilih Percakapan</h4>
                                                <p className="text-xs font-medium text-gray-400 mt-1.5 leading-relaxed">
                                                    Pilih salah satu calon penghuni dari daftar di sebelah kiri untuk membuka pesan dan membalas diskusi.
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* DOMPET */}
                    {activeMenu === 'wallet' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            <div>
                                <h3 className="font-black text-gray-900 text-lg">Dompet & Keuangan</h3>
                                <p className="text-xs text-gray-400 font-bold mt-0.5 uppercase tracking-widest">Manajemen pendapatan & pencairan saldo sewa</p>
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                {/* Balance Card */}
                                <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-8 rounded-3xl text-white relative overflow-hidden flex flex-col justify-between min-h-[220px] shadow-lg shadow-indigo-950/10 border border-slate-800 animate-in fade-in duration-500">
                                    <div className="relative z-10">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-white/40 mb-2">Saldo Tersedia</p>
                                                <h3 className="text-3xl font-bold tracking-tighter text-orange-400">{FORMAT_CURRENCY(stats.availableBalance)}</h3>
                                                <p className="text-[10px] font-semibold text-white/30 mt-1">Siap ditarik ke rekening bank Anda</p>
                                            </div>
                                            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur-md border border-white/10 animate-pulse">
                                                <Wallet size={24} className="text-white" />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="relative z-10 mt-6">
                                        <button
                                            onClick={() => {
                                                if (stats.availableBalance < 10000) {
                                                    showToast.warning('Saldo minimal untuk penarikan adalah Rp 10.000');
                                                    return;
                                                }
                                                if (!withdrawalAccount.bank_account || !withdrawalAccount.bank_name) {
                                                    showToast.warning('Silakan isi dan simpan data rekening penarikan terlebih dahulu.');
                                                    setEditForm({ ...withdrawalAccount });
                                                    setIsEditingBank(true);
                                                    return;
                                                }
                                                setWithdrawAmount(formatCurrencyInput(stats.availableBalance));
                                                setShowWithdrawConfirm(true);
                                            }}
                                            className="h-12 w-full bg-orange-500 rounded-2xl flex items-center justify-center font-black text-xs uppercase tracking-widest shadow-xl shadow-orange-500/20 hover:bg-orange-400 transition-colors active:scale-95 gap-2"
                                        >
                                            <ArrowDownRight size={18} />
                                            Tarik Dana Sekarang
                                        </button>
                                    </div>
                                    <div className="absolute top-0 right-0 w-48 h-48 bg-orange-500/15 rounded-full blur-[60px]" />
                                    <div className="absolute bottom-0 left-0 w-32 h-32 bg-blue-500/10 rounded-full blur-[50px]" />
                                </div>

                                {/* Bank Account Virtual Card (Ala Shopee / TikTok Shop) */}
                                <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm flex flex-col justify-between">
                                    <div className="flex items-center justify-between mb-2">
                                        <div>
                                            <h4 className="font-black text-gray-900 text-sm">Rekening Penarikan</h4>
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mt-0.5">Tujuan transfer dana otomatis</p>
                                        </div>
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-100">
                                            <CheckCircle2 size={12} /> Terverifikasi
                                        </span>
                                    </div>

                                    {/* Virtual Card Graphic */}
                                    <div className="bg-gradient-to-tr from-slate-950 via-slate-900 to-indigo-950 rounded-2xl p-5 text-white relative overflow-hidden shadow-md border border-slate-800/80 my-2">
                                        <div className="absolute top-0 right-0 w-40 h-40 bg-orange-500/10 rounded-full blur-2xl pointer-events-none" />
                                        <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />
                                        
                                        {/* Card Header: Bank Name & Network */}
                                        <div className="flex items-center justify-between relative z-10 mb-4">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20 text-orange-400">
                                                    <Landmark size={16} />
                                                </div>
                                                <span className="font-black tracking-widest text-sm uppercase text-white">
                                                    {withdrawalAccount.bank_name || 'BELUM DIATUR'}
                                                </span>
                                            </div>
                                            <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-md bg-white/10 text-white/80 border border-white/10 backdrop-blur-sm">
                                                DEBIT / VIRTUAL
                                            </span>
                                        </div>

                                        {/* Card Chip */}
                                        <div className="flex items-center justify-between relative z-10 mb-4">
                                            <div className="w-10 h-7 rounded-md bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 shadow border border-amber-300/50 flex items-center justify-center">
                                                <div className="w-7 h-5 border border-amber-800/30 rounded grid grid-cols-2 grid-rows-2 opacity-60" />
                                            </div>
                                            <div className="text-white/40 text-xs font-mono tracking-widest">
                                                •••• RS-PAY
                                            </div>
                                        </div>

                                        {/* Card Number & Holder */}
                                        <div className="relative z-10 space-y-1">
                                            <p className="font-mono text-base font-black tracking-widest text-white/90">
                                                {withdrawalAccount.bank_account ? withdrawalAccount.bank_account : '•••• •••• •••• ••••'}
                                            </p>
                                            <div className="flex items-center justify-between pt-1">
                                                <div>
                                                    <p className="text-[8px] font-bold uppercase tracking-widest text-white/40">Pemilik Rekening</p>
                                                    <p className="text-xs font-black uppercase tracking-wider text-white truncate max-w-[200px]">
                                                        {withdrawalAccount.bank_account_name || 'BELUM DIISI'}
                                                    </p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-[8px] font-bold uppercase tracking-widest text-white/40">Status</p>
                                                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-wider">UTAMA</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Manage Bank Button */}
                                    <button 
                                        className="mt-2 h-11 w-full border border-gray-200 text-gray-700 font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-orange-50 hover:text-orange-600 hover:border-orange-300 transition-all flex items-center justify-center gap-2 active:scale-95 shadow-sm" 
                                        onClick={() => { 
                                            setEditForm({ ...withdrawalAccount }); 
                                            setIsEditingBank(true); 
                                        }}
                                    >
                                        <CreditCard size={15} />
                                        {withdrawalAccount.bank_account ? 'Ubah / Ganti Rekening' : '+ Atur Rekening Penarikan'}
                                    </button>
                                </div>
                            </div>

                            {/* History */}
                            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                                <div className="flex items-center justify-between mb-5">
                                    <div>
                                        <h4 className="font-black text-gray-900">Riwayat Transaksi</h4>
                                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-0.5">Pemasukan sewa & penarikan dana</p>
                                    </div>
                                    <span className="text-[10px] font-bold text-gray-400 bg-gray-50 px-3 py-1.5 rounded-full border border-gray-100">
                                        Klik transaksi untuk rincian
                                    </span>
                                </div>
                                <div className="space-y-3">
                                    {allTransactions.length === 0 ? (
                                        <div className="text-center py-8 text-gray-400 font-bold text-xs uppercase tracking-widest">Belum ada riwayat transaksi</div>
                                    ) : (
                                        allTransactions.map(tx => (
                                            <div 
                                                key={tx.id} 
                                                onClick={() => {
                                                    if (tx.type === 'OUT') {
                                                        setSelectedWithdrawalDetail(tx);
                                                    }
                                                }}
                                                className={`flex justify-between items-center p-4 rounded-2xl bg-gray-50 border border-gray-50 hover:bg-white hover:border-orange-200 hover:shadow-sm transition-all group gap-4 min-w-0 ${tx.type === 'OUT' ? 'cursor-pointer' : ''}`}
                                            >
                                                <div className="flex items-center gap-4 min-w-0 flex-1">
                                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                                                        tx.type === 'IN' ? 'bg-green-100 text-green-600' : 'bg-rose-100 text-rose-600'
                                                    }`}>
                                                        {tx.type === 'IN' ? <ArrowUpRight size={18} /> : <ArrowDownRight size={18} />}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs font-black text-gray-900 flex items-center gap-1.5 min-w-0">
                                                            <span className="block truncate flex-1">{tx.title}</span>
                                                            {tx.type === 'OUT' && tx.status === 'pending' && (
                                                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 uppercase tracking-wider shrink-0">Diproses</span>
                                                            )}
                                                            {tx.type === 'OUT' && tx.status === 'rejected' && (
                                                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800 uppercase tracking-wider shrink-0">Ditolak</span>
                                                            )}
                                                            {tx.type === 'OUT' && tx.status === 'approved' && (
                                                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800 uppercase tracking-wider shrink-0">Selesai</span>
                                                            )}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tight mt-0.5">{tx.date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className={`text-sm font-black ${
                                                        tx.type === 'IN' ? 'text-green-600' : 'text-rose-600'
                                                    }`}>
                                                        {tx.type === 'IN' ? '+' : '-'}{FORMAT_CURRENCY(tx.amount)}
                                                    </p>
                                                    {tx.type === 'OUT' && (
                                                        <span className="text-[9px] font-bold text-orange-500 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            Lihat Bukti ➔
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* PROFIL */}
                    {activeMenu === 'profile' && (
                        <div className="animate-in fade-in duration-300">
                            <MitraProfile
                                uid={uid}
                                user={user}
                                onBack={() => handleMenuChange('overview')}
                                onLogout={handleLogoutWithCleanup}
                                autoOpenKmProgress={tab === 'profile/km-progress'}
                                onNavigateMenu={handleMenuChange}
                                availableBalance={stats.availableBalance}
                                onEditBank={() => {
                                    setEditForm({ ...withdrawalAccount });
                                    setIsEditingBank(true);
                                }}
                            />
                        </div>
                    )}

                    {/* PROGRAM KOSTMANAGER (PROGRES & PERPANJANGAN) */}
                    {activeMenu === 'km_progress' && (
                        <div className="space-y-6 animate-in fade-in duration-300">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-3xl border border-gray-100 shadow-2xs">
                                <div>
                                    <h3 className="font-black text-gray-900 text-lg flex items-center gap-2">
                                        <Sparkles size={20} className="text-orange-500" /> Program KostManager
                                    </h3>
                                    <p className="text-xs text-gray-500 font-medium mt-0.5">
                                        Pantau progres survei lapangan, kontak agen, serta masa aktif &amp; perpanjangan paket Auto-Pilot Anda.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (user?.verification_status !== 'verified') {
                                            showToast.warning('Selesaikan verifikasi KTP terlebih dahulu sebelum mendaftar KostManager.');
                                            handleMenuChange('profile');
                                            return;
                                        }
                                        navigate(Page.KOSTMANAGER);
                                    }}
                                    className="h-10 px-4 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                                >
                                    <Plus size={15} /> Ajukan Properti Baru
                                </button>
                            </div>
                            <MitraKmProgressPanel
                                kmRequests={kmRequests}
                                properties={properties}
                                loading={loading}
                                verificationStatus={user?.verification_status}
                                onJoinKm={() => navigate(Page.KOSTMANAGER)}
                                onRequireVerification={() => {
                                    showToast.warning('Selesaikan verifikasi KTP terlebih dahulu sebelum mendaftar KostManager.');
                                    handleMenuChange('profile');
                                }}
                                onExtendKm={(kostId) =>
                                    navigate(kostId ? `${Page.KOSTMANAGER}?propertyId=${kostId}&renew=true` : Page.KOSTMANAGER)
                                }
                            />
                        </div>
                    )}
                </main>

                {/* ── MOBILE BOTTOM NAV ────────────────────────────────────── */}
                <nav className={`lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-50 flex items-center px-3 pt-2 pb-safe shadow-[0_-10px_40px_rgba(0,0,0,0.08)] ${activeChat ? 'hidden' : 'flex'}`}>
                    {NAV_ITEMS.filter(item => ['overview', 'bookings', 'tenants', 'properties', 'profile'].includes(item.key)).map(item => (
                        <BottomNavItem
                            key={item.key}
                            active={activeMenu === item.key}
                            icon={item.icon}
                            label={item.label}
                            badge={item.badge}
                            onClick={() => handleMenuChange(item.key)}
                        />
                    ))}
                </nav>
            </div>
        </div>
    );

    return (
        <>
            {render}
            {previewingKost && (
                <MitraKostPreviewModal
                    kost={previewingKost}
                    onClose={() => setPreviewingKost(null)}
                    onEdit={(k) => {
                        setPreviewingKost(null);
                        if (checkVerification()) {
                            setEditingKost(k);
                            setShowKostForm(true);
                        }
                    }}
                />
            )}
            {showKostForm && (
                <KostFormMitra
                    user={user}
                    editingKost={editingKost}
                    freshStart={isStartingFresh}
                    onClose={() => { setShowKostForm(false); setEditingKost(null); setIsStartingFresh(false); checkDraft(); }}
                    onSuccess={() => { setShowKostForm(false); setEditingKost(null); setIsStartingFresh(false); checkDraft(); loadData(); }}
                />
            )}

            {/* Bank Edit Modal - Professional E-Commerce Standard */}
            {isEditingBank && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-300" onClick={() => setIsEditingBank(false)} />
                    <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden animate-in zoom-in-95 fade-in duration-300 max-h-[90vh] flex flex-col border border-gray-100">
                        {/* Header */}
                        <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white relative shrink-0">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/20 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
                            <div className="flex items-center justify-between relative z-10">
                                <div className="flex items-center gap-3.5">
                                    <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20 backdrop-blur-md text-orange-400">
                                        <Landmark size={22} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black uppercase tracking-tight text-white">Rekening Penarikan</h3>
                                        <p className="text-[11px] font-bold text-white/60 tracking-wider">Atur rekening tujuan pencairan saldo sewa</p>
                                    </div>
                                </div>
                                <button onClick={() => setIsEditingBank(false)} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 transition-colors">
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Body */}
                        <div className="p-6 overflow-y-auto space-y-5 flex-1">
                            {/* Popular Banks Quick Select */}
                            <div className="space-y-2.5">
                                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block ml-1">
                                    Pilih Cepat Bank / E-Wallet Populer
                                </label>
                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                                    {POPULAR_BANKS.map(bank => {
                                        const isSelected = editForm.bank_name === bank.name;
                                        return (
                                            <button
                                                key={bank.name}
                                                type="button"
                                                onClick={() => setEditForm({ ...editForm, bank_name: bank.name })}
                                                className={`p-2.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1 relative ${
                                                    isSelected 
                                                        ? 'border-orange-500 bg-orange-50/70 text-orange-600 shadow-sm ring-2 ring-orange-500/20' 
                                                        : 'border-gray-100 bg-gray-50/70 hover:bg-white hover:border-gray-200 text-gray-700'
                                                }`}
                                            >
                                                <span className="text-xs font-black tracking-tight">{bank.label}</span>
                                                <span className={`text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded-full ${
                                                    isSelected ? 'bg-orange-200/80 text-orange-800' : 'bg-gray-200/60 text-gray-500'
                                                }`}>
                                                    {bank.badge}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* All Banks Dropdown Fallback */}
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block ml-1">
                                    Daftar Lengkap Bank Indonesia
                                </label>
                                <div className="relative">
                                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"><Building2 size={18} /></div>
                                    <select
                                        value={editForm.bank_name}
                                        onChange={e => setEditForm({ ...editForm, bank_name: e.target.value })}
                                        className="w-full h-12 bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-10 text-xs font-black text-gray-900 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                                    >
                                        <option value="" disabled>-- Pilih Bank / E-Wallet Lainnya --</option>
                                        {INDONESIAN_BANKS.map(bank => (
                                            <option key={bank} value={bank}>{bank}</option>
                                        ))}
                                    </select>
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"><ChevronRight size={16} className="rotate-90" /></div>
                                </div>
                            </div>

                            {/* Account Number Input */}
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block ml-1">
                                    Nomor Rekening / Nomor E-Wallet
                                </label>
                                <div className="relative">
                                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><CreditCard size={18} /></div>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={editForm.bank_account}
                                        onChange={e => {
                                            const clean = e.target.value.replace(/[^\d\s-]/g, '');
                                            setEditForm({ ...editForm, bank_account: clean });
                                        }}
                                        placeholder="Contoh: 1234567890"
                                        className="w-full h-12 bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 text-sm font-mono font-bold text-gray-900 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 outline-none transition-all"
                                    />
                                </div>
                                <p className="text-[10px] text-gray-400 font-bold ml-1">Ketik nomor rekening tanpa tanda titik atau spasi manual.</p>
                            </div>

                            {/* Account Name Input */}
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block ml-1">
                                    Nama Lengkap Pemilik Rekening
                                </label>
                                <div className="relative">
                                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><User size={18} /></div>
                                    <input
                                        type="text"
                                        value={editForm.bank_account_name}
                                        onChange={e => setEditForm({ ...editForm, bank_account_name: e.target.value.toUpperCase() })}
                                        placeholder="Contoh: AHMAD SUBARI"
                                        className="w-full h-12 bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 text-xs font-black uppercase text-gray-900 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 outline-none transition-all"
                                    />
                                </div>
                            </div>

                            {/* Security Verification Assurance Notice */}
                            <div className="p-4 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-start gap-3 text-amber-800">
                                <ShieldCheck size={20} className="text-amber-600 shrink-0 mt-0.5" />
                                <p className="text-[11px] leading-relaxed font-bold">
                                    <strong>Perhatian:</strong> Pastikan nama pemilik rekening sesuai dengan identitas KTP Anda untuk mencegah penolakan transfer otomatis oleh sistem bank.
                                </p>
                            </div>
                        </div>

                        {/* Footer Buttons */}
                        <div className="p-6 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsEditingBank(false)}
                                className="px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest text-gray-500 hover:bg-gray-200/70 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={isSavingBank || !editForm.bank_name || !editForm.bank_account || !editForm.bank_account_name}
                                onClick={saveWithdrawalAccount}
                                className="px-7 py-3 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                            >
                                {isSavingBank ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        Menyimpan...
                                    </>
                                ) : (
                                    <>
                                        <Save size={16} />
                                        Simpan Rekening
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Professional Withdrawal Modal (Ala E-Commerce & FinTech) */}
            {showWithdrawConfirm && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-gray-900/70 backdrop-blur-sm animate-in fade-in duration-300" onClick={() => setShowWithdrawConfirm(false)} />
                    <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden animate-in zoom-in-95 max-h-[90vh] flex flex-col border border-gray-100">
                        {/* Header */}
                        <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white relative shrink-0">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/20 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
                            <div className="flex items-center justify-between relative z-10">
                                <div className="flex items-center gap-3.5">
                                    <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20 backdrop-blur-md text-orange-400">
                                        <Wallet size={22} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black uppercase tracking-tight text-white">Tarik Saldo Pendapatan</h3>
                                        <p className="text-[11px] font-bold text-white/60 tracking-wider">Transfer aman ke rekening bank terdaftar</p>
                                    </div>
                                </div>
                                <button onClick={() => setShowWithdrawConfirm(false)} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 transition-colors">
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-5 flex-1">
                            {/* Available Balance Box */}
                            <div className="bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200/80 rounded-2xl p-4 flex items-center justify-between">
                                <div>
                                    <p className="text-[10px] font-black text-orange-600 uppercase tracking-widest">Saldo Tersedia</p>
                                    <p className="text-xl font-black text-gray-900 tracking-tight mt-0.5">{FORMAT_CURRENCY(stats.availableBalance)}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setWithdrawAmount(formatCurrencyInput(stats.availableBalance))}
                                    className="px-3.5 py-1.5 bg-orange-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-orange-600 transition-all shadow-sm active:scale-95"
                                >
                                    Tarik Semua
                                </button>
                            </div>

                            {/* Amount Input */}
                            <div className="space-y-2">
                                <div className="flex justify-between items-center">
                                    <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block ml-1">
                                        Nominal Penarikan
                                    </label>
                                    <span className="text-[10px] font-bold text-gray-400">Min. Rp 10.000</span>
                                </div>
                                <div className="relative">
                                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-900 font-black text-base">Rp</div>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={withdrawAmount}
                                        onChange={e => setWithdrawAmount(formatCurrencyInput(e.target.value))}
                                        placeholder="0"
                                        className="w-full h-14 bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 text-xl font-black text-gray-900 focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 outline-none transition-all"
                                    />
                                </div>
                                {/* Quick Amount Chips */}
                                <div className="flex flex-wrap gap-2 pt-1">
                                    {[50000, 100000, 500000, 1000000].map(amt => (
                                        <button
                                            key={amt}
                                            type="button"
                                            disabled={amt > stats.availableBalance}
                                            onClick={() => setWithdrawAmount(formatCurrencyInput(amt))}
                                            className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 bg-white hover:border-orange-400 hover:text-orange-600 hover:bg-orange-50/40 transition-all disabled:opacity-30 disabled:pointer-events-none"
                                        >
                                            {amt >= 1000000 ? `${amt / 1000000} Juta` : `${amt / 1000}rb`}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Destination Bank Account Mini Card */}
                            <div className="bg-gray-50/80 border border-gray-200 rounded-2xl p-4">
                                <div className="flex items-center justify-between mb-2.5">
                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Rekening Tujuan</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowWithdrawConfirm(false);
                                            setEditForm({ ...withdrawalAccount });
                                            setIsEditingBank(true);
                                        }}
                                        className="text-[10px] font-black text-orange-600 hover:underline uppercase tracking-wider"
                                    >
                                        Ubah
                                    </button>
                                </div>
                                <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-gray-100">
                                    <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-500 flex items-center justify-center font-black text-xs shrink-0 border border-orange-100">
                                        <Landmark size={18} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <span className="font-black text-xs text-gray-900 uppercase">{withdrawalAccount.bank_name}</span>
                                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-gray-100 text-gray-600 uppercase">Rekening Utama</span>
                                        </div>
                                        <p className="font-mono text-xs font-bold text-gray-600 mt-0.5">{withdrawalAccount.bank_account}</p>
                                        <p className="text-[10px] font-bold text-gray-400 uppercase truncate">A/N {withdrawalAccount.bank_account_name}</p>
                                    </div>
                                </div>
                            </div>

                            {/* Fee & Transfer Summary Breakdown */}
                            <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2 text-xs">
                                <div className="flex justify-between items-center text-gray-600 font-bold">
                                    <span>Jumlah Penarikan</span>
                                    <span className="font-black text-gray-900">
                                        {FORMAT_CURRENCY(withdrawAmount ? parseCurrencyInput(withdrawAmount) : stats.availableBalance)}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center text-gray-600 font-bold">
                                    <span>Biaya Layanan / Admin</span>
                                    <span className="font-black text-emerald-600">Rp 0 (Bebas Biaya)</span>
                                </div>
                                <div className="border-t border-slate-200 pt-2 flex justify-between items-center">
                                    <span className="font-black text-gray-900">Total Diterima di Rekening</span>
                                    <span className="font-black text-base text-orange-600">
                                        {FORMAT_CURRENCY(withdrawAmount ? parseCurrencyInput(withdrawAmount) : stats.availableBalance)}
                                    </span>
                                </div>
                                <div className="pt-1 flex items-center gap-1.5 text-[10px] font-bold text-gray-400">
                                    <Clock size={12} />
                                    <span>Estimasi pencairan dana: <strong>Maksimal 1x24 Jam Kerja</strong></span>
                                </div>
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="p-6 bg-gray-50 border-t border-gray-100 flex gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => setShowWithdrawConfirm(false)}
                                className="flex-1 py-3.5 bg-gray-200/70 hover:bg-gray-200 text-gray-700 rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleWithdraw}
                                disabled={isWithdrawing || (withdrawAmount ? parseCurrencyInput(withdrawAmount) < 10000 || parseCurrencyInput(withdrawAmount) > stats.availableBalance : stats.availableBalance < 10000)}
                                className="flex-[2] py-3.5 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
                            >
                                {isWithdrawing ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        Memproses...
                                    </>
                                ) : (
                                    <>
                                        <Check size={16} />
                                        Konfirmasi Tarik Dana
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Withdrawal Receipt Detail Modal */}
            {selectedWithdrawalDetail && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-300" onClick={() => setSelectedWithdrawalDetail(null)} />
                    <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden animate-in zoom-in-95 p-6 space-y-5 border border-gray-100">
                        {/* Header */}
                        <div className="text-center space-y-2 pt-2">
                            <div className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-2xl shadow-sm ${
                                selectedWithdrawalDetail.status === 'approved' 
                                    ? 'bg-emerald-100 text-emerald-600' 
                                    : selectedWithdrawalDetail.status === 'rejected' 
                                    ? 'bg-rose-100 text-rose-600' 
                                    : 'bg-amber-100 text-amber-600'
                            }`}>
                                <Receipt size={26} />
                            </div>
                            <h3 className="text-lg font-black text-gray-900 tracking-tight">Rincian Penarikan Dana</h3>
                            <div className="inline-block">
                                {selectedWithdrawalDetail.status === 'approved' && (
                                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                                        ✓ Berhasil Ditransfer
                                    </span>
                                )}
                                {selectedWithdrawalDetail.status === 'rejected' && (
                                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800">
                                        ✕ Pengajuan Ditolak
                                    </span>
                                )}
                                {selectedWithdrawalDetail.status === 'pending' && (
                                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800">
                                        ⏳ Sedang Diproses Admin
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Amount Box */}
                        <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4 text-center">
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Total Penarikan</p>
                            <p className="text-2xl font-black text-gray-900 mt-1">{FORMAT_CURRENCY(selectedWithdrawalDetail.amount)}</p>
                        </div>

                        {/* Receipt Details */}
                        <div className="space-y-3 text-xs bg-slate-50/70 p-4 rounded-2xl border border-slate-100">
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>ID Penarikan</span>
                                <span className="font-mono text-gray-900 font-black">{String(selectedWithdrawalDetail.rawId || selectedWithdrawalDetail.id).substring(0, 12)}...</span>
                            </div>
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>Waktu Pengajuan</span>
                                <span className="text-gray-900 font-black">{selectedWithdrawalDetail.date?.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>Rekening Tujuan</span>
                                <span className="text-gray-900 font-black">{selectedWithdrawalDetail.bank_name || withdrawalAccount.bank_name}</span>
                            </div>
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>No. Rekening</span>
                                <span className="font-mono text-gray-900 font-black">{selectedWithdrawalDetail.bank_account || withdrawalAccount.bank_account}</span>
                            </div>
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>Penerima</span>
                                <span className="text-gray-900 font-black uppercase">{selectedWithdrawalDetail.bank_account_name || withdrawalAccount.bank_account_name}</span>
                            </div>
                            <div className="flex justify-between items-center text-gray-600 font-bold">
                                <span>Biaya Admin</span>
                                <span className="text-emerald-600 font-black">Rp 0 (Gratis)</span>
                            </div>
                        </div>

                        {/* Close Button */}
                        <button
                            type="button"
                            onClick={() => setSelectedWithdrawalDetail(null)}
                            className="w-full py-3.5 bg-gray-900 hover:bg-gray-800 text-white rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-md"
                        >
                            Tutup Tanda Terima
                        </button>
                    </div>
                </div>
            )}

            {/* MODAL ALASAN PENOLAKAN PESANAN (PROPTECH REJECTION MODAL) */}
            {rejectingBooking && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
                    <div 
                        className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={() => !isSubmittingReject && setRejectingBooking(null)}
                    />
                    <div className="relative bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-200 border border-gray-100">
                        <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                            <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                                    <AlertCircle size={20} />
                                </div>
                                <div>
                                    <h4 className="font-black text-gray-900 text-base">Tolak Pengajuan Sewa</h4>
                                    <p className="text-xs text-gray-400 font-medium">Beri tahu calon penyewa alasan penolakan</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={isSubmittingReject}
                                onClick={() => setRejectingBooking(null)}
                                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 cursor-pointer transition-colors"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="mt-5 space-y-3">
                            <p className="text-xs font-bold text-gray-700">Pilih Alasan Penolakan:</p>
                            {[
                                'Kamar sudah terisi oleh penyewa offline',
                                'Jadwal tanggal masuk bentrok atau belum sesuai',
                                'Kriteria calon penghuni belum sesuai ketentuan kost',
                                'Lainnya'
                            ].map((reason) => (
                                <label 
                                    key={reason}
                                    className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                                        selectedRejectReason === reason 
                                            ? 'bg-orange-50/60 border-orange-400 text-orange-900 shadow-sm' 
                                            : 'bg-gray-50/50 border-gray-200 hover:bg-gray-100/60 text-gray-700'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="rejectReason"
                                        value={reason}
                                        checked={selectedRejectReason === reason}
                                        onChange={(e) => setSelectedRejectReason(e.target.value)}
                                        className="mt-0.5 text-orange-600 focus:ring-orange-500"
                                    />
                                    <span className="text-xs font-semibold leading-relaxed">{reason}</span>
                                </label>
                            ))}

                            {selectedRejectReason === 'Lainnya' && (
                                <div className="mt-3">
                                    <textarea
                                        rows={3}
                                        placeholder="Tuliskan alasan penolakan secara sopan..."
                                        value={customRejectReason}
                                        onChange={(e) => setCustomRejectReason(e.target.value)}
                                        className="w-full text-xs p-3.5 rounded-2xl border border-gray-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-200 outline-none resize-none"
                                    />
                                </div>
                            )}
                        </div>

                        <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                            <button
                                type="button"
                                disabled={isSubmittingReject}
                                onClick={() => setRejectingBooking(null)}
                                className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-bold text-xs hover:bg-gray-50 cursor-pointer transition-all"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={isSubmittingReject}
                                onClick={handleConfirmReject}
                                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs shadow-lg shadow-rose-600/20 active:scale-95 cursor-pointer transition-all flex items-center gap-1.5 disabled:opacity-50"
                            >
                                {isSubmittingReject ? (
                                    <span>Memproses...</span>
                                ) : (
                                    <>
                                        <X size={14} />
                                        <span>Konfirmasi Tolak</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL KONFIRMASI PERSETUJUAN SEWA (PROPTECH APPROVAL MODAL) */}
            {approvingBooking && (() => {
                const b = approvingBooking;
                const tenantName = b.user?.name || b.metadata?.tenantName || 'Calon Penghuni';
                const propertyTitle = b.property?.title || b.metadata?.kostName || 'Kost';
                const roomType = b.metadata?.roomType || b.metadata?.roomCategory || 'Standard';
                const periodLabel = b.metadata?.periodLabel || (b.metadata?.total_months ? String(b.metadata.total_months) + ' Bulan' : 'Per Bulan');
                const startDate = b.metadata?.startDate || b.metadata?.leaseStart || '-';
                const occupants = b.metadata?.occupantCount || b.metadata?.occupants || 1;
                const totalAmount = b.amount || b.metadata?.totalPrice || b.metadata?.total || 0;

                return (
                    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
                        <div 
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
                            onClick={() => !isSubmittingApprove && setApprovingBooking(null)}
                        />
                        <div className="relative bg-white w-full max-w-lg rounded-3xl p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-200 border border-slate-100 flex flex-col gap-5 max-h-[90vh] overflow-y-auto no-scrollbar">
                            {/* Modal Header */}
                            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200/60 shrink-0">
                                        <CheckCircle2 size={22} />
                                    </div>
                                    <div>
                                        <h4 className="font-black text-slate-900 text-base leading-tight">Konfirmasi Persetujuan Sewa</h4>
                                        <p className="text-xs text-slate-500 font-medium mt-0.5">Tinjau rincian pemesanan dan konfirmasi ketersediaan kamar</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isSubmittingApprove}
                                    onClick={() => setApprovingBooking(null)}
                                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer transition-colors shrink-0"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            {/* Mini Order Summary Card */}
                            <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 space-y-3.5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Hunian & Kamar</span>
                                        <p className="font-black text-slate-900 text-sm truncate">{propertyTitle}</p>
                                        <p className="text-xs font-semibold text-orange-600">Tipe {roomType}</p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Tagihan</span>
                                        <p className="font-black text-emerald-600 text-base sm:text-lg leading-tight">
                                            {FORMAT_CURRENCY(totalAmount)}
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-200/60 text-xs">
                                    <div>
                                        <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">Calon Penghuni</span>
                                        <p className="font-bold text-slate-800 truncate mt-0.5">{tenantName}</p>
                                    </div>
                                    <div>
                                        <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">Tanggal Masuk</span>
                                        <p className="font-bold text-slate-800 truncate mt-0.5">{startDate}</p>
                                    </div>
                                    <div>
                                        <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">Paket / Kapasitas</span>
                                        <p className="font-bold text-slate-800 truncate mt-0.5">{periodLabel} • {occupants} Org</p>
                                    </div>
                                </div>
                            </div>

                            {/* Informational Callout & SOP Commitments */}
                            <div className="space-y-2.5">
                                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 border border-amber-200/70 text-amber-900 text-xs">
                                    <Clock size={16} className="text-amber-600 shrink-0 mt-0.5" />
                                    <p className="leading-relaxed">
                                        Calon penghuni diberikan batas waktu pembayaran resmi selama <strong>1x24 jam</strong> sejak persetujuan ini diterbitkan.
                                    </p>
                                </div>
                                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-600 text-xs">
                                    <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                                    <p className="leading-relaxed">
                                        Kamar akan ditandai <strong>Dipesan</strong> di sistem. Jika calon penghuni tidak membayar tepat waktu, pesanan otomatis hangus dan kamar kembali tersedia.
                                    </p>
                                </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                                <button
                                    type="button"
                                    disabled={isSubmittingApprove}
                                    onClick={() => setApprovingBooking(null)}
                                    className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer transition-all disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    type="button"
                                    disabled={isSubmittingApprove}
                                    onClick={handleConfirmApprove}
                                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-lg shadow-emerald-600/20 active:scale-95 cursor-pointer transition-all flex items-center gap-1.5 disabled:opacity-50"
                                >
                                    {isSubmittingApprove ? (
                                        <>
                                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            <span>Memproses...</span>
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle2 size={15} />
                                            <span>Setujui & Kirim Tagihan</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* APPLICANT PROFILE MODAL - CLEAN PROPTECH DESIGN */}
            {(selectedBookingForProfile || selectedUserForProfile) && (() => {
                const targetUser = selectedUserForProfile || selectedBookingForProfile?.user || {};
                const name = targetUser.name || targetUser.full_name || selectedBookingForProfile?.metadata?.tenantName || 'Calon Penghuni';
                const photo = targetUser.photo_url;
                const occupation = targetUser.occupation && targetUser.occupation !== '-' ? targetUser.occupation : 'Penyewa';
                const institution = targetUser.institution && targetUser.institution !== '-' ? targetUser.institution : 'Tidak dicantumkan';
                const gender = targetUser.gender && targetUser.gender !== '-' ? targetUser.gender : 'Tidak dicantumkan';
                const statusRel = targetUser.relationship_status && targetUser.relationship_status !== '-' ? targetUser.relationship_status : 'Lajang / Single';
                const address = targetUser.address && targetUser.address !== '-' ? targetUser.address : (targetUser.city || 'Tidak dicantumkan');

                return (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
                            onClick={() => { setSelectedBookingForProfile(null); setSelectedUserForProfile(null); }}
                        />
                        <div className="relative bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 border border-slate-100 flex flex-col max-h-[90vh]">
                            {/* Modal Header */}
                            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                                        <User size={18} />
                                    </div>
                                    <div>
                                        <h4 className="font-black text-slate-900 text-base leading-tight">Detail Profil Calon</h4>
                                        <p className="text-[11px] text-slate-500 font-medium">Informasi penyewa di RuangSinggah</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { setSelectedBookingForProfile(null); setSelectedUserForProfile(null); }}
                                    className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            {/* Scrollable Content */}
                            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-left">
                                {/* Profile Hero Card */}
                                <div className="flex items-center gap-4 p-4 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50/30 to-white border border-orange-100/70">
                                    <div className="w-16 h-16 rounded-2xl bg-orange-500 text-white font-black text-2xl flex items-center justify-center shadow-md shadow-orange-500/20 shrink-0 relative overflow-hidden">
                                        <span className="absolute inset-0 flex items-center justify-center drop-shadow-xs pointer-events-none">
                                            {name.charAt(0).toUpperCase()}
                                        </span>
                                        {photo && (
                                            <img
                                                src={photo}
                                                className="absolute inset-0 w-full h-full object-cover z-10"
                                                alt=""
                                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                            />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="text-lg font-black text-slate-900 truncate">{name}</h3>
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                <ShieldCheck size={11} className="text-emerald-600" />
                                                Terverifikasi
                                            </span>
                                        </div>
                                        <p className="text-xs font-semibold text-slate-600 mt-0.5 truncate capitalize">
                                            {occupation} {institution !== 'Tidak dicantumkan' ? `• ${institution}` : ''}
                                        </p>
                                    </div>
                                </div>

                                {/* Informasi Pribadi Grid */}
                                <div className="space-y-2.5">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Informasi Latar Belakang</p>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                                            <div className="flex items-center gap-2 text-slate-400 mb-1">
                                                <Briefcase size={14} className="text-orange-500" />
                                                <span className="text-[10px] font-bold uppercase tracking-wider">Pekerjaan</span>
                                            </div>
                                            <p className="text-xs sm:text-sm font-bold text-slate-900 capitalize truncate">{occupation}</p>
                                        </div>

                                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                                            <div className="flex items-center gap-2 text-slate-400 mb-1">
                                                <GraduationCap size={14} className="text-blue-500" />
                                                <span className="text-[10px] font-bold uppercase tracking-wider">Instansi</span>
                                            </div>
                                            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{institution}</p>
                                        </div>

                                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                                            <div className="flex items-center gap-2 text-slate-400 mb-1">
                                                <User size={14} className="text-purple-500" />
                                                <span className="text-[10px] font-bold uppercase tracking-wider">Jenis Kelamin</span>
                                            </div>
                                            <p className="text-xs sm:text-sm font-bold text-slate-900">{gender}</p>
                                        </div>

                                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                                            <div className="flex items-center gap-2 text-slate-400 mb-1">
                                                <Heart size={14} className="text-rose-500" />
                                                <span className="text-[10px] font-bold uppercase tracking-wider">Status</span>
                                            </div>
                                            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{statusRel}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Domisili Asal */}
                                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                                    <div className="flex items-center gap-2 text-slate-400 mb-1">
                                        <MapPin size={14} className="text-emerald-500" />
                                        <span className="text-[10px] font-bold uppercase tracking-wider">Alamat Asal</span>
                                    </div>
                                    <p className="text-xs sm:text-sm font-bold text-slate-900 leading-relaxed capitalize">{address}</p>
                                </div>
                            </div>

                            {/* Modal Footer Actions */}
                            <div className="p-4 sm:p-5 border-t border-slate-100 bg-white flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => { setSelectedBookingForProfile(null); setSelectedUserForProfile(null); }}
                                    className="flex-1 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                                >
                                    Tutup
                                </button>
                                {selectedBookingForProfile && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const targetUserId = selectedBookingForProfile.user_id || selectedBookingForProfile.user?.id;
                                            const targetKostId = selectedBookingForProfile.product_id;
                                            setSelectedBookingForProfile(null);
                                            setSelectedUserForProfile(null);
                                            if (targetUserId) {
                                                handleStartChat(targetUserId, targetKostId);
                                            } else {
                                                handleMenuChange('chat');
                                            }
                                        }}
                                        className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs shadow-md shadow-orange-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <MessageSquare size={14} />
                                        <span>Tanya Calon</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}
            {/* ── MODAL 1: KOSTMANAGER LIVE ROOM TRACKER (OKUPANSI REAL-TIME) ── */}
            {showKmRoomTracker && selectedKmForRooms && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowKmRoomTracker(false)} />
                    <div className="relative bg-white w-full max-w-2xl rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-2xl bg-orange-500 text-white flex items-center justify-center shadow-lg shadow-orange-500/20">
                                    <Bed size={22} />
                                </div>
                                <div>
                                    <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight leading-tight">
                                        Live Status Okupansi Kamar
                                    </h3>
                                    <p className="text-xs font-bold text-orange-600 uppercase tracking-wider mt-0.5">
                                        {selectedKmForRooms.title} • KostManager Auto-Pilot
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowKmRoomTracker(false)}
                                className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Summary Stats */}
                        <div className="p-6 pb-2 grid grid-cols-3 gap-3">
                            {(() => {
                                const total = selectedKmForRooms.roomTypes?.length || 0;
                                const avail = selectedKmForRooms.roomTypes?.filter((r: any) => r.isAvailable !== false && r.status?.toLowerCase() !== 'terisi' && r.status?.toLowerCase() !== 'penuh')?.length || 0;
                                const occupied = total - avail;
                                const rate = total > 0 ? Math.round((occupied / total) * 100) : 0;

                                return (
                                    <>
                                        <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-100 text-center">
                                            <p className="text-[9px] font-black text-emerald-600 uppercase tracking-widest">Kamar Kosong</p>
                                            <p className="text-2xl font-black text-emerald-700 mt-0.5">{avail}</p>
                                            <p className="text-[9px] text-emerald-600 font-bold">Siap Dipesan</p>
                                        </div>
                                        <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-100 text-center">
                                            <p className="text-[9px] font-black text-rose-600 uppercase tracking-widest">Kamar Terisi</p>
                                            <p className="text-2xl font-black text-rose-700 mt-0.5">{occupied}</p>
                                            <p className="text-[9px] text-rose-600 font-bold">Aktif Dihuni</p>
                                        </div>
                                        <div className="p-3.5 bg-orange-50 rounded-2xl border border-orange-100 text-center">
                                            <p className="text-[9px] font-black text-orange-600 uppercase tracking-widest">Tingkat Okupansi</p>
                                            <p className="text-2xl font-black text-orange-700 mt-0.5">{rate}%</p>
                                            <p className="text-[9px] text-orange-600 font-bold">Total {total} Unit</p>
                                        </div>
                                    </>
                                );
                            })()}
                        </div>

                        {/* Room Grid List */}
                        <div className="p-6 overflow-y-auto space-y-3 flex-1">
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Daftar Seluruh Unit Kamar</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {selectedKmForRooms.roomTypes?.map((room: any, idx: number) => {
                                    const isAvail = room.isAvailable !== false && room.status?.toLowerCase() !== 'terisi' && room.status?.toLowerCase() !== 'penuh';
                                    const rName = room.name || room.roomNumber || `Kamar ${idx + 1}`;
                                    const rFloor = room.floor || 'Lantai 1';
                                    const rSize = room.size || '2x2 meter';

                                    return (
                                        <div
                                            key={idx}
                                            className={`p-4 rounded-2xl border transition-all ${isAvail
                                                ? 'bg-emerald-50/40 border-emerald-200 text-slate-900'
                                                : 'bg-rose-50/40 border-rose-200 text-slate-800'
                                                }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <span className="font-black text-sm uppercase tracking-tight flex items-center gap-1.5">
                                                    <Bed size={15} className={isAvail ? 'text-emerald-600' : 'text-rose-500'} />
                                                    {rName.startsWith('Kamar') ? rName : `Kamar ${rName}`}
                                                </span>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${isAvail
                                                        ? 'bg-emerald-500 text-white'
                                                        : 'bg-rose-500 text-white'
                                                        }`}
                                                >
                                                    {isAvail ? (
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                                            Kosong
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                                            Terisi
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between text-xs text-gray-500 font-semibold mb-2">
                                                <span>{rFloor} • {rSize}</span>
                                                <span className="font-black text-gray-900">{FORMAT_CURRENCY(room.price || selectedKmForRooms.price)}</span>
                                            </div>
                                            {room.roomFacilities && room.roomFacilities.length > 0 && (
                                                <div className="flex flex-wrap gap-1">
                                                    {room.roomFacilities.slice(0, 2).map((fac: string, fIdx: number) => (
                                                        <span key={fIdx} className="text-[8px] font-bold bg-white/80 text-gray-600 px-2 py-0.5 rounded border border-gray-200 truncate max-w-[120px]">
                                                            {fac}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
                            <p className="text-[10px] text-gray-500 font-bold flex items-center gap-1">
                                <ShieldCheck size={14} className="text-emerald-600" />
                                Data disinkronkan otomatis oleh RuangSinggah Auto-Pilot
                            </p>
                            <button
                                onClick={() => setShowKmRoomTracker(false)}
                                className="px-5 py-2 bg-gray-900 hover:bg-black text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all"
                            >
                                Tutup
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── MODAL 2: AJUKAN REQUEST / KOORDINASI KOSTMANAGER ── */}
            {showKmRequestModal && selectedKmForRequest && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowKmRequestModal(false)} />
                    <div className="relative bg-white w-full max-w-xl rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-6 border-b border-gray-100 bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight leading-tight">
                                    Ajukan Permintaan / Koordinasi
                                </h3>
                                <p className="text-xs font-bold text-orange-600 uppercase tracking-wider mt-0.5">
                                    {selectedKmForRequest.title} • KostManager Portal
                                </p>
                            </div>
                            <button
                                onClick={() => setShowKmRequestModal(false)}
                                className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Request Type Selector */}
                        <div className="p-6 pb-2">
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2.5">Pilih Jenis Request</p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {[
                                    { key: 'hold', label: 'Hold Kamar', icon: <Lock size={14} /> },
                                    { key: 'price', label: 'Ubah Harga', icon: <CreditCard size={14} /> },
                                    { key: 'maintenance', label: 'Maintenance', icon: <Zap size={14} /> },
                                    { key: 'contact', label: 'WhatsApp Tim', icon: <Phone size={14} /> },
                                ].map(tab => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setRequestTab(tab.key as any)}
                                        className={`p-3 rounded-2xl border text-center transition-all flex flex-col items-center gap-1.5 cursor-pointer ${requestTab === tab.key
                                            ? 'bg-orange-500 border-orange-600 text-white shadow-md shadow-orange-500/20'
                                            : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-700'
                                            }`}
                                    >
                                        {tab.icon}
                                        <span className="text-[10px] font-black uppercase tracking-wider">{tab.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Form Content */}
                        <div className="p-6 overflow-y-auto space-y-4 flex-1">
                            {requestTab === 'hold' && (
                                <div className="space-y-4">
                                    <div className="p-4 bg-orange-50 border border-orange-200 rounded-2xl">
                                        <p className="text-xs font-bold text-orange-950 flex items-center gap-1.5 mb-1">
                                            <Lock size={14} className="text-orange-600" />
                                            Kunci Kamar untuk Tamu / Keluarga Pribadi
                                        </p>
                                        <p className="text-[11px] text-orange-800 leading-relaxed">
                                            Kamar yang di-hold akan otomatis disembunyikan dari pencarian online agar tidak disewa penyewa publik.
                                        </p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">Pilih Nomor Kamar</label>
                                        <select
                                            value={requestRoomNumber}
                                            onChange={(e) => setRequestRoomNumber(e.target.value)}
                                            className="w-full h-12 px-4 rounded-xl border border-gray-200 font-bold text-sm bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                        >
                                            <option value="">-- Pilih Kamar Kosong --</option>
                                            {selectedKmForRequest.roomTypes
                                                ?.filter((r: any) => r.isAvailable !== false && r.status?.toLowerCase() !== 'terisi')
                                                .map((r: any, idx: number) => (
                                                    <option key={idx} value={r.name || r.roomNumber || `Kamar ${idx + 1}`}>
                                                        {r.name || r.roomNumber || `Kamar ${idx + 1}`} ({r.floor || 'Lt. 1'})
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">Durasi / Catatan Hold</label>
                                        <textarea
                                            value={requestNotes}
                                            onChange={(e) => setRequestNotes(e.target.value)}
                                            placeholder="Contoh: Dipakai saudara menginap dari tanggal 1 s/d 10 September 2026..."
                                            className="w-full p-4 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none min-h-[90px]"
                                        />
                                    </div>
                                </div>
                            )}

                            {requestTab === 'price' && (
                                <div className="space-y-4">
                                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl">
                                        <p className="text-xs font-bold text-blue-950 flex items-center gap-1.5 mb-1">
                                            <CreditCard size={14} className="text-blue-600" />
                                            Pengajuan Penyesuaian Tarif Sewa
                                        </p>
                                        <p className="text-[11px] text-blue-800 leading-relaxed">
                                            Tim operasional KostManager akan meninjau dan memperbarui harga sewa di platform publik.
                                        </p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">Usulan Harga Baru (Rp / Bulan)</label>
                                        <input
                                            type="number"
                                            value={requestTargetPrice}
                                            onChange={(e) => setRequestTargetPrice(e.target.value)}
                                            placeholder="Contoh: 450000"
                                            className="w-full h-12 px-4 rounded-xl border border-gray-200 font-bold text-sm bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">Alasan / Detail Kamar</label>
                                        <textarea
                                            value={requestNotes}
                                            onChange={(e) => setRequestNotes(e.target.value)}
                                            placeholder="Contoh: Penyesuaian tarif untuk Tipe Standard karena penambahan fasilitas WiFi baru..."
                                            className="w-full p-4 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none min-h-[90px]"
                                        />
                                    </div>
                                </div>
                            )}

                            {requestTab === 'maintenance' && (
                                <div className="space-y-4">
                                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                                        <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5 mb-1">
                                            <Zap size={14} className="text-amber-600" />
                                            Request Bantuan Perbaikan & Maintenance
                                        </p>
                                        <p className="text-[11px] text-amber-800 leading-relaxed">
                                            Laporkan kendala fasilitas kost atau kebutuhan teknis lapangan untuk dikoordinasikan oleh tim operasional.
                                        </p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">Detail Kendala / Perbaikan</label>
                                        <textarea
                                            value={requestNotes}
                                            onChange={(e) => setRequestNotes(e.target.value)}
                                            placeholder="Jelaskan kendala fasilitas, misal: Keran air di kamar mandi kamar 2 bocor, tolong dijadwalkan teknisi..."
                                            className="w-full p-4 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-orange-500 focus:outline-none min-h-[110px]"
                                        />
                                    </div>
                                </div>
                            )}

                            {requestTab === 'contact' && (
                                <div className="space-y-4 text-center py-4">
                                    <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
                                        <Phone size={28} />
                                    </div>
                                    <div>
                                        <h4 className="font-black text-gray-900 text-base">Account Manager KostManager</h4>
                                        <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                                            Hubungi PIC operasional RuangSinggah secara langsung melalui WhatsApp untuk koordinasi instan.
                                        </p>
                                    </div>
                                    <a
                                        href="https://wa.me/6281527080656?text=Halo%20Tim%20KostManager%20RuangSinggah,%20saya%20pemilik%20kost%20ingin%20koordinasi%20mengenai%20properti%20saya."
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-600/20 transition-all active:scale-95"
                                    >
                                        <Phone size={15} /> Hubungi via WhatsApp (+6281527080656)
                                    </a>
                                </div>
                            )}
                        </div>

                        {/* Footer CTA */}
                        {requestTab !== 'contact' && (
                            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
                                <button
                                    type="button"
                                    onClick={() => setShowKmRequestModal(false)}
                                    className="px-5 py-2.5 bg-white border border-gray-200 text-gray-700 text-xs font-bold rounded-xl hover:bg-gray-100 transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSubmitKmRequest}
                                    disabled={isSubmittingRequest}
                                    className="px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all shadow-md shadow-orange-500/20 active:scale-95 disabled:opacity-50 flex items-center gap-2"
                                >
                                    <Send size={13} /> {isSubmittingRequest ? 'Mengirim...' : 'Kirim Permintaan'}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ── MODAL LAPORAN KEUANGAN BULANAN PER PROPERTI (KOST SAYA) ── */}
            {selectedKostForFinance && (() => {
                const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
                
                // 1. Filter transaksi sewa masuk untuk properti ini pada bulan & tahun terpilih
                const propBookings = bookings.filter((b: any) => {
                    const isSameProp = b.product_id === selectedKostForFinance.id || b.property_id === selectedKostForFinance.id || b.title?.toLowerCase().includes(selectedKostForFinance.title?.toLowerCase());
                    if (!isSameProp) return false;
                    const d = new Date(b.created_at || b.date);
                    return d.getMonth() === financeMonth && d.getFullYear() === financeYear;
                });

                // Filter penghuni aktif untuk properti ini
                const activePropResidents = residentStatus.filter((r: any) => 
                    r.property_id === selectedKostForFinance.id || r.propertyTitle?.toLowerCase() === selectedKostForFinance.title?.toLowerCase()
                );

                // Hitung total kamar & okupansi
                const totalRooms = selectedKostForFinance.roomTypes?.length || 0;
                const filledRooms = activePropResidents.length;
                const occRate = totalRooms > 0 ? Math.round((filledRooms / totalRooms) * 100) : 0;

                // Hitung rincian pemasukan
                let totalSewaBaru = 0;
                let totalPerpanjangan = 0;
                let totalEkstraPenghuni = 0;
                let totalFasilitas = 0;
                let totalDenda = 0;

                propBookings.forEach((b: any) => {
                    const bMeta = typeof b.metadata === 'string' ? JSON.parse(b.metadata) : (b.metadata || {});
                    const amt = Number(b.amount || 0);
                    const pType = (b.product_type || '').toLowerCase();

                    if (pType === 'kost_booking' || pType === 'rent' || pType === 'kost') {
                        totalSewaBaru += amt;
                    } else if (pType === 'perpanjangan_sewa' || pType === 'extension') {
                        totalPerpanjangan += amt;
                    } else if (pType === 'extra_occupant' || pType === 'extra_guest') {
                        totalEkstraPenghuni += amt;
                    } else if (pType === 'facility' || pType === 'additional_fee') {
                        totalFasilitas += amt;
                    } else if (pType === 'late_fee' || pType === 'penalty') {
                        totalDenda += amt;
                    } else {
                        // Breakdown dari metadata jika transaksi gabungan
                        if (bMeta.extra_occupants_fee) totalEkstraPenghuni += Number(bMeta.extra_occupants_fee);
                        if (bMeta.facility_fees || bMeta.additional_fee_price) totalFasilitas += Number(bMeta.facility_fees || bMeta.additional_fee_price || 0);
                        if (bMeta.penalty_fee || bMeta.late_fee) totalDenda += Number(bMeta.penalty_fee || bMeta.late_fee || 0);
                        totalSewaBaru += amt;
                    }
                });

                const totalGrossRevenue = propBookings.reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);
                
                // Kalkulasi potongan biaya operasional platform KostManager dinamis (Default 5%)
                const isKmProp = Boolean(
                    selectedKostForFinance.isManaged || 
                    (selectedKostForFinance as any).is_managed || 
                    (selectedKostForFinance as any).managed_by === 'kostmanager' ||
                    (selectedKostForFinance as any).kost_manager_status === 'ACTIVE' ||
                    (selectedKostForFinance as any).kostManager?.status === 'ACTIVE'
                );
                const effectiveFeeRate = isKmProp && kmFeeSettings.is_active ? kmFeeSettings.fee_percentage : 0;
                const totalOperationalCut = Math.round(totalGrossRevenue * (effectiveFeeRate / 100));
                const totalNetReceived = totalGrossRevenue - totalOperationalCut;

                const handleShareWhatsApp = () => {
                    const message = `*LAPORAN KEUANGAN BULANAN - RUANGSINGGAH*\n` +
                        `----------------------------------------\n` +
                        `*Properti:* ${selectedKostForFinance.title}${isKmProp ? ' (⚡ KostManager)' : ''}\n` +
                        `*Periode:* ${MONTH_NAMES[financeMonth]} ${financeYear}\n` +
                        `*Tingkat Okupansi:* ${filledRooms}/${totalRooms} Kamar (${occRate}%)\n\n` +
                        `*RINCIAN PEMASUKAN:*\n` +
                        `• Sewa Penghuni Baru: ${FORMAT_CURRENCY(totalSewaBaru)}\n` +
                        `• Perpanjangan Sewa: ${FORMAT_CURRENCY(totalPerpanjangan)}\n` +
                        `• Biaya Ekstra Penghuni: ${FORMAT_CURRENCY(totalEkstraPenghuni)}\n` +
                        `• Biaya Fasilitas Tambahan: ${FORMAT_CURRENCY(totalFasilitas)}\n` +
                        `• Denda / Kompensasi: ${FORMAT_CURRENCY(totalDenda)}\n` +
                        `----------------------------------------\n` +
                        `*TOTAL PEMASUKAN KOTOR:* ${FORMAT_CURRENCY(totalGrossRevenue)}\n` +
                        (isKmProp && effectiveFeeRate > 0 
                            ? `*Biaya Layanan KostManager (${effectiveFeeRate}%):* - ${FORMAT_CURRENCY(totalOperationalCut)}\n`
                            : `*Biaya Operasional/Potongan:* Rp 0 (100% Utuh Diterima)\n`) +
                        `*TOTAL PENDAPATAN BERSIH MITRA:* ${FORMAT_CURRENCY(totalNetReceived)}\n\n` +
                        `_Manajemen ${isKmProp ? 'KostManager' : 'Mitra'} - PT Ruang Singgah Nusantara_`;
                    
                    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
                    window.open(waUrl, '_blank');
                };

                return (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div 
                            className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-300"
                            onClick={() => setSelectedKostForFinance(null)}
                        />
                        <div className="bg-white w-full max-w-2xl rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[92vh] border border-gray-100">
                            {/* Modal Header */}
                            <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white relative shrink-0">
                                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/20 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
                                <div className="flex items-center justify-between relative z-10">
                                    <div className="flex items-center gap-3.5">
                                        <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20 backdrop-blur-md text-emerald-400">
                                            <Receipt size={22} />
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-lg font-black uppercase tracking-tight text-white">Laporan Keuangan Kost</h3>
                                                {selectedKostForFinance.isManaged && (
                                                    <span className="px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-300 border border-emerald-400/30 text-[9px] font-black uppercase">
                                                        KostManager
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] font-bold text-white/60 tracking-wider truncate max-w-sm">{selectedKostForFinance.title}</p>
                                        </div>
                                    </div>
                                    <button 
                                        onClick={() => setSelectedKostForFinance(null)} 
                                        className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 transition-colors"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-left">
                                {/* Month & Year Filter Bar */}
                                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <Calendar size={16} className="text-gray-500" />
                                        <span className="text-xs font-black uppercase text-gray-700 tracking-wider">Periode Laporan:</span>
                                    </div>
                                    <div className="flex items-center gap-2 w-full sm:w-auto">
                                        <select
                                            value={financeMonth}
                                            onChange={e => setFinanceMonth(Number(e.target.value))}
                                            className="flex-1 sm:flex-none h-10 bg-white border border-gray-200 rounded-xl px-3 text-xs font-black text-gray-900 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none cursor-pointer"
                                        >
                                            {MONTH_NAMES.map((m, idx) => (
                                                <option key={m} value={idx}>{m}</option>
                                            ))}
                                        </select>
                                        <select
                                            value={financeYear}
                                            onChange={e => setFinanceYear(Number(e.target.value))}
                                            className="h-10 bg-white border border-gray-200 rounded-xl px-3 text-xs font-black text-gray-900 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none cursor-pointer"
                                        >
                                            {[2024, 2025, 2026, 2027].map(y => (
                                                <option key={y} value={y}>{y}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* Key Financial Stats Summary Cards */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
                                        <p className="text-[10px] font-black text-emerald-800 uppercase tracking-widest">Total Pemasukan Bersih</p>
                                        <p className="text-xl font-black text-emerald-700 mt-1">{FORMAT_CURRENCY(totalNetReceived)}</p>
                                        <p className="text-[9px] font-bold text-emerald-600 mt-0.5">
                                            {isKmProp && effectiveFeeRate > 0 ? `${100 - effectiveFeeRate}% Bersih Diterima Mitra` : '100% Bersih Diterima Mitra'}
                                        </p>
                                    </div>
                                    <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4">
                                        <p className="text-[10px] font-black text-blue-800 uppercase tracking-widest">Tingkat Okupansi</p>
                                        <p className="text-xl font-black text-blue-700 mt-1">{filledRooms} / {totalRooms} <span className="text-xs font-bold">Kamar</span></p>
                                        <p className="text-[9px] font-bold text-blue-600 mt-0.5">{occRate}% Kamar Terisi</p>
                                    </div>
                                    <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4">
                                        <p className="text-[10px] font-black text-purple-800 uppercase tracking-widest">Total Transaksi</p>
                                        <p className="text-xl font-black text-purple-700 mt-1">{propBookings.length} <span className="text-xs font-bold">Transaksi</span></p>
                                        <p className="text-[9px] font-bold text-purple-600 mt-0.5">Lunas pada periode ini</p>
                                    </div>
                                </div>

                                {/* Breakdown Categories */}
                                <div className="space-y-3">
                                    <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                                        <TrendingUp size={14} className="text-emerald-600" />
                                        Rincian Pos Penerimaan Sewa
                                    </h4>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <p className="text-[9px] font-bold text-gray-400 uppercase">Sewa Baru</p>
                                            <p className="font-black text-gray-900 mt-0.5">{FORMAT_CURRENCY(totalSewaBaru)}</p>
                                        </div>
                                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <p className="text-[9px] font-bold text-gray-400 uppercase">Perpanjangan</p>
                                            <p className="font-black text-gray-900 mt-0.5">{FORMAT_CURRENCY(totalPerpanjangan)}</p>
                                        </div>
                                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <p className="text-[9px] font-bold text-gray-400 uppercase">Ekstra Penghuni</p>
                                            <p className="font-black text-gray-900 mt-0.5">{FORMAT_CURRENCY(totalEkstraPenghuni)}</p>
                                        </div>
                                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <p className="text-[9px] font-bold text-gray-400 uppercase">Fasilitas Tambahan</p>
                                            <p className="font-black text-gray-900 mt-0.5">{FORMAT_CURRENCY(totalFasilitas)}</p>
                                        </div>
                                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <p className="text-[9px] font-bold text-gray-400 uppercase">Denda / Pinalti</p>
                                            <p className="font-black text-gray-900 mt-0.5">{FORMAT_CURRENCY(totalDenda)}</p>
                                        </div>
                                        <div className={`p-3 rounded-xl border ${isKmProp && effectiveFeeRate > 0 ? 'bg-orange-50/70 border-orange-200' : 'bg-emerald-50/60 border-emerald-100'}`}>
                                            <p className={`text-[9px] font-bold uppercase ${isKmProp && effectiveFeeRate > 0 ? 'text-orange-700' : 'text-emerald-700'}`}>
                                                Biaya Layanan {isKmProp ? `KostManager (${effectiveFeeRate}%)` : 'Platform'}
                                            </p>
                                            <p className={`font-black mt-0.5 ${isKmProp && effectiveFeeRate > 0 ? 'text-orange-800' : 'text-emerald-700'}`}>
                                                {isKmProp && effectiveFeeRate > 0 ? `- ${FORMAT_CURRENCY(totalOperationalCut)}` : 'Rp 0 (Bebas Biaya)'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Itemized Transactions Table */}
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider">
                                            Daftar Transaksi Masuk ({MONTH_NAMES[financeMonth]} {financeYear})
                                        </h4>
                                        <span className="text-[10px] font-bold text-gray-400">{propBookings.length} data tercatat</span>
                                    </div>
                                    
                                    {propBookings.length === 0 ? (
                                        <div className="p-8 text-center bg-gray-50/70 rounded-2xl border border-dashed border-gray-200">
                                            <FileText size={28} className="mx-auto text-gray-300 mb-2" />
                                            <p className="text-xs font-black text-gray-700">Belum Ada Transaksi Masuk</p>
                                            <p className="text-[10px] font-medium text-gray-400 mt-1">
                                                Tidak ada pembayaran sewa atau tagihan yang tercatat pada periode {MONTH_NAMES[financeMonth]} {financeYear}.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto rounded-2xl border border-gray-200">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-gray-50 border-b border-gray-200 text-[10px] font-black uppercase tracking-wider text-gray-500">
                                                    <tr>
                                                        <th className="p-3">Penghuni / Kamar</th>
                                                        <th className="p-3">Jenis Transaksi</th>
                                                        <th className="p-3">Tanggal Lunas</th>
                                                        <th className="p-3 text-right">Nominal</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {propBookings.map((tx: any) => {
                                                        const txMeta = typeof tx.metadata === 'string' ? JSON.parse(tx.metadata) : (tx.metadata || {});
                                                        const txTypeLabel = tx.product_type === 'perpanjangan_sewa' ? 'Perpanjangan Sewa'
                                                            : tx.product_type === 'kost_booking' ? 'Sewa Penghuni Baru'
                                                            : tx.product_type === 'extra_occupant' ? 'Ekstra Penghuni'
                                                            : tx.product_type === 'facility' ? 'Fasilitas Tambahan'
                                                            : 'Sewa Kamar';
                                                        
                                                        const roomLabel = txMeta.room_number || txMeta.roomNumber || txMeta.room_type || 'Kamar';
                                                        const tenantName = tx.user?.name || txMeta.tenant_name || txMeta.user_name || 'Penghuni';
                                                        const txDate = new Date(tx.created_at || tx.date);

                                                        return (
                                                            <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                                                                <td className="p-3">
                                                                    <p className="font-black text-gray-900">{tenantName}</p>
                                                                    <p className="text-[10px] font-bold text-orange-600 uppercase tracking-tight">{roomLabel}</p>
                                                                </td>
                                                                <td className="p-3">
                                                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-100 text-emerald-800">
                                                                        {txTypeLabel}
                                                                    </span>
                                                                </td>
                                                                <td className="p-3 text-gray-500 font-medium">
                                                                    {txDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                                </td>
                                                                <td className="p-3 text-right font-black text-gray-900">
                                                                    {FORMAT_CURRENCY(tx.amount)}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                {/* Security & Service Scope Notice */}
                                <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-1.5 text-xs text-gray-600">
                                    <div className="flex items-center gap-2 font-black text-gray-900 text-xs">
                                        <ShieldCheck size={16} className="text-emerald-600" />
                                        <span>Ketentuan Layanan Finansial {isKmProp ? 'KostManager' : 'Kemitraan'}</span>
                                    </div>
                                    <p className="text-[11px] leading-relaxed">
                                        {isKmProp ? (
                                            <>
                                                Properti ini dikelola penuh oleh tim KostManager dengan biaya layanan platform sebesar <strong>{effectiveFeeRate}%</strong> per transaksi lunas (mencakup pemasaran, penagihan otomatis, dan sistem kelola penghuni). Seluruh saldo bersih <strong>({100 - effectiveFeeRate}%)</strong> siap ditarik secara mandiri melalui menu <strong>Dompet</strong>.
                                            </>
                                        ) : (
                                            <>
                                                Seluruh penerimaan uang sewa diteruskan 100% ke rekening pemilik kost tanpa pemotongan biaya operasional platform. Dana siap ditarik secara mandiri melalui menu <strong>Dompet</strong>.
                                            </>
                                        )}
                                    </p>
                                </div>
                            </div>

                            {/* Modal Footer Actions */}
                            <div className="p-6 bg-gray-50 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => window.print()}
                                    className="w-full sm:w-auto px-5 py-3 bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs active:scale-95 transition-all cursor-pointer"
                                >
                                    <Printer size={15} /> Cetak / Unduh PDF
                                </button>
                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                    <button
                                        type="button"
                                        onClick={handleShareWhatsApp}
                                        className="flex-1 sm:flex-none px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
                                    >
                                        <Share2 size={15} /> Kirim ke WhatsApp
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedKostForFinance(null)}
                                        className="px-6 py-3 bg-gray-900 hover:bg-black text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all cursor-pointer"
                                    >
                                        Tutup
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ── POP-UP IKLAN GRAFIS PROMO MITRA (KOSTMANAGER) ── */}
            {showPromoPopup && !loading && !isKostManager && isVerified && (
                <div 
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            handleClosePromoPopup();
                        }
                    }}
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
                >
                    <div className="relative w-full max-w-lg mx-auto animate-in zoom-in-95 duration-200">
                        {/* Tombol Close Melayang di Sudut Kanan Atas */}
                        <button
                            type="button"
                            onClick={handleClosePromoPopup}
                            className="absolute -top-3 -right-3 z-30 w-10 h-10 rounded-full bg-gray-900 hover:bg-black text-white border-2 border-white/80 shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all cursor-pointer"
                            title="Tutup Iklan (Esc)"
                        >
                            <X size={20} strokeWidth={2.5} />
                        </button>

                        {/* Konten Iklan */}
                        {promoPopupSetting?.image_url ? (
                            /* Model 1: Desain Grafis Banner Yang Diunggah Super Admin */
                            <div className="relative rounded-3xl overflow-hidden shadow-2xl bg-gray-900 border border-white/20 group">
                                <div
                                    onClick={() => handlePromoNavigate(promoPopupSetting.link_url)}
                                    className="cursor-pointer overflow-hidden block"
                                >
                                    <img
                                        src={promoPopupSetting.image_url}
                                        alt={promoPopupSetting.alt_text || promoPopupSetting.title || 'Promo KostManager'}
                                        className="w-full h-auto max-h-[75vh] object-contain group-hover:scale-[1.02] transition-transform duration-300"
                                    />
                                </div>
                                <div className="bg-gray-950/90 backdrop-blur-sm p-4 flex items-center justify-between border-t border-gray-800">
                                    <p className="text-xs font-bold text-gray-200 truncate pr-2">
                                        {promoPopupSetting.title || 'Program Unggulan KostManager'}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => handlePromoNavigate(promoPopupSetting.link_url)}
                                        className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-black text-xs uppercase tracking-wider shrink-0 shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                                    >
                                        Pelajari & Ajukan <ArrowRight size={14} />
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* Model 2: Fallback Desain Default Visual KostManager Interaktif */
                            <div className="bg-gradient-to-br from-orange-600 via-amber-600 to-rose-600 rounded-3xl p-6 sm:p-8 text-white shadow-2xl border border-orange-400/30 overflow-hidden relative">
                                <div className="absolute top-0 right-0 w-56 h-56 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
                                <div className="absolute bottom-0 left-0 w-40 h-40 bg-amber-400/15 rounded-full blur-2xl pointer-events-none" />

                                <div className="relative z-10 space-y-4">
                                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 rounded-full shadow-sm backdrop-blur-md border border-white/20">
                                        <Sparkles size={13} className="text-amber-300 animate-pulse" />
                                        <span className="text-[10px] font-black text-amber-200 uppercase tracking-widest">
                                            🏢 Program Unggulan • KostManager
                                        </span>
                                    </div>

                                    <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
                                        Capek Kelola Kost Sendiri? Serahkan Operasional ke KostManager!
                                    </h3>

                                    <p className="text-xs sm:text-sm text-orange-100/90 leading-relaxed font-medium">
                                        Terima beres tanpa repot! Tim profesional RuangSinggah siap mengelola penagihan sewa otomatis via WhatsApp, pemasaran prioritas, penanganan hunian, hingga rekap finansial bulanan transparan.
                                    </p>

                                    <div className="space-y-2.5 py-1.5 text-xs text-white font-semibold">
                                        <div className="flex items-center gap-2.5 bg-black/15 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                                            <ShieldCheck size={16} className="text-amber-300 shrink-0" />
                                            <span>Operasional & Kamar Terima Beres</span>
                                        </div>
                                        <div className="flex items-center gap-2.5 bg-black/15 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                                            <Zap size={16} className="text-amber-300 shrink-0" />
                                            <span>Penagihan Sewa Otomatis via WhatsApp</span>
                                        </div>
                                        <div className="flex items-center gap-2.5 bg-black/15 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                                            <TrendingUp size={16} className="text-amber-300 shrink-0" />
                                            <span>Pemasaran Prioritas di Marketplace RuangSinggah</span>
                                        </div>
                                        <div className="flex items-center gap-2.5 bg-black/15 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                                            <FileText size={16} className="text-amber-300 shrink-0" />
                                            <span>Rekap Okupansi & Laporan Keuangan Bulanan</span>
                                        </div>
                                    </div>

                                    <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                                        <button
                                            type="button"
                                            onClick={() => handlePromoNavigate(promoPopupSetting?.link_url)}
                                            className="w-full sm:flex-1 py-3.5 bg-white hover:bg-orange-50 text-orange-700 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-xl active:scale-95 flex items-center justify-center gap-2 cursor-pointer group"
                                        >
                                            <span>Pelajari & Ajukan Sekarang</span>
                                            <ArrowRight size={15} className="group-hover:translate-x-1 transition-transform text-orange-600" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleClosePromoPopup}
                                            className="w-full sm:w-auto px-5 py-3.5 bg-black/20 hover:bg-black/35 text-white/90 hover:text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
                                        >
                                            Nanti Saja
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ── MODAL CEPAT ATUR KAMAR PER TIPE ── */}
            {quickRoomModalKost && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
                    <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-gray-100 animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-orange-50/60 to-white">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center shadow-md shadow-orange-500/20">
                                    <Bed size={18} />
                                </div>
                                <div>
                                    <h4 className="font-black text-gray-900 text-sm leading-tight uppercase tracking-tight truncate max-w-[240px]">
                                        {quickRoomModalKost.title}
                                    </h4>
                                    <p className="text-[10px] font-bold text-orange-600 uppercase tracking-widest mt-0.5">
                                        Kendali Cepat Kamar per Tipe
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setQuickRoomModalKost(null)}
                                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Content: List Room Types */}
                        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
                            <p className="text-xs text-gray-500 font-medium">
                                Atur jumlah kamar kosong untuk masing-masing tipe kamar. Perubahan langsung tersimpan ke database.
                            </p>

                            <div className="space-y-3">
                                {(quickRoomModalKost.roomTypes || []).map((rt: any, idx: number) => {
                                    const occForType = getActiveResidentsCount(quickRoomModalKost.id, rt.name);
                                    const typeCapacity = Number(rt.totalRooms ?? rt.roomCount ?? rt.totalCount ?? rt.quantity ?? (((rt.availableRoomCount ?? 0) + occForType) || 1));
                                    
                                    let availCount = Math.max(0, typeCapacity - occForType);
                                    if (rt.availableRoomCount !== undefined && rt.availableRoomCount !== null) {
                                        const stored = Number(rt.availableRoomCount);
                                        if (!isNaN(stored)) availCount = Math.min(availCount, stored);
                                    }
                                    const isAvail = availCount > 0;

                                    return (
                                        <div key={idx} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h5 className="font-black text-gray-900 text-xs uppercase tracking-tight truncate">
                                                        {rt.name || `Tipe Kamar ${idx + 1}`}
                                                    </h5>
                                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${isAvail ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                                                        {isAvail ? `${availCount} Tersedia` : 'Penuh'}
                                                    </span>
                                                    {occForType > 0 && (
                                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-100 text-blue-700">
                                                            {occForType} Dihuni
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                    <span className="text-[11px] font-black text-emerald-600">
                                                        {FORMAT_CURRENCY(rt.price || quickRoomModalKost.price || 0)}/bln
                                                    </span>
                                                    <span className="text-[10px] text-gray-400 font-bold">•</span>
                                                    <span className="text-[10px] text-gray-500 font-semibold">
                                                        Total {typeCapacity} Unit ({occForType} Terisi, {availCount} Kosong)
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Stepper */}
                                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                                <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider sm:hidden">Kamar Kosong:</span>
                                                <div className="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200/60 shadow-2xs">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleQuickUpdateRooms(quickRoomModalKost.id, availCount - 1, idx)}
                                                        disabled={availCount <= 0 || updatingRoomKostId === quickRoomModalKost.id}
                                                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-orange-100 text-gray-700 hover:text-orange-600 disabled:opacity-30 disabled:hover:bg-slate-100 font-black text-sm flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed select-none"
                                                        title="Kurangi 1 Kamar Kosong"
                                                    >
                                                        -
                                                    </button>

                                                    <div className="w-10 text-center">
                                                        <span className="text-sm font-black text-gray-900 block leading-tight">
                                                            {availCount}
                                                        </span>
                                                        <span className="text-[8px] font-bold text-gray-400 block uppercase">
                                                            Kosong
                                                        </span>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleQuickUpdateRooms(quickRoomModalKost.id, availCount + 1, idx)}
                                                        disabled={updatingRoomKostId === quickRoomModalKost.id}
                                                        className="w-8 h-8 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-black text-sm flex items-center justify-center transition-all shadow-xs active:scale-95 cursor-pointer disabled:opacity-50 select-none"
                                                        title="Tambah 1 Kamar Kosong"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-end">
                            <button
                                type="button"
                                onClick={() => setQuickRoomModalKost(null)}
                                className="px-6 py-2.5 bg-gray-900 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-95 cursor-pointer"
                            >
                                Selesai
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

// ── Stat Card ─────────────────────────────────────────────────────────────────
const COLORS: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-500',
    purple: 'bg-purple-50 text-purple-500',
    green: 'bg-green-50 text-green-500',
    orange: 'bg-orange-50 text-orange-500',
};

const StatCard: React.FC<{ label: string; value: string; sub: string; icon: React.ReactNode; color: string; alert?: boolean }> = ({ label, value, sub, icon, color, alert }) => (
    <div className={`bg-white rounded-3xl p-4 lg:p-6 border shadow-[0_8px_30px_rgba(0,0,0,0.01)] relative overflow-hidden hover:shadow-md transition-all duration-300 ${alert ? 'border-orange-200 ring-2 ring-orange-100' : 'border-gray-100'}`}>
        {alert && <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-orange-500 animate-ping" />}
        <div className={`w-10 h-10 rounded-2xl ${COLORS[color]} flex items-center justify-center mb-3 shadow-sm`}>{icon}</div>
        <p className="text-[9px] font-semibold text-gray-400 uppercase tracking-wider">{label}</p>
        <p className="text-xl lg:text-2xl font-bold text-gray-900 tracking-tight mt-0.5 truncate">{value}</p>
        <p className="text-[9px] font-medium text-gray-400 mt-1 uppercase tracking-wide truncate">{sub}</p>
    </div>
);

export default MitraDashboard;

