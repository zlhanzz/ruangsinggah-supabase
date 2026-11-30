import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Kost, RoomType, PricingPeriod } from '../types';
import { addPropertyWithMedia, updatePropertyWithMedia, uploadDraftPhotoToStorage, deleteDraftPhotosFromStorage, sendMitraPublishedEmailBrevo } from '../adminService';
import { 
    drawRuangSinggahWatermarkPattern, 
    processPhotoWithAutoSensor, 
    warmUpBannerDetectionEngine, 
    isBannerProneCategory 
} from '../autoSensorService';
import { notifyAdminPropertyReview } from '../emailService';
import { findNearbyCuratedLandmarks } from '../constants/curatedLandmarks';
import {
    X, ChevronRight, ChevronLeft, Camera, Video, MapPin, Home, Wifi,
    Plus, Trash2, Check, AlertCircle, Loader2, Upload, Image as ImageIcon,
    Phone, BookOpen, DollarSign, Search, Navigation, ShieldCheck, User, Users, Maximize2,
    Crosshair, CheckCircle2, Sparkles, LocateFixed, FileText, RotateCcw, Save, Droplets, Bed, ShieldAlert,
    Pencil, Layers, Info, Zap, CookingPot, Clock
} from 'lucide-react';
import { showToast, showConfirm } from '../utils/uiFeedback';
import { loadGoogleMapsScript } from '../utils/googleMapsLoader';

interface KostFormMitraProps {
    user?: any;
    editingKost?: Partial<Kost> | null;
    onClose: () => void;
    onSuccess: () => void;
    freshStart?: boolean;
}

// ── constants ──────────────────────────────────────────────────────────────────
const STEPS = [
    { id: 'info',       label: 'Info',      icon: <Home size={16} /> },
    { id: 'location',   label: 'Lokasi',    icon: <MapPin size={16} /> },
    { id: 'rooms',      label: 'Kamar',     icon: <Check size={16} /> },
    { id: 'facilities', label: 'Fasilitas', icon: <Wifi size={16} /> },
    { id: 'media',      label: 'Foto',      icon: <Camera size={16} /> },
    { id: 'rules',      label: 'Peraturan', icon: <BookOpen size={16} /> },
];

const ROOM_TYPE_PRESETS = ['Standard', 'Deluxe', 'VIP', 'Premium', 'Exclusive'];
const ROOM_SIZE_PRESETS = ['3x3 m', '3x4 m', '3x5 m', '4x4 m', '4x5 m'];

const calculateRoomArea = (sizeStr?: string): number | null => {
    if (!sizeStr) return null;
    const match = sizeStr.match(/(\d+(?:[.,]\d+)?)\s*[xX*×]\s*(\d+(?:[.,]\d+)?)/);
    if (!match) return null;
    const w = parseFloat(match[1].replace(',', '.'));
    const l = parseFloat(match[2].replace(',', '.'));
    if (isNaN(w) || isNaN(l) || w <= 0 || l <= 0) return null;
    return parseFloat((w * l).toFixed(1));
};

const BUILDING_FACILITIES = [
    'WiFi', 'Parkir Motor', 'Parkir Mobil', 'CCTV', 'AC', 'Laundry',
    'Dapur Bersama', 'Ruang Tamu', 'Mushola', 'Jemuran', 'Kulkas Bersama',
    'Water Heater', 'Cleaning Service', 'Security 24 Jam', 'Akses 24 Jam', 'Lift',
];
const ROOM_AMENITIES = ['Kasur', 'Lemari', 'Meja Belajar', 'Kursi', 'AC', 'TV', 'Kipas Angin', 'Jendela'];
const BATH_AMENITIES = ['Kamar Mandi Dalam', 'Kamar Mandi Luar', 'Water Heater', 'Shower', 'Bathtub', 'Toilet Duduk'];
const PRICING_PERIODS: { key: PricingPeriod; label: string }[] = [
    { key: 'harian',   label: 'Harian' },
    { key: 'mingguan', label: 'Mingguan' },
    { key: 'bulanan',  label: 'Bulanan' },
    { key: '3bulanan', label: '3 Bulan' },
    { key: '6bulanan', label: '6 Bulan' },
    { key: 'tahunan',  label: 'Tahunan' },
];

const periodWeights: Record<string, number> = {
    'harian': 1, 'mingguan': 7, 'bulanan': 30, '3bulanan': 90, '6bulanan': 180, 'tahunan': 365
};

const periodLabels: Record<string, string> = {
    'harian': 'Harian', 'mingguan': 'Mingguan', 'bulanan': 'Bulanan', '3bulanan': '3 Bulan', '6bulanan': '6 Bulan', 'tahunan': 'Tahunan'
};

const MONTH_BASED_CONFIG: { key: PricingPeriod; label: string; months: number }[] = [
    { key: 'bulanan',  label: 'Bulanan',  months: 1 },
    { key: '3bulanan', label: '3 Bulan',  months: 3 },
    { key: '6bulanan', label: '6 Bulan',  months: 6 },
    { key: 'tahunan',  label: 'Tahunan',  months: 12 },
];

const KOST_RULE_CATEGORIES: {
    id: string;
    title: string;
    icon: 'clock' | 'users' | 'shield' | 'zap' | 'info';
    rules: string[];
}[] = [
    {
        id: 'tamu_akses',
        title: 'Akses & Kunjungan Tamu',
        icon: 'clock',
        rules: [
            'Akses gerbang 24 jam',
            'Jam malam tamu berkunjung maks. pukul 22.00',
            'Tamu lawan jenis dilarang masuk ke dalam kamar',
            'Tamu menginap wajib melapor ke pengelola kost',
            'Dilarang membawa tamu menginap',
            'Gerbang wajib selalu dikunci kembali setelah keluar/masuk'
        ]
    },
    {
        id: 'kapasitas_penghuni',
        title: 'Kapasitas & Tipe Penghuni',
        icon: 'users',
        rules: [
            'Maksimal 1 orang per kamar',
            'Boleh sekamar berdua (dengan biaya tambahan)',
            'Khusus penghuni resmi (tidak boleh dipindahtangankan)',
            'Penghuni pasutri wajib melampirkan surat/buku nikah resmi'
        ]
    },
    {
        id: 'ketertiban_kebersihan',
        title: 'Ketertiban & Kebersihan',
        icon: 'shield',
        rules: [
            'Dilarang merokok di dalam kamar tidur',
            'Dilarang membawa atau mengonsumsi miras dan narkoba',
            'Dilarang membuat kegaduhan / jam tenang setelah pukul 22.00',
            'Wajib menjaga kebersihan dan kerapian area bersama',
            'Dilarang membuang sampah atau pembalut ke dalam kloset'
        ]
    },
    {
        id: 'listrik_fasilitas',
        title: 'Listrik & Pemakaian Fasilitas',
        icon: 'zap',
        rules: [
            'Wajib mematikan lampu, AC, dan keran air saat meninggalkan kamar',
            'Membawa alat elektronik tambahan dikenakan biaya tambahan',
            'Dilarang memasak di dalam kamar tidur',
            'Dilarang memaku atau merusak dinding kamar tanpa izin pengelola'
        ]
    },
    {
        id: 'hewan',
        title: 'Hewan Peliharaan',
        icon: 'info',
        rules: [
            'Dilarang membawa hewan peliharaan',
            'Boleh membawa hewan peliharaan tertentu (kucing/hewan kecil)'
        ]
    }
];

interface PublicPhotoCategoryDef {
    id: string;
    label: string;
    desc: string;
    required?: boolean;
    isRoom?: boolean;
    roomName?: string;
    isCustom?: boolean;
    subCategoryName?: string;
}

const PUBLIC_PHOTO_CATEGORIES: PublicPhotoCategoryDef[] = [
    { id: 'Bangunan Depan', label: 'Bangunan Depan (Fasad)', desc: 'Tampak depan gedung & jalan akses kost', required: true },
    { id: 'Koridor', label: 'Koridor & Akses Masuk', desc: 'Lorong antar kamar, tangga, atau pintu masuk utama' },
    { id: 'Area Parkir', label: 'Area Parkir', desc: 'Tempat parkir motor atau mobil penghuni' },
    { id: 'Dapur Bersama', label: 'Dapur Bersama', desc: 'Area memasak bersama, wastafel, & kompor' },
    { id: 'Ruang Tamu', label: 'Ruang Tamu & Bersama', desc: 'Ruang santai atau ruang tamu penerima kunjungan' },
    { id: 'WC Umum', label: 'WC Umum / Luar', desc: 'Kamar mandi luar untuk fasilitas bersama' },
    { id: 'Lingkungan', label: 'Lingkungan Sekitar', desc: 'Suasana jalan dan lingkungan di sekitar kost' },
    { id: 'Fasilitas Lainnya', label: 'Fasilitas & Area Lainnya', desc: 'Rooftop, tempat jemuran, pos keamanan, dll.' },
];

const ADDITIONAL_FEE_COVERED_PRESETS = [
    { label: 'Listrik', icon: '⚡' },
    { label: 'Air', icon: '💧' },
    { label: 'Sampah', icon: '🗑️' },
    { label: 'Wifi', icon: '📶' },
    { label: 'Keamanan / Parkir', icon: '🛡️' }
];

interface NewPhotoItem {
    id: string;
    file?: File;
    preview: string;
    category: string;
    caption?: string;
    isBlurred?: boolean;
    storagePath?: string;
    isProcessing?: boolean;
}

const initialForm: Partial<Kost> = {
    title: '', description: '', type: undefined as any, status: 'draft',
    province: '', city: '', area: '', address: '',
    location: { lat: -6.2088, lng: 106.8456 },
    imageUrls: [], videoUrls: [],
    instagramUrl: '', tiktokUrl: '',
    additionalFeePrice: 0, additionalFeeName: '',
    additionalFeeStartsFrom: undefined,
    campuses: [], publicFacilities: [],
    omnichannelContactName: '', omnichannelContactPhone: '', omnichannelContactType: 'owner',
    contactSelection: 'profile', caretakerName: '', caretakerGender: 'Pria', caretakerPhone: '',
};

// ── helpers ────────────────────────────────────────────────────────────────────
const Field: React.FC<{ label: string; required?: boolean; hint?: string; children: React.ReactNode }> = ({ label, required, hint, children }) => (
    <div className="space-y-1.5">
        <label className="text-xs font-black text-gray-700 uppercase tracking-widest flex items-center gap-1">
            {label} {required && <span className="text-rose-500">*</span>}
        </label>
        {children}
        {hint && <p className="text-[10px] text-gray-400 font-medium">{hint}</p>}
    </div>
);

const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode }> = ({ icon, className, ...props }) => (
    <div className="relative">
        {icon && <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">{icon}</span>}
        <input
            {...props}
            className={`w-full h-12 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium text-gray-900 px-4 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all ${icon ? 'pl-10' : ''} ${className || ''}`}
        />
    </div>
);

const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className, ...props }) => (
    <textarea
        {...props}
        className={`w-full bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium text-gray-900 px-4 py-3 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all resize-none ${className || ''}`}
    />
);

const ChipToggle: React.FC<{ label: string; active: boolean; onClick: () => void }> = ({ label, active, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className={`h-9 px-4 rounded-full text-xs font-bold border transition-all whitespace-nowrap ${active ? 'bg-orange-500 text-white border-orange-500 shadow-sm' : 'bg-white text-gray-600 border-gray-200 hover:border-orange-300'}`}
    >
        {active && <span className="mr-1">✓</span>}{label}
    </button>
);

// ── Map Picker ─────────────────────────────────────────────────────────────────
const MapPicker: React.FC<{
    lat: number;
    lng: number;
    onLocationChange: (lat: number, lng: number, address: string, city?: string, area?: string, province?: string) => void;
}> = ({ lat, lng, onLocationChange }) => {
    const mapRef = useRef<HTMLDivElement>(null);
    const mapInstance = useRef<any>(null);
    const markerInstance = useRef<any>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const debounceRef = useRef<NodeJS.Timeout | null>(null);

    const [isMapModalOpen, setIsMapModalOpen] = useState(false);
    const [mapsReady, setMapsReady] = useState(Boolean((window as any).google?.maps));
    useEffect(() => {
        loadGoogleMapsScript().then(() => setMapsReady(true)).catch(() => {});
    }, []);
    const [pendingLocationChange, setPendingLocationChange] = useState<{ lat: number; lng: number } | null>(null);
    const [modalTempLocation, setModalTempLocation] = useState<{ lat: number; lng: number }>({ lat, lng });
    const [isLocating, setIsLocating] = useState(false);
    const [isLocatingModal, setIsLocatingModal] = useState(false);
    const modalMapRef = useRef<HTMLDivElement>(null);
    const modalMapInstance = useRef<any>(null);
    const modalMarkerInstance = useRef<any>(null);
    const [modalSearchQuery, setModalSearchQuery] = useState('');
    const [modalSearchResults, setModalSearchResults] = useState<any[]>([]);
    const [isSearchingModalMap, setIsSearchingModalMap] = useState(false);
    const modalSearchDebounceRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        if (!isMapModalOpen || !modalMapRef.current) {
            if (modalMapInstance.current) {
                (window as any).google?.maps?.event?.clearInstanceListeners(modalMapInstance.current);
                modalMapInstance.current = null;
                modalMarkerInstance.current = null;
            }
            return;
        }

        const google = (window as any).google;
        if (!google?.maps) return;

        const startLat = modalTempLocation.lat || lat;
        const startLng = modalTempLocation.lng || lng;

        try {
            const map = new google.maps.Map(modalMapRef.current, {
                center: { lat: startLat, lng: startLng },
                zoom: 17,
                mapTypeControl: true,
                streetViewControl: true,
                fullscreenControl: false,
                zoomControl: true,
                gestureHandling: 'greedy',
            });

            const marker = new google.maps.Marker({
                position: { lat: startLat, lng: startLng },
                map,
                draggable: true,
                animation: google.maps.Animation.DROP,
            });

            map.addListener('click', (e: any) => {
                const clickLat = e.latLng.lat();
                const clickLng = e.latLng.lng();
                marker.setPosition({ lat: clickLat, lng: clickLng });
                setModalTempLocation({ lat: clickLat, lng: clickLng });
            });

            marker.addListener('dragend', () => {
                const pos = marker.getPosition();
                if (pos) {
                    setModalTempLocation({ lat: pos.lat(), lng: pos.lng() });
                }
            });

            modalMapInstance.current = map;
            modalMarkerInstance.current = marker;
        } catch (e) {
            console.error("Modal Map Init Error:", e);
        }

        return () => {
            if (modalMapInstance.current) {
                (window as any).google?.maps?.event?.clearInstanceListeners(modalMapInstance.current);
                modalMapInstance.current = null;
                modalMarkerInstance.current = null;
            }
        };
    }, [isMapModalOpen, mapsReady]);

    const handleModalSearch = (text: string) => {
        setModalSearchQuery(text);
        if (modalSearchDebounceRef.current) clearTimeout(modalSearchDebounceRef.current);
        if (text.length < 3) { setModalSearchResults([]); return; }
        modalSearchDebounceRef.current = setTimeout(() => {
            setIsSearchingModalMap(true);
            try {
                const gw = (window as any).google;
                if (!gw?.maps?.places?.AutocompleteService) { setIsSearchingModalMap(false); return; }
                const svc = new gw.maps.places.AutocompleteService();
                svc.getPlacePredictions(
                    { input: text, componentRestrictions: { country: 'id' }, types: ['geocode', 'establishment'] },
                    (predictions: any[], status: string) => {
                        if (status === gw.maps.places.PlacesServiceStatus.OK && predictions) {
                            setModalSearchResults(predictions);
                        } else {
                            setModalSearchResults([]);
                        }
                        setIsSearchingModalMap(false);
                    }
                );
            } catch { setModalSearchResults([]); setIsSearchingModalMap(false); }
        }, 500);
    };

    const selectModalSearchResult = (result: any) => {
        setModalSearchQuery(result.description || result.structured_formatting?.main_text || '');
        setModalSearchResults([]);
        const gw = (window as any).google;
        if (!gw?.maps?.Geocoder) return;
        const geocoder = new gw.maps.Geocoder();
        geocoder.geocode(
            { placeId: result.place_id },
            (results: any[], status: string) => {
                if (status === 'OK' && results && results.length > 0) {
                    const loc = results[0].geometry.location;
                    const plat = loc.lat(), plng = loc.lng();
                    setModalTempLocation({ lat: plat, lng: plng });
                    if (modalMarkerInstance.current && modalMapInstance.current) {
                        modalMarkerInstance.current.setPosition({ lat: plat, lng: plng });
                        modalMapInstance.current.setCenter({ lat: plat, lng: plng });
                        modalMapInstance.current.setZoom(17);
                    }
                }
            }
        );
    };

    const handleConfirmModalLocation = () => {
        reverseGeocode(modalTempLocation.lat, modalTempLocation.lng);
        setIsMapModalOpen(false);
    };

    const extractIndonesianLocationComponents = (components: any[]) => {
        let province = '';
        let city = '';
        let area = '';
        let subdistrict = '';

        for (const comp of components) {
            const types: string[] = comp.types || [];

            // 1. PROVINSI (administrative_area_level_1)
            if (types.includes('administrative_area_level_1') && !province) {
                province = comp.long_name || comp.short_name || '';
            }

            // 2. KABUPATEN / KOTA (administrative_area_level_2)
            if (types.includes('administrative_area_level_2') && !city) {
                city = comp.long_name || '';
            }

            // 3. KECAMATAN (administrative_area_level_3 atau sublocality_level_1 atau sublocality)
            if (types.includes('administrative_area_level_3') && !area) {
                area = comp.long_name || '';
            }
            if (types.includes('sublocality_level_1') && !subdistrict) {
                subdistrict = comp.long_name || '';
            }
            if (types.includes('sublocality') && !subdistrict) {
                subdistrict = comp.long_name || '';
            }
        }

        // Fallback jika area belum terisi dari level 3
        if (!area && subdistrict) {
            area = subdistrict;
        }

        // Fallback untuk kota jika level 2 tidak ada tapi ada locality
        if (!city) {
            const localityComp = components.find((c: any) => c.types?.includes('locality'));
            if (localityComp && localityComp.long_name !== area) {
                city = localityComp.long_name;
            }
        }

        // Standardisasi nama Kota / Kabupaten:
        let cleanCity = city;
        if (cleanCity) {
            cleanCity = cleanCity.replace(/^(Kota\s+Administrasi\s+|Kota\s+|Kabupaten\s+|Kab\.\s+)/i, '').trim();
        }

        // Standardisasi nama Kecamatan / Area:
        let cleanArea = area;
        if (cleanArea) {
            cleanArea = cleanArea.replace(/^(Kecamatan\s+|Kec\.\s+)/i, '').trim();
        }

        // Standardisasi nama Provinsi:
        let cleanProvince = province;
        if (cleanProvince) {
            cleanProvince = cleanProvince.replace(/^(Daerah Khusus Ibukota\s+|Daerah Istimewa\s+)/i, (match) => {
                if (match.toLowerCase().includes('ibukota')) return 'DKI ';
                if (match.toLowerCase().includes('istimewa')) return 'DI ';
                return '';
            }).trim();
        }

        return {
            province: cleanProvince,
            city: cleanCity,
            area: cleanArea
        };
    };

    const reverseGeocode = useCallback((lat: number, lng: number) => {
        const gw = (window as any).google;
        if (!gw?.maps?.Geocoder) {
            onLocationChange(lat, lng, `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
            return;
        }
        const geocoder = new gw.maps.Geocoder();
        geocoder.geocode(
            { location: { lat, lng } },
            (results: any[], status: string) => {
                if (status === 'OK' && results && results.length > 0) {
                    const addr = results[0].formatted_address;
                    const { city, area, province } = extractIndonesianLocationComponents(results[0].address_components || []);
                    onLocationChange(lat, lng, addr, city, area, province);
                    setSearchQuery(addr);
                } else {
                    onLocationChange(lat, lng, `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
                }
            }
        );
    }, [onLocationChange]);

    const handleCurrentLocation = () => {
        if (!navigator.geolocation) {
            showToast.warning('Browser Anda tidak mendukung deteksi lokasi otomatis.');
            return;
        }
        setIsLocating(true);
        navigator.geolocation.getCurrentPosition(
            pos => {
                const plat = pos.coords.latitude;
                const plng = pos.coords.longitude;
                reverseGeocode(plat, plng);
                if (markerInstance.current && mapInstance.current) {
                    markerInstance.current.setPosition({ lat: plat, lng: plng });
                    mapInstance.current.setCenter({ lat: plat, lng: plng });
                    mapInstance.current.setZoom(17);
                }
                setIsLocating(false);
            },
            err => {
                setIsLocating(false);
                let msg = 'Gagal mendeteksi lokasi GPS.';
                if (err.code === 1) msg = 'Izin akses lokasi ditolak oleh browser. Silakan aktifkan izin lokasi di pengaturan browser Anda.';
                else if (err.code === 2) msg = 'Sinyal GPS / posisi perangkat tidak dapat ditentukan.';
                else if (err.code === 3) msg = 'Waktu permintaan lokasi GPS habis (timeout). Silakan coba kembali.';
                showToast.error(msg);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    };

    useEffect(() => {
        if (!mapRef.current || mapInstance.current) return;
        const gw = (window as any).google;
        if (!gw?.maps?.Map) return;

        const map = new gw.maps.Map(mapRef.current, {
            center: { lat, lng },
            zoom: 15,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            gestureHandling: 'greedy',
        });

        const marker = new gw.maps.Marker({
            position: { lat, lng },
            map,
            draggable: true,
        });

        marker.addListener('dragend', () => {
            const pos = marker.getPosition();
            if (pos) {
                setPendingLocationChange({ lat: pos.lat(), lng: pos.lng() });
                marker.setPosition({ lat, lng });
            }
        });

        map.addListener('click', (e: any) => {
            const clickLat = e.latLng.lat(), clickLng = e.latLng.lng();
            setPendingLocationChange({ lat: clickLat, lng: clickLng });
        });

        mapInstance.current = map;
        markerInstance.current = marker;
    }, [mapsReady]);

    useEffect(() => {
        if (markerInstance.current && mapInstance.current) {
            const curPos = markerInstance.current.getPosition();
            if (!curPos || Math.abs(curPos.lat() - lat) > 0.0001 || Math.abs(curPos.lng() - lng) > 0.0001) {
                markerInstance.current.setPosition({ lat, lng });
                mapInstance.current.setCenter({ lat, lng });
            }
        }
    }, [lat, lng]);

    const handleSearch = (text: string) => {
        setSearchQuery(text);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (text.length < 3) { setSearchResults([]); return; }
        debounceRef.current = setTimeout(() => {
            setIsSearching(true);
            try {
                const gw = (window as any).google;
                if (!gw?.maps?.places?.AutocompleteService) { setIsSearching(false); return; }
                const svc = new gw.maps.places.AutocompleteService();
                svc.getPlacePredictions(
                    { input: text, componentRestrictions: { country: 'id' }, types: ['geocode', 'establishment'] },
                    (predictions: any[], status: string) => {
                        if (status === gw.maps.places.PlacesServiceStatus.OK && predictions) {
                            setSearchResults(predictions);
                        } else {
                            setSearchResults([]);
                        }
                        setIsSearching(false);
                    }
                );
            } catch { setSearchResults([]); setIsSearching(false); }
        }, 500);
    };

    const selectResult = (r: any) => {
        setSearchQuery(r.description || r.structured_formatting?.main_text || '');
        setSearchResults([]);
        
        const gw = (window as any).google;
        if (!gw?.maps?.Geocoder) return;
        const geocoder = new gw.maps.Geocoder();
        geocoder.geocode(
            { placeId: r.place_id },
            (results: any[], status: string) => {
                if (status === 'OK' && results && results.length > 0) {
                    const loc = results[0].geometry.location;
                    const plat = loc.lat(), plng = loc.lng();
                    const addr = results[0].formatted_address;
                    const { city, area, province } = extractIndonesianLocationComponents(results[0].address_components || []);
                    onLocationChange(plat, plng, addr, city, area, province);
                    if (markerInstance.current && mapInstance.current) {
                        markerInstance.current.setPosition({ lat: plat, lng: plng });
                        mapInstance.current.setCenter({ lat: plat, lng: plng });
                        mapInstance.current.setZoom(16);
                    }
                }
            }
        );
    };

    return (
        <div className="space-y-3">
            <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                    type="text"
                    placeholder="Cari alamat atau nama tempat..."
                    value={searchQuery}
                    onChange={e => handleSearch(e.target.value)}
                    className="w-full h-12 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium text-gray-900 pl-10 pr-12 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all"
                />
                <button
                    type="button"
                    onClick={handleCurrentLocation}
                    disabled={isLocating}
                    title="Gunakan lokasi saya sekarang (GPS)"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-500 hover:bg-orange-100 transition-colors disabled:opacity-50 cursor-pointer"
                >
                    {isLocating ? <Loader2 size={14} className="animate-spin text-orange-500" /> : <Crosshair size={14} />}
                </button>

                {(isSearching || searchResults.length > 0) && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-2xl border border-gray-200 shadow-xl z-50 overflow-hidden">
                        {isSearching ? (
                            <p className="p-3 text-xs font-bold text-gray-400 flex items-center gap-2">
                                <Loader2 size={14} className="animate-spin" /> Mencari...
                            </p>
                        ) : (
                            searchResults.map((r: any, i: number) => (
                                <button
                                    key={r.place_id || i} type="button"
                                    onClick={() => selectResult(r)}
                                    className="w-full p-3 text-left text-xs font-medium text-gray-700 hover:bg-orange-50 border-b border-gray-50 last:border-0 transition-colors flex items-start gap-2"
                                >
                                    <MapPin size={12} className="text-orange-400 mt-0.5 shrink-0" />
                                    <span className="line-clamp-2">{r.description || r.structured_formatting?.main_text}</span>
                                </button>
                            ))
                        )}
                    </div>
                )}
            </div>

            <button
                type="button"
                onClick={handleCurrentLocation}
                disabled={isLocating}
                className="w-full py-3 px-4 bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs rounded-2xl shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-75 cursor-pointer"
            >
                {isLocating ? (
                    <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Mendeteksi Lokasi GPS Anda...</span>
                    </>
                ) : (
                    <>
                        <Crosshair size={16} className="text-white" />
                        <span>Gunakan Lokasi Saya Sekarang (GPS)</span>
                    </>
                )}
            </button>

            <div className="relative rounded-3xl overflow-hidden border border-gray-200 shadow-sm group">
                <div ref={mapRef} style={{ height: 280, width: '100%', zIndex: 0, touchAction: 'none' }} />
                
                <button
                    type="button"
                    onClick={() => {
                        setModalTempLocation({ lat, lng });
                        setIsMapModalOpen(true);
                    }}
                    className="absolute top-3 right-3 z-10 bg-white/95 backdrop-blur-sm hover:bg-white text-gray-800 text-xs font-bold px-3 py-2 rounded-xl border border-gray-200 shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                    <Maximize2 size={14} className="text-orange-500" />
                    <span>Perbesar Peta (Pop-up)</span>
                </button>

                <button
                    type="button"
                    onClick={handleCurrentLocation}
                    disabled={isLocating}
                    title="Kunci titik ke lokasi GPS saya"
                    className="absolute top-3 left-3 z-10 bg-white/95 backdrop-blur-sm hover:bg-white text-orange-600 text-xs font-bold p-2.5 rounded-xl border border-gray-200 shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                >
                    {isLocating ? <Loader2 size={14} className="animate-spin text-orange-500" /> : <Crosshair size={14} className="text-orange-500" />}
                    <span className="hidden sm:inline">Lokasi Saya</span>
                </button>

                <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm rounded-xl px-3 py-1.5 text-[10px] font-bold text-gray-500 border border-gray-100">
                    📍 Klik peta atau seret marker untuk memilih lokasi
                </div>
            </div>

            {isMapModalOpen && (
                <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex flex-col justify-center items-center p-2 sm:p-4 md:p-6 animate-fadeIn">
                    <div className="bg-white w-full max-w-4xl h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-gray-100 relative">
                        
                        <div className="bg-white border-b border-gray-100 px-5 py-3.5 flex justify-between items-center shrink-0">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-500 shrink-0">
                                    <MapPin size={18} />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black text-gray-900 leading-tight">Tentukan Titik Lokasi Presisi Properti</h3>
                                    <p className="text-[11px] font-medium text-gray-500">Seret marker atau klik peta untuk menentukan koordinat kost dengan bebas</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsMapModalOpen(false)}
                                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-3 bg-slate-50 border-b border-gray-100 flex flex-col sm:flex-row gap-2 relative z-20 shrink-0">
                            <div className="relative flex-1">
                                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Cari nama jalan, tempat, atau lokasi di peta..."
                                    value={modalSearchQuery}
                                    onChange={e => handleModalSearch(e.target.value)}
                                    className="w-full h-10 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 pl-9 pr-4 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 transition-all"
                                />
                                
                                {(isSearchingModalMap || modalSearchResults.length > 0) && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl border border-gray-200 shadow-xl z-50 overflow-hidden max-h-52 overflow-y-auto divide-y divide-gray-50">
                                        {isSearchingModalMap ? (
                                            <p className="p-3 text-xs font-bold text-gray-400 flex items-center gap-2">
                                                <Loader2 size={14} className="animate-spin" /> Mencari lokasi...
                                            </p>
                                        ) : (
                                            modalSearchResults.map((r: any, i: number) => (
                                                <button
                                                    key={r.place_id || i}
                                                    type="button"
                                                    onClick={() => selectModalSearchResult(r)}
                                                    className="w-full p-2.5 text-left text-xs font-medium text-gray-700 hover:bg-orange-50 transition-colors flex items-start gap-2"
                                                >
                                                    <MapPin size={14} className="text-orange-500 mt-0.5 shrink-0" />
                                                    <span className="line-clamp-2">{r.description || r.structured_formatting?.main_text}</span>
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    if (!navigator.geolocation) {
                                        showToast.warning('Browser Anda tidak mendukung deteksi lokasi otomatis.');
                                        return;
                                    }
                                    setIsLocatingModal(true);
                                    navigator.geolocation.getCurrentPosition(
                                        pos => {
                                            const plat = pos.coords.latitude, plng = pos.coords.longitude;
                                            setModalTempLocation({ lat: plat, lng: plng });
                                            if (modalMarkerInstance.current && modalMapInstance.current) {
                                                modalMarkerInstance.current.setPosition({ lat: plat, lng: plng });
                                                modalMapInstance.current.setCenter({ lat: plat, lng: plng });
                                                modalMapInstance.current.setZoom(17);
                                            }
                                            setIsLocatingModal(false);
                                        },
                                        err => {
                                            setIsLocatingModal(false);
                                            let msg = 'Gagal mendeteksi lokasi GPS.';
                                            if (err.code === 1) msg = 'Izin akses lokasi ditolak oleh browser. Silakan aktifkan izin lokasi di pengaturan browser Anda.';
                                            else if (err.code === 2) msg = 'Sinyal GPS / posisi perangkat tidak dapat ditentukan.';
                                            else if (err.code === 3) msg = 'Waktu permintaan lokasi GPS habis (timeout).';
                                            showToast.error(msg);
                                        },
                                        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
                                    );
                                }}
                                disabled={isLocatingModal}
                                className="h-10 px-3.5 bg-orange-50 hover:bg-orange-100 text-orange-600 border border-orange-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-60"
                            >
                                {isLocatingModal ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin text-orange-500" />
                                        <span>Mendeteksi GPS...</span>
                                    </>
                                ) : (
                                    <>
                                        <Crosshair size={14} />
                                        <span>Lokasi GPS Saya</span>
                                    </>
                                )}
                            </button>
                        </div>

                        <div className="relative flex-1 w-full bg-gray-100">
                            <div ref={modalMapRef} className="w-full h-full" style={{ touchAction: 'none' }} />

                            <div className="absolute bottom-4 left-4 right-4 sm:right-auto bg-white/95 backdrop-blur-sm rounded-2xl p-3 border border-gray-200 shadow-lg z-10 flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2">
                                    <MapPin size={18} className="text-orange-500" />
                                    <div>
                                        <p className="text-[10px] uppercase font-bold text-gray-400">Koordinat Dipilih</p>
                                        <p className="text-xs font-mono font-black text-gray-800">
                                            {modalTempLocation.lat.toFixed(6)}, {modalTempLocation.lng.toFixed(6)}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-white border-t border-gray-100 flex justify-end gap-2.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsMapModalOpen(false)}
                                className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-xs font-bold hover:bg-gray-50 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmModalLocation}
                                className="px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all active:scale-95"
                            >
                                <Check size={16} />
                                Kunci & Gunakan Lokasi Ini
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {pendingLocationChange && (
                <div className="fixed inset-0 z-[100000] bg-slate-950/80 backdrop-blur-md flex justify-center items-center p-4 animate-fadeIn">
                    <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-gray-100 p-6 flex flex-col items-center text-center relative">
                        
                        <div className="w-16 h-16 rounded-full bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-500 mb-4 shadow-inner relative">
                            <MapPin size={28} className="animate-bounce text-orange-500" />
                            <div className="absolute -top-1 -right-1 w-5 h-5 bg-orange-500 rounded-full border-2 border-white flex items-center justify-center text-white text-[10px] font-black">!</div>
                        </div>

                        <h3 className="text-base font-black text-gray-900 mb-1">Konfirmasi Pindah Titik Lokasi</h3>
                        <p className="text-xs text-gray-500 mb-5 leading-relaxed font-medium">
                            Peta tersentuh atau diklik. Apakah Anda yakin ingin memindahkan koordinat lokasi kost ke titik baru ini?
                        </p>

                        <div className="w-full bg-slate-50 border border-gray-200/80 rounded-2xl p-3.5 mb-6 text-left space-y-2.5">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-gray-400 font-bold text-[10px] uppercase tracking-wider">Lokasi Saat Ini</span>
                                <span className="font-mono font-bold text-gray-600 bg-gray-200/60 px-2 py-0.5 rounded-md text-[11px]">
                                    {lat.toFixed(6)}, {lng.toFixed(6)}
                                </span>
                            </div>
                            <div className="border-t border-dashed border-gray-200" />
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-orange-600 font-black text-[10px] uppercase tracking-wider flex items-center gap-1">
                                    <Crosshair size={13} />
                                    Titik Baru (Dipilih)
                                </span>
                                <span className="font-mono font-black text-orange-600 bg-orange-100/70 px-2 py-0.5 rounded-md text-[11px]">
                                    {pendingLocationChange.lat.toFixed(6)}, {pendingLocationChange.lng.toFixed(6)}
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 w-full">
                            <button
                                type="button"
                                onClick={() => setPendingLocationChange(null)}
                                className="w-full py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl transition-all active:scale-95 cursor-pointer"
                            >
                                Batal (Tetap)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const newLoc = pendingLocationChange;
                                    reverseGeocode(newLoc.lat, newLoc.lng);
                                    if (markerInstance.current) {
                                        markerInstance.current.setPosition(newLoc);
                                    }
                                    if (mapInstance.current) {
                                        mapInstance.current.panTo(newLoc);
                                    }
                                    setPendingLocationChange(null);
                                }}
                                className="w-full py-3 px-4 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-orange-500/25 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                                <CheckCircle2 size={15} />
                                Ya, Ubah Lokasi
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Coordinate display */}
            <div className="grid grid-cols-2 gap-2 text-[10px]">
                <div className="bg-gray-50 rounded-xl p-2 border border-gray-100 text-center">
                    <p className="text-gray-400 font-bold uppercase tracking-wide">Lat</p>
                    <p className="font-black text-gray-700 mt-0.5">{lat.toFixed(6)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2 border border-gray-100 text-center">
                    <p className="text-gray-400 font-bold uppercase tracking-wide">Lng</p>
                    <p className="font-black text-gray-700 mt-0.5">{lng.toFixed(6)}</p>
                </div>
            </div>
        </div>
    );
};

// ── Dedicated Facility Location Modal (Peta Gerbang Landmark Presisi) ─────────
interface FacilityLocationModalProps {
    facilityName: string;
    initialLat?: number;
    initialLng?: number;
    kostLat?: number;
    kostLng?: number;
    cityName?: string;
    provinceName?: string;
    onSave: (lat: number, lng: number) => void;
    onClose: () => void;
}

const FacilityLocationModal: React.FC<FacilityLocationModalProps> = ({
    facilityName,
    initialLat,
    initialLng,
    kostLat,
    kostLng,
    cityName,
    onSave,
    onClose
}) => {
    // Fallback koordinat awal: gunakan initial jika ada, atau pusat kost
    const hasValidInitial = typeof initialLat === 'number' && typeof initialLng === 'number' && (initialLat !== 0 || initialLng !== 0);
    const defaultLat = hasValidInitial ? initialLat! : (kostLat || -5.1343);
    const defaultLng = hasValidInitial ? initialLng! : (kostLng || 119.4870);

    const [selectedLocation, setSelectedLocation] = useState<{ lat: number; lng: number }>({
        lat: defaultLat,
        lng: defaultLng
    });

    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapObjRef = useRef<any>(null);
    const landmarkMarkerRef = useRef<any>(null);
    const kostMarkerRef = useRef<any>(null);
    const polylineRef = useRef<any>(null);

    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [isGoogleVerified, setIsGoogleVerified] = useState(false);
    const searchDebounceRef = useRef<NodeJS.Timeout | null>(null);
    const [mapsReady, setMapsReady] = useState(Boolean((window as any).google?.maps));
    useEffect(() => {
        loadGoogleMapsScript().then(() => setMapsReady(true)).catch(() => {});
    }, []);

    // Hitung jarak Haversine real-time ke lokasi kost
    const currentDistanceKm = (kostLat && kostLng) 
        ? (() => {
            const R = 6371;
            const dLat = (selectedLocation.lat - kostLat) * Math.PI / 180;
            const dLon = (selectedLocation.lng - kostLng) * Math.PI / 180;
            const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                    Math.cos(kostLat * Math.PI / 180) * Math.cos(selectedLocation.lat * Math.PI / 180) *
                    Math.sin(dLon/2) * Math.sin(dLon/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            return parseFloat((R * c).toFixed(1));
        })()
        : null;

    const updatePolyline = (targetLat: number, targetLng: number) => {
        if (!polylineRef.current || !kostLat || !kostLng) return;
        polylineRef.current.setPath([
            { lat: kostLat, lng: kostLng },
            { lat: targetLat, lng: targetLng }
        ]);
    };

    useEffect(() => {
        if (!mapContainerRef.current) return;
        const google = (window as any).google;
        if (!google?.maps) return;

        try {
            const map = new google.maps.Map(mapContainerRef.current, {
                center: { lat: defaultLat, lng: defaultLng },
                zoom: 17,
                mapTypeControl: true,
                streetViewControl: true,
                fullscreenControl: false,
                zoomControl: true,
                gestureHandling: 'greedy',
            });

            // Marker Landmark (Draggable)
            const landmarkMarker = new google.maps.Marker({
                position: { lat: defaultLat, lng: defaultLng },
                map,
                draggable: true,
                title: facilityName || 'Titik Gerbang / Gedung Landmark',
                animation: google.maps.Animation.DROP,
            });

            // Marker Kost Acuan (Jika ada)
            let kostMarker = null;
            if (kostLat && kostLng) {
                kostMarker = new google.maps.Marker({
                    position: { lat: kostLat, lng: kostLng },
                    map,
                    draggable: false,
                    title: 'Lokasi Kost Anda'
                });

                const polyline = new google.maps.Polyline({
                    path: [
                        { lat: kostLat, lng: kostLng },
                        { lat: defaultLat, lng: defaultLng }
                    ],
                    geodesic: true,
                    strokeColor: '#f97316',
                    strokeOpacity: 0.8,
                    strokeWeight: 3,
                    map: map
                });
                polylineRef.current = polyline;
            }

            landmarkMarker.addListener('drag', () => {
                const pos = landmarkMarker.getPosition();
                if (pos) {
                    setSelectedLocation({ lat: pos.lat(), lng: pos.lng() });
                    updatePolyline(pos.lat(), pos.lng());
                }
            });

            landmarkMarker.addListener('dragend', () => {
                const pos = landmarkMarker.getPosition();
                if (pos) {
                    setSelectedLocation({ lat: pos.lat(), lng: pos.lng() });
                    updatePolyline(pos.lat(), pos.lng());
                }
            });

            map.addListener('click', (e: any) => {
                const clickLat = e.latLng.lat();
                const clickLng = e.latLng.lng();
                landmarkMarker.setPosition({ lat: clickLat, lng: clickLng });
                setSelectedLocation({ lat: clickLat, lng: clickLng });
                updatePolyline(clickLat, clickLng);
            });

            mapObjRef.current = map;
            landmarkMarkerRef.current = landmarkMarker;
            kostMarkerRef.current = kostMarker;
        } catch (e) {
            console.error("FacilityMap init error:", e);
        }

        return () => {
            if (mapObjRef.current) {
                (window as any).google?.maps?.event?.clearInstanceListeners(mapObjRef.current);
                mapObjRef.current = null;
                landmarkMarkerRef.current = null;
                kostMarkerRef.current = null;
                polylineRef.current = null;
            }
        };
    }, [mapsReady]);

    // Pencarian gerbang / tempat di dalam modal
    const handleModalSearch = (text: string) => {
        setSearchQuery(text);
        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
        if (text.length < 3) { setSearchResults([]); return; }
        searchDebounceRef.current = setTimeout(() => {
            setIsSearching(true);
            try {
                const gw = (window as any).google;
                if (!gw?.maps?.places?.AutocompleteService) { setIsSearching(false); return; }
                const svc = new gw.maps.places.AutocompleteService();
                const bounds = mapObjRef.current?.getBounds();
                svc.getPlacePredictions(
                    {
                        input: text,
                        componentRestrictions: { country: 'id' },
                        bounds: bounds || undefined,
                        types: ['establishment', 'geocode']
                    },
                    (predictions: any[], status: string) => {
                        if (status === gw.maps.places.PlacesServiceStatus.OK && predictions) {
                            setSearchResults(predictions);
                        } else {
                            setSearchResults([]);
                        }
                        setIsSearching(false);
                    }
                );
            } catch {
                setSearchResults([]);
                setIsSearching(false);
            }
        }, 400);
    };

    const selectSearchResult = (result: any) => {
        setSearchQuery(result.description || result.structured_formatting?.main_text || '');
        setSearchResults([]);
        const gw = (window as any).google;
        if (!gw?.maps?.Geocoder) return;
        const geocoder = new gw.maps.Geocoder();
        geocoder.geocode({ placeId: result.place_id }, (results: any[], status: string) => {
            if (status === 'OK' && results && results.length > 0) {
                const loc = results[0].geometry.location;
                const plat = loc.lat(), plng = loc.lng();
                setSelectedLocation({ lat: plat, lng: plng });
                if (landmarkMarkerRef.current && mapObjRef.current) {
                    landmarkMarkerRef.current.setPosition({ lat: plat, lng: plng });
                    mapObjRef.current.setCenter({ lat: plat, lng: plng });
                    mapObjRef.current.setZoom(17);
                    updatePolyline(plat, plng);
                }
            }
        });
    };

    const handleManualCoordinateChange = (newLatStr: string, newLngStr: string) => {
        const pLat = parseFloat(newLatStr);
        const pLng = parseFloat(newLngStr);
        if (!isNaN(pLat) && !isNaN(pLng)) {
            setSelectedLocation({ lat: pLat, lng: pLng });
            if (landmarkMarkerRef.current && mapObjRef.current) {
                landmarkMarkerRef.current.setPosition({ lat: pLat, lng: pLng });
                mapObjRef.current.panTo({ lat: pLat, lng: pLng });
                updatePolyline(pLat, pLng);
            }
        }
    };

    return (
        <div className="fixed inset-0 z-[120000] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-gray-950/80 backdrop-blur-md" onClick={onClose}></div>
            <div className="bg-white max-w-2xl w-full rounded-3xl overflow-hidden shadow-2xl relative z-10 animate-in zoom-in-95 duration-200 flex flex-col h-[580px] max-h-[90vh]">
                {/* Header */}
                <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/80">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                            <MapPin size={20} />
                        </div>
                        <div>
                            <h3 className="font-black text-gray-900 text-sm leading-tight line-clamp-1">{facilityName || 'Tentukan Titik Gerbang Landmark'}</h3>
                            <p className="text-[11px] text-gray-500 font-medium mt-0.5">Geser penanda merah atau masukkan angka koordinat presisi</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="w-8 h-8 flex items-center justify-center bg-white border border-gray-200 rounded-xl text-gray-400 hover:text-red-500 transition-colors">
                        <X size={16} />
                    </button>
                </div>

                {/* Search in modal */}
                <div className="p-3 bg-slate-50 border-b border-gray-100 relative z-20 shrink-0">
                    <div className="relative">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            placeholder={`Cari lokasi spesifik di peta (Cth: Pintu 1 ${facilityName || ''})...`}
                            value={searchQuery}
                            onChange={e => handleModalSearch(e.target.value)}
                            className="w-full h-10 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 pl-9 pr-4 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 transition-all"
                        />
                        {(isSearching || searchResults.length > 0) && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl border border-gray-200 shadow-xl z-50 overflow-hidden max-h-48 overflow-y-auto divide-y divide-gray-50">
                                {isSearching ? (
                                    <p className="p-3 text-xs font-bold text-gray-400 flex items-center gap-2">
                                        <Loader2 size={14} className="animate-spin" /> Mencari tempat di peta...
                                    </p>
                                ) : (
                                    searchResults.map((r: any, i: number) => (
                                        <button
                                            key={r.place_id || i}
                                            type="button"
                                            onClick={() => selectSearchResult(r)}
                                            className="w-full p-2.5 text-left text-xs font-medium text-gray-700 hover:bg-orange-50 transition-colors flex items-start gap-2"
                                        >
                                            <MapPin size={14} className="text-orange-500 mt-0.5 shrink-0" />
                                            <span className="line-clamp-2">{r.description || r.structured_formatting?.main_text}</span>
                                        </button>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Map View */}
                <div className="relative flex-1 w-full bg-slate-100">
                    <div ref={mapContainerRef} className="w-full h-full" style={{ touchAction: 'none' }} />

                    {/* Live distance floating badge */}
                    {currentDistanceKm !== null && (
                        <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur-sm px-3.5 py-2 rounded-2xl border border-orange-200/80 shadow-lg z-10 flex items-center gap-2.5">
                            <span className="text-sm">📏</span>
                            <div>
                                <p className="text-[9px] uppercase font-bold text-gray-400">Jarak ke Kost Anda</p>
                                <p className="text-xs font-black text-orange-600">± {currentDistanceKm} KM</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer with Manual Lat/Lng Edit */}
                <div className="p-3.5 bg-white border-t border-gray-100 flex flex-col sm:flex-row justify-between items-center gap-3 shrink-0">
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-xl px-2 py-1">
                            <span className="text-[10px] font-bold text-gray-400">Lat:</span>
                            <input
                                type="text"
                                value={selectedLocation.lat}
                                onChange={e => handleManualCoordinateChange(e.target.value, selectedLocation.lng.toString())}
                                className="w-24 bg-transparent text-xs font-mono font-bold text-gray-800 focus:outline-none"
                            />
                        </div>
                        <div className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-xl px-2 py-1">
                            <span className="text-[10px] font-bold text-gray-400">Lng:</span>
                            <input
                                type="text"
                                value={selectedLocation.lng}
                                onChange={e => handleManualCoordinateChange(selectedLocation.lat.toString(), e.target.value)}
                                className="w-24 bg-transparent text-xs font-mono font-bold text-gray-800 focus:outline-none"
                            />
                        </div>
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl border border-gray-200 text-gray-600 text-xs font-bold hover:bg-gray-50 transition-colors"
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            onClick={() => onSave(selectedLocation.lat, selectedLocation.lng)}
                            className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
                        >
                            <Check size={16} />
                            Gunakan Titik Ini
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

// ── Fasilitas Umum Hirarkis (Mekanisme Clean ala Dashboard Agen) ──────────────
interface PublicFacilityItemDef {
    id?: string;
    label: string;
    icon: string;
    hasSub?: boolean;
    subOptions?: string[];
    synonyms?: string[];
}

const ALL_PUBLIC_FACILITIES: PublicFacilityItemDef[] = [
    { label: 'WiFi', icon: '📶' },
    { 
        id: 'parkir',
        label: 'Area Parkir', 
        icon: '🅿️', 
        hasSub: true,
        subOptions: ['Parkir Motor', 'Parkir Mobil', 'Parkir Sepeda'],
        synonyms: ['area parkir', 'parkir', 'parkiran', 'tempat parkir', 'parkir motor', 'parkir mobil', 'parkir sepeda']
    },
    { 
        id: 'dapur',
        label: 'Dapur Bersama', 
        icon: '🍳', 
        hasSub: true,
        subOptions: ['Kompor', 'Kulkas Bersama', 'Dispenser Air', 'Wastafel Cuci Piring', 'Peralatan Masak', 'Meja Makan Bersama'],
        synonyms: ['dapur', 'dapur bersama', 'dapur umum']
    },
    { 
        id: 'wc_umum',
        label: 'WC Umum', 
        icon: '🚻', 
        hasSub: true,
        subOptions: ['Kloset Duduk', 'Kloset Jongkok', 'Shower', 'Wastafel'],
        synonyms: ['wc umum', 'toilet umum', 'kamar mandi luar', 'wc luar']
    },
    { label: 'Ruang Tamu', icon: '🛋️' },
    { label: 'CCTV', icon: '📹' },
    { label: 'Laundry', icon: '🧺' },
    { label: 'Mushola', icon: '🕌' },
    { label: 'Area Jemuran', icon: '☀️' },
    { label: 'Security 24 Jam', icon: '👮' },
    { label: 'Akses 24 Jam', icon: '🔑' },
    { label: 'Lift', icon: '🛗' },
    { label: 'Cleaning Service', icon: '🧹' }
];

const ROOM_BEDROOM_PRESETS = [
    { label: 'Kasur', icon: '🛏️' },
    { label: 'Lemari Pakaian', icon: '🚪' },
    { label: 'Meja Belajar', icon: '🪑' },
    { label: 'Kursi', icon: '🪑' },
    { label: 'AC', icon: '❄️' },
    { label: 'Kipas Angin', icon: '🌀' },
    { label: 'TV', icon: '📺' },
    { label: 'Jendela', icon: '🪟' },
    { label: 'Ventilasi', icon: '🌬️' },
    { label: 'Balkon', icon: '🏙️' },
    { label: 'Kulkas Mini', icon: '🧊' }
];

const ROOM_BATHROOM_SUB_OPTIONS = [
    { label: 'Kloset Duduk', icon: '🚽' },
    { label: 'Kloset Jongkok', icon: '🚽' },
    { label: 'Shower', icon: '🚿' },
    { label: 'Water Heater', icon: '♨️' },
    { label: 'Wastafel', icon: '🚰' },
    { label: 'Bak Mandi', icon: '🛁' },
    { label: 'Ember & Gayung', icon: '🪣' }
];

const ROOM_KITCHEN_SUB_OPTIONS = [
    { label: 'Kompor', icon: '🍳' },
    { label: 'Kulkas', icon: '🧊' },
    { label: 'Wastafel Cuci Piring', icon: '🚰' },
    { label: 'Kitchen Set', icon: '🗄️' },
    { label: 'Dispenser', icon: '💧' }
];

const ALL_ROOM_FACILITY_PRESETS = [
    { label: 'Kasur', icon: '🛏️', isPerabot: true },
    { label: 'Lemari Pakaian', icon: '🚪', isPerabot: true },
    { label: 'Meja Belajar', icon: '🪑', isPerabot: true },
    { label: 'Kursi', icon: '🪑', isPerabot: true },
    { label: 'AC', icon: '❄️', isPerabot: true },
    { label: 'Kipas Angin', icon: '🌀', isPerabot: true },
    { label: 'TV', icon: '📺', isPerabot: true },
    { label: 'Water Heater', icon: '♨️', isPerabot: true },
    { label: 'Jendela Luar', icon: '🪟', isPerabot: false },
    { label: 'Ventilasi', icon: '🌬️', isPerabot: false },
    { label: 'Balkon', icon: '🏙️', isPerabot: false },
    { label: 'Kulkas Mini', icon: '🧊', isPerabot: true },
    { label: 'Kamar Mandi Dalam', icon: '🚿', isPerabot: false },
    { label: 'Dapur Dalam', icon: '🍳', isPerabot: false }
];

const HierarchicalPublicFacilityInput: React.FC<{
    facilities: string[];
    onChange: (updated: string[]) => void;
}> = ({ facilities = [], onChange }) => {
    const [customInput, setCustomInput] = useState('');
    const [subCustomInputs, setSubCustomInputs] = useState<Record<string, string>>({});

    const allConfiguredPresets = useMemo(() => {
        const set = new Set<string>();
        ALL_PUBLIC_FACILITIES.forEach(item => {
            set.add(item.label.toLowerCase().trim());
            if (item.synonyms) item.synonyms.forEach(syn => set.add(syn.toLowerCase().trim()));
            if (item.subOptions) item.subOptions.forEach(sub => set.add(sub.toLowerCase().trim()));
        });
        return set;
    }, []);

    const customFacilities = useMemo(() => {
        return facilities.filter(f => !allConfiguredPresets.has(f.toLowerCase().trim()));
    }, [facilities, allConfiguredPresets]);

    const checkIsActive = (item: PublicFacilityItemDef) => {
        const lowerLabel = item.label.toLowerCase().trim();
        return facilities.some(f => {
            const nf = f.toLowerCase().trim();
            if (nf === lowerLabel) return true;
            if (item.synonyms?.some(syn => nf === syn)) return true;
            if (item.subOptions?.some(sub => sub.toLowerCase().trim() === nf)) return true;
            return false;
        });
    };

    const toggleItem = (item: PublicFacilityItemDef) => {
        const active = checkIsActive(item);
        if (active) {
            // Nonaktifkan grup secara bersih
            const toRemove = new Set<string>([
                item.label.toLowerCase().trim(),
                ...(item.synonyms || []).map(s => s.toLowerCase().trim()),
                ...(item.subOptions || []).map(s => s.toLowerCase().trim())
            ]);
            onChange(facilities.filter(f => !toRemove.has(f.toLowerCase().trim())));
        } else {
            // Aktifkan grup tanpa mencentang sub-opsi apapun secara otomatis
            const toAdd = [item.label];
            onChange([...facilities, ...toAdd]);
        }
    };

    const toggleSubOption = (sub: string, parentLabel: string) => {
        let current = [...facilities];
        const lowerSub = sub.toLowerCase().trim();
        if (current.some(f => f.toLowerCase().trim() === lowerSub)) {
            current = current.filter(f => f.toLowerCase().trim() !== lowerSub);
        } else {
            if (!current.some(f => f.toLowerCase().trim() === parentLabel.toLowerCase().trim())) {
                current.push(parentLabel);
            }
            // Saklar eksklusif WC: Kloset Duduk vs Kloset Jongkok (tidak mungkin bersamaan)
            if (lowerSub.includes('duduk')) {
                current = current.filter(f => !f.toLowerCase().includes('jongkok'));
            } else if (lowerSub.includes('jongkok')) {
                current = current.filter(f => !f.toLowerCase().includes('duduk'));
            }
            current.push(sub);
        }
        onChange(current);
    };

    const addSubCustom = (itemId: string, parentLabel: string) => {
        const val = (subCustomInputs[itemId] || '').trim();
        if (!val) return;
        let current = [...facilities];
        if (!current.some(f => f.toLowerCase().trim() === parentLabel.toLowerCase().trim())) {
            current.push(parentLabel);
        }
        if (!current.some(f => f.toLowerCase().trim() === val.toLowerCase())) {
            current.push(val);
        }
        onChange(current);
        setSubCustomInputs(prev => ({ ...prev, [itemId]: '' }));
    };

    const addCustomFacility = () => {
        const val = customInput.trim();
        if (!val || facilities.some(f => f.toLowerCase().trim() === val.toLowerCase())) return;
        onChange([...facilities, val]);
        setCustomInput('');
    };

    const removeCustomFacility = (target: string) => {
        onChange(facilities.filter(f => f !== target));
    };

    return (
        <div className="flex flex-col gap-3">
            {/* Grid 2 Kolom Bersih & Ringkas Bebas Teks Terpotong */}
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {ALL_PUBLIC_FACILITIES.map(item => {
                    const isChecked = checkIsActive(item);

                    return (
                        <React.Fragment key={item.label}>
                            {/* Checkbox Card Ringkas */}
                            <label className={`flex items-center gap-2 sm:gap-2.5 p-2 sm:p-2.5 min-h-[46px] border rounded-xl cursor-pointer transition-all ${
                                isChecked 
                                    ? 'border-orange-500 bg-orange-50/60 text-orange-950 font-bold shadow-xs ring-1 ring-orange-400/40' 
                                    : 'border-gray-200 bg-[#fbfbfc] text-gray-700 hover:border-orange-300 hover:bg-orange-50/20'
                            }`}>
                                <input 
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleItem(item)}
                                    className="rounded text-orange-500 focus:ring-orange-500 border-gray-300 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                />
                                <span className="text-base shrink-0">{item.icon}</span>
                                <span className="text-xs font-bold leading-snug break-words flex-1">{item.label}</span>
                            </label>

                            {/* Sub-Panel Inline Col-span-2 dengan Aksen Garis Kiri Ala Dashboard Agen */}
                            {item.hasSub && isChecked && item.subOptions && (
                                <div className="col-span-2 pl-4 sm:pl-5 border-l-2 border-orange-500 flex flex-col gap-2 bg-orange-50/40 p-3 rounded-r-xl animate-fadeIn my-0.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black text-orange-950 uppercase tracking-wider">
                                            Kelengkapan {item.label}:
                                        </span>
                                        <span className="text-[9px] font-bold text-orange-700/80">
                                            Pilih yang tersedia
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {item.subOptions.map(sub => {
                                            const isSubChecked = facilities.some(f => f.toLowerCase().trim() === sub.toLowerCase().trim());
                                            return (
                                                <label key={sub} className="flex items-center gap-2 cursor-pointer p-1 rounded-lg hover:bg-white/60 select-none">
                                                    <input 
                                                        type="checkbox"
                                                        checked={isSubChecked}
                                                        onChange={() => toggleSubOption(sub, item.label)}
                                                        className="rounded border-gray-300 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                                    />
                                                    <span className="text-xs text-gray-800 font-bold leading-snug break-words flex-1">{sub}</span>
                                                </label>
                                            );
                                        })}
                                    </div>

                                    {/* Input Tambah Sub-Kelengkapan Kustom */}
                                    <div className="flex gap-1.5 mt-1 border-t border-orange-100/80 pt-2">
                                        <input 
                                            type="text" 
                                            value={subCustomInputs[item.id || item.label] || ''} 
                                            onChange={e => setSubCustomInputs({ ...subCustomInputs, [item.id || item.label]: e.target.value })} 
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSubCustom(item.id || item.label, item.label); } }}
                                            placeholder={`Tambah kelengkapan ${item.label.toLowerCase()}...`} 
                                            className="flex-grow min-w-0 h-8 px-2.5 border border-orange-200 rounded-lg text-xs bg-white outline-none text-gray-800 placeholder-gray-400 focus:border-orange-500"
                                        />
                                        <button 
                                            type="button"
                                            onClick={() => addSubCustom(item.id || item.label, item.label)}
                                            className="h-8 px-3.5 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-bold text-xs uppercase rounded-lg flex items-center justify-center transition-colors shadow-xs cursor-pointer shrink-0"
                                        >
                                            +
                                        </button>
                                    </div>
                                </div>
                            )}
                        </React.Fragment>
                    );
                })}
            </div>

            {/* Custom Facilities Badges */}
            {customFacilities.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                    {customFacilities.map(cf => (
                        <span key={cf} className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-100/80 text-orange-900 text-[10px] font-black rounded-lg border border-orange-200">
                            <span>{cf}</span>
                            <button 
                                type="button" 
                                onClick={() => removeCustomFacility(cf)}
                                className="hover:text-red-600 text-xs font-bold leading-none p-0.5 cursor-pointer"
                            >
                                &times;
                            </button>
                        </span>
                    ))}
                </div>
            )}

            {/* Input Tambah Fasilitas Umum Bebas */}
            <div className="flex gap-2 items-center pt-2 border-t border-dashed border-gray-200">
                <input 
                    type="text" 
                    value={customInput} 
                    onChange={e => setCustomInput(e.target.value)} 
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomFacility(); } }}
                    placeholder="Tambah fasilitas umum lainnya (misal: Kolam Renang, Rooftop, Gym)..." 
                    className="flex-grow min-w-0 h-9 px-3 border border-gray-200 rounded-xl text-xs bg-white outline-none text-gray-800 placeholder-gray-400 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 transition-all"
                />
                <button 
                    type="button"
                    onClick={addCustomFacility}
                    disabled={!customInput.trim()}
                    className="h-9 px-4 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center justify-center transition-all shadow-xs disabled:opacity-40 cursor-pointer shrink-0"
                >
                    + Tambah
                </button>
            </div>
        </div>
    );
};

const HierarchicalRoomFacilityInput: React.FC<{
    room: RoomType;
    roomIndex: number;
    onUpdateRoom: (updatedRoom: RoomType) => void;
}> = ({ room, roomIndex, onUpdateRoom }) => {
    const [customRoomInput, setCustomRoomInput] = useState('');
    const [customBathroomInput, setCustomBathroomInput] = useState('');
    const [customKitchenInput, setCustomKitchenInput] = useState('');

    const currentRoomFacilities = room.roomFacilities || [];
    const currentBathroomFacilities = room.bathroomFacilities || [];
    const currentKitchenFacilities = room.kitchenFacilities || [];

    const isKosongan = currentRoomFacilities.includes('Kosongan (Tanpa Perabot)');

    const isInsideBath = currentBathroomFacilities.includes('Kamar Mandi Dalam') || currentRoomFacilities.includes('Kamar Mandi Dalam');
    const isOutsideBath = currentBathroomFacilities.includes('Kamar Mandi Luar') || currentRoomFacilities.includes('Kamar Mandi Luar');
    const isInsideKitchen = currentRoomFacilities.includes('Dapur Dalam');

    // Preset labels set to identify custom tags
    const knownPresets = useMemo(() => {
        const set = new Set<string>();
        ALL_ROOM_FACILITY_PRESETS.forEach(p => set.add(p.label.toLowerCase().trim()));
        set.add('kasur');
        set.add('lemari');
        set.add('lemari pakaian');
        set.add('meja belajar');
        set.add('kursi');
        set.add('ac');
        set.add('kipas angin');
        set.add('tv');
        set.add('water heater');
        set.add('jendela');
        set.add('jendela luar');
        set.add('ventilasi');
        set.add('balkon');
        set.add('kulkas mini');
        set.add('kamar mandi dalam');
        set.add('kamar mandi luar');
        set.add('dapur dalam');
        set.add('kosongan (tanpa perabot)');
        return set;
    }, []);

    const customRoomTags = useMemo(() => {
        return currentRoomFacilities.filter(f => !knownPresets.has(f.toLowerCase().trim()));
    }, [currentRoomFacilities, knownPresets]);

    // Handle Kosongan toggle
    const handleSetKosongan = (kosongan: boolean) => {
        let updatedRoomFacs = [...currentRoomFacilities];
        if (kosongan) {
            const perabotNames = ALL_ROOM_FACILITY_PRESETS.filter(p => p.isPerabot).map(p => p.label.toLowerCase());
            updatedRoomFacs = updatedRoomFacs.filter(f => !perabotNames.includes(f.toLowerCase()) && !['kasur', 'lemari', 'meja belajar', 'kursi', 'ac', 'kipas angin', 'tv', 'water heater', 'kulkas mini'].includes(f.toLowerCase()));
            if (!updatedRoomFacs.includes('Kosongan (Tanpa Perabot)')) {
                updatedRoomFacs.push('Kosongan (Tanpa Perabot)');
            }
        } else {
            updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Kosongan (Tanpa Perabot)');
        }
        onUpdateRoom({
            ...room,
            roomFacilities: updatedRoomFacs
        });
    };

    // Handle Main Facility Toggle
    const handleToggleFacility = (label: string) => {
        let updatedRoomFacs = [...currentRoomFacilities];
        let updatedBathFacs = [...currentBathroomFacilities];
        let updatedKitchenFacs = [...currentKitchenFacilities];

        if (label === 'Kamar Mandi Dalam') {
            if (isInsideBath) {
                // Nonaktifkan Kamar Mandi Dalam
                updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Kamar Mandi Dalam');
                updatedBathFacs = updatedBathFacs.filter(f => f !== 'Kamar Mandi Dalam');
                // Bersihkan sub-fasilitas kamar mandi dalam jika dinonaktifkan
                const bathSubSet = new Set(ROOM_BATHROOM_SUB_OPTIONS.map(o => o.label.toLowerCase()));
                updatedBathFacs = updatedBathFacs.filter(b => !bathSubSet.has(b.toLowerCase().trim()));
            } else {
                // Aktifkan Kamar Mandi Dalam & nonaktifkan Kamar Mandi Luar
                if (!updatedRoomFacs.includes('Kamar Mandi Dalam')) updatedRoomFacs.push('Kamar Mandi Dalam');
                updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Kamar Mandi Luar');
                
                updatedBathFacs = updatedBathFacs.filter(f => f !== 'Kamar Mandi Luar');
                if (!updatedBathFacs.includes('Kamar Mandi Dalam')) updatedBathFacs.unshift('Kamar Mandi Dalam');
            }
        } else if (label === 'Kamar Mandi Luar') {
            if (isOutsideBath) {
                // Nonaktifkan Kamar Mandi Luar
                updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Kamar Mandi Luar');
                updatedBathFacs = updatedBathFacs.filter(f => f !== 'Kamar Mandi Luar');
            } else {
                // Aktifkan Kamar Mandi Luar & nonaktifkan Kamar Mandi Dalam
                if (!updatedRoomFacs.includes('Kamar Mandi Luar')) updatedRoomFacs.push('Kamar Mandi Luar');
                updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Kamar Mandi Dalam');
                updatedBathFacs = ['Kamar Mandi Luar'];
            }
        } else if (label === 'Dapur Dalam') {
            if (isInsideKitchen) {
                // Nonaktifkan Dapur Dalam
                updatedRoomFacs = updatedRoomFacs.filter(f => f !== 'Dapur Dalam');
                updatedKitchenFacs = [];
            } else {
                // Aktifkan Dapur Dalam
                if (!updatedRoomFacs.includes('Dapur Dalam')) updatedRoomFacs.push('Dapur Dalam');
            }
        } else {
            // Fasilitas umum / perabot kamar
            const lowerLabel = label.toLowerCase();
            const exists = updatedRoomFacs.some(f => f.toLowerCase() === lowerLabel);
            if (exists) {
                updatedRoomFacs = updatedRoomFacs.filter(f => f.toLowerCase() !== lowerLabel);
            } else {
                updatedRoomFacs.push(label);
            }
        }

        onUpdateRoom({
            ...room,
            roomFacilities: updatedRoomFacs,
            bathroomFacilities: updatedBathFacs,
            kitchenFacilities: updatedKitchenFacs
        });
    };

    // Sub Bathroom Toggle (dengan saklar eksklusif Kloset Duduk vs Kloset Jongkok)
    const handleToggleBathroomSub = (subLabel: string) => {
        let updatedBath = [...currentBathroomFacilities];
        const lower = subLabel.toLowerCase().trim();
        if (updatedBath.some(b => b.toLowerCase().trim() === lower)) {
            updatedBath = updatedBath.filter(b => b.toLowerCase().trim() !== lower);
        } else {
            // Saklar eksklusif WC: Kloset Duduk vs Kloset Jongkok
            if (lower.includes('duduk')) {
                updatedBath = updatedBath.filter(b => !b.toLowerCase().includes('jongkok'));
            } else if (lower.includes('jongkok')) {
                updatedBath = updatedBath.filter(b => !b.toLowerCase().includes('duduk'));
            }
            updatedBath.push(subLabel);
        }
        onUpdateRoom({
            ...room,
            bathroomFacilities: updatedBath
        });
    };

    // Sub Kitchen Toggle
    const handleToggleKitchenSub = (subLabel: string) => {
        let updatedKitchen = [...currentKitchenFacilities];
        if (updatedKitchen.includes(subLabel)) {
            updatedKitchen = updatedKitchen.filter(k => k !== subLabel);
        } else {
            updatedKitchen.push(subLabel);
        }
        onUpdateRoom({
            ...room,
            kitchenFacilities: updatedKitchen
        });
    };

    return (
        <div className="space-y-3.5">
            {/* Quick Switch: Kosongan vs Furnished */}
            <div className="flex bg-gray-100 p-1 rounded-2xl gap-1 border border-gray-200/80">
                <button
                    type="button"
                    onClick={() => handleSetKosongan(true)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs uppercase tracking-wider font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        isKosongan
                            ? 'bg-amber-500 text-white shadow-xs scale-[1.01]'
                            : 'text-gray-500 hover:text-gray-800'
                    }`}
                >
                    <AlertCircle size={14} className="shrink-0" />
                    <span>Kosongan (Tanpa Perabot)</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleSetKosongan(false)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs uppercase tracking-wider font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        !isKosongan
                            ? 'bg-orange-500 text-white shadow-xs scale-[1.01]'
                            : 'text-gray-500 hover:text-gray-800'
                    }`}
                >
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span>Furnished (Isian)</span>
                </button>
            </div>

            {/* Grid 2 Kolom Fasilitas Utama Kamar */}
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {ALL_ROOM_FACILITY_PRESETS.map(preset => {
                    const isChecked = (() => {
                        if (preset.label === 'Kamar Mandi Dalam') return isInsideBath;
                        if (preset.label === 'Kamar Mandi Luar') return isOutsideBath;
                        if (preset.label === 'Dapur Dalam') return isInsideKitchen;
                        return currentRoomFacilities.some(f => f.toLowerCase() === preset.label.toLowerCase() || (preset.label === 'Lemari Pakaian' && f.toLowerCase() === 'lemari') || (preset.label === 'Jendela Luar' && f.toLowerCase() === 'jendela'));
                    })();

                    const isDisabled = preset.isPerabot && isKosongan;

                    return (
                        <React.Fragment key={preset.label}>
                            <label
                                className={`flex items-center gap-2.5 p-2.5 sm:p-3 border rounded-xl cursor-pointer transition-all select-none ${
                                    isDisabled
                                        ? 'opacity-40 bg-gray-50 border-gray-200 pointer-events-none'
                                        : isChecked
                                            ? 'border-orange-500 bg-orange-50/60 text-orange-950 font-bold shadow-xs ring-1 ring-orange-400/40'
                                            : 'border-gray-200 bg-[#fbfbfc] text-gray-700 hover:border-orange-300 hover:bg-orange-50/20'
                                }`}
                            >
                                <input
                                    type="checkbox"
                                    checked={isChecked && !isDisabled}
                                    disabled={isDisabled}
                                    onChange={() => handleToggleFacility(preset.label)}
                                    className="rounded border-gray-300 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                />
                                <span className="text-base shrink-0">{preset.icon}</span>
                                <span className="text-xs font-bold leading-snug break-words flex-1 min-w-0">{preset.label}</span>
                            </label>

                            {/* Sub Panel Inline: Kamar Mandi Dalam */}
                            {preset.label === 'Kamar Mandi Dalam' && isChecked && (
                                <div className="col-span-2 pl-4 sm:pl-5 border-l-2 border-orange-500 flex flex-col gap-2.5 bg-orange-50/40 p-3 sm:p-3.5 rounded-r-2xl animate-fadeIn">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black text-orange-950 uppercase tracking-wider flex items-center gap-1.5">
                                            <span>🚿</span> Kelengkapan Kamar Mandi Dalam:
                                        </span>
                                        <span className="text-[9px] font-bold text-orange-700/80">
                                            Pilih yang tersedia
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {ROOM_BATHROOM_SUB_OPTIONS.map(opt => {
                                            const subActive = currentBathroomFacilities.some(b => b.toLowerCase() === opt.label.toLowerCase());
                                            return (
                                                <label key={opt.label} className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-white/60 select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={subActive}
                                                        onChange={() => handleToggleBathroomSub(opt.label)}
                                                        className="rounded border-gray-300 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                                    />
                                                    <span className="text-sm shrink-0">{opt.icon}</span>
                                                    <span className="text-xs text-gray-800 font-bold leading-snug break-words flex-1 min-w-0">{opt.label}</span>
                                                </label>
                                            );
                                        })}
                                    </div>

                                    {/* Custom bathroom tags */}
                                    {(() => {
                                        const knownBath = new Set(ROOM_BATHROOM_SUB_OPTIONS.map(o => o.label.toLowerCase()));
                                        knownBath.add('kamar mandi dalam');
                                        knownBath.add('kamar mandi luar');
                                        const customs = currentBathroomFacilities.filter(b => !knownBath.has(b.toLowerCase().trim()));
                                        if (customs.length === 0) return null;
                                        return (
                                            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-orange-100">
                                                {customs.map(c => (
                                                    <span key={c} className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-orange-100 text-orange-950 text-[10px] font-bold rounded-lg border border-orange-200">
                                                        <span>{c}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleBathroomSub(c)}
                                                            className="hover:text-red-600 font-black text-xs cursor-pointer"
                                                        >
                                                            &times;
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        );
                                    })()}

                                    {/* Custom bathroom input adder */}
                                    <div className="flex gap-2 items-center pt-1 border-t border-orange-100">
                                        <input
                                            type="text"
                                            value={customBathroomInput}
                                            onChange={e => setCustomBathroomInput(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    const val = customBathroomInput.trim();
                                                    if (!val) return;
                                                    if (!currentBathroomFacilities.some(b => b.toLowerCase() === val.toLowerCase())) {
                                                        handleToggleBathroomSub(val);
                                                    }
                                                    setCustomBathroomInput('');
                                                }
                                            }}
                                            placeholder="Tambah kelengkapan WC..."
                                            className="flex-grow h-8 px-2.5 border border-orange-200 rounded-lg text-xs bg-white outline-none text-gray-800 focus:border-orange-500"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const val = customBathroomInput.trim();
                                                if (!val) return;
                                                if (!currentBathroomFacilities.some(b => b.toLowerCase() === val.toLowerCase())) {
                                                    handleToggleBathroomSub(val);
                                                }
                                                setCustomBathroomInput('');
                                            }}
                                            disabled={!customBathroomInput.trim()}
                                            className="h-8 px-3 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded-lg disabled:opacity-40 cursor-pointer"
                                        >
                                            +
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Sub Panel Inline: Dapur Dalam */}
                            {preset.label === 'Dapur Dalam' && isChecked && (
                                <div className="col-span-2 pl-4 sm:pl-5 border-l-2 border-orange-500 flex flex-col gap-2.5 bg-orange-50/40 p-3 sm:p-3.5 rounded-r-2xl animate-fadeIn">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black text-orange-950 uppercase tracking-wider flex items-center gap-1.5">
                                            <span>🍳</span> Kelengkapan Dapur Dalam:
                                        </span>
                                        <span className="text-[9px] font-bold text-orange-700/80">
                                            Pilih yang tersedia
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {ROOM_KITCHEN_SUB_OPTIONS.map(opt => {
                                            const subActive = currentKitchenFacilities.some(k => k.toLowerCase() === opt.label.toLowerCase());
                                            return (
                                                <label key={opt.label} className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-white/60 select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={subActive}
                                                        onChange={() => handleToggleKitchenSub(opt.label)}
                                                        className="rounded border-gray-300 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                                    />
                                                    <span className="text-sm shrink-0">{opt.icon}</span>
                                                    <span className="text-xs text-gray-800 font-bold leading-snug break-words flex-1 min-w-0">{opt.label}</span>
                                                </label>
                                            );
                                        })}
                                    </div>

                                    {/* Custom kitchen tags */}
                                    {(() => {
                                        const knownKitchen = new Set(ROOM_KITCHEN_SUB_OPTIONS.map(o => o.label.toLowerCase()));
                                        const customs = currentKitchenFacilities.filter(k => !knownKitchen.has(k.toLowerCase().trim()));
                                        if (customs.length === 0) return null;
                                        return (
                                            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-orange-100">
                                                {customs.map(c => (
                                                    <span key={c} className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-orange-100 text-orange-950 text-[10px] font-bold rounded-lg border border-orange-200">
                                                        <span>{c}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleKitchenSub(c)}
                                                            className="hover:text-red-600 font-black text-xs cursor-pointer"
                                                        >
                                                            &times;
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        );
                                    })()}

                                    {/* Custom kitchen input adder */}
                                    <div className="flex gap-2 items-center pt-1 border-t border-orange-100">
                                        <input
                                            type="text"
                                            value={customKitchenInput}
                                            onChange={e => setCustomKitchenInput(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    const val = customKitchenInput.trim();
                                                    if (!val) return;
                                                    if (!currentKitchenFacilities.some(k => k.toLowerCase() === val.toLowerCase())) {
                                                        handleToggleKitchenSub(val);
                                                    }
                                                    setCustomKitchenInput('');
                                                }
                                            }}
                                            placeholder="Tambah kelengkapan dapur..."
                                            className="flex-grow h-8 px-2.5 border border-orange-200 rounded-lg text-xs bg-white outline-none text-gray-800 focus:border-orange-500"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const val = customKitchenInput.trim();
                                                if (!val) return;
                                                if (!currentKitchenFacilities.some(k => k.toLowerCase() === val.toLowerCase())) {
                                                    handleToggleKitchenSub(val);
                                                }
                                                setCustomKitchenInput('');
                                            }}
                                            disabled={!customKitchenInput.trim()}
                                            className="h-8 px-3 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded-lg disabled:opacity-40 cursor-pointer"
                                        >
                                            +
                                        </button>
                                    </div>
                                </div>
                            )}
                        </React.Fragment>
                    );
                })}
            </div>

            {/* Custom Room Facilities Badges */}
            {customRoomTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-gray-100">
                    {customRoomTags.map(tag => (
                        <span key={tag} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-orange-50 text-orange-950 text-xs font-bold rounded-lg border border-orange-200">
                            <span>{tag}</span>
                            <button
                                type="button"
                                onClick={() => {
                                    const updated = currentRoomFacilities.filter(f => f.toLowerCase() !== tag.toLowerCase());
                                    onUpdateRoom({ ...room, roomFacilities: updated });
                                }}
                                className="hover:text-red-600 font-black text-xs cursor-pointer"
                            >
                                &times;
                            </button>
                        </span>
                    ))}
                </div>
            )}

            {/* Input Tambah Fasilitas Kamar Kustom */}
            <div className="flex gap-2 items-center pt-1 border-t border-gray-100">
                <input
                    type="text"
                    value={customRoomInput}
                    onChange={e => setCustomRoomInput(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = customRoomInput.trim();
                            if (!val) return;
                            if (!currentRoomFacilities.some(f => f.toLowerCase() === val.toLowerCase())) {
                                onUpdateRoom({
                                    ...room,
                                    roomFacilities: [...currentRoomFacilities, val]
                                });
                            }
                            setCustomRoomInput('');
                        }
                    }}
                    placeholder="Tambah fasilitas kamar lainnya (misal: Sofa, Karpet, Cermin Rias)..."
                    className="flex-grow h-9 px-3 border border-gray-200 rounded-xl text-xs bg-gray-50 outline-none text-gray-800 placeholder-gray-400 focus:border-orange-500 focus:bg-white focus:ring-1 focus:ring-orange-200 transition-all"
                />
                <button
                    type="button"
                    onClick={() => {
                        const val = customRoomInput.trim();
                        if (!val) return;
                        if (!currentRoomFacilities.some(f => f.toLowerCase() === val.toLowerCase())) {
                            onUpdateRoom({
                                ...room,
                                roomFacilities: [...currentRoomFacilities, val]
                            });
                        }
                        setCustomRoomInput('');
                    }}
                    disabled={!customRoomInput.trim()}
                    className="h-9 px-3.5 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center justify-center transition-all shadow-xs disabled:opacity-40 cursor-pointer shrink-0"
                >
                    + Tambah
                </button>
            </div>
        </div>
    );
};

// ── Custom Facility Input ──────────────────────────────────────────────────────
const FacilityInput: React.FC<{
    selected: string[];
    presets: string[];
    onToggle: (f: string) => void;
    onAdd: (f: string) => void;
    onRemove: (f: string) => void;
    placeholder?: string;
}> = ({ selected, presets, onToggle, onAdd, onRemove, placeholder }) => {
    const [custom, setCustom] = useState('');
    const customFacilities = selected.filter(f => !presets.includes(f));

    const addCustom = () => {
        const val = custom.trim();
        if (!val || selected.includes(val)) return;
        onAdd(val);
        setCustom('');
    };

    return (
        <div className="space-y-3">
            {/* Preset chips */}
            <div className="flex flex-wrap gap-2">
                {presets.map(f => (
                    <ChipToggle key={f} label={f} active={selected.includes(f)} onClick={() => onToggle(f)} />
                ))}
            </div>

            {/* Custom entries */}
            {customFacilities.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                    <p className="w-full text-[9px] font-black text-gray-400 uppercase tracking-widest">Fasilitas Custom</p>
                    {customFacilities.map(f => (
                        <span key={f} className="h-9 pl-4 pr-2 rounded-full text-xs font-bold border bg-blue-500 text-white border-blue-500 shadow-sm flex items-center gap-2">
                            {f}
                            <button type="button" onClick={() => onRemove(f)} className="w-4 h-4 bg-white/20 rounded-full flex items-center justify-center hover:bg-white/40 transition-colors">
                                <X size={9} />
                            </button>
                        </span>
                    ))}
                </div>
            )}

            {/* Custom input */}
            <div className="flex gap-2 items-center border-t border-dashed border-gray-200 pt-3">
                <div className="relative flex-1">
                    <Plus size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        placeholder={placeholder || 'Tambah fasilitas lain...'}
                        value={custom}
                        onChange={e => setCustom(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
                        className="w-full h-10 bg-gray-50 border border-gray-200 rounded-full text-xs font-medium text-gray-900 pl-9 pr-4 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all"
                    />
                </div>
                <button
                    type="button"
                    onClick={addCustom}
                    disabled={!custom.trim()}
                    className="h-10 px-4 bg-orange-500 text-white rounded-full text-xs font-bold disabled:opacity-40 hover:bg-orange-600 transition-colors shrink-0"
                >
                    Tambah
                </button>
            </div>
        </div>
    );
};

// ── DRAFT STORAGE HELPERS ───────────────────────────────────────────────────
const getDraftStorageKey = (userId?: string) => `ruangsinggah_kost_form_draft_${userId || 'default'}`;

// ── HELPER KATEGORI FOTO AKTIF (Digunakan untuk Render Langkah 5 & Validasi Ketat) ──
const computeActivePhotoCategories = (
    currentForm: typeof initialForm,
    userCustomCats: string[] = [],
    userCustomRoomCats: Record<string, string[]> = {}
): PublicPhotoCategoryDef[] => {
    // 1. Kategori Area Umum Pokok (Selalu Ada)
    const categories: PublicPhotoCategoryDef[] = [
        { id: 'Bangunan Depan', label: 'Bangunan Depan (Fasad)', desc: 'Tampak depan gedung & jalan akses kost', required: true },
        { id: 'Koridor', label: 'Koridor & Akses Masuk', desc: 'Lorong antar kamar, tangga, atau pintu masuk utama' },
        { id: 'Lingkungan', label: 'Lingkungan Sekitar', desc: 'Suasana jalan dan lingkungan di sekitar kost' },
    ];

    // 2. Kategori Area Umum Dinamis (HANYA jika Fasilitas Utama yang Bersangkutan Dicentang)
    const currentFacilities = currentForm.facilities || [];

    // A. Area Parkir: aktif jika "Area Parkir" atau sub-opsinya dipilih
    const hasParking = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'area parkir' || lower === 'parkir' || lower.startsWith('parkir ');
    });
    if (hasParking) {
        categories.push({ id: 'Area Parkir', label: 'Area Parkir', desc: 'Tempat parkir motor atau mobil penghuni' });
    }

    // B. Dapur Bersama: aktif jika fasilitas utama "Dapur Bersama" dipilih
    const hasKitchen = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'dapur bersama' || lower === 'dapur' || lower === 'dapur umum';
    });
    if (hasKitchen) {
        categories.push({ id: 'Dapur Bersama', label: 'Dapur Bersama', desc: 'Area memasak bersama, wastafel, & kompor' });
    }

    // C. WC Umum: aktif jika fasilitas utama "WC Umum" atau "Kamar Mandi Luar" dipilih
    const hasPublicBath = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'wc umum' || lower === 'toilet umum' || lower === 'wc luar' || lower === 'kamar mandi luar';
    });
    if (hasPublicBath) {
        categories.push({ id: 'WC Umum', label: 'WC Umum / Luar', desc: 'Kamar mandi luar untuk fasilitas bersama' });
    }

    // D. Ruang Tamu: HANYA aktif jika fasilitas utama "Ruang Tamu" dipilih secara eksplisit
    const hasLivingRoom = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'ruang tamu' || lower === 'ruang santai' || lower === 'lobby';
    });
    if (hasLivingRoom) {
        categories.push({ id: 'Ruang Tamu', label: 'Ruang Tamu & Bersama', desc: 'Ruang santai atau ruang tamu penerima kunjungan' });
    }

    // E. Area Laundry & Jemuran: HANYA aktif jika fasilitas utama "Laundry" atau "Area Jemuran" dipilih secara eksplisit
    const hasLaundry = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'laundry' || lower === 'area jemuran' || lower === 'jemuran' || lower === 'tempat jemuran';
    });
    if (hasLaundry) {
        categories.push({ id: 'Area Laundry', label: 'Area Laundry & Jemuran', desc: 'Tempat mencuci dan menjemur pakaian' });
    }

    // F. Mushola: aktif jika fasilitas "Mushola" dipilih
    const hasMushola = currentFacilities.some(f => {
        const lower = f.toLowerCase().trim();
        return lower === 'mushola' || lower === 'musholla' || lower === 'surau';
    });
    if (hasMushola) {
        categories.push({ id: 'Mushola', label: 'Mushola', desc: 'Fasilitas ibadah mushola bersama' });
    }

    // Kumpulan seluruh fasilitas standar dan sub-opsi kelengkapan agar tidak bocor menjadi kategori foto kustom
    const knownStandardFacilities = new Set<string>([
        // Fasilitas utama
        'wifi', 'area parkir', 'parkir', 'dapur bersama', 'dapur', 'wc umum', 'toilet umum', 
        'ruang tamu', 'cctv', 'laundry', 'mushola', 'area jemuran', 'jemuran', 'security 24 jam', 
        'akses 24 jam', 'lift', 'cleaning service',
        // Sub-opsi parkir
        'parkir motor', 'parkir mobil', 'parkir sepeda',
        // Sub-opsi dapur (jangan biarkan "Wastafel Cuci Piring" atau "Kulkas Bersama" bocor jadi kategori foto)
        'kompor', 'kulkas bersama', 'kulkas', 'dispenser air', 'dispenser', 'wastafel cuci piring', 
        'peralatan masak', 'meja makan bersama', 'meja makan',
        // Sub-opsi WC umum
        'kloset duduk', 'kloset jongkok', 'shower', 'wastafel'
    ]);

    // Fasilitas umum kustom murni (yang benar-benar diketik manual oleh mitra)
    const customGeneralFacilities = currentFacilities.filter(f => !knownStandardFacilities.has(f.toLowerCase().trim()));
    customGeneralFacilities.forEach(cg => {
        if (!categories.some(c => c.id.toLowerCase() === cg.toLowerCase())) {
            categories.push({ id: cg, label: cg, desc: `Dokumentasi fasilitas ${cg}`, isCustom: true });
        }
    });

    // Tambahkan kategori kustom tambahan dari user jika ada
    userCustomCats.forEach(cc => {
        if (!categories.some(c => c.id.toLowerCase() === cc.toLowerCase())) {
            categories.push({ id: cc, label: cc, desc: `Foto area ${cc} properti`, isCustom: true });
        }
    });

    // 3. Kategori Kamar Dinamis (Berdasarkan Tipe Kamar & Fasilitasnya di Langkah 3 & 4)
    (currentForm.roomTypes || []).forEach((room, ri) => {
        const roomName = room.name || `Tipe Kamar ${ri + 1}`;
        categories.push({
            id: `Kamar: ${roomName}`,
            label: `Kamar: ${roomName}`,
            desc: `Foto interior tempat tidur & suasana ${roomName}`,
            required: true,
            isRoom: true,
            roomName: roomName
        });

        // Cek jika tipe kamar ini punya kamar mandi dalam (Wajib foto sesuai standar industri)
        const hasInsideBath = (room.bathroomFacilities || []).some((f: string) => /dalam/i.test(f)) || (room.roomFacilities || []).some((f: string) => /kamar mandi dalam/i.test(f));
        if (hasInsideBath) {
            categories.push({
                id: `Kamar Mandi: ${roomName}`,
                label: `KM Dalam: ${roomName}`,
                desc: `Foto kamar mandi dalam untuk ${roomName}`,
                required: true,
                isRoom: true,
                roomName: roomName
            });
        }

        // Cek jika tipe kamar ini punya dapur dalam
        const hasInsideKitchen = (room.roomFacilities || []).some((f: string) => /dapur dalam/i.test(f));
        if (hasInsideKitchen) {
            categories.push({
                id: `Dapur Dalam: ${roomName}`,
                label: `Dapur Dalam: ${roomName}`,
                desc: `Foto area dapur dalam untuk ${roomName}`,
                isRoom: true,
                roomName: roomName
            });
        }

        // Sub-Kategori Kustom khusus tipe kamar ini
        const roomCustoms = userCustomRoomCats[roomName] || [];
        roomCustoms.forEach(subCat => {
            const catId = `Kamar: ${roomName} - ${subCat}`;
            if (!categories.some(c => c.id.toLowerCase() === catId.toLowerCase())) {
                categories.push({
                    id: catId,
                    label: `${subCat} (${roomName})`,
                    desc: `Foto ${subCat} khusus untuk ${roomName}`,
                    isRoom: true,
                    roomName: roomName,
                    isCustom: true,
                    subCategoryName: subCat
                });
            }
        });
    });

    return categories;
};

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
const extractKostInitialForm = (editingKost: Kost): Partial<Kost> => {
    const selfListingImages = Array.isArray(editingKost.metadata?.self_listing_images) && editingKost.metadata.self_listing_images.length > 0
        ? editingKost.metadata.self_listing_images
        : null;
    const selfListingPhotosMeta = Array.isArray(editingKost.metadata?.self_listing_photos_meta) && editingKost.metadata.self_listing_photos_meta.length > 0
        ? editingKost.metadata.self_listing_photos_meta
        : null;
    const selfListingRoomTypes = Array.isArray(editingKost.metadata?.self_listing_room_types) && editingKost.metadata.self_listing_room_types.length > 0
        ? editingKost.metadata.self_listing_room_types
        : null;
    const selfListingFacilities = Array.isArray(editingKost.metadata?.self_listing_facilities) && editingKost.metadata.self_listing_facilities.length > 0
        ? editingKost.metadata.self_listing_facilities
        : null;

    const loadedImages = (editingKost.imageUrls && editingKost.imageUrls.length > 0)
        ? editingKost.imageUrls
        : (selfListingImages || []);

    const loadedPhotosMeta = (editingKost.photosMeta && editingKost.photosMeta.length > 0)
        ? editingKost.photosMeta
        : (selfListingPhotosMeta || (loadedImages.length > 0 ? loadedImages.map((img: any) => typeof img === 'string' ? { original: img, url: img } : img) : []));

    const loadedRoomTypes = (editingKost.roomTypes && editingKost.roomTypes.length > 0)
        ? editingKost.roomTypes
        : (selfListingRoomTypes || []);

    const loadedFacilities = (editingKost.facilities && editingKost.facilities.length > 0)
        ? editingKost.facilities
        : (selfListingFacilities || []);

    return {
        ...initialForm,
        ...editingKost,
        imageUrls: loadedImages,
        photosMeta: loadedPhotosMeta,
        roomTypes: loadedRoomTypes,
        facilities: loadedFacilities
    };
};

const sanitizeLoadedForm = (formObj: Partial<Kost>): Partial<Kost> => {
    const loadedForm = { ...formObj };
    const garbagePatterns = [
        'bimbel', 'bimbingan belajar', 'les ', 'kursus', 'training', 'kumon', 'gandhi',
        'study club', 'daycare', 'kindergarten', 'paud', 'tk ', 'taman kanak',
        'sd ', 'smp ', 'sma ', 'smk ', 'madrasah', 'driving school', 'kursus mengemudi',
        'english course', 'lpk ', 'balai latihan', 'rektorat', 'fakultas', 'dekanat',
        'prodi', 'jurusan', 'pintu ', 'gate ', 'danau ', 'gedung ', 'hall ', 'auditorium',
        'asrama', 'rusunawa', 'kantin', 'parkiran', 'full bright',
        'printer', 'service', 'servis', 'print', 'fotocopy', 'foto copy', 'percetakan', 'copy center',
        'cuci motor', 'cuci mobil', 'car wash', 'steam', 'bengkel', 'tambal ban', 'sparepart',
        'counter', 'konter', 'pulsa', 'cell', 'salon', 'barber'
    ];
    if (Array.isArray(loadedForm.campuses)) {
        loadedForm.campuses = loadedForm.campuses.filter((c: any) => {
            if (!c || !c.name) return false;
            const lower = c.name.toLowerCase();
            return !garbagePatterns.some(p => lower.includes(p));
        });
    }
    if (Array.isArray(loadedForm.publicFacilities)) {
        loadedForm.publicFacilities = loadedForm.publicFacilities.filter((f: any) => {
            if (!f || !f.name) return false;
            const lower = f.name.toLowerCase();
            return !garbagePatterns.some(p => lower.includes(p));
        });
    }
    return loadedForm;
};

const KostFormMitra: React.FC<KostFormMitraProps> = ({ user, editingKost, onClose, onSuccess, freshStart = false }) => {
    const isEditing = Boolean(editingKost);
    const storageKey = useMemo(() => {
        const prefix = isEditing && editingKost?.id ? `kost_edit_draft_${editingKost.id}` : 'kost_form_draft';
        const effectiveUid = user?.id || (user as any)?.uid;
        return effectiveUid ? `${prefix}_${effectiveUid}` : `${prefix}_guest`;
    }, [isEditing, editingKost?.id, user?.id, (user as any)?.uid]);

    const [step, setStep] = useState(() => {
        if (freshStart) return 0;
        try {
            const savedDraft = localStorage.getItem(storageKey);
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (typeof parsed.step === 'number' && parsed.step >= 0 && parsed.step < STEPS.length) {
                    return parsed.step;
                }
            }
        } catch {}
        return 0;
    });

    // ── Background Pre-Warming Engine AI Banner Detection & Google Maps SDK ──
    useEffect(() => {
        warmUpBannerDetectionEngine();
        loadGoogleMapsScript().catch(() => {});
    }, []);

    useEffect(() => {
        if (step === 4) { // Langkah 5: Foto
            warmUpBannerDetectionEngine();
        }
    }, [step]);

    const [managementOption, setManagementOption] = useState<'none' | 'self' | 'kostmanager'>(() => {
        if (freshStart) return editingKost?.managed_by || 'self';
        try {
            const savedDraft = localStorage.getItem(storageKey);
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (parsed.managementOption) return parsed.managementOption;
            }
        } catch {}
        if (editingKost) return editingKost.managed_by || 'self';
        return 'self';
    });

    const [restoredDraftInfo, setRestoredDraftInfo] = useState<{ savedAt?: string; isEditDraft?: boolean } | null>(() => {
        if (freshStart) return null;
        try {
            const savedDraft = localStorage.getItem(storageKey);
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (isEditing) {
                    if (parsed.form && (parsed.form.title || parsed.form.facilities || parsed.step > 0 || (parsed.form.roomTypes && parsed.form.roomTypes.length > 0))) {
                        return { savedAt: parsed.lastSaved, isEditDraft: true };
                    }
                } else {
                    if (parsed.form && (parsed.form.title || parsed.form.address || parsed.form.price || parsed.step > 0)) {
                        return { savedAt: parsed.lastSaved, isEditDraft: false };
                    }
                }
            }
        } catch {}
        return null;
    });

    const [form, setForm] = useState<Partial<Kost>>(() => {
        if (freshStart) {
            return editingKost ? extractKostInitialForm(editingKost) : initialForm;
        }
        try {
            const savedDraft = localStorage.getItem(storageKey);
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (parsed.form && typeof parsed.form === 'object') {
                    const base = editingKost ? extractKostInitialForm(editingKost) : initialForm;
                    const loadedForm = { ...base, ...parsed.form };
                    return sanitizeLoadedForm(loadedForm);
                }
            }
        } catch {}

        if (editingKost) {
            return extractKostInitialForm(editingKost);
        }
        return initialForm;
    });

    const [newPhotoItems, setNewPhotoItems] = useState<NewPhotoItem[]>(() => {
        if (freshStart) return [];
        try {
            const savedDraft = localStorage.getItem(storageKey);
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (Array.isArray(parsed.draftPhotos)) {
                    return parsed.draftPhotos;
                }
            }
        } catch {}
        return [];
    });

    const [customCategories, setCustomCategories] = useState<string[]>(() => {
        if (!freshStart) {
            try {
                const savedDraft = localStorage.getItem(storageKey);
                if (savedDraft) {
                    const parsed = JSON.parse(savedDraft);
                    if (Array.isArray(parsed.customCategories)) {
                        return parsed.customCategories;
                    }
                }
            } catch {}
        }
        if (editingKost?.photoCategories && Array.isArray(editingKost.photoCategories)) {
            const knownStandardIds = new Set([
                'bangunan depan', 'fasad', 'koridor', 'area parkir', 'parkir', 'dapur bersama', 
                'ruang tamu', 'wc umum', 'toilet umum', 'lingkungan', 'fasilitas lainnya', 'area laundry', 'laundry', 'mushola'
            ]);
            return editingKost.photoCategories.filter(cat => {
                if (!cat) return false;
                const lower = cat.toLowerCase().trim();
                return (
                    !knownStandardIds.has(lower) && 
                    !cat.startsWith('Kamar: ') && 
                    !cat.startsWith('Kamar Mandi: ') && 
                    !cat.startsWith('Dapur Dalam: ')
                );
            });
        }
        return [];
    });

    const [customRoomCategories, setCustomRoomCategories] = useState<Record<string, string[]>>(() => {
        if (!freshStart) {
            try {
                const savedDraft = localStorage.getItem(storageKey);
                if (savedDraft) {
                    const parsed = JSON.parse(savedDraft);
                    if (parsed.customRoomCategories && typeof parsed.customRoomCategories === 'object') {
                        return parsed.customRoomCategories;
                    }
                }
            } catch {}
        }
        const result: Record<string, string[]> = {};
        if (editingKost?.photoCategories && Array.isArray(editingKost.photoCategories)) {
            editingKost.photoCategories.forEach(cat => {
                if (!cat) return;
                const match = cat.match(/^Kamar:\s*([^-]+?)\s*-\s*(.+)$/i);
                if (match) {
                    const rName = match[1].trim();
                    const subCat = match[2].trim();
                    if (!result[rName]) result[rName] = [];
                    if (!result[rName].includes(subCat)) {
                        result[rName].push(subCat);
                    }
                }
            });
        }
        return result;
    });

    const [roomSubCategoryInputs, setRoomSubCategoryInputs] = useState<Record<string, string>>({});
    const [newCategoryInput, setNewCategoryInput] = useState('');

    // ── Helper Manajemen Kategori Kustom (Fasilitas Umum & Sub-Kategori Kamar) ──
    const handleAddGeneralCategory = () => {
        const trimmed = newCategoryInput.trim();
        if (!trimmed) return;
        const allActive = computeActivePhotoCategories(form, customCategories, customRoomCategories);
        if (!customCategories.includes(trimmed) && !allActive.some(c => c.id.toLowerCase() === trimmed.toLowerCase())) {
            setCustomCategories(prev => [...prev, trimmed]);
        }
        setNewCategoryInput('');
    };

    const handleRemoveGeneralCategory = (catName: string) => {
        setCustomCategories(prev => prev.filter(c => c !== catName));
        setNewPhotoItems(prev => prev.filter(p => p.category !== catName));
    };

    const handleAddRoomSubCategory = (roomName: string) => {
        const inputVal = (roomSubCategoryInputs[roomName] || '').trim();
        if (!inputVal) return;
        const existingForRoom = customRoomCategories[roomName] || [];
        if (!existingForRoom.some(sc => sc.toLowerCase() === inputVal.toLowerCase())) {
            setCustomRoomCategories(prev => ({
                ...prev,
                [roomName]: [...(prev[roomName] || []), inputVal]
            }));
        }
        setRoomSubCategoryInputs(prev => ({
            ...prev,
            [roomName]: ''
        }));
    };

    const handleRemoveRoomSubCategory = (roomName: string, subCat: string) => {
        const catId = `Kamar: ${roomName} - ${subCat}`;
        setCustomRoomCategories(prev => ({
            ...prev,
            [roomName]: (prev[roomName] || []).filter(c => c !== subCat)
        }));
        setNewPhotoItems(prev => prev.filter(p => p.category !== catId));
    };
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [tempRule, setTempRule] = useState('');
    const [reScanningId, setReScanningId] = useState<string | null>(null);

    // ── Concurrency Queue Runner (Standar Industri: Max 2 Pemrosesan Paralel) ──
    const activeUploadsCountRef = useRef(0);
    const uploadTaskQueueRef = useRef<Array<() => Promise<void>>>([]);

    const runNextUploadTask = useCallback(() => {
        while (activeUploadsCountRef.current < 2 && uploadTaskQueueRef.current.length > 0) {
            const nextTask = uploadTaskQueueRef.current.shift();
            if (nextTask) {
                activeUploadsCountRef.current++;
                nextTask().finally(() => {
                    activeUploadsCountRef.current--;
                    runNextUploadTask();
                });
            }
        }
    }, []);

    const enqueuePhotoUploadTask = useCallback((task: () => Promise<void>) => {
        uploadTaskQueueRef.current.push(task);
        runNextUploadTask();
    }, [runNextUploadTask]);
    const [bannerNotice, setBannerNotice] = useState<string | null>(null);
    const [showSecurityExplanationModal, setShowSecurityExplanationModal] = useState<boolean>(false);
    
    // State sub-wizard pengisian kamar bertahap (Langkah 3)
    const [editingRoomIndex, setEditingRoomIndex] = useState<number | null>(null);
    const [roomSubStep, setRoomSubStep] = useState<1 | 2 | 3>(1);
    const [isCustomRoomName, setIsCustomRoomName] = useState<boolean>(false);
    const [draftRoom, setDraftRoom] = useState<RoomType>({
        name: '',
        size: '',
        price: 0,
        pricing: [],
        features: [],
        roomFacilities: [],
        bathroomFacilities: [],
        isAvailable: true,
        availableRoomCount: 1,
        maxOccupants: 0,
        additionalCostPerPerson: 0
    });
    const [hasExtraFee, setHasExtraFee] = useState<boolean | null>(null);
    const [isAdditionalFeeActive, setIsAdditionalFeeActive] = useState<boolean | null>(() => {
        if (!freshStart) {
            try {
                const savedDraft = localStorage.getItem(storageKey);
                if (savedDraft) {
                    const parsed = JSON.parse(savedDraft);
                    if (typeof parsed.isAdditionalFeeActive === 'boolean') {
                        return parsed.isAdditionalFeeActive;
                    }
                }
            } catch {}
        }
        if ((form.additionalFeePrice || 0) > 0 || Boolean(form.additionalFeeName && form.additionalFeeName.trim().length > 0)) {
            return true;
        }
        if (editingKost && form.additionalFeePrice === 0 && !form.additionalFeeName) {
            return false;
        }
        return null;
    });
    const [customCoveredFeeInput, setCustomCoveredFeeInput] = useState('');

    // Sinkronisasi otomatis status aktif jika ada data biaya tambahan dari form/draft
    useEffect(() => {
        if ((form.additionalFeePrice || 0) > 0 || (form.additionalFeeName && form.additionalFeeName.trim().length > 0)) {
            setIsAdditionalFeeActive(true);
        }
    }, [form.additionalFeePrice, form.additionalFeeName]);

    const isInitialMount = useRef(true);
    const formRef = useRef(form);
    const stepRef = useRef(step);
    const mgmtRef = useRef(managementOption);
    const photosRef = useRef(newPhotoItems);
    const isAdditionalFeeActiveRef = useRef(isAdditionalFeeActive);
    const customCategoriesRef = useRef(customCategories);
    const customRoomCategoriesRef = useRef(customRoomCategories);

    useEffect(() => { formRef.current = form; }, [form]);
    useEffect(() => { stepRef.current = step; }, [step]);
    useEffect(() => { mgmtRef.current = managementOption; }, [managementOption]);
    useEffect(() => { photosRef.current = newPhotoItems; }, [newPhotoItems]);
    useEffect(() => { isAdditionalFeeActiveRef.current = isAdditionalFeeActive; }, [isAdditionalFeeActive]);
    useEffect(() => { customCategoriesRef.current = customCategories; }, [customCategories]);
    useEffect(() => { customRoomCategoriesRef.current = customRoomCategories; }, [customRoomCategories]);

    // Instant save helper to guarantee reliable persistence without freshStart blocking
    const saveDraftDirect = useCallback((
        currentForm: Partial<Kost>, 
        currentStep: number, 
        currentMgmt: 'none' | 'self' | 'kostmanager', 
        photos: NewPhotoItem[],
        additionalFeeActiveState?: boolean | null
    ) => {
        try {
            const hasData = isEditing || 
                Boolean(currentForm.title && currentForm.title.trim()) || 
                Boolean(currentForm.address && currentForm.address.trim()) || 
                Boolean(currentForm.description && currentForm.description.trim()) || 
                Boolean(currentForm.city && currentForm.city.trim()) || 
                Boolean(currentForm.type) ||
                Boolean(currentForm.kostCategory) ||
                currentStep > 0 || 
                (currentForm.roomTypes && currentForm.roomTypes.length > 0) || 
                (currentForm.facilities && currentForm.facilities.length > 0) || 
                photos.length > 0;

            if (hasData) {
                const payload = {
                    form: currentForm,
                    step: currentStep,
                    managementOption: currentMgmt,
                    isEdit: isEditing,
                    isAdditionalFeeActive: additionalFeeActiveState !== undefined ? additionalFeeActiveState : isAdditionalFeeActiveRef.current,
                    customCategories: customCategoriesRef.current,
                    customRoomCategories: customRoomCategoriesRef.current,
                    draftPhotos: photos.map(p => ({
                        id: p.id,
                        preview: p.preview,
                        category: p.category,
                        caption: p.caption,
                        isBlurred: p.isBlurred,
                        storagePath: p.storagePath
                    })),
                    lastSaved: new Date().toISOString()
                };
                localStorage.setItem(storageKey, JSON.stringify(payload));
                window.dispatchEvent(new Event('kost_draft_updated'));
            }
        } catch (err) {
            console.warn('Gagal menyimpan draft kost ke localStorage:', err);
        }
    }, [isEditing, storageKey]);

    // Auto-save draft to localStorage whenever form, step, managementOption, or newPhotoItems change
    useEffect(() => {
        // Skip saving on initial mount to avoid overwriting with defaults prematurely
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }

        const timeoutId = setTimeout(() => {
            saveDraftDirect(form, step, managementOption, newPhotoItems, isAdditionalFeeActive);
        }, 400);

        return () => clearTimeout(timeoutId);
    }, [form, step, managementOption, newPhotoItems, isAdditionalFeeActive, customCategories, customRoomCategories, saveDraftDirect]);

    // Save draft instantly if user leaves, reloads (F5), or closes tab
    useEffect(() => {
        const handleUnload = () => {
            saveDraftDirect(formRef.current, stepRef.current, mgmtRef.current, photosRef.current, isAdditionalFeeActiveRef.current);
        };
        window.addEventListener('beforeunload', handleUnload);
        window.addEventListener('pagehide', handleUnload);
        return () => {
            window.removeEventListener('beforeunload', handleUnload);
            window.removeEventListener('pagehide', handleUnload);
        };
    }, [saveDraftDirect]);

    // Handle clear draft and start fresh for new listing
    const handleClearDraft = () => {
        try {
            const pathsToDelete = newPhotoItems.map(p => p.storagePath).filter(Boolean) as string[];
            if (pathsToDelete.length > 0) {
                deleteDraftPhotosFromStorage(pathsToDelete);
            }
            localStorage.removeItem(storageKey);
            window.dispatchEvent(new Event('kost_draft_updated'));
        } catch {}
        setNewPhotoItems([]);
        setForm(initialForm);
        setStep(0);
        setManagementOption('self');
        setRestoredDraftInfo(null);
        setIsAdditionalFeeActive(null);
        setError('');
        if (user) {
            setForm({
                ...initialForm,
                omnichannelContactName: user.displayName || user.name || '',
                omnichannelContactPhone: (user.phone || '').replace(/\D/g, '') || '',
                omnichannelContactType: 'owner',
                contactSelection: 'profile'
            });
        }
    };
    
    // Handle reset edit draft to database original values
    const handleResetToOriginal = async () => {
        if (!editingKost) return;
        const confirmed = await showConfirm({
            title: 'Reset ke Data Asli',
            message: 'Batalkan perubahan draft lokal dan kembalikan formulir ke data asli properti dari database?',
            confirmText: 'Ya, Reset Draft',
            variant: 'warning',
        });
        if (confirmed) {
            try {
                localStorage.removeItem(storageKey);
                window.dispatchEvent(new Event('kost_draft_updated'));
            } catch {}
            const originalForm = extractKostInitialForm(editingKost);
            setForm(originalForm);
            setStep(0);
            setNewPhotoItems([]);
            setRestoredDraftInfo(null);
            setError('');
            showToast.info('Formulir dikembalikan ke data asli.');
        }
    };

    const handleCloseWithSave = () => {
        saveDraftDirect(form, step, managementOption, newPhotoItems, isAdditionalFeeActive);
        onClose();
    };

    const handlePrevStep = () => {
        if (step > 0) {
            const prevStep = step - 1;
            saveDraftDirect(form, prevStep, managementOption, newPhotoItems, isAdditionalFeeActive);
            setStep(prevStep);
        }
    };
    
    // Auto-populate profile data if it's a new listing and source is profile
    useEffect(() => {
        if (!isEditing && user && !restoredDraftInfo) {
            setForm(prev => ({
                ...prev,
                omnichannelContactName: user.displayName || user.name || prev.omnichannelContactName,
                omnichannelContactPhone: (user.phone || '').replace(/\D/g, '') || prev.omnichannelContactPhone,
                omnichannelContactType: 'owner',
                contactSelection: 'profile'
            }));
        }
    }, [user, isEditing, restoredDraftInfo]);

    const upd = (key: keyof Kost, val: any) => setForm(prev => ({ ...prev, [key]: val }));

    const activeSteps = managementOption === 'kostmanager'
        ? STEPS.slice(0, 2) // Hanya Info & Lokasi
        : STEPS;

    const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
        const R = 6371; // Radius of the Earth in km
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const d = R * c;
        return parseFloat(d.toFixed(1));
    };

    const updateFacilityMode = (field: 'campuses' | 'publicFacilities', index: number, value: string) => {
        const arr = [...(form[field] || [])];
        const item = { ...arr[index], transportMode: value };
        if (item.lat && item.lng && form.location?.lat) {
            const km = calculateDistance(form.location.lat, form.location.lng, item.lat, item.lng);
            item.distance = `± ${km} KM`;
        }
        arr[index] = item;
        upd(field, arr);
    };

    const [activeMapPicker, setActiveMapPicker] = useState<{ field: 'campuses' | 'publicFacilities', index: number } | null>(null);

    // Helper untuk memperkaya landmark dengan durasi rute nyata Google Maps (DistanceMatrixService)
    const enrichLandmarksWithGoogleDistanceMatrix = useCallback((kostLat: number, kostLng: number, landmarks: any[]) => {
        if (!landmarks || landmarks.length === 0 || !kostLat || !kostLng) return;
        const google = (window as any).google;
        if (!google?.maps?.DistanceMatrixService) return;

        try {
            const service = new google.maps.DistanceMatrixService();
            const origin = new google.maps.LatLng(kostLat, kostLng);
            const validLandmarks = landmarks.filter(l => l && typeof l.lat === 'number' && typeof l.lng === 'number');
            if (validLandmarks.length === 0) return;

            const destinations = validLandmarks.map(l => new google.maps.LatLng(l.lat, l.lng));

            const fetchMatrix = (travelMode: any) => {
                return new Promise<{ status: string; response: any }>((resolve) => {
                    service.getDistanceMatrix(
                        {
                            origins: [origin],
                            destinations: destinations,
                            travelMode: travelMode,
                            unitSystem: google.maps.UnitSystem.METRIC,
                        },
                        (response: any, status: any) => {
                            resolve({ status, response });
                        }
                    );
                });
            };

            Promise.all([
                fetchMatrix(google.maps.TravelMode.DRIVING),
                fetchMatrix(google.maps.TravelMode.WALKING)
            ]).then(([drivingRes, walkingRes]) => {
                const drivingElements = (drivingRes.status === 'OK' && drivingRes.response?.rows?.[0]?.elements) ? drivingRes.response.rows[0].elements : [];
                const walkingElements = (walkingRes.status === 'OK' && walkingRes.response?.rows?.[0]?.elements) ? walkingRes.response.rows[0].elements : [];

                setForm(prev => {
                    const currentCampuses = [...(prev.campuses || [])];
                    let hasChange = false;

                    validLandmarks.forEach((vl, idx) => {
                        const dEl = drivingElements[idx];
                        const wEl = walkingElements[idx];

                        const targetIdx = currentCampuses.findIndex(c => c.name === vl.name || (c.lat === vl.lat && c.lng === vl.lng));
                        if (targetIdx !== -1) {
                            let updatedItem = { ...currentCampuses[targetIdx] };
                            if (dEl && dEl.status === 'OK') {
                                const distText = dEl.distance.text;
                                const motoMin = Math.max(1, Math.round(dEl.duration.value / 60));
                                const carMin = Math.max(1, Math.round(dEl.duration.value / 60) + 1);
                                const distKm = dEl.distance.value / 1000;

                                let walkStr = `${Math.max(1, Math.ceil((distKm / 4.2) * 60))} mnt`;
                                if (wEl && wEl.status === 'OK') {
                                    walkStr = wEl.duration.text;
                                }

                                updatedItem = {
                                    ...updatedItem,
                                    distance: distText,
                                    duration: dEl.duration.text,
                                    walkDuration: walkStr,
                                    motoDuration: `${motoMin} mnt`,
                                    carDuration: `${carMin} mnt`,
                                    isLiveGoogleApi: true
                                };
                                currentCampuses[targetIdx] = updatedItem;
                                hasChange = true;
                            } else if (wEl && wEl.status === 'OK') {
                                updatedItem = {
                                    ...updatedItem,
                                    distance: wEl.distance.text,
                                    duration: wEl.duration.text,
                                    walkDuration: wEl.duration.text,
                                    motoDuration: `${Math.max(1, Math.ceil((wEl.distance.value / 1000 / 28) * 60) + 1)} mnt`,
                                    carDuration: `${Math.max(2, Math.ceil((wEl.distance.value / 1000 / 18) * 60) + 2)} mnt`,
                                    isLiveGoogleApi: true
                                };
                                currentCampuses[targetIdx] = updatedItem;
                                hasChange = true;
                            }
                        }
                    });

                    if (hasChange) {
                        return { ...prev, campuses: currentCampuses };
                    }
                    return prev;
                });
            }).catch(err => {
                console.warn('[DistanceMatrixService Mitra] Error:', err);
            });
        } catch (e) {
            console.error('[DistanceMatrixService Mitra] Init error:', e);
        }
    }, []);

    const handleMapPickerSave = (lat: number, lng: number) => {
        if (!activeMapPicker) return;
        const { field, index } = activeMapPicker;
        const arr = [...(form[field] || [])];
        
        let distString = arr[index].distance;
        if (form.location && form.location.lat) {
            const km = calculateDistance(form.location.lat, form.location.lng, lat, lng);
            distString = `± ${km} KM`;
        }

        const updatedItem = { ...arr[index], lat, lng, distance: distString };
        arr[index] = updatedItem;
        upd(field, arr);
        setActiveMapPicker(null);

        // Langsung hitung rute Google Maps nyata untuk titik baru ini
        if (form.location?.lat && form.location?.lng) {
            enrichLandmarksWithGoogleDistanceMatrix(form.location.lat, form.location.lng, [updatedItem]);
        }
    };

    const [isSearchingFacility, setIsSearchingFacility] = useState<Record<string, boolean>>({});

    const searchFacilityCoordinates = (field: 'campuses' | 'publicFacilities', index: number, name: string) => {
        if (!name) return;
        const stateKey = `${field}-${index}`;
        setIsSearchingFacility(prev => ({ ...prev, [stateKey]: true }));
        const gw = (window as any).google;
        if (!gw?.maps?.Geocoder) {
            setIsSearchingFacility(prev => ({ ...prev, [stateKey]: false }));
            showToast.warning('Google Maps belum siap. Silakan tunggu sebentar.');
            return;
        }
        const geocoder = new gw.maps.Geocoder();
        const cityContext = form.city ? `, ${form.city}` : '';
        const provinceContext = form.province ? `, ${form.province}` : '';
        const queryAddress = `${name}${cityContext}${provinceContext}, Indonesia`;
        
        geocoder.geocode(
            { address: queryAddress, componentRestrictions: { country: 'ID' } },
            (results: any[], status: string) => {
                if (status === 'OK' && results && results.length > 0) {
                    const loc = results[0].geometry.location;
                    const lat = loc.lat(), lng = loc.lng();
                    const arr = [...(form[field] || [])];
                    
                    let distString = arr[index].distance;
                    if (form.location && form.location.lat) {
                        const km = calculateDistance(form.location.lat, form.location.lng, lat, lng);
                        distString = `± ${km} KM`;
                    }

                    arr[index] = { ...arr[index], lat, lng, distance: distString };
                    upd(field, arr);
                    setIsSearchingFacility(prev => ({ ...prev, [stateKey]: false }));
                } else {
                    // Fallback search tanpa context kota jika terlalu spesifik
                    geocoder.geocode(
                        { address: name + ', Indonesia', componentRestrictions: { country: 'ID' } },
                        (fallbackResults: any[], fallbackStatus: string) => {
                            if (fallbackStatus === 'OK' && fallbackResults && fallbackResults.length > 0) {
                                const loc = fallbackResults[0].geometry.location;
                                const lat = loc.lat(), lng = loc.lng();
                                const arr = [...(form[field] || [])];
                                
                                let distString = arr[index].distance;
                                if (form.location && form.location.lat) {
                                    const km = calculateDistance(form.location.lat, form.location.lng, lat, lng);
                                    distString = `± ${km} KM`;
                                }

                                arr[index] = { ...arr[index], lat, lng, distance: distString };
                                upd(field, arr);
                            } else {
                                showToast.warning('Lokasi tidak ditemukan di peta. Coba setel nama yang lebih spesifik.');
                            }
                            setIsSearchingFacility(prev => ({ ...prev, [stateKey]: false }));
                        }
                    );
                }
            }
        );
    };

    const [isScanningLandmarks, setIsScanningLandmarks] = useState(false);
    const landmarkScanAbortRef = useRef<number>(0);

    const isInvalidCampus = useCallback((name: string) => {
        if (!name) return false;
        const lower = name.toLowerCase();
        const blacklist = [
            'bimbel', 'bimbingan belajar', 'les ', 'kursus', 'training', 'kumon', 'gandhi',
            'study club', 'daycare', 'kindergarten', 'paud', 'tk ', 'taman kanak',
            'sd ', 'smp ', 'sma ', 'smk ', 'madrasah', 'driving school', 'kursus mengemudi',
            'english', 'course', 'language', 'center', 'lpk ', 'balai latihan', 'rektorat', 'fakultas', 'dekanat',
            'prodi', 'jurusan', 'pintu ', 'gate ', 'danau ', 'gedung ', 'hall ', 'auditorium',
            'asrama', 'rusunawa', 'kantin', 'parkiran', 'full bright', 'hasanuddin university',
            'makassar islamic university', 'indonesia muslim university'
        ];
        return blacklist.some(b => lower.includes(b));
    }, []);

    // Helper sanitasi global multi-layer: menolak tempat usaha non-fasilitas publik kost (printer, servis, fotocopy, bengkel, konter, dll.)
    const isGarbageFacility = useCallback((name: string) => {
        if (!name) return false;
        const lower = name.toLowerCase().trim();

        // Tolak mutlak jika namanya hanya "mobil", "mobil 1", dsb. tanpa kata spbu/indostation/pom
        if (lower === 'mobil' || lower === 'mobil 1' || lower === 'mobil satu') return true;
        if (lower.startsWith('mobil ') && !lower.includes('spbu') && !lower.includes('pom') && !lower.includes('indostation') && !lower.includes('bensin')) return true;

        const garbageKeywords = [
            'printer', 'service', 'servis', 'print',
            'fotocopy', 'foto copy', 'percetakan', 'copy center',
            'cuci motor', 'cuci mobil', 'car wash', 'steam',
            'bengkel', 'tambal ban', 'sparepart', 'variasi motor', 'variasi mobil',
            'rental mobil', 'sewa mobil', 'rent car', 'showroom',
            'counter pulsa', 'konter', 'cell', 'elektronik',
            'salon', 'barber', 'barbershop', 'pijat', 'massage', 'spa',
            'bintang khalifah', 'toko baju', 'toko pakaian', 'toko busana', 'toko kain',
            'toko plastik', 'toko bangunan', 'toko beras', 'toko emas', 'toko jam',
            'warung sembako', 'agen beras', 'distributor', 'paud', 'kb '
        ];
        return garbageKeywords.some(b => lower.includes(b));
    }, []);

    // Helper validasi sanitasi nama & kategori fasilitas mikro (mencegah false-positive seperti "Service Printer", "Cuci Motor", "Bengkel", "Mobil", "Bintang khalifah")
    const isValidMicroFacility = useCallback((category: 'minimarket' | 'laundry' | 'mosque' | 'church' | 'gas_station', place: any) => {
        if (!place?.name) return false;
        const name = place.name.toLowerCase().trim();
        const types: string[] = place.types || [];

        if (category === 'laundry') {
            // Wajib mengandung kata cuci baju / laundry
            const validKeywords = ['laundry', 'loundry', 'cuci', 'wash', 'kiloan', 'dry clean', 'setrika'];
            const hasKeyword = validKeywords.some(k => name.includes(k));
            if (!hasKeyword && !types.includes('laundry')) return false;

            // Blacklist nama usaha non-cuci baju
            const blacklist = [
                'printer', 'service', 'servis', 'fotocopy', 'foto copy', 'percetakan', 'print',
                'cuci motor', 'cuci mobil', 'car wash', 'steam', 'bengkel', 'tambal ban',
                'counter', 'pulsa', 'cell', 'helm', 'sepatu', 'elektronik'
            ];
            return !blacklist.some(b => name.includes(b));
        }

        if (category === 'minimarket') {
            // Wajib mengandung nama ritel minimarket terverifikasi atau kata minimarket/swalayan
            const validKeywords = [
                'indomaret', 'alfamart', 'alfamidi', 'circle k', 'family mart', 'familymart',
                'lawson', 'super indo', 'superindo', 'hypermart', 'minimarket', 'mini market',
                'swalayan'
            ];
            const hasRetailKeyword = validKeywords.some(k => name.includes(k)) || name.endsWith(' mart') || name.includes(' mart ');
            // hasType saja TIDAK BOLEH meloloskan tempat jika namanya tidak cocok ritel minimarket
            if (!hasRetailKeyword) return false;

            // Blacklist nama usaha non-minimarket/toko umum
            const blacklist = [
                'service', 'printer', 'bengkel', 'laundry', 'fotocopy', 'salon', 'barber',
                'apotek', 'counter', 'pulsa', 'bintang', 'khalifah', 'busana', 'pakaian',
                'baju', 'bangunan', 'plastik', 'emas', 'kacamata', 'distributor', 'grosir',
                'warung', 'kios', 'sembako'
            ];
            return !blacklist.some(b => name.includes(b));
        }

        if (category === 'mosque') {
            const validKeywords = ['masjid', 'musholla', 'mushola', 'mesjid', 'surau', 'islamic center'];
            const hasKeyword = validKeywords.some(k => name.includes(k));
            const hasType = types.includes('mosque');
            if (!hasKeyword && !hasType) return false;

            if (name.includes('travel') || name.includes('tour') || name.includes('yayasan') || name.includes('sekolah')) return false;
            return true;
        }

        if (category === 'church') {
            const validKeywords = [
                'gereja', 'church', 'katedral', 'paroki', 'kapel', 'chapel', 'gki', 'gbi',
                'hkbp', 'gpdi', 'bethel', 'pantekosta', 'toraja', 'katolik', 'kristen', 'advent'
            ];
            const hasKeyword = validKeywords.some(k => name.includes(k));
            const hasType = types.some(t => ['church', 'place_of_worship'].includes(t));
            return hasKeyword || hasType;
        }

        if (category === 'gas_station') {
            // Tolak mutlak jika namanya hanya "mobil" atau varian kendaraan/rental
            if (name === 'mobil' || name === 'mobil 1' || name === 'mobil satu') return false;
            if (name.startsWith('mobil ') && !name.includes('spbu') && !name.includes('pom') && !name.includes('indostation') && !name.includes('bensin')) return false;

            // Wajib mengandung kata kunci SPBU resmi
            const validKeywords = ['spbu', 'pertamina', 'shell', 'bp ', 'bp-', 'pom bensin', 'vivo', 'indostation'];
            const hasKeyword = validKeywords.some(k => name.includes(k));
            if (!hasKeyword) return false;

            // Tolak kios bensin eceran/botolan
            if (name.includes('pertamini') || name.includes('eceran') || name.includes('pom mini')) return false;

            // Tolak usaha otomotif/rental/cuci
            const blacklist = ['rental', 'sewa mobil', 'cuci', 'bengkel', 'variasi', 'salon', 'showroom', 'onderdil', 'sparepart', 'service', 'servis'];
            if (blacklist.some(b => name.includes(b))) return false;

            return true;
        }

        return true;
    }, []);

    const detectNearbyLandmarks = useCallback((centerLat: number, centerLng: number) => {
        if (!centerLat || !centerLng) return;

        const scanId = Date.now();
        landmarkScanAbortRef.current = scanId;

        const getKm = (pLat: number, pLng: number) => {
            return calculateDistance(centerLat, centerLng, pLat, pLng);
        };

        // 1. DAPATKAN MASTER DATA TERKURASI SECARA INSTAN (0ms, Bebas Kuota, 100% Presisi)
        const curatedAnchors = findNearbyCuratedLandmarks(centerLat, centerLng, 7.0);
        const curatedCampuses = curatedAnchors
            .filter(a => a.category === 'campus')
            .map(c => ({
                name: c.name,
                lat: c.lat,
                lng: c.lng,
                distance: c.distance,
                kmVal: c.kmVal,
                transportMode: c.transportMode,
                isLiveGoogleApi: true
            }));

        const curatedOthers = curatedAnchors
            .filter(a => a.category !== 'campus')
            .map(c => ({
                name: c.name,
                lat: c.lat,
                lng: c.lng,
                distance: c.distance,
                kmVal: c.kmVal,
                transportMode: c.transportMode,
                isLiveGoogleApi: true
            }));

        // LANGSUNG PERBARUI STATE FORM SECARA SINKRON (0ms) DENGAN MASTER DATA MURNI
        const initialCombined = [...curatedCampuses, ...curatedOthers];
        if (initialCombined.length > 0) {
            setForm(prev => ({
                ...prev,
                campuses: initialCombined.map(({ kmVal, ...item }: any) => item),
                publicFacilities: curatedOthers.map(({ kmVal, ...item }: any) => item)
            }));
        }

        // 2. CEK KETERSEDIAAN GOOGLE PLACES API UNTUK SCAN FASILITAS MIKRO (Minimarket, Laundry, Tempat Ibadah)
        const google = (window as any).google;
        if (!google?.maps?.places?.PlacesService) {
            setIsScanningLandmarks(false);
            return;
        }

        setIsScanningLandmarks(true);

        const tempDiv = document.createElement('div');
        const service = new google.maps.places.PlacesService(tempDiv);
        const centerLatLng = new google.maps.LatLng(centerLat, centerLng);

        // Helper generic search promise
        const performSearch = (request: any): Promise<any[]> => {
            return new Promise((resolve) => {
                try {
                    service.nearbySearch(request, (results: any[], status: string) => {
                        if (status === google.maps.places.PlacesServiceStatus.OK && results) {
                            resolve(results);
                        } else {
                            resolve([]);
                        }
                    });
                } catch {
                    resolve([]);
                }
            });
        };

        // 3. Scan Kampus Fallback: HANYA JIKA TIDAK ADA SAMA SEKALI KAMPUS DI MASTER DATASET
        const scanCampusesFallback = curatedCampuses.length > 0 
            ? Promise.resolve([]) 
            : performSearch({
                location: centerLatLng,
                radius: 7000,
                type: 'university'
            }).then(results => {
                const validKeywords = ['universitas', 'institut', 'politeknik', 'stie', 'stikes', 'uin', 'iain', 'stmik', 'sekolah tinggi', 'akademi'];
                return results
                    .filter(p => {
                        if (!p.name || !p.geometry?.location) return false;
                        const lower = p.name.toLowerCase();
                        const hasValidKeyword = validKeywords.some(k => lower.includes(k));
                        return hasValidKeyword && !isInvalidCampus(p.name);
                    })
                    .map(p => {
                        const pLat = p.geometry.location.lat();
                        const pLng = p.geometry.location.lng();
                        const km = getKm(pLat, pLng);
                        const ratingsCount = p.user_ratings_total || 0;
                        const rating = p.rating || 0;
                        const popularityScore = Math.log10(ratingsCount + 1) * 35 + (rating * 3) - ((km / 7) * 8);
                        return {
                            name: p.name,
                            lat: pLat,
                            lng: pLng,
                            distance: `± ${km} KM`,
                            kmVal: km,
                            popularityScore,
                            transportMode: km <= 1.0 ? 'walk' : 'motorcycle',
                            isLiveGoogleApi: true
                        };
                    })
                    .sort((a, b) => b.popularityScore - a.popularityScore)
                    .slice(0, 3);
            });

        // 4. Scan Fasilitas Harian Mikro: Minimarket Terdekat (Prioritas Ritel Nasional Terverifikasi)
        const searchMini1 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'indomaret'
        });
        const searchMini2 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'alfamart'
        });
        const searchMini3 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'alfamidi'
        });
        const searchMini4 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'minimarket'
        });

        const scanMinimarket = Promise.all([searchMini1, searchMini2, searchMini3, searchMini4]).then(([r1, r2, r3, r4]) => {
            const combined = [...r1, ...r2, ...r3, ...r4];
            const seen = new Set<string>();
            const mapped = combined
                .filter(p => {
                    if (!p.name || !p.geometry?.location) return false;
                    if (!isValidMicroFacility('minimarket', p)) return false;
                    if (isGarbageFacility(p.name)) return false;
                    const key = p.place_id || `${p.name}_${p.geometry.location.lat().toFixed(4)}_${p.geometry.location.lng().toFixed(4)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                })
                .map(p => {
                    const pLat = p.geometry.location.lat();
                    const pLng = p.geometry.location.lng();
                    const km = getKm(pLat, pLng);
                    const lowerName = p.name.toLowerCase();
                    // Tier 1: Ritel nasional terverifikasi
                    const isTier1 = ['indomaret', 'alfamart', 'alfamidi', 'circle k', 'familymart', 'family mart', 'lawson', 'super indo', 'superindo'].some(brand => lowerName.includes(brand));
                    return {
                        name: p.name,
                        lat: pLat,
                        lng: pLng,
                        distance: `± ${km} KM`,
                        kmVal: km,
                        isTier1,
                        transportMode: km <= 1.0 ? 'walk' : 'motorcycle',
                        isLiveGoogleApi: true
                    };
                })
                .filter(p => p.kmVal <= 3.5);

            // Jika ada minimarket ritel Tier 1 (Indomaret/Alfamart/Alfamidi), prioritaskan yang paling dekat
            const tier1Items = mapped.filter(p => p.isTier1).sort((a, b) => a.kmVal - b.kmVal);
            if (tier1Items.length > 0) {
                return tier1Items.slice(0, 1);
            }

            return mapped.sort((a, b) => a.kmVal - b.kmVal).slice(0, 1);
        });

        // 5. Scan Fasilitas Harian Mikro: Laundry Kiloan Terdekat (Urutan Jarak Fisik Sejati - Tepat 1 Terdekat)
        const scanLaundry = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'laundry'
        }).then(results => {
            return results
                .filter(p => p.name && p.geometry?.location && isValidMicroFacility('laundry', p) && !isGarbageFacility(p.name))
                .map(p => {
                    const pLat = p.geometry.location.lat();
                    const pLng = p.geometry.location.lng();
                    const km = getKm(pLat, pLng);
                    return {
                        name: p.name,
                        lat: pLat,
                        lng: pLng,
                        distance: `± ${km} KM`,
                        kmVal: km,
                        transportMode: km <= 1.0 ? 'walk' : 'motorcycle',
                        isLiveGoogleApi: true
                    };
                })
                .filter(p => p.kmVal <= 3.0)
                .sort((a, b) => a.kmVal - b.kmVal)
                .slice(0, 1);
        });

        // 6. Scan Fasilitas Harian Mikro: Masjid / Musholla Terdekat (Urutan Jarak Fisik Sejati - Tepat 1 Terdekat)
        const searchMosque1 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'masjid'
        });
        const searchMosque2 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            type: 'mosque'
        });

        const scanMosque = Promise.all([searchMosque1, searchMosque2]).then(([r1, r2]) => {
            const combined = [...r1, ...r2];
            const seen = new Set<string>();
            return combined
                .filter(p => {
                    if (!p.name || !p.geometry?.location) return false;
                    if (!isValidMicroFacility('mosque', p)) return false;
                    if (isGarbageFacility(p.name)) return false;
                    const key = p.place_id || `${p.name}_${p.geometry.location.lat().toFixed(4)}_${p.geometry.location.lng().toFixed(4)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                })
                .map(p => {
                    const pLat = p.geometry.location.lat();
                    const pLng = p.geometry.location.lng();
                    const km = getKm(pLat, pLng);
                    return {
                        name: p.name,
                        lat: pLat,
                        lng: pLng,
                        distance: `± ${km} KM`,
                        kmVal: km,
                        transportMode: km <= 1.0 ? 'walk' : 'motorcycle',
                        isLiveGoogleApi: true
                    };
                })
                .filter(p => p.kmVal <= 2.5)
                .sort((a, b) => a.kmVal - b.kmVal)
                .slice(0, 1);
        });

        // 7. Scan Fasilitas Harian Mikro: Gereja Terdekat (Urutan Jarak Fisik Sejati - Tepat 1 Terdekat)
        const searchChurch1 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'gereja'
        });
        const searchChurch2 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            type: 'church'
        });

        const scanChurch = Promise.all([searchChurch1, searchChurch2]).then(([r1, r2]) => {
            const combined = [...r1, ...r2];
            const seen = new Set<string>();
            return combined
                .filter(p => {
                    if (!p.name || !p.geometry?.location) return false;
                    if (!isValidMicroFacility('church', p)) return false;
                    if (isGarbageFacility(p.name)) return false;
                    const key = p.place_id || `${p.name}_${p.geometry.location.lat().toFixed(4)}_${p.geometry.location.lng().toFixed(4)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                })
                .map(p => {
                    const pLat = p.geometry.location.lat();
                    const pLng = p.geometry.location.lng();
                    const km = getKm(pLat, pLng);
                    return {
                        name: p.name,
                        lat: pLat,
                        lng: pLng,
                        distance: `± ${km} KM`,
                        kmVal: km,
                        transportMode: km <= 1.0 ? 'walk' : 'motorcycle',
                        isLiveGoogleApi: true
                    };
                })
                .filter(p => p.kmVal <= 3.5)
                .sort((a, b) => a.kmVal - b.kmVal)
                .slice(0, 1);
        });

        // 8. Scan Fasilitas Vital: SPBU / Pom Bensin Terdekat (Prioritas SPBU Resmi Pertamina/Shell/BP)
        const searchSpbu1 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'spbu'
        });
        const searchSpbu2 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            keyword: 'pertamina'
        });
        const searchSpbu3 = performSearch({
            location: centerLatLng,
            rankBy: google.maps.places.RankBy.DISTANCE,
            type: 'gas_station'
        });

        const scanGasStation = Promise.all([searchSpbu1, searchSpbu2, searchSpbu3]).then(([r1, r2, r3]) => {
            const combined = [...r1, ...r2, ...r3];
            const seen = new Set<string>();
            const mapped = combined
                .filter(p => {
                    if (!p.name || !p.geometry?.location) return false;
                    if (!isValidMicroFacility('gas_station', p)) return false;
                    if (isGarbageFacility(p.name)) return false;
                    const key = p.place_id || `${p.name}_${p.geometry.location.lat().toFixed(4)}_${p.geometry.location.lng().toFixed(4)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                })
                .map(p => {
                    const pLat = p.geometry.location.lat();
                    const pLng = p.geometry.location.lng();
                    const km = getKm(pLat, pLng);
                    const lowerName = p.name.toLowerCase();
                    // Tier 1: SPBU resmi utama (Pertamina, Shell, BP, Vivo atau diawali 'SPBU')
                    const isTier1 = ['pertamina', 'shell', 'bp ', 'bp-', 'vivo'].some(brand => lowerName.includes(brand)) || lowerName.startsWith('spbu');
                    return {
                        name: p.name,
                        lat: pLat,
                        lng: pLng,
                        distance: `± ${km} KM`,
                        kmVal: km,
                        isTier1,
                        transportMode: 'motorcycle',
                        isLiveGoogleApi: true
                    };
                })
                .filter(p => p.kmVal <= 5.0);

            // Jika ada SPBU resmi Tier 1 (Pertamina/Shell/BP), utamakan yang terdekat
            const tier1Items = mapped.filter(p => p.isTier1).sort((a, b) => a.kmVal - b.kmVal);
            if (tier1Items.length > 0) {
                return tier1Items.slice(0, 1);
            }

            return mapped.sort((a, b) => a.kmVal - b.kmVal).slice(0, 1);
        });

        Promise.all([
            scanCampusesFallback,
            scanMinimarket,
            scanLaundry,
            scanMosque,
            scanChurch,
            scanGasStation
        ]).then(([fallbackCampuses, minimarketList, laundryList, mosqueList, churchList, gasStationList]) => {
            if (landmarkScanAbortRef.current !== scanId) return;
            setIsScanningLandmarks(false);

            // 1. Kampus Terdekat (Murni Master Data jika tersedia)
            const finalCampuses = curatedCampuses.length > 0 
                ? [...curatedCampuses] 
                : [...fallbackCampuses];

            // 2. Gabungkan fasilitas: Master Data (Mall, RS, CBD) + 5 Fasilitas Harian Mikro Terdekat (Maks 1 per tipe)
            const finalFacilities = [
                ...curatedOthers,
                ...minimarketList,
                ...laundryList,
                ...gasStationList,
                ...mosqueList,
                ...churchList
            ];

            // 3. Gabungkan seluruh list bebas duplikasi untuk form & bersihkan mutlak dari tempat sampah
            const cleanFinalFacilities = finalFacilities.filter(fac => !isGarbageFacility(fac.name));
            const combinedLandmarks = [...finalCampuses.filter(c => !isGarbageFacility(c.name))];
            cleanFinalFacilities.forEach(fac => {
                const exists = combinedLandmarks.some(c => 
                    c.name.toLowerCase() === fac.name.toLowerCase() ||
                    (c.lat === fac.lat && c.lng === fac.lng)
                );
                if (!exists) {
                    combinedLandmarks.push(fac);
                }
            });

            const cleanCombinedLandmarks = combinedLandmarks.filter(c => !isGarbageFacility(c.name));

            if (cleanCombinedLandmarks.length > 0) {
                setForm(prev => ({
                    ...prev,
                    campuses: cleanCombinedLandmarks.map(({ kmVal, ...item }: any) => item),
                    publicFacilities: cleanFinalFacilities.map(({ kmVal, ...item }: any) => item)
                }));

                // Langsung hitung rute nyata Google Maps via DistanceMatrixService
                enrichLandmarksWithGoogleDistanceMatrix(centerLat, centerLng, cleanCombinedLandmarks);
            }
        }).catch(() => {
            if (landmarkScanAbortRef.current === scanId) {
                setIsScanningLandmarks(false);
            }
        });
    }, [isInvalidCampus, isValidMicroFacility, isGarbageFacility, enrichLandmarksWithGoogleDistanceMatrix]);

    // ── location ───────────────────────────────────────────────────────────────
    const handleLocationChange = useCallback((lat: number, lng: number, address: string, city?: string, area?: string, province?: string) => {
        setForm(prev => {
            const updates: Partial<Kost> = { location: { lat, lng }, address };
            if (city) updates.city = city;
            if (area) updates.area = area;
            if (province) updates.province = province;
            return { ...prev, ...updates };
        });

        // Trigger deteksi landmark & kampus terdekat otomatis
        if (lat && lng) {
            detectNearbyLandmarks(lat, lng);
        }
    }, [detectNearbyLandmarks]);

    // Auto-sync & auto-purge master landmarks saat step lokasi aktif jika campuses kosong atau memuat data sampah
    useEffect(() => {
        if (step === 1 && form.location?.lat && form.location?.lng) {
            const currentCampuses = form.campuses || [];
            const hasGarbage = currentCampuses.some(c => 
                isInvalidCampus(c.name) || 
                isGarbageFacility(c.name) ||
                c.name.toLowerCase().includes('university') ||
                c.name.toLowerCase().includes('full bright')
            );
            if (hasGarbage) {
                // Langsung bersihkan state campuses seketika jika ada sampah tersisa dari draft lama
                setForm(prev => ({
                    ...prev,
                    campuses: (prev.campuses || []).filter(c => !isGarbageFacility(c.name) && !isInvalidCampus(c.name)),
                    publicFacilities: (prev.publicFacilities || []).filter(f => !isGarbageFacility(f.name))
                }));
            }
            if (currentCampuses.length === 0) {
                detectNearbyLandmarks(form.location.lat, form.location.lng);
            }
        }
    }, [step, form.location?.lat, form.location?.lng, detectNearbyLandmarks, isInvalidCampus, isGarbageFacility]);

    // ── Helper validasi file gambar fleksibel (MIME type & ekstensi nama file) ──
    const isImageFile = (file: File): boolean => {
        if (!file) return false;
        if (file.type && file.type.startsWith('image/')) return true;
        const name = (file.name || '').toLowerCase();
        return /\.(jpe?g|png|webp|heic|bmp|gif|tiff?)$/i.test(name);
    };

    // ── Image handling: Standardisasi Rasio 4:3 Landscape (1200 x 900) & Client-Side WebP ───
    const compressImageToWebP = async (file: File, quality = 0.82): Promise<File> => {
        return new Promise((resolve) => {
            if (!isImageFile(file)) return resolve(file);
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = async () => {
                    const canvas = document.createElement('canvas');
                    
                    // Target standar industri: 1200 x 900 (Rasio Lanskap 4:3 Seragam)
                    const TARGET_WIDTH = 1200;
                    const TARGET_HEIGHT = 900;

                    canvas.width = TARGET_WIDTH;
                    canvas.height = TARGET_HEIGHT;

                    const ctx = canvas.getContext('2d');
                    if (!ctx) return resolve(file);

                    // Interpolasi grafis halus & tajam
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';

                    const imgRatio = img.width / img.height;
                    const targetRatio = TARGET_WIDTH / TARGET_HEIGHT;
                    let sx = 0, sy = 0, sWidth = img.width, sHeight = img.height;

                    if (imgRatio > targetRatio) {
                        // Foto lebih lebar dari 4:3 (16:9 / panorama) -> Smart Center-Crop horizontal
                        sWidth = img.height * targetRatio;
                        sx = (img.width - sWidth) / 2;
                    } else {
                        // Foto lebih tinggi / portrait (9:16 / 3:4 vertikal HP) -> Smart Center-Crop vertikal
                        sHeight = img.width / targetRatio;
                        sy = (img.height - sHeight) / 2;
                    }

                    // Render foto di canvas dengan crop tengah simetris
                    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, TARGET_WIDTH, TARGET_HEIGHT);

                    // Sematkan pola watermark resmi RuangSinggah.id anti pencurian konten
                    await drawRuangSinggahWatermarkPattern(ctx, TARGET_WIDTH, TARGET_HEIGHT);

                    canvas.toBlob((blob) => {
                        if (!blob) return resolve(file);
                        const newFileName = file.name.replace(/\.[^/.]+$/, "") + ".webp";
                        const webpFile = new File([blob], newFileName, { 
                            type: "image/webp",
                            lastModified: Date.now()
                        });
                        resolve(webpFile);
                    }, "image/webp", quality);
                };
                img.onerror = () => resolve(file);
                img.src = e.target?.result as string;
            };
            reader.onerror = () => resolve(file);
            reader.readAsDataURL(file);
        });
    };

    const generateUniquePhotoId = () => {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            return crypto.randomUUID();
        }
        return `rs_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_${Math.random().toString(36).substring(2, 9)}`;
    };

    const handleCategoryFilesUpload = async (category: string, files: FileList | File[] | null) => {
        if (!files) return;
        const fileArr = Array.from(files);
        if (fileArr.length === 0) return;

        const isCustom = customCategories.includes(category) || category.includes(' - ');
        const targetCategory = category;

        // 1. Optimistic Instant Preview (< 20ms): Tampilkan seluruh foto langsung ke antarmuka pengguna
        const optimisticItems: NewPhotoItem[] = fileArr.map((file) => ({
            id: generateUniquePhotoId(),
            file,
            preview: URL.createObjectURL(file),
            category: targetCategory,
            caption: targetCategory,
            isBlurred: false,
            isProcessing: true
        }));

        setNewPhotoItems(prev => [...prev, ...optimisticItems]);

        // 2. Masukkan setiap foto ke dalam Worker Antrean Terkontrol (Max 2 Paralel)
        optimisticItems.forEach((item) => {
            enqueuePhotoUploadTask(async () => {
                const originalFile = item.file;
                if (!originalFile) return;

                try {
                    let isBlurred = false;

                    // Single-Pass Auto-Sensor Pipeline (AI Vision banner sensor untuk Koridor, Bangunan Depan, Area Parkir, Lingkungan, dan SELURUH kategori custom)
                    const webpFile = await processPhotoWithAutoSensor(
                        originalFile, 
                        item.category, 
                        (detectedInfo) => {
                            if (detectedInfo.detectedCount > 0) {
                                isBlurred = true;
                                setBannerNotice(
                                    'Foto Anda terdeteksi memuat informasi spanduk atau kontak langsung. ' +
                                    'Demi alasan keamanan transaksi dan perlindungan data privasi pemilik kost, ' +
                                    'bagian kontak tersebut telah disamarkan secara otomatis dengan stempel resmi ruangsinggah.id.'
                                );
                            }
                        },
                        isCustom
                    );

                    // 1. Seketika perbarui UI dengan hasil sensor kanvas lokal WebP
                    const localWebpPreview = URL.createObjectURL(webpFile);
                    setNewPhotoItems(prev => prev.map(p => {
                        if (p.id === item.id) {
                            return {
                                ...p,
                                file: webpFile,
                                preview: localWebpPreview,
                                isBlurred,
                                isProcessing: false
                            };
                        }
                        return p;
                    }));

                    // 2. Upload ke Supabase Storage di latar belakang
                    try {
                        const uploadRes = await uploadDraftPhotoToStorage(webpFile, user?.id);
                        let isStillPresent = true;
                        setNewPhotoItems(prev => {
                            const exists = prev.some(p => p.id === item.id);
                            if (!exists) {
                                isStillPresent = false;
                                return prev;
                            }
                            return prev.map(p => {
                                if (p.id === item.id) {
                                    return {
                                        ...p,
                                        preview: uploadRes.publicUrl,
                                        storagePath: uploadRes.storagePath
                                    };
                                }
                                return p;
                            });
                        });

                        // Garbage collection: jika pengguna menghapus foto saat sedang upload di storage, bersihkan file storage
                        if (!isStillPresent && uploadRes.storagePath) {
                            deleteDraftPhotosFromStorage([uploadRes.storagePath]);
                        }
                    } catch (uploadErr) {
                        console.warn('Gagal upload background ke storage, tetap memakai preview lokal:', uploadErr);
                    }
                } catch (err) {
                    console.error("Error processing photo:", err);
                    setNewPhotoItems(prev => prev.map(p => {
                        if (p.id === item.id) {
                            return { ...p, isProcessing: false };
                        }
                        return p;
                    }));
                }
            });
        });
    };

    // ── Helper Pemindaian Ulang (Re-Scan) Spanduk Kontak dengan AI Vision ──────
    const handleReScanBanner = async (item: NewPhotoItem) => {
        if (reScanningId) return;
        setReScanningId(item.id);
        try {
            let sourceFile = item.file;
            if (!sourceFile && item.preview) {
                try {
                    const resp = await fetch(item.preview);
                    const blob = await resp.blob();
                    sourceFile = new File([blob], `rescan_${item.id}.webp`, { type: blob.type || 'image/webp' });
                } catch (fetchErr) {
                    console.warn('Gagal fetch preview URL untuk re-scan:', fetchErr);
                }
            }

            if (!sourceFile) {
                showToast.warning('File foto tidak ditemukan untuk dipindai ulang. Silakan hapus dan unggah kembali foto ini.');
                return;
            }

            const isCustom = customCategories.includes(item.category || '') || (item.category || '').includes(' - ');
            let isBlurred = false;
            const webpFile = await processPhotoWithAutoSensor(
                sourceFile, 
                item.category || 'Bangunan Depan', 
                (detectedInfo) => {
                    if (detectedInfo.detectedCount > 0) {
                        isBlurred = true;
                    }
                },
                isCustom
            );

            let previewUrl = '';
            let storagePath: string | undefined = undefined;
            try {
                if (item.storagePath) {
                    deleteDraftPhotosFromStorage([item.storagePath]);
                }
                const uploadRes = await uploadDraftPhotoToStorage(webpFile, user?.id);
                previewUrl = uploadRes.publicUrl;
                storagePath = uploadRes.storagePath;
            } catch {
                previewUrl = URL.createObjectURL(webpFile);
            }

            setNewPhotoItems(prev => prev.map(p => {
                if (p.id === item.id) {
                    return {
                        ...p,
                        file: webpFile,
                        preview: previewUrl,
                        isBlurred,
                        storagePath
                    };
                }
                return p;
            }));

            if (isBlurred) {
                setBannerNotice('Spanduk kontak pada foto berhasil dideteksi dan disamarkan secara otomatis dengan stempel resmi ruangsinggah.id demi alasan keamanan transaksi!');
            } else {
                showToast.info('AI telah memindai foto ini dan tidak menemukan spanduk nomor kontak/telepon.');
            }
        } catch (err: any) {
            console.error('Error re-scanning photo:', err);
            showToast.error('Terjadi kesalahan saat memindai ulang foto: ' + (err?.message || 'Gangguan teknis'));
        } finally {
            setReScanningId(null);
        }
    };

    const removeNewPhotoItem = (id: string) => {
        setNewPhotoItems(prev => {
            const target = prev.find(p => p.id === id);
            if (target) {
                if (target.storagePath) {
                    deleteDraftPhotosFromStorage([target.storagePath]);
                }
                try { URL.revokeObjectURL(target.preview); } catch {}
            }
            return prev.filter(p => p.id !== id);
        });
    };

    const removeExistingImage = (targetUrl: any) => {
        const cur = form.imageUrls || [];
        const targetSrc = typeof targetUrl === 'string' ? targetUrl : (targetUrl?.original || targetUrl?.url);
        const filtered = cur.filter((u: any) => {
            const src = typeof u === 'string' ? u : (u?.original || u?.url);
            return src !== targetSrc;
        });
        const filteredMeta = (form.photosMeta || []).filter((m: any) => {
            const src = m?.original || m?.url;
            return src !== targetSrc;
        });
        setForm(prev => ({ ...prev, imageUrls: filtered, photosMeta: filteredMeta }));
    };

    // ── facilities ─────────────────────────────────────────────────────────────
    const toggleFacility = (f: string) => {
        const cur = form.facilities || [];
        upd('facilities', cur.includes(f) ? cur.filter(x => x !== f) : [...cur, f]);
    };
    const addCustomFacility = (f: string) => {
        upd('facilities', [...(form.facilities || []), f]);
    };
    const removeCustomFacility = (f: string) => {
        upd('facilities', (form.facilities || []).filter(x => x !== f));
    };

    // ── room types (Step-by-step Mini-wizard & Management) ──────────────────────
    const startAddRoom = () => {
        setDraftRoom({
            name: '',
            size: '',
            price: 0,
            pricing: [],
            features: [],
            roomFacilities: [],
            bathroomFacilities: [],
            isAvailable: true,
            availableRoomCount: 1,
            maxOccupants: 0,
            additionalCostPerPerson: 0
        });
        setIsCustomRoomName(false);
        setRoomSubStep(1);
        setHasExtraFee(null);
        setEditingRoomIndex(-1); // -1 = Tambah Baru
    };

    const startEditRoom = (index: number) => {
        const target = (form.roomTypes || [])[index];
        if (!target) return;
        const pricing = target.pricing && target.pricing.length > 0
            ? [...target.pricing]
            : (target.price ? [{ period: 'bulanan' as PricingPeriod, price: target.price }] : []);
        const isCustom = Boolean(target.name && !ROOM_TYPE_PRESETS.includes(target.name));
        setIsCustomRoomName(isCustom);
        setDraftRoom({
            ...target,
            pricing
        });
        setHasExtraFee(
            (target.maxOccupants || 1) > 1
                ? ((target.additionalCostPerPerson || 0) > 0 ? true : false)
                : null
        );
        setRoomSubStep(1);
        setEditingRoomIndex(index);
    };

    const updDraftRoom = (key: keyof RoomType, val: any) => {
        setDraftRoom(prev => {
            let newVal = val;
            let isAvail = prev.isAvailable;
            let count = prev.availableRoomCount || 0;

            if (key === 'availableRoomCount') {
                count = parseInt(val) || 0;
                isAvail = count > 0;
                newVal = count;
            } else if (key === 'isAvailable') {
                isAvail = val;
                if (val === true && count <= 0) count = 1;
                else if (val === false) count = 0;
            }

            return {
                ...prev,
                [key]: newVal,
                isAvailable: isAvail,
                availableRoomCount: count
            };
        });
    };

    const toggleDraftRoomPricingPeriod = (period: PricingPeriod) => {
        setDraftRoom(prev => {
            const currentPricing = prev.pricing || [];
            const exists = currentPricing.some(p => p.period === period);
            let nextPricing: { period: PricingPeriod; price: number }[];
            if (exists) {
                nextPricing = currentPricing.filter(p => p.period !== period);
            } else {
                nextPricing = [...currentPricing, { period, price: 0 }];
            }
            return { ...prev, pricing: nextPricing };
        });
    };

    const formatCurrencyInput = (val: number | string | undefined | null): string => {
        if (val === undefined || val === null || val === '') return '';
        const numStr = String(val).replace(/\D/g, '');
        if (!numStr) return '';
        return parseInt(numStr, 10).toLocaleString('id-ID');
    };

    const parseCurrencyInput = (rawStr: string): number => {
        const clean = rawStr.replace(/\D/g, '');
        return clean ? parseInt(clean, 10) : 0;
    };

    const updDraftRoomPrice = (period: PricingPeriod, price: number) => {
        setDraftRoom(prev => {
            const pricing = [...(prev.pricing || [])];
            const idx = pricing.findIndex(p => p.period === period);
            if (idx >= 0) pricing[idx] = { period, price };
            else pricing.push({ period, price });
            
            const monthlyPrice = pricing.find(p => p.period === 'bulanan')?.price || (pricing.find(p => p.price > 0)?.price || price);
            return {
                ...prev,
                pricing,
                price: monthlyPrice
            };
        });
    };

    // Helper & Handler Kalkulasi Kelipatan Otomatis Masa Sewa Bulanan ke Atas
    const getMultiplierInfo = (targetPeriod: PricingPeriod) => {
        const activeMonthPeriods = MONTH_BASED_CONFIG.filter(m => (draftRoom.pricing || []).some(p => p.period === m.key));
        if (activeMonthPeriods.length < 2) return null;
        const base = activeMonthPeriods[0];
        const target = activeMonthPeriods.find(m => m.key === targetPeriod);
        if (!target || target.key === base.key) return null;
        const multiplier = target.months / base.months;
        const basePrice = draftRoom.pricing?.find(p => p.period === base.key)?.price || 0;
        return {
            basePeriod: base,
            targetPeriod: target,
            multiplier,
            basePrice
        };
    };

    const applyMultiplierPrice = (targetPeriod: PricingPeriod) => {
        const info = getMultiplierInfo(targetPeriod);
        if (!info) return;
        if (info.basePrice <= 0) {
            showToast.warning(`Harap isi harga ${info.basePeriod.label} terlebih dahulu dari opsi yang telah Anda pilih agar bisa menggunakan kalkulasi kelipatan otomatis pada ${info.targetPeriod.label}.`);
            return;
        }
        const calculatedPrice = info.basePrice * info.multiplier;
        updDraftRoomPrice(targetPeriod, calculatedPrice);
    };

    const applyAllMultipliers = () => {
        const activeMonthPeriods = MONTH_BASED_CONFIG.filter(m => (draftRoom.pricing || []).some(p => p.period === m.key));
        if (activeMonthPeriods.length < 2) return;
        const base = activeMonthPeriods[0];
        const basePrice = draftRoom.pricing?.find(p => p.period === base.key)?.price || 0;
        if (basePrice <= 0) {
            showToast.warning(`Harap isi harga ${base.label} terlebih dahulu dari opsi yang telah Anda pilih agar bisa menggunakan kalkulasi kelipatan otomatis.`);
            return;
        }
        setDraftRoom(prev => {
            const pricing = [...(prev.pricing || [])];
            activeMonthPeriods.slice(1).forEach(target => {
                const multiplier = target.months / base.months;
                const calc = basePrice * multiplier;
                const idx = pricing.findIndex(p => p.period === target.key);
                if (idx >= 0) pricing[idx] = { period: target.key, price: calc };
                else pricing.push({ period: target.key, price: calc });
            });
            const monthlyPrice = pricing.find(p => p.period === 'bulanan')?.price || (pricing.find(p => p.price > 0)?.price || 0);
            return { ...prev, pricing, price: monthlyPrice };
        });
    };

    const saveDraftRoom = () => {
        if (!draftRoom.name?.trim()) {
            showToast.warning('Nama tipe kamar wajib diisi.');
            setRoomSubStep(1);
            return;
        }
        if (!draftRoom.size?.trim()) {
            showToast.warning('Ukuran kamar wajib diisi (contoh: 3x4 m).');
            setRoomSubStep(1);
            return;
        }
        if ((draftRoom.maxOccupants || 0) < 1) {
            showToast.warning('Silakan tentukan kapasitas maksimal penghuni kamar (1, 2, atau 3 Orang).');
            setRoomSubStep(2);
            return;
        }
        if ((draftRoom.maxOccupants || 0) > 1 && hasExtraFee === null) {
            showToast.warning('Silakan tentukan apakah ada biaya sewa tambahan untuk penghuni ekstra (Pilih "Tidak, Biaya Tetap Sama" atau "Ya, Ada Biaya Tambahan").');
            setRoomSubStep(2);
            return;
        }
        if ((draftRoom.availableRoomCount || 0) < 1) {
            showToast.warning('Jumlah ketersediaan kamar minimal 1 unit.');
            setRoomSubStep(2);
            return;
        }
        if (hasExtraFee === true && (draftRoom.additionalCostPerPerson || 0) <= 0) {
            showToast.warning('Anda mengaktifkan opsi Biaya Sewa Tambahan Penghuni. Silakan isi nominal biaya tambahan per orang (harus lebih dari Rp 0).');
            setRoomSubStep(3);
            return;
        }
        if (!draftRoom.pricing || draftRoom.pricing.length === 0) {
            showToast.warning('Silakan pilih minimal satu skema periode sewa yang ditawarkan untuk tipe kamar ini.');
            setRoomSubStep(3);
            return;
        }
        const invalidPricing = draftRoom.pricing.filter(p => (p.price || 0) <= 0);
        if (invalidPricing.length > 0) {
            const periodNames = invalidPricing.map(p => periodLabels[p.period] || p.period).join(', ');
            showToast.warning(`Silakan isi nominal harga sewa untuk periode ${periodNames} (harus lebih dari Rp 0).`);
            setRoomSubStep(3);
            return;
        }

        const monthlyPrice = draftRoom.pricing.find(p => p.period === 'bulanan')?.price || draftRoom.pricing[0]?.price || draftRoom.price || 0;
        const finalizedRoom: RoomType = {
            ...draftRoom,
            price: monthlyPrice
        };

        const currentRooms = [...(form.roomTypes || [])];
        if (editingRoomIndex !== null && editingRoomIndex >= 0) {
            currentRooms[editingRoomIndex] = finalizedRoom;
        } else {
            currentRooms.push(finalizedRoom);
        }

        upd('roomTypes', currentRooms);
        setEditingRoomIndex(null);
        setRoomSubStep(1);
    };

    const cancelRoomDraft = () => {
        setEditingRoomIndex(null);
        setRoomSubStep(1);
    };

    const removeRoom = (i: number) => {
        upd('roomTypes', (form.roomTypes || []).filter((_, idx) => idx !== i));
        if (editingRoomIndex === i) {
            setEditingRoomIndex(null);
            setRoomSubStep(1);
        }
    };

    const toggleRoomFeature = (roomIdx: number, field: 'roomFacilities' | 'bathroomFacilities', val: string) => {
        const rooms = [...(form.roomTypes || [])];
        const text = rooms[roomIdx][field] || [];
        const nextList = text.includes(val) ? text.filter((x: string) => x !== val) : [...text, val];
        rooms[roomIdx] = { ...rooms[roomIdx], [field]: nextList };
        upd('roomTypes', rooms);
    };

    const addCustomRoomFeature = (roomIdx: number, field: 'roomFacilities' | 'bathroomFacilities', val: string) => {
        const rooms = [...(form.roomTypes || [])];
        const text = rooms[roomIdx][field] || [];
        if (!text.includes(val)) {
            rooms[roomIdx] = { ...rooms[roomIdx], [field]: [...text, val] };
            upd('roomTypes', rooms);
        }
    };

    const setRoomBathroomType = (roomIdx: number, type: 'dalam' | 'luar') => {
        const rooms = [...(form.roomTypes || [])];
        const currentBath = rooms[roomIdx].bathroomFacilities || [];
        if (type === 'dalam') {
            let nextBath = currentBath.filter(b => b !== 'Kamar Mandi Luar');
            if (!nextBath.includes('Kamar Mandi Dalam')) {
                nextBath = ['Kamar Mandi Dalam', ...nextBath];
            }
            if (!nextBath.some(b => ['Kloset Duduk', 'Kloset Jongkok', 'Shower'].includes(b))) {
                nextBath.push('Shower');
            }
            rooms[roomIdx] = { ...rooms[roomIdx], bathroomFacilities: nextBath };
        } else {
            rooms[roomIdx] = { ...rooms[roomIdx], bathroomFacilities: ['Kamar Mandi Luar'] };
        }
        upd('roomTypes', rooms);
    };

    // ── VALIDATOR ATURAN KETAT PER LANGKAH WIZARD ────────────────────────────────
    const validateCurrentStep = (currentStep: number): string | null => {
        // ── STEP 0 (Langkah 1: Info Dasar Kost) ──
        if (currentStep === 0) {
            if (!form.title || !form.title.trim()) {
                return 'Nama kost wajib diisi.';
            }
            if (!form.type) {
                return 'Silakan pilih tipe penghuni kost (Putra / Putri / Campur).';
            }
            return null;
        }

        // ── STEP 1 (Langkah 2: Lokasi & Alamat) ──
        if (currentStep === 1) {
            if (!form.address || !form.address.trim()) {
                return 'Alamat lengkap kost wajib diisi.';
            }
            if (!form.city || !form.city.trim()) {
                return 'Kota / Kabupaten kost wajib diisi.';
            }
            const lat = form.location?.lat;
            const lng = form.location?.lng;
            if (!lat || !lng || (lat === 0 && lng === 0)) {
                return 'Wajib menentukan titik koordinat lokasi kost pada peta.';
            }
            return null;
        }

        // ── STEP 2 (Langkah 3: Tipe & Kamar Kost) ──
        if (currentStep === 2) {
            if (editingRoomIndex !== null) {
                return 'Mohon selesaikan dan simpan tipe kamar yang sedang diedit terlebih dahulu, atau klik Batalkan.';
            }
            const rooms = form.roomTypes || [];
            if (rooms.length === 0) {
                return 'Wajib mendaftarkan minimal satu tipe kamar sebelum melanjutkan.';
            }
            return null;
        }

        // ── STEP 3 (Langkah 4: Fasilitas Properti & Kamar) ──
        if (currentStep === 3) {
            const publicFacs = form.facilities || [];
            if (publicFacs.length === 0) {
                return 'Wajib memilih minimal satu fasilitas gedung/umum.';
            }

            // 1. Validasi Sub-Fasilitas Area Parkir
            const hasParkingParent = publicFacs.some(f => /parkir/i.test(f));
            if (hasParkingParent) {
                const hasParkingSub = publicFacs.some(f => /parkir motor|parkir mobil/i.test(f));
                if (!hasParkingSub) {
                    return 'Anda memilih fasilitas Area Parkir. Wajib memilih minimal satu sub-fasilitasnya (Parkir Motor atau Parkir Mobil).';
                }
            }

            // 2. Validasi Sub-Fasilitas Dapur Bersama
            const hasKitchenParent = publicFacs.some(f => /dapur/i.test(f));
            if (hasKitchenParent) {
                const hasKitchenSub = publicFacs.some(f => /kompor|kulkas|wastafel|gas|kitchen set|dispenser/i.test(f));
                if (!hasKitchenSub) {
                    return 'Anda memilih fasilitas Dapur Bersama. Wajib memilih minimal satu sub-fasilitasnya (misal: Kompor / Kulkas).';
                }
            }

            // 3. Validasi Sub-Fasilitas WC Umum
            const hasBathroomParent = publicFacs.some(f => /wc umum|kamar mandi luar/i.test(f));
            if (hasBathroomParent) {
                const hasBathroomSub = publicFacs.some(f => /kloset duduk|kloset jongkok|shower|bak mandi|ember/i.test(f));
                if (!hasBathroomSub) {
                    return 'Anda memilih fasilitas WC Umum. Wajib memilih minimal satu sub-fasilitas WC umum (misal: Kloset Duduk atau Kloset Jongkok).';
                }
            }

            // 4. Validasi Biaya Tambahan Fasilitas Bulanan
            if (isAdditionalFeeActive) {
                if ((form.additionalFeePrice || 0) <= 0) {
                    return 'Anda mengaktifkan opsi Ada Biaya Tambahan Fasilitas. Wajib mengisi nominal biaya tambahan bulanan (harus lebih dari Rp 0).';
                }
                if (!form.additionalFeeName || !form.additionalFeeName.trim()) {
                    return 'Anda mengaktifkan opsi Ada Biaya Tambahan Fasilitas. Wajib memilih atau mencentang cakupan biaya tambahan (misal: Listrik, Air, Sampah).';
                }
            }

            // 5. Validasi Fasilitas per Tipe Kamar
            const rooms = form.roomTypes || [];
            for (let i = 0; i < rooms.length; i++) {
                const r = rooms[i];
                const rName = r.name || `Tipe Kamar #${i + 1}`;
                const rFacs = r.roomFacilities || [];
                const bFacs = r.bathroomFacilities || [];
                const kFacs = r.kitchenFacilities || [];

                // Wajib tentukan tipe kamar mandi (Dalam atau Luar)
                const hasInsideBath = bFacs.includes('Kamar Mandi Dalam') || rFacs.includes('Kamar Mandi Dalam');
                const hasOutsideBath = bFacs.includes('Kamar Mandi Luar') || rFacs.includes('Kamar Mandi Luar');
                if (!hasInsideBath && !hasOutsideBath) {
                    return `Pada ${rName}: Wajib memilih tipe kamar mandi (Kamar Mandi Dalam atau Kamar Mandi Luar).`;
                }

                // Jika Kamar Mandi Dalam: wajib memilih minimal 1 sub kelengkapan WC
                if (hasInsideBath) {
                    const subBath = bFacs.filter(b => b !== 'Kamar Mandi Dalam' && b !== 'Kamar Mandi Luar');
                    if (subBath.length === 0) {
                        return `Pada ${rName}: Anda memilih Kamar Mandi Dalam. Wajib memilih minimal satu kelengkapan WC (misal: Kloset Duduk, Shower, dll).`;
                    }
                }

                // Jika Dapur Dalam: wajib memilih minimal 1 sub kelengkapan dapur
                const hasInsideKitchen = rFacs.includes('Dapur Dalam');
                if (hasInsideKitchen && kFacs.length === 0) {
                    return `Pada ${rName}: Anda memilih Dapur Dalam. Wajib memilih minimal satu kelengkapan dapur dalam (misal: Kompor, Wastafel Cuci Piring, dll).`;
                }

                // Wajib ada fasilitas / perabot kamar atau status Kosongan
                if (rFacs.length === 0) {
                    return `Pada ${rName}: Wajib memilih fasilitas kamar tidur atau konfirmasi status Kosongan.`;
                }
            }

            return null;
        }

        // ── STEP 4 (Langkah 5: Dokumentasi Foto) ──
        if (currentStep === 4) {
            const activeCategories = computeActivePhotoCategories(form, customCategories, customRoomCategories);

            const sourceImages = (form.photosMeta && form.photosMeta.length > 0)
                ? form.photosMeta
                : (form.imageUrls || []);

            const existingWithCats = sourceImages.map((img: any, idx: number) => {
                const src = typeof img === 'string' ? img : (img?.original || img?.url || img?.webp || '');
                let cat = '';
                if (typeof img === 'object' && (img.label || img.category)) {
                    cat = img.label || img.category;
                } else if (Array.isArray(form.photoCategories) && form.photoCategories[idx]) {
                    cat = form.photoCategories[idx];
                }

                if (!cat && form.categorizedPhotos && typeof form.categorizedPhotos === 'object') {
                    for (const [catName, urls] of Object.entries(form.categorizedPhotos)) {
                        if (Array.isArray(urls)) {
                            const matched = urls.some((u: string) => 
                                u === src || (src && u && (u.includes(src) || src.includes(u)))
                            );
                            if (matched) {
                                cat = catName;
                                break;
                            }
                        }
                    }
                }

                if (!cat) {
                    cat = idx === 0 ? 'Bangunan Depan' : 'Fasilitas Lainnya';
                }
                return { src, cat };
            }).filter(p => !!p.src);

            for (const cat of activeCategories) {
                if (cat.required) {
                    const existingCount = existingWithCats.filter(p => p.cat === cat.id).length;
                    const newCount = newPhotoItems.filter(p => p.category === cat.id).length;
                    if (existingCount + newCount < 1) {
                        return `Kategori foto '${cat.label}' wajib diunggah minimal 1 foto sebelum melanjutkan.`;
                    }
                }
            }

            // Syarat Standar Kualitas Industri: Total foto kumulatif minimal 3 foto
            const totalPhotosCount = existingWithCats.length + newPhotoItems.length;
            if (totalPhotosCount < 3) {
                return `Total foto properti saat ini baru ${totalPhotosCount} foto. Wajib mengunggah minimal 3 foto secara keseluruhan untuk memenuhi standar kelayakan listing properti.`;
            }

            return null;
        }

        // ── STEP 5 (Langkah 6: Peraturan Kost) ──
        // Peraturan kost bersifat OPSIONAL
        return null;
    };

    const handleNextStep = () => {
        const validationError = validateCurrentStep(step);
        if (validationError) {
            setError(validationError);
            return;
        }
        setError('');
        const nextStep = step + 1;
        saveDraftDirect(form, nextStep, managementOption, newPhotoItems, isAdditionalFeeActive);
        setStep(nextStep);
    };

    // ── submit ──────────────────────────────────────────────────────────────────
    const handleSubmit = async () => {
        // Validasi menyeluruh dari Langkah 1 hingga Langkah 5
        for (let s = 0; s <= 4; s++) {
            const stepErr = validateCurrentStep(s);
            if (stepErr) {
                setError(stepErr);
                setStep(s);
                return;
            }
        }

        let finalPrice = form.price || 0;
        if ((form.roomTypes || []).length > 0) {
            const monthlyPrices = (form.roomTypes || [])
                .map(r => r.pricing?.find(p => p.period === 'bulanan')?.price || r.price)
                .filter((p): p is number => typeof p === 'number' && p > 0);
            if (monthlyPrices.length > 0) {
                finalPrice = Math.min(...monthlyPrices);
            } else {
                const anyPrices = (form.roomTypes || [])
                    .flatMap(r => (r.pricing || []).map(p => p.price))
                    .filter((p): p is number => typeof p === 'number' && p > 0);
                if (anyPrices.length > 0) finalPrice = Math.min(...anyPrices);
            }
        }

        setSubmitting(true);
        setError('');
        try {
            // Auto-populate contact from user profile since step was removed for Mitra
            const contactUpdates = {
                omnichannelContactName: user?.displayName || user?.name || '',
                omnichannelContactPhone: (user?.phone || '').replace(/\D/g, ''),
                omnichannelContactType: 'owner'
            };

            // Tentukan urutan prioritas kategori foto:
            // 1. Tipe kamar diurutkan berdasarkan harga bulanan tertinggi (paling mahal) ke terendah
            // 2. Foto Kamar (interior utama) dari tipe kamar termahal menjadi prioritas 0 (Cover Utama Katalog)
            // 3. Foto KM Dalam / Dapur Dalam dari tipe termahal
            // 4. Foto Kamar dari tipe-tipe berikutnya
            // 5. Foto Area Umum: Bangunan Depan, Koridor, Area Parkir, Dapur Bersama, Fasilitas Lainnya
            const getRoomPrice = (r: any) => {
                if (Array.isArray(r.pricing) && r.pricing.length > 0) {
                    const bulanan = r.pricing.find((p: any) => p.period === 'bulanan');
                    if (bulanan && Number(bulanan.price) > 0) return Number(bulanan.price);
                    const maxP = Math.max(...r.pricing.map((p: any) => Number(p.price || 0)));
                    if (maxP > 0) return maxP;
                }
                return Number(r.price || 0);
            };

            const sortedRoomsForPriority = [...(form.roomTypes || [])].sort((a, b) => getRoomPrice(b) - getRoomPrice(a));

            const getPhotoScore = (catName: string): number => {
                const rawCat = (catName || '').trim();
                const catLower = rawCat.toLowerCase();

                for (let rIdx = 0; rIdx < sortedRoomsForPriority.length; rIdx++) {
                    const rm = sortedRoomsForPriority[rIdx];
                    const rName = (rm.name || `Tipe Kamar ${rIdx + 1}`).trim().toLowerCase();

                    // 1. Foto interior kamar tidur tipe kamar ini
                    if (catLower === `kamar: ${rName}` || (catLower.startsWith('kamar:') && catLower.includes(rName))) {
                        return 10 + (rIdx * 10);
                    }
                    // 2. Foto fasilitas kamar (KM dalam / Dapur dalam)
                    if (catLower.includes(rName) && (catLower.includes('kamar mandi') || catLower.includes('km dalam') || catLower.includes('dapur dalam'))) {
                        return 15 + (rIdx * 10);
                    }
                }

                if (catLower.startsWith('kamar:')) return 50;
                if (catLower === 'bangunan depan') return 100;
                if (catLower === 'koridor') return 105;
                if (catLower === 'area parkir') return 110;
                if (catLower === 'dapur bersama') return 115;
                if (catLower === 'ruang tamu') return 120;
                if (catLower === 'wc umum') return 125;
                if (catLower === 'lingkungan') return 130;
                return 150;
            };

            // Susun urutan foto: Foto Kamar dari Tipe Termahal selalu di urutan paling awal (Cover Utama)
            const sortedNewItems = [...newPhotoItems].sort((a, b) => {
                return getPhotoScore(a.category) - getPhotoScore(b.category);
            });

            // Pisahkan foto baru:
            // a. Foto baru yang SUDAH terunggah instan ke Supabase Storage (URL http)
            const alreadyUploadedItems = sortedNewItems.filter(item => item.preview && item.preview.startsWith('http')).map(item => ({
                original: item.preview,
                url: item.preview,
                label: item.category,
                category: item.category,
                caption: (item.caption && item.caption.trim()) ? item.caption.trim() : item.category
            }));

            // b. Foto baru yang BELUM terunggah (jika upload instan sempat gagal/offline)
            const pendingUploadPayload = sortedNewItems.filter(item => (!item.preview || !item.preview.startsWith('http')) && item.file).map(item => ({
                file: item.file!,
                label: item.category,
                category: item.category,
                caption: (item.caption && item.caption.trim()) ? item.caption.trim() : item.category
            }));

            const sourceExisting = (form.photosMeta && form.photosMeta.length > 0)
                ? form.photosMeta
                : (form.imageUrls || []);

            const existingImagesWithLabels = sourceExisting.map((img: any, idx: number) => {
                const url = typeof img === 'string' ? img : (img?.original || img?.url || img?.webp || '');
                let label = typeof img === 'object' && (img?.label || img?.category)
                    ? (img.label || img.category)
                    : (Array.isArray(form.photoCategories) && form.photoCategories[idx] ? form.photoCategories[idx] : '');

                if (!label && form.categorizedPhotos && typeof form.categorizedPhotos === 'object') {
                    for (const [catName, urls] of Object.entries(form.categorizedPhotos)) {
                        if (Array.isArray(urls)) {
                            const matched = urls.some((u: string) => 
                                u === url || (url && u && (u.includes(url) || url.includes(u)))
                            );
                            if (matched) {
                                label = catName;
                                break;
                            }
                        }
                    }
                }

                if (!label) {
                    label = idx === 0 ? 'Bangunan Depan' : 'Fasilitas Lainnya';
                }

                const category = typeof img === 'object' && (img?.category || img?.label)
                    ? (img.category || img.label)
                    : label;
                const caption = typeof img === 'object' && (img?.caption && String(img.caption).trim())
                    ? String(img.caption).trim()
                    : (label || category || 'Foto Properti');
                return { original: url, url, label, category, caption };
            });

            // Satukan seluruh gambar yang sudah siap di cloud dengan cover foto kamar termahal di posisi terdepan
            const allImagesList = [...existingImagesWithLabels, ...alreadyUploadedItems].sort((a: any, b: any) => {
                return getPhotoScore(a.label || a.category) - getPhotoScore(b.label || b.category);
            });

            const totalPhotos = allImagesList.length + pendingUploadPayload.length;
            if (totalPhotos < 3) {
                setError(`Total foto properti saat ini baru ${totalPhotos} foto. Wajib mengunggah minimal 3 foto secara keseluruhan untuk memenuhi standar kelayakan listing properti.`);
                setStep(4);
                setSubmitting(false);
                return;
            }

            const allPhotoCategories = Array.from(new Set([
                ...allImagesList.map((img: any) => img.label || img.category),
                ...pendingUploadPayload.map(item => item.category)
            ]));

            const categorizedPhotosMap: Record<string, string[]> = {};
            allImagesList.forEach((img: any) => {
                const cat = img.label || img.category || 'Foto Properti';
                const u = img.original || img.url;
                if (u) {
                    if (!categorizedPhotosMap[cat]) categorizedPhotosMap[cat] = [];
                    categorizedPhotosMap[cat].push(u);
                }
            });

            const hadRevision = Boolean((editingKost?.metadata as any)?.revision_notes || (editingKost as any)?.revisionNotes);
            const neededSelfSetup = Boolean((editingKost?.metadata as any)?.km_requires_self_setup);

            const data = { 
                ...form, 
                ...contactUpdates, 
                imageUrls: allImagesList,
                photoCategories: allPhotoCategories,
                categorizedPhotos: categorizedPhotosMap,
                price: finalPrice, 
                managed_by: managementOption,
                metadata: {
                    ...((editingKost?.metadata as any) || {}),
                    ...((form as any).metadata || {}),
                    revision_notes: null,
                    revision_requested_at: null,
                    km_requires_self_setup: false
                }
            };
            
            if (isEditing && editingKost?.id) {
                const editStatus = editingKost.status === 'suspended' ? 'suspended' : 'published';
                const editVerified = editingKost.isVerified ?? false;
                
                await updatePropertyWithMedia(
                    editingKost.id, 
                    { ...data, status: editStatus, isVerified: editVerified }, 
                    pendingUploadPayload, 
                    []
                );

                // Bersihkan draft edit setelah berhasil diperbarui
                try {
                    localStorage.removeItem(storageKey);
                    window.dispatchEvent(new Event('kost_draft_updated'));
                } catch {}

                if (hadRevision || neededSelfSetup) {
                    const coverPhoto = allImagesList[0]?.url || allImagesList[0]?.original || '';
                    notifyAdminPropertyReview({
                        propertyId: editingKost.id,
                        propertyName: form.title || editingKost.title || 'Kost Mitra',
                        propertyCity: `${form.city || ''}${form.area ? ' (' + form.area + ')' : ''}`.trim() || undefined,
                        propertyAddress: form.address || undefined,
                        propertyPrice: finalPrice,
                        propertyType: form.type || 'Campur',
                        ownerName: user?.displayName || user?.name || form.omnichannelContactName || 'Mitra RuangSinggah',
                        ownerEmail: user?.email || undefined,
                        ownerPhone: user?.phone || form.omnichannelContactPhone || undefined,
                        totalRoomTypes: (form.roomTypes || []).length,
                        totalUnits: (form.roomTypes || []).reduce((sum: number, r: any) => sum + (Number(r.availableRoomCount ?? 1)), 0),
                        coverPhotoUrl: coverPhoto || undefined,
                        isResubmission: true
                    }).catch(() => {});
                }

                showToast.success(neededSelfSetup
                    ? 'Data & foto mandiri berhasil dilengkapi! Kost Anda kini aktif tayang sebagai Kost Biasa.'
                    : 'Perubahan berhasil disimpan! Data kost Anda telah diperbarui dan langsung aktif tayang pada listing publik.');
            } else {
                // Instant Publish: Listing baru langsung berstatus 'published' dan aktif tayang di katalog publik
                const newPropertyId = await addPropertyWithMedia({ ...data, status: 'published', isVerified: false }, pendingUploadPayload, []);
                
                // Bersihkan draft setelah pendaftaran berhasil
                try {
                    localStorage.removeItem(storageKey);
                    window.dispatchEvent(new Event('kost_draft_updated'));
                } catch {}

                const ownerEmail = user?.email || '';
                const ownerName = user?.displayName || user?.name || form.omnichannelContactName || 'Mitra RuangSinggah';
                const coverPhoto = allImagesList[0]?.url || allImagesList[0]?.original || '';

                // 1. Kirim email ucapan selamat resmi dari RuangSinggah via Brevo REST API ke email mitra
                if (ownerEmail) {
                    sendMitraPublishedEmailBrevo({
                        email: ownerEmail,
                        name: ownerName,
                        propertyName: form.title || 'Kost Baru Mitra',
                        propertyId: newPropertyId,
                        city: form.city || undefined,
                        address: form.address || undefined,
                        price: finalPrice,
                        type: form.type || 'Campur',
                        coverUrl: coverPhoto || undefined
                    });
                }

                // 2. Notifikasi admin untuk keperluan peninjauan/audit kualitas & keamanan pasca-tayang
                notifyAdminPropertyReview({
                    propertyId: newPropertyId,
                    propertyName: form.title || 'Kost Baru Mitra',
                    propertyCity: `${form.city || ''}${form.area ? ' (' + form.area + ')' : ''}`.trim() || undefined,
                    propertyAddress: form.address || undefined,
                    propertyPrice: finalPrice,
                    propertyType: form.type || 'Campur',
                    ownerName: ownerName,
                    ownerEmail: ownerEmail || undefined,
                    ownerPhone: user?.phone || form.omnichannelContactPhone || undefined,
                    totalRoomTypes: (form.roomTypes || []).length,
                    totalUnits: (form.roomTypes || []).reduce((sum: number, r: any) => sum + (Number(r.availableRoomCount ?? 1)), 0),
                    coverPhotoUrl: coverPhoto || undefined,
                    isResubmission: false
                }).catch(notifErr => {
                    console.warn('[NOTIF_ADMIN_AUDIT] Gagal mengirim notifikasi audit admin:', notifErr);
                });

                showToast.success('Selamat! Pendaftaran kost Anda berhasil dipublikasikan dan langsung aktif tayang di katalog RuangSinggah.id. Surat pemberitahuan telah dikirim ke email Anda.');
            }
            onSuccess();
        } catch (e: any) {
            setError(e.message || 'Gagal menyimpan. Coba lagi.');
        } finally {
            setSubmitting(false);
        }
    };



    // ── render step ─────────────────────────────────────────────────────────────
    const renderStep = () => {
        switch (step) {

            // ── STEP 0: Info Dasar ─────────────────────────────────────────────
            case 0: return (
                <div className="space-y-5">
                    <Field label="Nama Kost" required>
                        <Input
                            placeholder="Contoh: Kost Orange Premium Tebet"
                            value={form.title || ''}
                            onChange={e => upd('title', e.target.value)}
                            icon={<Home size={16} />}
                        />
                    </Field>

                    <Field label="Tipe Kost" required>
                        <div className="flex gap-2">
                            {(['Putra', 'Putri', 'Campur'] as const).map(t => (
                                <button key={t} type="button" onClick={() => upd('type', t)}
                                    className={`flex-1 h-12 rounded-2xl text-sm font-bold border-2 transition-all cursor-pointer ${form.type === t ? 'bg-orange-500 text-white border-orange-500 shadow-xs' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}>
                                    {t === 'Putra' ? '♂ Putra' : t === 'Putri' ? '♀ Putri' : '⚡ Campur'}
                                </button>
                            ))}
                        </div>
                    </Field>

                    <Field label="Deskripsi Kost" required hint="Ceritakan keunggulan kost Anda (min. 50 karakter)">
                        <Textarea
                            rows={4}
                            placeholder="Kost nyaman dan strategis dekat kampus, dilengkapi fasilitas lengkap..."
                            value={form.description || ''}
                            onChange={e => upd('description', e.target.value)}
                        />
                    </Field>
                </div>
            );

            // ── STEP 1: Lokasi ─────────────────────────────────────────────────
            case 1: return (
                <div className="space-y-5">
                    <div className="bg-blue-50 border border-blue-100 rounded-2xl p-3 text-xs font-medium text-blue-700">
                        🗺️ Gunakan peta di bawah untuk menentukan lokasi kost secara presisi. Klik peta atau cari alamat.
                    </div>

                    <Field label="Pilih Lokasi di Peta" required>
                        <MapPicker
                            lat={form.location?.lat || -6.2088}
                            lng={form.location?.lng || 106.8456}
                            onLocationChange={handleLocationChange}
                        />
                    </Field>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Provinsi" hint="Otomatis terdeteksi dari titik peta">
                            <Input placeholder="Contoh: Sulawesi Selatan / DKI Jakarta"
                                value={form.province || ''} onChange={e => upd('province', e.target.value)}
                                icon={<MapPin size={16} className="text-orange-500" />} />
                        </Field>

                        <Field label="Kota / Kabupaten" required hint="Contoh: Makassar, Jakarta Selatan">
                            <Input placeholder="Contoh: Makassar / Jakarta Selatan"
                                value={form.city || ''} onChange={e => upd('city', e.target.value)}
                                icon={<MapPin size={16} className="text-orange-500" />} />
                        </Field>
                    </div>

                    <Field label="Kecamatan / Area" hint="Contoh: Tamalanrea, Tebet, Coblong">
                        <Input placeholder="Contoh: Tamalanrea, Tebet, Coblong"
                            value={form.area || ''} onChange={e => upd('area', e.target.value)}
                            icon={<MapPin size={16} className="text-gray-400" />} />
                    </Field>

                    <Field label="Alamat Lengkap" hint="Otomatis terisi dari peta, bisa diedit manual">
                        <Textarea rows={3} placeholder="Jl. Perintis Kemerdekaan KM 10, Tamalanrea..."
                            value={form.address || ''} onChange={e => upd('address', e.target.value)} />
                    </Field>

                    {managementOption !== 'kostmanager' && (
                        <Field label="Dekat Kampus & Landmark Terdekat" hint="Otomatis terdeteksi dari titik Google Maps, bisa diedit atau ditambah manual">
                            <div className="space-y-3">
                                {isScanningLandmarks && (
                                    <div className="flex items-center gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200/80 rounded-2xl text-amber-800 text-xs font-bold animate-pulse">
                                        <Loader2 size={16} className="text-amber-500 animate-spin shrink-0" />
                                        <span>Memindai kampus, rumah sakit, mall, & fasilitas terdekat dari Google Maps...</span>
                                    </div>
                                )}

                                {(form.campuses || []).filter(c => !isGarbageFacility(c.name)).map((c, i) => (
                                    <div key={i} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-gray-50 p-2.5 rounded-2xl border border-gray-100 transition-all hover:border-orange-200">
                                        <div className="flex-1 space-y-2 w-full">
                                            <div className="flex gap-2 w-full">
                                                <Input placeholder="Nama kampus/landmark (Cth: UNHAS / RS Wahidin)" value={c.name}
                                                    onChange={e => { 
                                                        const a = [...(form.campuses||[])]; 
                                                        const targetIdx = a.findIndex(item => item === c);
                                                        if (targetIdx !== -1) {
                                                            a[targetIdx] = { ...a[targetIdx], name: e.target.value };
                                                            upd('campuses', a);
                                                        }
                                                    }} 
                                                    className="w-full"
                                                />
                                                <button 
                                                    type="button" 
                                                    onClick={() => {
                                                        const targetIdx = (form.campuses || []).findIndex(item => item === c);
                                                        if (targetIdx !== -1) searchFacilityCoordinates('campuses', targetIdx, c.name);
                                                    }}
                                                    disabled={isSearchingFacility[`campuses-${i}`]}
                                                    className="bg-orange-500 text-white px-3 py-2 rounded-xl text-[10px] sm:text-xs font-bold shrink-0 hover:bg-orange-600 disabled:opacity-50"
                                                >
                                                    {isSearchingFacility[`campuses-${i}`] ? 'Mencari...' : 'Cari'}
                                                </button>
                                                <button 
                                                    type="button" 
                                                    onClick={() => {
                                                        const targetIdx = (form.campuses || []).findIndex(item => item === c);
                                                        if (targetIdx !== -1) setActiveMapPicker({ field: 'campuses', index: targetIdx });
                                                    }}
                                                    className="bg-white border text-gray-500 border-gray-200 px-3 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex items-center justify-center shrink-0 hover:bg-gray-50 hover:text-orange-500 transition-colors"
                                                    title="Pilih Manual di Peta"
                                                >
                                                    📍 Peta
                                                </button>
                                            </div>
                                            {c.distance && (() => {
                                                const walk = c.walkDuration || (() => {
                                                    const kmMatch = c.distance.match(/[\d.]+/);
                                                    return kmMatch ? `${Math.ceil((parseFloat(kmMatch[0]) / 4.2) * 60)} Mnt` : '5 Mnt';
                                                })();
                                                const moto = c.motoDuration || (() => {
                                                    const kmMatch = c.distance.match(/[\d.]+/);
                                                    return kmMatch ? `${Math.ceil((parseFloat(kmMatch[0]) / 28) * 60) + 1} Mnt` : '2 Mnt';
                                                })();
                                                const car = c.carDuration || (() => {
                                                    const kmMatch = c.distance.match(/[\d.]+/);
                                                    return kmMatch ? `${Math.ceil((parseFloat(kmMatch[0]) / 18) * 60) + 2} Mnt` : '4 Mnt';
                                                })();

                                                return (
                                                    <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-gray-100 w-full mt-2 shadow-xs">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Rute Google Maps:</span>
                                                            {c.isLiveGoogleApi && (
                                                                <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-600 text-[9px] font-bold rounded-md border border-emerald-200/60">
                                                                    Live Rute
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-3 text-xs font-bold text-gray-700">
                                                            <span className="flex items-center gap-1" title="Jalan Kaki">🚶 {walk}</span>
                                                            <span className="text-gray-300">•</span>
                                                            <span className="flex items-center gap-1" title="Sepeda Motor">🏍️ {moto}</span>
                                                            <span className="text-gray-300">•</span>
                                                            <span className="flex items-center gap-1" title="Mobil">🚗 {car}</span>
                                                        </div>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Input placeholder="Jarak" value={c.distance}
                                                onChange={e => { 
                                                    const a = [...(form.campuses||[])]; 
                                                    const targetIdx = a.findIndex(item => item === c);
                                                    if (targetIdx !== -1) {
                                                        a[targetIdx] = { ...a[targetIdx], distance: e.target.value };
                                                        upd('campuses', a);
                                                    }
                                                }}
                                                className="!w-24 sm:!w-32 shrink-0" 
                                            />
                                            <button type="button" onClick={() => upd('campuses', (form.campuses || []).filter(item => item !== c))}
                                                className="p-3 text-rose-400 hover:bg-rose-100 bg-white rounded-xl shrink-0"
                                                title="Hapus Landmark Ini">
                                                <Trash2 size={16}/>
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                                    <button type="button"
                                        onClick={() => upd('campuses',[...(form.campuses||[]),{name:'',distance:'',transportMode:'walk'}])}
                                        className="flex-1 h-10 border-2 border-dashed border-gray-200 rounded-2xl text-xs font-bold text-gray-500 hover:border-orange-300 hover:text-orange-500 transition-colors flex items-center justify-center gap-2">
                                        <Plus size={14} /> Tambah Landmark / Kampus Manual
                                    </button>

                                    {form.location?.lat && form.location?.lng && (
                                        <button type="button"
                                            onClick={() => detectNearbyLandmarks(form.location!.lat, form.location!.lng)}
                                            disabled={isScanningLandmarks}
                                            className="h-10 px-4 bg-orange-50 border border-orange-200 rounded-2xl text-xs font-bold text-orange-600 hover:bg-orange-100 transition-colors flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50">
                                            <Sparkles size={14} /> Pindai Ulang Landmark
                                        </button>
                                    )}
                                </div>
                            </div>
                        </Field>
                    )}

                    {/* MODAL: DEDICATED FACILITY LOCATION PICKER */}
                    {activeMapPicker && (
                        <FacilityLocationModal
                            facilityName={(form[activeMapPicker.field] || [])[activeMapPicker.index]?.name || 'Landmark'}
                            initialLat={(form[activeMapPicker.field] || [])[activeMapPicker.index]?.lat}
                            initialLng={(form[activeMapPicker.field] || [])[activeMapPicker.index]?.lng}
                            kostLat={form.location?.lat}
                            kostLng={form.location?.lng}
                            cityName={form.city}
                            provinceName={form.province}
                            onSave={(lat, lng) => handleMapPickerSave(lat, lng)}
                            onClose={() => setActiveMapPicker(null)}
                        />
                    )}
                </div>
            );

            // ── STEP 2 (Langkah 3): Tipe Kamar & Harga (Bertahap & Ringkasan) ──
            case 2: {
                const roomList = form.roomTypes || [];
                const isFormOpen = editingRoomIndex !== null;

                // ── A. TAMPILAN SUB-WIZARD BERTAHAP (Tambah / Edit Kamar) ──
                if (isFormOpen) {
                    const isNew = editingRoomIndex === null || editingRoomIndex === -1;
                    const isCustomName = !ROOM_TYPE_PRESETS.includes(draftRoom.name);
                    const activePeriods = (draftRoom.pricing || []).map(p => p.period);
                    const lowestPeriod = activePeriods.length > 0 
                        ? activePeriods.reduce((min, p) => periodWeights[p] < periodWeights[min] ? p : min, activePeriods[0]) 
                        : 'bulanan';
                    const lowestPeriodLabel = periodLabels[lowestPeriod] || 'Bulanan';
                    const roomArea = calculateRoomArea(draftRoom.size);

                    return (
                        <div className="space-y-5 animate-in fade-in-50 duration-200">
                            {/* Header Form Bertahap */}
                            <div className="bg-gradient-to-br from-orange-50 via-amber-50/40 to-white p-4 sm:p-5 rounded-3xl border border-orange-200/80 shadow-xs">
                                <div className="flex items-center justify-between gap-3 mb-3.5">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-9 h-9 rounded-2xl bg-orange-500 text-white flex items-center justify-center font-black text-xs shadow-sm shadow-orange-500/20">
                                            <Bed size={18} />
                                        </div>
                                        <div>
                                            <h3 className="text-sm sm:text-base font-black text-gray-900 uppercase tracking-tight">
                                                {isNew ? 'Tambah Tipe Kamar Baru' : `Edit: ${draftRoom.name || 'Tipe Kamar'}`}
                                            </h3>
                                            <p className="text-[11px] text-gray-500 mt-0.5">
                                                Langkah {roomSubStep} dari 3 • {roomSubStep === 1 ? 'Profil & Ukuran Kamar' : roomSubStep === 2 ? 'Kapasitas & Unit Kamar' : 'Periode Sewa & Tarif'}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Tombol Batal Selalu Tersedia */}
                                    <button
                                        type="button"
                                        onClick={cancelRoomDraft}
                                        className="h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl text-xs font-bold text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 hover:text-gray-900 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                    >
                                        <X size={14} />
                                        <span>Batal</span>
                                    </button>
                                </div>

                                {/* Mini Stepper 3 Tahap Responsif */}
                                <div className="grid grid-cols-3 gap-1.5 pt-2.5 border-t border-orange-100/80">
                                    {[
                                        { s: 1, label: '1. Profil & Ukuran', short: '1. Profil' },
                                        { s: 2, label: '2. Kapasitas & Unit', short: '2. Kapasitas' },
                                        { s: 3, label: '3. Periode & Tarif', short: '3. Tarif' },
                                    ].map((item) => {
                                        const isCurrent = roomSubStep === item.s;
                                        const isCompleted = roomSubStep > item.s;

                                        return (
                                            <button
                                                key={item.s}
                                                type="button"
                                                onClick={() => {
                                                    // Navigasi aman: boleh mundur, atau maju jika step saat ini sudah tervalidasi
                                                    if (item.s < roomSubStep || (roomSubStep === 1 && draftRoom.name && draftRoom.size) || (roomSubStep === 2 && (draftRoom.availableRoomCount || 0) > 0)) {
                                                        setRoomSubStep(item.s as 1 | 2 | 3);
                                                    }
                                                }}
                                                className={`py-2 px-1.5 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
                                                    isCurrent
                                                        ? 'bg-orange-500 text-white shadow-xs ring-2 ring-orange-200'
                                                        : isCompleted
                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100/70'
                                                            : 'bg-white/70 text-gray-400 border border-gray-200/70 hover:text-gray-600'
                                                }`}
                                            >
                                                {isCompleted && <Check size={12} className="stroke-[3]" />}
                                                <span className="hidden sm:inline">{item.label}</span>
                                                <span className="sm:hidden">{item.short}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* KONTEN TAHAP 1: Profil & Ukuran Kamar */}
                            {roomSubStep === 1 && (
                                <div className="bg-white rounded-3xl border border-gray-200/90 shadow-xs p-4 sm:p-6 space-y-5 animate-in fade-in-50 duration-200">
                                    {/* Nama Tipe Kamar */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <label className="text-[11px] font-black text-gray-800 uppercase tracking-wider">
                                                Nama Tipe Kamar
                                            </label>
                                            <span className="text-[10px] text-gray-400 font-bold">Pilih preset atau nama kustom</span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 mb-2.5">
                                            {ROOM_TYPE_PRESETS.map(preset => {
                                                const isSelected = draftRoom.name === preset;
                                                return (
                                                    <button
                                                        key={preset}
                                                        type="button"
                                                        onClick={() => updDraftRoom('name', preset)}
                                                        className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-orange-500 text-white shadow-xs'
                                                                : 'bg-gray-50 text-gray-700 border border-gray-200 hover:border-orange-300 hover:bg-orange-50/50'
                                                        }`}
                                                    >
                                                        {preset}
                                                    </button>
                                                );
                                            })}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!isCustomName) updDraftRoom('name', '');
                                                }}
                                                className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                                    isCustomName
                                                        ? 'bg-orange-500 text-white shadow-xs'
                                                        : 'bg-gray-50 text-gray-700 border border-gray-200 hover:border-orange-300 hover:bg-orange-50/50'
                                                }`}
                                            >
                                                + Kustom
                                            </button>
                                        </div>

                                        {isCustomName && (
                                            <div className="animate-in fade-in-50 duration-200">
                                                <input
                                                    type="text"
                                                    placeholder="Tuliskan nama tipe kamar kustom (Contoh: VIP Mezzanine, Standard AC, Kamar Paviliun)..."
                                                    value={draftRoom.name || ''}
                                                    onChange={e => updDraftRoom('name', e.target.value)}
                                                    className="w-full h-11 px-3.5 bg-gray-50/80 border border-orange-300 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:border-orange-500 outline-none transition-all shadow-2xs"
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {/* Ukuran Kamar & Estimasi Luas */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <label className="text-[11px] font-black text-gray-800 uppercase tracking-wider">
                                                Ukuran Kamar
                                            </label>
                                            <span className="text-[10px] text-gray-400 font-bold">Pilih cepat atau ketik manual</span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 mb-2.5">
                                            {ROOM_SIZE_PRESETS.map(sp => {
                                                const isSelected = draftRoom.size === sp;
                                                const area = calculateRoomArea(sp);
                                                return (
                                                    <button
                                                        key={sp}
                                                        type="button"
                                                        onClick={() => updDraftRoom('size', sp)}
                                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                                            isSelected
                                                                ? 'bg-gray-900 text-white shadow-xs'
                                                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                                        }`}
                                                    >
                                                        <span>{sp}</span>
                                                        {area && <span className={`text-[10px] opacity-75`}>({area} m²)</span>}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <div className="relative">
                                            <input 
                                                type="text" 
                                                placeholder="Contoh: 3x4 m, 4x5 m, 3.5x4 m" 
                                                value={draftRoom.size || ''} 
                                                onChange={e => updDraftRoom('size', e.target.value)} 
                                                className="w-full h-11 pl-3.5 pr-28 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-800 focus:bg-white focus:border-orange-500 outline-none transition-all"
                                            />
                                            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                                                {roomArea && (
                                                    <span className="px-2 py-0.5 bg-orange-50 border border-orange-200 text-orange-700 text-[10px] font-black rounded-lg">
                                                        ± {roomArea} m²
                                                    </span>
                                                )}
                                                <Maximize2 size={15} className="text-gray-400" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Tombol Lanjut ke Tahap 2 */}
                                    <div className="pt-3 border-t border-gray-100 flex justify-end">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!draftRoom.name?.trim()) {
                                                    showToast.warning('Nama tipe kamar wajib diisi.');
                                                    return;
                                                }
                                                if (!draftRoom.size?.trim()) {
                                                    showToast.warning('Ukuran kamar wajib diisi (contoh: 3x4 m).');
                                                    return;
                                                }
                                                setRoomSubStep(2);
                                            }}
                                            className="h-11 px-6 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                                        >
                                            <span>Lanjut ke Kapasitas</span>
                                            <ChevronRight size={16} />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* KONTEN TAHAP 2: Kapasitas & Ketersediaan Kamar */}
                            {roomSubStep === 2 && (
                                <div className="bg-white rounded-3xl border border-gray-200/90 shadow-xs p-4 sm:p-6 space-y-5 animate-in fade-in-50 duration-200">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/70 p-4 rounded-2xl border border-gray-100">
                                        {/* Kapasitas Maksimal */}
                                        <div>
                                            <label className="block text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">
                                                Maks. Kapasitas Penghuni
                                            </label>
                                            <div className="flex gap-1.5">
                                                {[
                                                    { cap: 1, label: '1 Orang', sub: 'Single', icon: <User size={13} /> },
                                                    { cap: 2, label: '2 Orang', sub: 'Berdua', icon: <Users size={13} /> },
                                                    { cap: 3, label: '3 Orang', sub: 'Bersama', icon: <Users size={13} /> },
                                                ].map(item => {
                                                    const isSelected = draftRoom.maxOccupants === item.cap;
                                                    return (
                                                        <button
                                                            key={item.cap}
                                                            type="button"
                                                            onClick={() => updDraftRoom('maxOccupants', item.cap)}
                                                            className={`flex-1 py-2 px-1 rounded-xl text-center transition-all cursor-pointer border ${
                                                                isSelected
                                                                    ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                                                                    : 'bg-white text-gray-700 border-gray-200 hover:border-orange-300'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-center gap-1 font-black text-xs">
                                                                {item.icon}
                                                                <span>{item.cap}</span>
                                                            </div>
                                                            <span className={`text-[9px] block mt-0.5 ${isSelected ? 'text-orange-100' : 'text-gray-400'}`}>
                                                                {item.sub}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Ketersediaan Unit */}
                                        <div>
                                            <label className="block text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">
                                                Ketersediaan Unit Kamar
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const current = draftRoom.availableRoomCount || 0;
                                                        if (current > 1) updDraftRoom('availableRoomCount', current - 1);
                                                    }}
                                                    className="w-11 h-11 bg-white border border-gray-200 hover:border-gray-400 rounded-xl flex items-center justify-center font-black text-base text-gray-700 active:scale-95 transition-all cursor-pointer shadow-2xs"
                                                >
                                                    -
                                                </button>
                                                <div className="flex-1 text-center bg-white border border-gray-200 rounded-xl h-11 flex items-center justify-center px-2">
                                                    <span className="text-base font-black text-gray-900">{draftRoom.availableRoomCount || 1}</span>
                                                    <span className="text-[11px] text-gray-400 font-bold ml-1.5">Unit Kamar</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const current = draftRoom.availableRoomCount || 1;
                                                        updDraftRoom('availableRoomCount', current + 1);
                                                    }}
                                                    className="w-11 h-11 bg-white border border-gray-200 hover:border-gray-400 rounded-xl flex items-center justify-center font-black text-base text-gray-700 active:scale-95 transition-all cursor-pointer shadow-2xs"
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Pertanyaan Eksplisit Biaya Tambahan Penghuni > 1 Orang */}
                                    {(draftRoom.maxOccupants && draftRoom.maxOccupants > 1) ? (
                                        <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-2.5 animate-in fade-in-50 duration-200">
                                            <div>
                                                <div className="flex items-center gap-1.5 text-amber-900 font-black text-xs">
                                                    <Users size={15} className="text-amber-600" />
                                                    <span>Biaya Sewa Tambahan Penghuni Ekstra</span>
                                                </div>
                                                <p className="text-[11px] text-gray-600 mt-1">
                                                    Apakah ada biaya sewa tambahan jika kamar dihuni lebih dari 1 orang?
                                                </p>
                                            </div>

                                            {/* Pilihan: Tidak / Ya */}
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setHasExtraFee(false);
                                                        updDraftRoom('additionalCostPerPerson', 0);
                                                    }}
                                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                        hasExtraFee === false
                                                            ? 'bg-gray-900 text-white shadow-xs'
                                                            : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
                                                    }`}
                                                >
                                                    Tidak, Biaya Tetap Sama
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setHasExtraFee(true)}
                                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                        hasExtraFee === true
                                                            ? 'bg-orange-500 text-white shadow-xs'
                                                            : 'bg-white text-gray-700 border border-gray-200 hover:border-orange-300'
                                                    }`}
                                                >
                                                    Ya, Ada Biaya Tambahan
                                                </button>
                                            </div>

                                            {/* Hint informatif bahwa nominal ditentukan di Tahap 3 */}
                                            {hasExtraFee === true && (
                                                <p className="text-[10px] text-amber-800 font-medium bg-amber-100/60 p-2.5 rounded-xl border border-amber-200/50 animate-in fade-in-50 duration-200">
                                                    💡 Besaran nominal biaya tambahan per orang akan Anda tentukan pada langkah berikutnya (Harga Sewa).
                                                </p>
                                            )}
                                        </div>
                                    ) : draftRoom.maxOccupants === 1 ? (
                                        <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200/70 text-[11px] text-gray-500 flex items-center gap-2">
                                            <Users size={15} className="text-gray-400 shrink-0" />
                                            <span>Kamar ini dikhususkan untuk 1 penghuni (Single). Pilih <strong>2 Orang</strong> atau <strong>3 Orang</strong> jika ingin mengizinkan penghuni tambahan &amp; mengatur biaya tambahannya.</span>
                                        </div>
                                    ) : (
                                        <div className="p-3.5 bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-[11px] text-gray-500 flex items-center gap-2">
                                            <Users size={15} className="text-gray-400 shrink-0" />
                                            <span>Silakan tentukan kapasitas maksimal penghuni kamar di atas (1, 2, atau 3 Orang) untuk mengatur ketentuan sewa dan penghuni tambahan.</span>
                                        </div>
                                    )}

                                    {/* Tombol Navigasi Tahap 2 */}
                                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                                        <button
                                            type="button"
                                            onClick={() => setRoomSubStep(1)}
                                            className="h-11 px-4 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-2xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                        >
                                            <ChevronLeft size={16} />
                                            <span>Kembali</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!draftRoom.maxOccupants || draftRoom.maxOccupants < 1) {
                                                    showToast.warning('Silakan tentukan kapasitas maksimal penghuni kamar (1, 2, atau 3 Orang).');
                                                    return;
                                                }
                                                if (draftRoom.maxOccupants > 1 && hasExtraFee === null) {
                                                    showToast.warning('Silakan tentukan apakah ada biaya sewa tambahan jika kamar dihuni lebih dari 1 orang (Pilih "Tidak, Biaya Tetap Sama" atau "Ya, Ada Biaya Tambahan").');
                                                    return;
                                                }
                                                if ((draftRoom.availableRoomCount || 0) < 1) {
                                                    showToast.warning('Jumlah ketersediaan kamar minimal 1 unit.');
                                                    return;
                                                }
                                                setRoomSubStep(3);
                                            }}
                                            className="h-11 px-6 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                                        >
                                            <span>Lanjut ke Harga</span>
                                            <ChevronRight size={16} />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* KONTEN TAHAP 3: Periode Sewa & Harga */}
                            {roomSubStep === 3 && (
                                <div className="bg-white rounded-3xl border border-gray-200/90 shadow-xs p-4 sm:p-6 space-y-5 animate-in fade-in-50 duration-200">
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="text-[11px] font-black text-gray-800 uppercase tracking-wider">
                                                Periode Sewa yang Ditawarkan
                                            </label>
                                            <span className="text-[10px] text-gray-400 font-bold">Pilih minimal 1 periode</span>
                                        </div>
                                        <p className="text-[10px] text-gray-500 mb-2.5">
                                            Aktifkan periode sewa yang tersedia untuk tipe kamar ini (bebas tentukan skema sewa apa pun: harian, mingguan, bulanan, dll).
                                        </p>

                                        {/* Chips Pilihan Periode */}
                                        <div className="flex flex-wrap gap-1.5">
                                            {PRICING_PERIODS.map(({ key, label }) => {
                                                const isActive = (draftRoom.pricing || []).some(p => p.period === key);

                                                return (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        onClick={() => toggleDraftRoomPricingPeriod(key)}
                                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                                            isActive
                                                                ? 'bg-orange-500 text-white shadow-xs'
                                                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border border-transparent'
                                                        }`}
                                                    >
                                                        <span>{isActive ? '✓' : '+'}</span>
                                                        <span>{label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Banner Kalkulasi Kelipatan Otomatis (Jika Ada >= 2 Pilihan Bulanan ke Atas) */}
                                    {(() => {
                                        const activeMonthPeriods = MONTH_BASED_CONFIG.filter(m => (draftRoom.pricing || []).some(p => p.period === m.key));
                                        if (activeMonthPeriods.length < 2) return null;
                                        const base = activeMonthPeriods[0];
                                        return (
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl animate-in fade-in-50 duration-200">
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                                                        <Zap size={15} className="fill-white" />
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-black text-amber-950">
                                                            Kalkulasi Otomatis Berbasis Kelipatan {base.label}
                                                        </p>
                                                        <p className="text-[10px] text-amber-800">
                                                            Isi harga <strong>{base.label}</strong>, lalu klik tombol kelipatan untuk mengisi otomatis masa sewa di atasnya.
                                                        </p>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={applyAllMultipliers}
                                                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-[11px] font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs shrink-0"
                                                >
                                                    <Zap size={13} className="fill-white" />
                                                    <span>Hitung Semua Kelipatan</span>
                                                </button>
                                            </div>
                                        );
                                    })()}

                                    {/* Pesan Jika Belum Ada Periode yang Dipilih */}
                                    {(!draftRoom.pricing || draftRoom.pricing.length === 0) && (
                                        <div className="p-4 bg-orange-50/60 rounded-2xl border border-dashed border-orange-200 text-center space-y-1">
                                            <p className="text-xs font-black text-orange-950">Belum ada periode sewa yang dipilih</p>
                                            <p className="text-[10px] text-orange-800">
                                                Silakan tentukan minimal 1 periode sewa di atas untuk mengisi harga.
                                            </p>
                                        </div>
                                    )}

                                    {/* Input Kolom Harga Hanya untuk Periode yang Aktif */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                        {PRICING_PERIODS.filter(({ key }) => (draftRoom.pricing || []).some(p => p.period === key)).map(({ key, label }) => {
                                            const val = draftRoom.pricing?.find(p => p.period === key)?.price || '';
                                            const isMonthly = key === 'bulanan';
                                            const multInfo = getMultiplierInfo(key);
                                            const activeMonthPeriods = MONTH_BASED_CONFIG.filter(m => (draftRoom.pricing || []).some(p => p.period === m.key));
                                            const isBaseMonthPeriod = activeMonthPeriods.length >= 2 && activeMonthPeriods[0].key === key;

                                            return (
                                                <div 
                                                    key={key} 
                                                    className={`p-3.5 rounded-2xl border transition-all ${
                                                        isMonthly 
                                                            ? 'bg-orange-50/40 border-orange-200 ring-1 ring-orange-200' 
                                                            : isBaseMonthPeriod
                                                                ? 'bg-emerald-50/40 border-emerald-200 ring-1 ring-emerald-200'
                                                                : 'bg-gray-50 border-gray-200'
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-1.5 mb-2">
                                                        <span className="text-[11px] font-black text-gray-800 flex items-center gap-1.5 flex-wrap">
                                                            <DollarSign size={13} className={isMonthly ? 'text-orange-600' : isBaseMonthPeriod ? 'text-emerald-600' : 'text-gray-400'} />
                                                            <span>Harga Sewa {label}</span>
                                                            {isMonthly && (
                                                                <span className="px-1.5 py-0.5 bg-orange-100 text-orange-800 text-[8px] font-black uppercase rounded-md">
                                                                    Bulanan
                                                                </span>
                                                            )}
                                                            {isBaseMonthPeriod && (
                                                                <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 text-[8px] font-black uppercase rounded-md" title="Masa sewa bulanan terendah yang menjadi dasar perhitungan kelipatan">
                                                                    Acuan Dasar
                                                                </span>
                                                            )}
                                                        </span>

                                                        {/* Tombol Kalkulasi Kelipatan Otomatis (Hanya untuk Bulanan ke Atas yang Lebih Tinggi dari Acuan) */}
                                                        {multInfo && (
                                                            <button
                                                                type="button"
                                                                onClick={() => applyMultiplierPrice(key)}
                                                                className="px-2 py-1 bg-amber-100 hover:bg-amber-200 active:scale-95 text-amber-900 border border-amber-300 rounded-lg text-[10px] font-black flex items-center gap-1 transition-all cursor-pointer shadow-2xs shrink-0"
                                                                title={`Hitung kelipatan ${multInfo.multiplier}x dari harga ${multInfo.basePeriod.label}`}
                                                            >
                                                                <Zap size={11} className="text-amber-600 fill-amber-500 shrink-0" />
                                                                <span>Hitung {multInfo.multiplier}x {multInfo.basePeriod.label}</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                    <div className="relative">
                                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                                                            Rp
                                                        </span>
                                                        <input 
                                                            type="text" 
                                                            inputMode="numeric"
                                                            placeholder="0"
                                                            value={val !== '' && val !== 0 ? formatCurrencyInput(val) : ''}
                                                            onChange={e => updDraftRoomPrice(key, parseCurrencyInput(e.target.value))}
                                                            className="w-full h-10 pl-9 pr-3 bg-white border border-gray-200 rounded-xl text-sm font-black text-gray-900 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none" 
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Input Nominal Biaya Tambahan Penghuni (Ditampilkan Terpadu di Tahap Harga) */}
                                    {(hasExtraFee === true || (draftRoom.additionalCostPerPerson || 0) > 0) && (
                                        <div className="p-4 bg-amber-50/70 rounded-2xl border border-amber-200 space-y-2 animate-in fade-in-50 duration-200">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-1.5 text-amber-900 font-black text-xs">
                                                    <Users size={15} className="text-amber-600" />
                                                    <span>Biaya Tambahan Penghuni Ekstra (&gt; 1 Orang)</span>
                                                </div>
                                                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 text-[9px] font-black uppercase rounded-md">
                                                    Per Orang / Bulan
                                                </span>
                                            </div>
                                            <p className="text-[10px] text-gray-600">
                                                Ditagihkan per orang tambahan jika kamar diisi oleh lebih dari 1 penghuni.
                                            </p>
                                            <div className="relative w-full sm:w-72 pt-1">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                                                    Rp
                                                </span>
                                                <input 
                                                    type="text" 
                                                    inputMode="numeric"
                                                    placeholder="Contoh: 50.000" 
                                                    value={draftRoom.additionalCostPerPerson ? formatCurrencyInput(draftRoom.additionalCostPerPerson) : ''} 
                                                    onChange={e => updDraftRoom('additionalCostPerPerson', parseCurrencyInput(e.target.value))} 
                                                    className="w-full h-10 bg-white border border-gray-300 rounded-xl pl-9 pr-3 text-sm font-black text-gray-900 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500" 
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Tombol Simpan Tipe Kamar */}
                                    <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                                        <button
                                            type="button"
                                            onClick={() => setRoomSubStep(2)}
                                            className="h-11 px-4 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-2xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                        >
                                            <ChevronLeft size={16} />
                                            <span>Kembali</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={saveDraftRoom}
                                            className="h-11 px-6 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md transition-all cursor-pointer"
                                        >
                                            <CheckCircle2 size={16} />
                                            <span>Simpan Tipe Kamar</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                }

                // ── B. TAMPILAN IKHTISAR AWAL (Jika Belum Ada Tipe Kamar Sama Sekali) ──
                if (roomList.length === 0) {
                    return (
                        <div className="bg-gradient-to-br from-orange-50/80 via-amber-50/30 to-white rounded-3xl border border-orange-200/80 p-6 sm:p-8 text-center space-y-6 shadow-xs animate-in fade-in-50 duration-200">
                            <div className="mx-auto w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-tr from-orange-500 to-amber-400 text-white flex items-center justify-center shadow-lg shadow-orange-500/25">
                                <Bed size={32} className="sm:w-10 sm:h-10" />
                            </div>

                            <div className="max-w-md mx-auto space-y-2">
                                <h3 className="text-base sm:text-lg font-black text-gray-900 tracking-tight">
                                    Atur Tipe Kamar &amp; Tarif Sewa
                                </h3>
                                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                                    Daftarkan tipe kamar yang tersedia di kost Anda (misal: Standard, AC, Kamar Mandi Dalam) beserta ukuran, ketersediaan unit, dan harga sewanya.
                                </p>
                            </div>

                            {/* 3 Keunggulan / Poin Informasi */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-xl mx-auto text-left pt-1">
                                <div className="p-3 bg-white/90 rounded-2xl border border-orange-100/90 shadow-2xs flex items-start gap-2.5">
                                    <div className="w-7 h-7 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 mt-0.5">
                                        <Layers size={14} />
                                    </div>
                                    <div>
                                        <h5 className="text-[11px] font-black text-gray-900">Multi-Tipe Kamar</h5>
                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">Bisa daftarkan beragam tipe kamar dalam satu kost</p>
                                    </div>
                                </div>

                                <div className="p-3 bg-white/90 rounded-2xl border border-orange-100/90 shadow-2xs flex items-start gap-2.5">
                                    <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                                        <DollarSign size={14} />
                                    </div>
                                    <div>
                                        <h5 className="text-[11px] font-black text-gray-900">Tarif Fleksibel</h5>
                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">Bebas atur tarif bulanan, harian, mingguan, atau tahunan</p>
                                    </div>
                                </div>

                                <div className="p-3 bg-white/90 rounded-2xl border border-orange-100/90 shadow-2xs flex items-start gap-2.5">
                                    <div className="w-7 h-7 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                                        <Users size={14} />
                                    </div>
                                    <div>
                                        <h5 className="text-[11px] font-black text-gray-900">Kapasitas Tamu</h5>
                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">Atur kuota penghuni kamar &amp; biaya sewa tambahan</p>
                                    </div>
                                </div>
                            </div>

                            {/* Tombol Call to Action Utama */}
                            <div className="pt-2">
                                <button
                                    type="button"
                                    onClick={startAddRoom}
                                    className="w-full sm:w-auto px-8 py-3.5 bg-orange-500 hover:bg-orange-600 active:scale-98 text-white rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2.5 shadow-md shadow-orange-500/25 hover:shadow-lg transition-all cursor-pointer"
                                >
                                    <Plus size={18} className="stroke-[2.5]" />
                                    <span>+ Tambah Tipe Kamar Pertama</span>
                                </button>
                            </div>

                            <p className="text-[11px] text-gray-400 font-medium pt-1">
                                💡 Fasilitas spesifik kamar (kasur, AC, kamar mandi) dan foto kamar akan diatur pada <strong>Langkah 4</strong> &amp; <strong>Langkah 5</strong>.
                            </p>
                        </div>
                    );
                }

                // ── C. TAMPILAN RINGKASAN KARTU TIPE KAMAR (Jika Sudah Ada Kamar Tersimpan) ──
                return (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <Bed className="w-5 h-5 text-orange-600" />
                                    <h3 className="font-black text-gray-900 uppercase tracking-tight text-sm sm:text-base">
                                        Tipe Kamar &amp; Tarif Sewa
                                    </h3>
                                </div>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Kelola daftar tipe kamar yang tersedia. Anda dapat menambah lebih dari 1 tipe kamar.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={startAddRoom}
                                className="px-3.5 py-2 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
                            >
                                <Plus size={14} className="stroke-[3]" />
                                <span>Tambah Tipe Kamar</span>
                            </button>
                        </div>

                        {/* Daftar Kartu Ringkasan Kamar Tersimpan */}
                        <div className="space-y-3.5">
                            {roomList.map((room, ri) => {
                                const activePricing = (room.pricing || []).filter(p => p.price > 0);
                                const monthlyPrice = room.pricing?.find(p => p.period === 'bulanan')?.price || room.price || 0;
                                const area = calculateRoomArea(room.size);

                                return (
                                    <div 
                                        key={ri} 
                                        className="bg-white rounded-3xl border border-gray-200/90 shadow-xs hover:shadow-sm p-4 sm:p-5 transition-all space-y-3.5"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center font-black text-sm shrink-0">
                                                    #{ri + 1}
                                                </div>
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h4 className="font-black text-gray-900 text-sm sm:text-base">
                                                            {room.name || `Tipe Kamar #${ri + 1}`}
                                                        </h4>
                                                        {room.size && (
                                                            <span className="px-2.5 py-0.5 bg-gray-100 text-gray-700 text-[11px] font-bold rounded-lg flex items-center gap-1">
                                                                <span>{room.size}</span>
                                                                {area && <span className="text-gray-400 font-semibold">• ± {area} m²</span>}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 mt-1">
                                                        <span className="flex items-center gap-1 font-medium">
                                                            <Users size={13} className="text-gray-400" />
                                                            <span>Maks. {room.maxOccupants || 1} Penghuni</span>
                                                        </span>
                                                        <span>•</span>
                                                        <span className={`font-bold inline-flex items-center gap-1 ${room.isAvailable !== false && (room.availableRoomCount || 0) > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                            {room.isAvailable !== false && (room.availableRoomCount || 0) > 0 
                                                                ? `✓ ${room.availableRoomCount} Unit Tersedia` 
                                                                : '✕ Unit Penuh'}
                                                        </span>
                                                        {room.additionalCostPerPerson && room.additionalCostPerPerson > 0 ? (
                                                            <>
                                                                <span>•</span>
                                                                <span className="text-amber-700 font-medium">
                                                                    +Rp {formatCurrencyInput(room.additionalCostPerPerson)}/ekstra
                                                                </span>
                                                            </>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Tombol Edit & Hapus */}
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => startEditRoom(ri)}
                                                    className="h-8 sm:h-9 px-3 text-orange-600 bg-orange-50 hover:bg-orange-100 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                                                >
                                                    <Pencil size={13} />
                                                    <span>Edit</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => removeRoom(ri)}
                                                    className="w-8 sm:w-9 h-8 sm:h-9 text-rose-500 bg-rose-50 hover:bg-rose-100 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                                                    title="Hapus tipe kamar ini"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Bagian Harga Ringkas */}
                                        <div className="pt-2.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                                            {(() => {
                                                const primaryPeriod = monthlyPrice > 0 
                                                    ? { period: 'bulanan', price: monthlyPrice, label: 'Bulan' }
                                                    : (activePricing[0] ? { ...activePricing[0], label: periodLabels[activePricing[0].period] || activePricing[0].period } : null);
                                                const secondaryPeriods = monthlyPrice > 0
                                                    ? activePricing.filter(p => p.period !== 'bulanan')
                                                    : activePricing.slice(1);

                                                return (
                                                    <>
                                                        <div>
                                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                                                                Tarif Sewa Pokok {primaryPeriod && primaryPeriod.period !== 'bulanan' ? `(${primaryPeriod.label})` : ''}
                                                            </span>
                                                            <span className="text-sm sm:text-base font-black text-orange-600">
                                                                {primaryPeriod && primaryPeriod.price > 0 
                                                                    ? `Rp ${primaryPeriod.price.toLocaleString('id-ID')} / ${primaryPeriod.label}`
                                                                    : 'Belum menetapkan tarif sewa'}
                                                            </span>
                                                        </div>

                                                        {/* Periode Tambahan Lainnya yang Aktif */}
                                                        {secondaryPeriods.length > 0 && (
                                                            <div className="flex flex-wrap gap-1">
                                                                {secondaryPeriods.map(p => (
                                                                    <span key={p.period} className="px-2 py-0.5 bg-gray-50 border border-gray-200 text-gray-600 text-[10px] font-bold rounded-lg">
                                                                        {periodLabels[p.period] || p.period}: Rp {p.price.toLocaleString('id-ID')}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Tombol Tambah Kamar Baru Lainnya */}
                        <button 
                            type="button" 
                            onClick={startAddRoom}
                            className="w-full h-20 border-2 border-dashed border-orange-200 hover:border-orange-400 bg-orange-50/20 hover:bg-orange-50/50 rounded-3xl flex items-center justify-center gap-2.5 transition-all text-orange-600 cursor-pointer group"
                        >
                            <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                                <Plus size={18} className="stroke-[2.5]" />
                            </div>
                            <span className="text-xs sm:text-sm font-black uppercase tracking-wider">+ Tambah Tipe Kamar Lainnya</span>
                        </button>

                        {/* Info Pemandu Langkah Berikutnya */}
                        <div className="p-3.5 bg-orange-50/60 rounded-2xl border border-orange-100 text-[11px] text-orange-900 flex items-center gap-2 font-medium">
                            <Sparkles size={16} className="text-orange-500 shrink-0" />
                            <span>Fasilitas detail kamar (kasur, AC, lemari, kamar mandi) dan foto untuk tipe-tipe di atas akan diatur di <strong>Langkah 4 (Fasilitas)</strong> dan <strong>Langkah 5 (Foto)</strong>.</span>
                        </div>
                    </div>
                );
            }

            // ── STEP 3 (Langkah 4): Fasilitas Properti & Kamar Dinamis ───────────
            case 3: return (
                <div className="space-y-6">
                    {/* Bagian 1: Fasilitas Umum / Gedung (Hirarkis Pola KostManager) */}
                    <div className="space-y-4">
                        <Field label="Fasilitas Gedung / Umum" hint="Pilih fasilitas utama dan lengkapi detailnya tanpa repot">
                            <HierarchicalPublicFacilityInput
                                facilities={form.facilities || []}
                                onChange={updated => upd('facilities', updated)}
                            />
                        </Field>

                        {/* Bagian Biaya Tambahan Fasilitas Bulanan (On/Off & Mekanisme Ala Dashboard Agen) */}
                        <div className="p-4 sm:p-5 bg-white rounded-3xl border border-gray-200 shadow-xs space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-base">🏷️</span>
                                        <h4 className="text-xs sm:text-sm font-black text-gray-900 uppercase tracking-tight">
                                            Biaya Tambahan Fasilitas Bulanan (Opsional)
                                        </h4>
                                    </div>
                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                        Pilih apakah kost memiliki tagihan wajib bulanan di luar tagihan pokok kamar (misal: listrik, air, sampah, wifi).
                                    </p>
                                </div>

                                {/* Toggle On / Off */}
                                <div className="inline-flex p-1 bg-gray-100 rounded-2xl shrink-0 self-start sm:self-center">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAdditionalFeeActive(false);
                                            upd('additionalFeePrice', 0);
                                            upd('additionalFeeName', '');
                                        }}
                                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            isAdditionalFeeActive === false
                                                ? 'bg-white text-gray-800 shadow-xs ring-1 ring-gray-200'
                                                : 'text-gray-500 hover:text-gray-800'
                                        }`}
                                    >
                                        ✕ Tidak Ada
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAdditionalFeeActive(true);
                                            if (!form.additionalFeeStartsFrom) {
                                                upd('additionalFeeStartsFrom', 'month_1');
                                            }
                                        }}
                                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                                            isAdditionalFeeActive === true
                                                ? 'bg-orange-500 text-white shadow-xs shadow-orange-500/20'
                                                : 'text-gray-500 hover:text-orange-600'
                                        }`}
                                    >
                                        <span>✓</span>
                                        <span>Ada Biaya Tambahan</span>
                                    </button>
                                </div>
                            </div>

                            {/* Panel Konten Detail (Ketika Aktif) */}
                            {isAdditionalFeeActive === true ? (
                                <div className="space-y-4 animate-in fade-in-50 duration-200 pt-1">
                                    {/* 1. Input Nominal Harga Bulanan */}
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black text-gray-700 uppercase tracking-wider block">
                                            Nominal Biaya Tambahan Bulanan (Rp/Bulan)
                                        </label>
                                        <div className="relative max-w-sm">
                                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-gray-400">
                                                Rp
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                placeholder="Contoh: 50.000"
                                                value={form.additionalFeePrice ? formatCurrencyInput(form.additionalFeePrice) : ''}
                                                onChange={e => {
                                                    const val = parseCurrencyInput(e.target.value);
                                                    upd('additionalFeePrice', val);
                                                }}
                                                className="w-full h-11 pl-10 pr-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-black text-gray-900 outline-none focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100 transition-all"
                                            />
                                        </div>
                                    </div>

                                    {/* 2. Cakupan Biaya Tambahan (Mencakup Apa Saja - Checklist Ala Dashboard Agen) */}
                                    <div className="space-y-2 pt-2 border-t border-gray-100">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] font-black text-gray-700 uppercase tracking-wider">
                                                Cakupan Biaya Tambahan (Mencakup Apa Saja)
                                            </label>
                                            <span className="text-[9px] font-bold text-gray-400">
                                                Pilih satu atau lebih
                                            </span>
                                        </div>

                                        {/* Grid Preset Cakupan Item */}
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {ADDITIONAL_FEE_COVERED_PRESETS.map(preset => {
                                                const coveredList = (form.additionalFeeName || '')
                                                    .split(',')
                                                    .map(s => s.trim())
                                                    .filter(Boolean);
                                                const isChecked = coveredList.some(item => item.toLowerCase() === preset.label.toLowerCase());

                                                return (
                                                    <label
                                                        key={preset.label}
                                                        className={`flex items-center gap-2.5 p-2.5 sm:p-3 border rounded-xl cursor-pointer transition-all ${
                                                            isChecked
                                                                ? 'border-orange-500 bg-orange-50/60 text-orange-950 font-bold shadow-xs ring-1 ring-orange-400/40'
                                                                : 'border-gray-200 bg-[#fbfbfc] text-gray-700 hover:border-orange-300 hover:bg-orange-50/20'
                                                        }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onChange={() => {
                                                                let updated: string[];
                                                                if (isChecked) {
                                                                    updated = coveredList.filter(i => i.toLowerCase() !== preset.label.toLowerCase());
                                                                } else {
                                                                    updated = [...coveredList, preset.label];
                                                                }
                                                                upd('additionalFeeName', updated.join(', '));
                                                            }}
                                                            className="rounded border-gray-300 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer accent-orange-500 shrink-0"
                                                        />
                                                        <span className="text-base shrink-0">{preset.icon}</span>
                                                        <span className="text-xs font-bold truncate">{preset.label}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>

                                        {/* Custom Covered Tags (Jika ada item kustom di luar preset) */}
                                        {(() => {
                                            const coveredList = (form.additionalFeeName || '')
                                                .split(',')
                                                .map(s => s.trim())
                                                .filter(Boolean);
                                            const presetLabels = ADDITIONAL_FEE_COVERED_PRESETS.map(p => p.label.toLowerCase());
                                            const customItems = coveredList.filter(i => !presetLabels.includes(i.toLowerCase()));

                                            if (customItems.length === 0) return null;
                                            return (
                                                <div className="flex flex-wrap gap-1.5 pt-1">
                                                    {customItems.map(item => (
                                                        <span key={item} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-orange-100 text-orange-900 text-xs font-bold rounded-lg border border-orange-200">
                                                            <span>{item}</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const updated = coveredList.filter(i => i.toLowerCase() !== item.toLowerCase());
                                                                    upd('additionalFeeName', updated.join(', '));
                                                                }}
                                                                className="hover:text-red-600 font-black text-xs cursor-pointer"
                                                            >
                                                                &times;
                                                            </button>
                                                        </span>
                                                    ))}
                                                </div>
                                            );
                                        })()}

                                        {/* Input Tambah Cakupan Kustom */}
                                        <div className="flex gap-2 items-center pt-1">
                                            <input
                                                type="text"
                                                value={customCoveredFeeInput}
                                                onChange={e => setCustomCoveredFeeInput(e.target.value)}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        const val = customCoveredFeeInput.trim();
                                                        if (!val) return;
                                                        const coveredList = (form.additionalFeeName || '')
                                                            .split(',')
                                                            .map(s => s.trim())
                                                            .filter(Boolean);
                                                        if (!coveredList.some(i => i.toLowerCase() === val.toLowerCase())) {
                                                            upd('additionalFeeName', [...coveredList, val].join(', '));
                                                        }
                                                        setCustomCoveredFeeInput('');
                                                    }
                                                }}
                                                placeholder="Tambah cakupan biaya lainnya (misal: Gas, Laundry, Iuran RT)..."
                                                className="flex-grow h-9 px-3 border border-gray-200 rounded-xl text-xs bg-gray-50 outline-none text-gray-800 placeholder-gray-400 focus:border-orange-500 focus:bg-white focus:ring-1 focus:ring-orange-200 transition-all"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const val = customCoveredFeeInput.trim();
                                                    if (!val) return;
                                                    const coveredList = (form.additionalFeeName || '')
                                                        .split(',')
                                                        .map(s => s.trim())
                                                        .filter(Boolean);
                                                    if (!coveredList.some(i => i.toLowerCase() === val.toLowerCase())) {
                                                        upd('additionalFeeName', [...coveredList, val].join(', '));
                                                    }
                                                    setCustomCoveredFeeInput('');
                                                }}
                                                disabled={!customCoveredFeeInput.trim()}
                                                className="h-9 px-3.5 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center justify-center transition-all shadow-xs disabled:opacity-40 cursor-pointer shrink-0"
                                            >
                                                + Tambah
                                            </button>
                                        </div>
                                    </div>

                                    {/* 3. Ketentuan Penagihan */}
                                    <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2.5">
                                        <span className="text-[10px] font-black text-gray-600 uppercase tracking-wider block">
                                            Ketentuan Penagihan
                                        </span>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => upd('additionalFeeStartsFrom', 'month_1')}
                                                className={`h-10 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                                    form.additionalFeeStartsFrom === 'month_1'
                                                        ? 'bg-orange-500 text-white shadow-xs shadow-orange-500/20'
                                                        : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                                                }`}
                                            >
                                                <span>📅</span>
                                                <span>Mulai dari Bulan Awal Sewa Pertama</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => upd('additionalFeeStartsFrom', 'month_2')}
                                                className={`h-10 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                                    form.additionalFeeStartsFrom === 'month_2'
                                                        ? 'bg-orange-500 text-white shadow-xs shadow-orange-500/20'
                                                        : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                                                }`}
                                            >
                                                <span>🎁</span>
                                                <span>Promo Bebas Tagihan di Bulan Pertama</span>
                                            </button>
                                        </div>
                                        <p className="text-[10px] text-gray-500 leading-relaxed font-medium">
                                            {form.additionalFeeStartsFrom === 'month_2'
                                                ? 'ℹ️ Biaya tambahan akan GRATIS pada awal sewa (bulan pertama), dan baru akan ditagih mulai periode perpanjangan berikutnya.'
                                                : 'ℹ️ Biaya tambahan akan langsung ditagih bersamaan dengan pembayaran sewa pertama kali.'}
                                        </p>
                                    </div>
                                </div>
                            ) : isAdditionalFeeActive === false ? (
                                <div className="p-3 bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-center">
                                    <p className="text-xs text-gray-500 font-medium">
                                        Biaya sewa kamar sudah bersih (<em>all-in</em>). Tidak ada biaya tambahan fasilitas yang ditagihkan terpisah kepada penghuni.
                                    </p>
                                </div>
                            ) : (
                                <div className="p-3.5 bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-center">
                                    <p className="text-xs text-gray-500 font-medium">
                                        Silakan tentukan pilihan di atas apakah kost memiliki tagihan biaya tambahan fasilitas bulanan di luar sewa pokok (misal: listrik, air, wifi, sampah) atau tidak.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Bagian 2: Fasilitas Kamar per Tipe Kamar (Dinamis & Hirarkis) */}
                    <div className="pt-5 border-t border-gray-200 space-y-4">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                                <Bed size={18} />
                            </div>
                            <div>
                                <h4 className="text-sm font-black text-gray-900 uppercase tracking-tight">Fasilitas per Tipe Kamar</h4>
                                <p className="text-xs text-gray-500">Tentukan tipe kamar mandi &amp; kelengkapannya serta perabot kamar untuk setiap tipe kamar yang dibuat.</p>
                            </div>
                        </div>

                        {(form.roomTypes || []).length === 0 ? (
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 flex items-center gap-3">
                                <AlertCircle size={18} className="shrink-0 text-amber-600" />
                                <span>Belum ada tipe kamar yang terdata. Silakan klik tombol <strong>Kembali</strong> ke Langkah 3 untuk menambahkan tipe kamar terlebih dahulu.</span>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {(form.roomTypes || []).map((room, ri) => (
                                    <div key={ri} className="bg-white rounded-3xl border border-orange-200/90 p-4 sm:p-5 space-y-4 shadow-xs">
                                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                            <div className="flex items-center gap-2">
                                                <span className="px-3 py-1 bg-orange-500 text-white rounded-xl text-xs font-black uppercase tracking-wider">
                                                    {room.name || `Tipe Kamar ${ri + 1}`}
                                                </span>
                                                {room.size && (
                                                    <span className="text-xs font-bold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-lg">
                                                        Ukuran: {room.size}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">
                                                Tipe #{ri + 1}
                                            </span>
                                        </div>

                                        {/* Sistem Fasilitas Kamar Terpadu (Parent & Sub-Fasilitas Ala Dashboard Agen) */}
                                        <HierarchicalRoomFacilityInput
                                            room={room}
                                            roomIndex={ri}
                                            onUpdateRoom={updatedRoom => {
                                                const rooms = [...(form.roomTypes || [])];
                                                rooms[ri] = updatedRoom;
                                                upd('roomTypes', rooms);
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            );

            // ── STEP 4 (Langkah 5): Foto Properti & Kamar Dinamis ────────────────
            case 4: {
                // Kategori Foto Aktif Terpadu (Area Umum & Dinamis Reaksi Tipe Kamar / Fasilitas Terpilih)
                const allActiveCategories = computeActivePhotoCategories(form, customCategories, customRoomCategories);
                const dynamicGeneralCategories = allActiveCategories.filter(c => !c.id.startsWith('Kamar: ') && !c.id.startsWith('Kamar Mandi: ') && !c.id.startsWith('Dapur Dalam: '));
                const dynamicRoomCategories = allActiveCategories.filter(c => c.id.startsWith('Kamar: ') || c.id.startsWith('Kamar Mandi: ') || c.id.startsWith('Dapur Dalam: '));

                const sourceImages = (form.photosMeta && form.photosMeta.length > 0)
                    ? form.photosMeta
                    : (form.imageUrls || []);

                const existingWithCats = sourceImages.map((img: any, idx: number) => {
                    const src = typeof img === 'string' ? img : (img?.original || img?.url || img?.webp || '');
                    let cat = '';
                    if (typeof img === 'object' && (img.label || img.category)) {
                        cat = img.label || img.category;
                    } else if (Array.isArray(form.photoCategories) && form.photoCategories[idx]) {
                        cat = form.photoCategories[idx];
                    }

                    if (!cat && form.categorizedPhotos && typeof form.categorizedPhotos === 'object') {
                        for (const [catName, urls] of Object.entries(form.categorizedPhotos)) {
                            if (Array.isArray(urls)) {
                                const matched = urls.some((u: string) => 
                                    u === src || (src && u && (u.includes(src) || src.includes(u)))
                                );
                                if (matched) {
                                    cat = catName;
                                    break;
                                }
                            }
                        }
                    }

                    if (!cat) {
                        cat = idx === 0 ? 'Bangunan Depan' : 'Fasilitas Lainnya';
                    }

                    const caption = typeof img === 'object' && img?.caption ? img.caption : cat;
                    return { src, cat, caption, raw: img, idx };
                }).filter(p => !!p.src);

                const totalAllPhotos = existingWithCats.length + newPhotoItems.length;

                return (
                    <div className="space-y-6">
                        {/* Header Ringkasan Media */}
                        <div className="bg-gradient-to-br from-orange-50 via-amber-50/50 to-white p-4 sm:p-5 rounded-3xl border border-orange-200/80 shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <Camera className="w-5 h-5 text-orange-600" />
                                        <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">
                                            Dokumentasi Foto Properti &amp; Kamar
                                        </h3>
                                    </div>
                                    <p className="text-xs text-gray-600 mt-1">
                                        Unggah foto properti dan kamar kost Anda untuk menarik minat calon penyewa.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="px-3.5 py-1.5 bg-white border border-orange-200 text-orange-600 rounded-full text-xs font-black shadow-xs">
                                        📸 {totalAllPhotos} Foto Terunggah
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Banner Deteksi & Penyamaran Kontak AI */}
                        {bannerNotice && (
                            <div className="bg-amber-50/90 border border-amber-300 text-amber-950 p-4 rounded-3xl flex items-start justify-between gap-3 shadow-xs animate-in fade-in duration-200">
                                <div className="flex items-start gap-2.5">
                                    <div className="w-7 h-7 rounded-xl bg-amber-200/80 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                                        <ShieldAlert size={16} />
                                    </div>
                                    <div className="text-xs">
                                        <p className="font-black text-amber-900 uppercase tracking-wider">Perlindungan Kontak &amp; Privasi Aktif</p>
                                        <p className="text-amber-800 mt-0.5 font-medium leading-relaxed">{bannerNotice}</p>
                                        <button
                                            type="button"
                                            onClick={() => setShowSecurityExplanationModal(true)}
                                            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-bold rounded-lg text-[11px] transition-colors cursor-pointer"
                                        >
                                            <Info size={12} className="text-amber-800" />
                                            <span>Baca Alasan Keamanan Selengkapnya</span>
                                        </button>
                                    </div>
                                </div>
                                <button 
                                    type="button" 
                                    onClick={() => setBannerNotice(null)}
                                    className="text-amber-500 hover:text-amber-800 text-lg font-black leading-none p-1"
                                    title="Tutup pemberitahuan"
                                >
                                    &times;
                                </button>
                            </div>
                        )}



                        {/* SECTION A: Foto Area & Fasilitas Umum */}
                        <div className="space-y-4">
                            <div className="flex items-center gap-2">
                                <Home className="w-4 h-4 text-orange-600" />
                                <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider">Area Gedung &amp; Fasilitas Umum</h4>
                            </div>

                            {dynamicGeneralCategories.map(cat => {
                                const currentCatExisting = existingWithCats.filter(p => p.cat === cat.id);
                                const currentCatNew = newPhotoItems.filter(p => p.category === cat.id);
                                const catPhotosCount = currentCatExisting.length + currentCatNew.length;
                                const isFront = cat.id === 'Bangunan Depan';

                                return (
                                    <div 
                                        key={cat.id} 
                                        className={`p-4 sm:p-5 rounded-3xl border transition-all ${
                                            catPhotosCount > 0 
                                                ? 'bg-white border-orange-200 shadow-xs' 
                                                : cat.required 
                                                    ? 'bg-orange-50/20 border-dashed border-orange-300' 
                                                    : 'bg-white border-gray-200/80'
                                        }`}
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                                            <div className="flex items-start gap-2.5">
                                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                                    cat.required ? 'bg-orange-500 text-white' : 'bg-orange-100 text-orange-600'
                                                }`}>
                                                    {isFront ? <Home size={16} /> :
                                                     cat.id === 'Koridor' ? <Navigation size={16} /> :
                                                     cat.id === 'Area Parkir' ? <MapPin size={16} /> :
                                                     cat.id === 'WC Umum' ? <Droplets size={16} /> :
                                                     cat.id === 'Lingkungan' ? <Sparkles size={16} /> :
                                                     <Camera size={16} />}
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs sm:text-sm font-black text-gray-900">
                                                            {cat.label}
                                                        </span>
                                                        {cat.required ? (
                                                            <span className="text-[9px] font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 uppercase tracking-wider">
                                                                Wajib
                                                            </span>
                                                        ) : (
                                                            <span className="text-[9px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                                                Dianjurkan
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                                        {cat.desc}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1.5">
                                                <span className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider ${
                                                    catPhotosCount > 0 
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                                        : cat.required 
                                                            ? 'bg-amber-100 text-amber-800' 
                                                            : 'bg-gray-100 text-gray-400'
                                                }`}>
                                                    {catPhotosCount} Foto
                                                </span>
                                                {customCategories.includes(cat.id) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveGeneralCategory(cat.id)}
                                                        className="w-6 h-6 rounded-full bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer shadow-xs"
                                                        title={`Hapus kategori kustom ${cat.label}`}
                                                    >
                                                        <X size={12} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Grid Foto Kategori Ini */}
                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                            {currentCatExisting.map((p, idx) => (
                                                <div key={`existing-${idx}`} className="aspect-square rounded-2xl overflow-hidden border border-gray-200 relative group bg-gray-50">
                                                    <img src={p.src} alt={cat.label} className="w-full h-full object-cover" />
                                                    <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                                                        <button 
                                                            type="button" 
                                                            onClick={() => removeExistingImage(p.raw)}
                                                            className="bg-red-600/90 hover:bg-red-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-black shadow-md transition-all active:scale-90"
                                                            title="Hapus foto ini"
                                                        >
                                                            &times;
                                                        </button>
                                                    </div>
                                                    <div className="absolute bottom-0 inset-x-0 bg-black/75 backdrop-blur-xs py-1 px-1.5 text-[9px] text-white text-center">
                                                        <p className="font-bold truncate">{cat.label}</p>
                                                    </div>
                                                </div>
                                            ))}

                                            {currentCatNew.map((item) => (
                                                <div key={item.id} className="aspect-square rounded-2xl border-2 border-orange-400 relative group bg-gray-50 shadow-xs animate-in zoom-in-95 duration-200 overflow-hidden">
                                                    <img src={item.preview} alt={cat.label} className="w-full h-full object-cover" />
                                                    
                                                    {/* Full Overlay when processing */}
                                                    {item.isProcessing && (
                                                        <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5 p-2 text-center z-20 animate-in fade-in duration-200">
                                                            <Loader2 className="w-6 h-6 text-orange-400 animate-spin" />
                                                            <p className="text-[10px] font-bold text-white tracking-wide leading-tight">
                                                                Sedang diproses...
                                                            </p>
                                                            <span className="text-[8px] text-slate-300">Mohon tunggu sebentar</span>
                                                        </div>
                                                    )}



                                                    {/* Action Buttons */}
                                                    <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                                                        {!item.isBlurred && !item.isProcessing && isBannerProneCategory(cat.id, customCategories.includes(cat.id)) && (
                                                            <button 
                                                                type="button" 
                                                                onClick={() => handleReScanBanner(item)}
                                                                disabled={reScanningId === item.id}
                                                                className="bg-amber-600/90 hover:bg-amber-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs shadow-md transition-all active:scale-90 disabled:opacity-50"
                                                                title="Pindai Spanduk / Kontak dengan AI"
                                                            >
                                                                {reScanningId === item.id ? (
                                                                    <Loader2 size={11} className="animate-spin" />
                                                                ) : (
                                                                    <ShieldAlert size={11} />
                                                                )}
                                                            </button>
                                                        )}
                                                        <button 
                                                            type="button" 
                                                            onClick={() => removeNewPhotoItem(item.id)}
                                                            className="bg-red-600/90 hover:bg-red-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-black shadow-md transition-all active:scale-90"
                                                            title="Hapus foto ini"
                                                        >
                                                            &times;
                                                        </button>
                                                    </div>
                                                    <div className="absolute bottom-0 inset-x-0 bg-black/75 backdrop-blur-xs py-1 px-1.5 text-[9px] text-white text-center">
                                                        <p className="font-bold truncate">{cat.label}</p>
                                                    </div>
                                                </div>
                                            ))}

                                            <label className="aspect-square border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all gap-1.5 p-3 text-center group border-orange-200 hover:border-orange-500 bg-orange-50/40 hover:bg-orange-50/80 cursor-pointer">
                                                <input 
                                                    type="file" 
                                                    multiple 
                                                    accept="image/*" 
                                                    className="hidden" 
                                                    onChange={e => {
                                                        handleCategoryFilesUpload(cat.id, e.target.files);
                                                        e.target.value = '';
                                                    }} 
                                                />
                                                <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                                                    <Plus size={18} />
                                                </div>
                                                <span className="text-[11px] font-black text-orange-600 group-hover:underline">
                                                    + Tambah Foto
                                                </span>
                                                <span className="text-[9px] text-gray-400 font-medium">
                                                    Pilih dari Galeri
                                                </span>
                                            </label>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Tambah Kategori Kustom Fasilitas Umum */}
                            <div className="bg-orange-50/40 p-3.5 sm:p-4 rounded-3xl border border-dashed border-orange-200/90 flex flex-col sm:flex-row gap-2.5 items-center">
                                <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                                    <Plus size={16} />
                                </div>
                                <input 
                                    type="text"
                                    placeholder="Tambah kategori fasilitas umum (Cth: Rooftop, Kolam Renang, Balkon Bersama, Taman)..."
                                    value={newCategoryInput}
                                    onChange={e => setNewCategoryInput(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddGeneralCategory(); } }}
                                    className="w-full h-10 px-3.5 border border-gray-300 rounded-xl text-xs bg-white text-gray-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 font-medium"
                                />
                                <button 
                                    type="button" 
                                    onClick={handleAddGeneralCategory}
                                    className="w-full sm:w-auto h-10 px-4 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                                >
                                    + Kategori Umum
                                </button>
                            </div>
                        </div>

                        {/* SECTION B: Foto per Tipe Kamar Dinamis (Terkelompok Rapi Sesuai Standar Industri) */}
                        {(form.roomTypes || []).length > 0 && (
                            <div className="pt-6 border-t border-gray-200 space-y-6">
                                <div className="flex items-center gap-2">
                                    <Bed className="w-4 h-4 text-orange-600" />
                                    <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider">
                                        Dokumentasi Foto Khusus per Tipe Kamar
                                    </h4>
                                </div>

                                {(form.roomTypes || []).map((room, ri) => {
                                    const roomName = room.name || `Tipe Kamar ${ri + 1}`;
                                    const roomCategories = dynamicRoomCategories.filter(c => 
                                        c.roomName === roomName || 
                                        c.id === `Kamar: ${roomName}` || 
                                        c.id === `Kamar Mandi: ${roomName}` || 
                                        c.id === `Dapur Dalam: ${roomName}` || 
                                        c.id.startsWith(`Kamar: ${roomName} - `)
                                    );

                                    const roomMonthlyPrice = room.pricing?.find(p => p.period === 'bulanan')?.price || room.price;

                                    return (
                                        <div key={`room-group-${ri}`} className="bg-slate-50/60 p-4 sm:p-5 rounded-3xl border border-gray-200/90 space-y-4">
                                            {/* Header Unit Tipe Kamar */}
                                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-200/70">
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                                                        <Bed size={16} />
                                                    </div>
                                                    <div>
                                                        <h5 className="text-sm font-black text-gray-900">
                                                            {roomName}
                                                        </h5>
                                                        <p className="text-[11px] text-gray-500 font-medium">
                                                            {room.size ? `${room.size}` : 'Ukuran standar'}
                                                            {roomMonthlyPrice ? ` • Rp ${Number(roomMonthlyPrice).toLocaleString('id-ID')}/bln` : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 uppercase tracking-wider">
                                                    Tipe #{ri + 1}
                                                </span>
                                            </div>

                                            {/* Daftar Kategori Foto untuk Tipe Kamar Ini */}
                                            <div className="space-y-4">
                                                {roomCategories.map(cat => {
                                                    const currentCatExisting = existingWithCats.filter(p => p.cat === cat.id);
                                                    const currentCatNew = newPhotoItems.filter(p => p.category === cat.id);
                                                    const catPhotosCount = currentCatExisting.length + currentCatNew.length;
                                                    const isBathroom = cat.id.startsWith('Kamar Mandi:');
                                                    const isKitchen = cat.id.startsWith('Dapur Dalam:');
                                                    const isCustomSub = Boolean(cat.isCustom || cat.subCategoryName);

                                                    return (
                                                        <div 
                                                            key={cat.id} 
                                                            className={`p-4 rounded-2xl border transition-all ${
                                                                catPhotosCount > 0 
                                                                    ? 'bg-white border-orange-200 shadow-xs' 
                                                                    : cat.required 
                                                                        ? 'bg-white border-dashed border-orange-300' 
                                                                        : 'bg-white border-gray-200/80'
                                                            }`}
                                                        >
                                                            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                                                                <div className="flex items-start gap-2.5">
                                                                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                                                        isBathroom ? 'bg-blue-100 text-blue-600' : 
                                                                        isKitchen ? 'bg-amber-100 text-amber-600' : 
                                                                        isCustomSub ? 'bg-purple-100 text-purple-600' :
                                                                        'bg-orange-100 text-orange-600'
                                                                    }`}>
                                                                        {isBathroom ? <Droplets size={16} /> : 
                                                                         isKitchen ? <CookingPot size={16} /> : 
                                                                         isCustomSub ? <Sparkles size={16} /> :
                                                                         <Bed size={16} />}
                                                                    </div>
                                                                    <div>
                                                                        <div className="flex flex-wrap items-center gap-2">
                                                                            <span className="text-xs sm:text-sm font-black text-gray-900">
                                                                                {cat.label}
                                                                            </span>
                                                                            {cat.required ? (
                                                                                <span className="text-[9px] font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 uppercase tracking-wider">
                                                                                    Wajib
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-[9px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                                                                    Dianjurkan
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <p className="text-[11px] text-gray-500 mt-0.5">
                                                                            {cat.desc}
                                                                        </p>
                                                                    </div>
                                                                </div>

                                                                <div className="flex items-center gap-1.5">
                                                                    <span className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider ${
                                                                        catPhotosCount > 0 
                                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                                                            : cat.required 
                                                                                ? 'bg-amber-100 text-amber-800' 
                                                                                : 'bg-gray-100 text-gray-400'
                                                                    }`}>
                                                                        {catPhotosCount} Foto
                                                                    </span>
                                                                    {isCustomSub && cat.subCategoryName && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRemoveRoomSubCategory(roomName, cat.subCategoryName!)}
                                                                            className="w-6 h-6 rounded-full bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer shadow-xs"
                                                                            title={`Hapus sub-kategori ${cat.subCategoryName}`}
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {/* Grid Foto Kategori Kamar Ini */}
                                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                                                {currentCatExisting.map((p, idx) => (
                                                                    <div key={`existing-${idx}`} className="aspect-square rounded-2xl overflow-hidden border border-gray-200 relative group bg-gray-50">
                                                                        <img src={p.src} alt={cat.label} className="w-full h-full object-cover" />
                                                                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                                                                            <button 
                                                                                type="button" 
                                                                                onClick={() => removeExistingImage(p.raw)}
                                                                                className="bg-red-600/90 hover:bg-red-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-black shadow-md transition-all active:scale-90"
                                                                                title="Hapus foto ini"
                                                                            >
                                                                                &times;
                                                                            </button>
                                                                        </div>
                                                                        <div className="absolute bottom-0 inset-x-0 bg-black/75 backdrop-blur-xs py-1 px-1.5 text-[9px] text-white text-center">
                                                                            <p className="font-bold truncate">{cat.label}</p>
                                                                        </div>
                                                                    </div>
                                                                ))}

                                                                {currentCatNew.map((item, itemIdx) => (
                                                                    <div key={item.id} className="aspect-square rounded-2xl border-2 border-orange-400 relative group bg-gray-50 shadow-xs animate-in zoom-in-95 duration-200 overflow-hidden">
                                                                        <img src={item.preview} alt={cat.label} className="w-full h-full object-cover" />
                                                                        
                                                                        {/* Full Overlay when processing */}
                                                                        {item.isProcessing && (
                                                                            <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5 p-2 text-center z-20 animate-in fade-in duration-200">
                                                                                <Loader2 className="w-6 h-6 text-orange-400 animate-spin" />
                                                                                <p className="text-[10px] font-bold text-white tracking-wide leading-tight">
                                                                                    Sedang diproses...
                                                                                </p>
                                                                                <span className="text-[8px] text-slate-300">Mohon tunggu sebentar</span>
                                                                            </div>
                                                                        )}



                                                                        {/* Action Buttons */}
                                                                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                                                                            {!item.isBlurred && !item.isProcessing && isBannerProneCategory(cat.id, customCategories.includes(cat.id) || Boolean(cat.isCustom)) && (
                                                                                <button 
                                                                                    type="button" 
                                                                                    onClick={() => handleReScanBanner(item)}
                                                                                    disabled={reScanningId === item.id}
                                                                                    className="bg-amber-600/90 hover:bg-amber-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs shadow-md transition-all active:scale-90 disabled:opacity-50"
                                                                                    title="Pindai Spanduk / Kontak dengan AI"
                                                                                >
                                                                                    {reScanningId === item.id ? (
                                                                                        <Loader2 size={11} className="animate-spin" />
                                                                                    ) : (
                                                                                        <ShieldAlert size={11} />
                                                                                    )}
                                                                                </button>
                                                                            )}
                                                                            <button 
                                                                                type="button" 
                                                                                onClick={() => removeNewPhotoItem(item.id)}
                                                                                className="bg-red-600/90 hover:bg-red-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-black shadow-md transition-all active:scale-90"
                                                                                title="Hapus foto ini"
                                                                            >
                                                                                &times;
                                                                            </button>
                                                                        </div>
                                                                        <div className="absolute bottom-0 inset-x-0 bg-black/75 backdrop-blur-xs py-1 px-1.5 text-[9px] text-white text-center">
                                                                            <p className="font-bold truncate">{cat.label}</p>
                                                                        </div>
                                                                    </div>
                                                                ))}

                                                                <label className="aspect-square border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all gap-1.5 p-3 text-center group border-orange-200 hover:border-orange-500 bg-orange-50/40 hover:bg-orange-50/80 cursor-pointer">
                                                                    <input 
                                                                        type="file" 
                                                                        multiple 
                                                                        accept="image/*" 
                                                                        className="hidden" 
                                                                        onChange={e => {
                                                                            handleCategoryFilesUpload(cat.id, e.target.files);
                                                                            e.target.value = '';
                                                                        }} 
                                                                    />
                                                                    <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                                                                        <Plus size={18} />
                                                                    </div>
                                                                    <span className="text-[11px] font-black text-orange-600 group-hover:underline">
                                                                        + Tambah Foto
                                                                    </span>
                                                                    <span className="text-[9px] text-gray-400 font-medium">
                                                                        Pilih dari Galeri
                                                                    </span>
                                                                </label>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Input Tambah Sub-Kategori Khusus Tipe Kamar Ini */}
                                            <div className="bg-white p-3 rounded-2xl border border-dashed border-gray-300 flex flex-col sm:flex-row gap-2 items-center">
                                                <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                                                    <Plus size={14} />
                                                </div>
                                                <input 
                                                    type="text"
                                                    placeholder={`Tambah sub-kategori khusus ${roomName} (Cth: Meja Belajar, Lemari, Balkon Kamar, Jendela)...`}
                                                    value={roomSubCategoryInputs[roomName] || ''}
                                                    onChange={e => setRoomSubCategoryInputs(prev => ({ ...prev, [roomName]: e.target.value }))}
                                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddRoomSubCategory(roomName); } }}
                                                    className="w-full h-9 px-3 border border-gray-300 rounded-xl text-xs bg-white text-gray-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 font-medium"
                                                />
                                                <button 
                                                    type="button" 
                                                    onClick={() => handleAddRoomSubCategory(roomName)}
                                                    className="w-full sm:w-auto h-9 px-3.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer whitespace-nowrap shadow-xs"
                                                >
                                                    + Sub-Kategori {roomName}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}



                        {/* Modal Edukasi Alasan Keamanan Penyamaran Spanduk */}
                        {showSecurityExplanationModal && (
                            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
                                <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200 space-y-4">
                                    <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                                <ShieldCheck size={20} />
                                            </div>
                                            <div>
                                                <h5 className="text-sm font-black text-gray-900 leading-tight">Kenapa Spanduk Disensor?</h5>
                                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Perlindungan Keamanan Platform</p>
                                            </div>
                                        </div>
                                        <button 
                                            type="button" 
                                            onClick={() => setShowSecurityExplanationModal(false)}
                                            className="text-gray-400 hover:text-gray-600 text-lg leading-none font-bold p-1 cursor-pointer"
                                        >
                                            &times;
                                        </button>
                                    </div>

                                    <div className="space-y-3 text-xs text-gray-600 leading-relaxed">
                                        <p className="font-medium">
                                            Demi menjaga kenyamanan dan keamanan ekosistem sewa menyewa di <strong>RuangSinggah.id</strong>, nomor telepon atau spanduk kontak pada foto properti disamarkan secara otomatis berdasarkan alasan berikut:
                                        </p>

                                        <div className="space-y-2.5 pt-1">
                                            <div className="p-3 bg-amber-50/70 rounded-2xl border border-amber-200/60 flex items-start gap-2.5">
                                                <span className="text-base shrink-0">🛡️</span>
                                                <div>
                                                    <p className="font-bold text-amber-950 text-xs">Pencegahan Penipuan Transaksi</p>
                                                    <p className="text-[11px] text-amber-900/80 mt-0.5">
                                                        Mencegah pihak tak bertanggung jawab menduplikasi listing atau mengalihkan calon penyewa bertransaksi di luar sistem resmi tanpa jaminan keamanan uang sewa.
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="p-3 bg-blue-50/70 rounded-2xl border border-blue-200/60 flex items-start gap-2.5">
                                                <span className="text-base shrink-0">🔒</span>
                                                <div>
                                                    <p className="font-bold text-blue-950 text-xs">Perlindungan Privasi Pemilik Kost</p>
                                                    <p className="text-[11px] text-blue-900/80 mt-0.5">
                                                        Nomor kontak pribadi Anda tidak terpampang bebas di internet terbuka, menghindari spam, telemarketing, atau penyalahgunaan nomor pribadi.
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200/60 flex items-start gap-2.5">
                                                <span className="text-base shrink-0">🤝</span>
                                                <div>
                                                    <p className="font-bold text-emerald-950 text-xs">Calon Penyewa Tetap Terhubung Resmi</p>
                                                    <p className="text-[11px] text-emerald-900/80 mt-0.5">
                                                        Penyewa resmi tetap dapat menghubungi Anda via chat terintegrasi atau tombol WhatsApp resmi yang terverifikasi di halaman listing kost Anda.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="pt-2 border-t border-gray-100 flex justify-end">
                                        <button
                                            type="button"
                                            onClick={() => setShowSecurityExplanationModal(false)}
                                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-gray-900 hover:bg-black text-white transition-all shadow-md active:scale-95 cursor-pointer"
                                        >
                                            Saya Mengerti
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                );
            }

            // ── STEP 5: Peraturan Kost ─────────────────────────────────────────
            case 5: {
                const currentRules = form.rules || [];
                const toggleRule = (ruleText: string) => {
                    if (currentRules.includes(ruleText)) {
                        upd('rules', currentRules.filter(r => r !== ruleText));
                    } else {
                        upd('rules', [...currentRules, ruleText]);
                    }
                };

                const handleAddCustomRule = () => {
                    const text = tempRule.trim();
                    if (!text) return;
                    if (!currentRules.includes(text)) {
                        upd('rules', [...currentRules, text]);
                    }
                    setTempRule('');
                };

                return (
                    <div className="space-y-6">
                        {/* Header Ringkasan Peraturan */}
                        <div className="bg-gradient-to-br from-orange-50 via-amber-50/50 to-white p-4 sm:p-5 rounded-3xl border border-orange-200/80 shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <BookOpen className="w-5 h-5 text-orange-600" />
                                        <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">
                                            Peraturan &amp; Tata Tertib Kost
                                        </h3>
                                    </div>
                                    <p className="text-xs text-gray-600 mt-1">
                                        Pilih aturan umum yang berlaku di kost Anda dengan satu ketukan, atau tambahkan aturan khusus secara manual.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="px-3.5 py-1.5 bg-white border border-orange-200 text-orange-600 rounded-full text-xs font-black shadow-xs">
                                        📋 {currentRules.length} Aturan Diterapkan
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Katalog Pilihan Rekomendasi Peraturan Standar Kost Indonesia */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                    Pilihan Peraturan Umum (Populer di Indonesia)
                                </h4>
                                <span className="text-[11px] text-gray-400 font-medium">
                                    Klik untuk mengaktifkan / menonaktifkan
                                </span>
                            </div>

                            <div className="space-y-3.5">
                                {KOST_RULE_CATEGORIES.map(cat => {
                                    const activeCountInCat = cat.rules.filter(r => currentRules.includes(r)).length;
                                    return (
                                        <div key={cat.id} className="bg-white p-3.5 sm:p-4 rounded-2xl border border-gray-200/90 shadow-2xs space-y-2.5">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-xs font-black text-gray-800">
                                                    {cat.icon === 'clock' && <Clock size={15} className="text-orange-500" />}
                                                    {cat.icon === 'users' && <Users size={15} className="text-orange-500" />}
                                                    {cat.icon === 'shield' && <ShieldCheck size={15} className="text-orange-500" />}
                                                    {cat.icon === 'zap' && <Zap size={15} className="text-orange-500" />}
                                                    {cat.icon === 'info' && <AlertCircle size={15} className="text-orange-500" />}
                                                    <span>{cat.title}</span>
                                                </div>
                                                {activeCountInCat > 0 && (
                                                    <span className="text-[10px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                                                        {activeCountInCat} terpilih
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap gap-2">
                                                {cat.rules.map(rule => {
                                                    const isSelected = currentRules.includes(rule);
                                                    return (
                                                        <button
                                                            key={rule}
                                                            type="button"
                                                            onClick={() => toggleRule(rule)}
                                                            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 text-left leading-snug ${
                                                                isSelected
                                                                    ? 'bg-orange-500 text-white font-bold shadow-xs hover:bg-orange-600 scale-[1.01]'
                                                                    : 'bg-gray-50 hover:bg-orange-50/60 text-gray-700 border border-gray-200 hover:border-orange-300'
                                                            }`}
                                                        >
                                                            {isSelected ? (
                                                                <Check size={13} className="shrink-0 stroke-[3]" />
                                                            ) : (
                                                                <Plus size={13} className="shrink-0 text-gray-400" />
                                                            )}
                                                            <span>{rule}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Input Peraturan Kustom Manual */}
                        <div className="bg-white p-4 rounded-2xl border border-gray-200/90 shadow-2xs space-y-2">
                            <label className="block text-xs font-bold text-gray-800">
                                Tambah Peraturan Khusus Lainnya (Manual):
                            </label>
                            <div className="flex gap-2">
                                <Input 
                                    placeholder="Tulis aturan khusus jika belum ada di atas (lalu tekan Enter atau klik +)..."
                                    value={tempRule} 
                                    onChange={e => setTempRule(e.target.value)}
                                    maxLength={120}
                                    onKeyDown={e => { 
                                        if (e.key === 'Enter') { 
                                            e.preventDefault(); 
                                            handleAddCustomRule();
                                        } 
                                    }} 
                                />
                                <button 
                                    type="button" 
                                    onClick={handleAddCustomRule}
                                    className="h-11 px-4 bg-orange-600 hover:bg-orange-700 text-white rounded-2xl flex items-center justify-center gap-1.5 shrink-0 text-xs font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                    <Plus size={16}/>
                                    <span className="hidden sm:inline">Tambah</span>
                                </button>
                            </div>
                        </div>

                        {/* Daftar Peraturan yang Sedang Diterapkan */}
                        {currentRules.length > 0 ? (
                            <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                                        <CheckCircle2 size={14} className="text-emerald-600" />
                                        <span>Peraturan yang Diterapkan ({currentRules.length}):</span>
                                    </h4>
                                    <button
                                        type="button"
                                        onClick={() => upd('rules', [])}
                                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                                    >
                                        Hapus Semua
                                    </button>
                                </div>
                                <div className="space-y-2">
                                    {currentRules.map((r, i) => (
                                        <div key={i} className="flex items-center gap-2.5 p-2.5 bg-white rounded-xl border border-gray-200/80 shadow-2xs">
                                            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center text-[10px] font-black shrink-0">
                                                {i + 1}
                                            </span>
                                            <p className="text-xs font-medium text-gray-800 flex-1 leading-snug">
                                                {r}
                                            </p>
                                            <button 
                                                type="button" 
                                                onClick={() => upd('rules', currentRules.filter((_, idx) => idx !== i))} 
                                                className="w-7 h-7 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                                                title="Hapus peraturan ini"
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="p-5 text-center bg-gray-50/60 rounded-2xl border border-dashed border-gray-200 text-gray-500 space-y-1">
                                <p className="text-xs font-bold text-gray-600">Belum ada peraturan yang dipilih</p>
                                <p className="text-[11px] text-gray-400">Silakan pilih rekomendasi peraturan di atas atau tulis peraturan khusus Anda.</p>
                            </div>
                        )}
                    </div>
                );
            }
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-white">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className="font-black text-gray-900 text-base">{isEditing ? 'Edit Listing' : 'Tambah Kost Baru'}</h2>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 border border-emerald-200/80 rounded-full text-[9px] font-bold text-emerald-700">
                            <CheckCircle2 size={10} className="text-emerald-500" />
                            <span>Auto-Save Aktif</span>
                        </span>
                    </div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-0.5">Langkah {step + 1} dari {activeSteps.length}</p>
                </div>
                <button 
                    onClick={handleCloseWithSave} 
                    className="w-10 h-10 rounded-2xl hover:bg-gray-100 flex items-center justify-center text-gray-500 transition-colors cursor-pointer"
                    title="Tutup Formulir (Draft Tersimpan Otomatis)"
                >
                    <X size={20} />
                </button>
            </div>

            {/* Restored Draft Banner */}
            {restoredDraftInfo && (
                <div className="mx-5 mt-3 p-3 bg-emerald-50/90 border border-emerald-200/90 rounded-2xl flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                        <p className="text-xs font-bold text-emerald-800 truncate">
                            {isEditing ? 'Draft editan lokal dipulihkan' : 'Draft formulir sebelumnya dipulihkan'}
                            {restoredDraftInfo.savedAt && (
                                <span className="text-[10px] text-emerald-600 font-semibold ml-1 hidden sm:inline">
                                    (Tersimpan: {new Date(restoredDraftInfo.savedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })})
                                </span>
                            )}
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        {isEditing ? (
                            <button
                                type="button"
                                onClick={handleResetToOriginal}
                                className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-rose-600 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                                title="Batalkan draft editan lokal dan kembalikan ke data asli kost"
                            >
                                Reset ke Data Asli
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleClearDraft}
                                className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-rose-600 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                                title="Hapus draft pendaftaran dan mulai dari awal"
                            >
                                Mulai Awal
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setRestoredDraftInfo(null)}
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer"
                        >
                            <X size={12} />
                        </button>
                    </div>
                </div>
            )}

            {/* Checklist Panduan Khusus Mode Revisi / Lengkapi Data Eks-KM */}
            {(isEditing && ((editingKost as any)?.metadata?.km_requires_self_setup === true || (editingKost as any)?.revisionNotes || (editingKost as any)?.metadata?.revision_notes)) && (() => {
                const isEksKm = (editingKost as any)?.metadata?.km_requires_self_setup === true;
                const revNote = (editingKost as any)?.revisionNotes || (editingKost as any)?.metadata?.revision_notes;
                const totalPhotosNow = (form.imageUrls?.length || 0) + newPhotoItems.length;
                const missingItems: { label: string; targetStep: number }[] = [];
                if (!form.title?.trim() || !form.description?.trim()) missingItems.push({ label: 'Deskripsi / Info Dasar', targetStep: 0 });
                if (!form.address?.trim() || !form.location?.lat) missingItems.push({ label: 'Alamat & Pin Peta', targetStep: 1 });
                if (!form.roomTypes || form.roomTypes.length === 0) missingItems.push({ label: 'Tipe Kamar & Harga', targetStep: 2 });
                if (totalPhotosNow < 3) missingItems.push({ label: `Foto Minimal 3 (Saat ini ${totalPhotosNow})`, targetStep: 4 });

                return (
                    <div className="mx-5 mt-3 p-3.5 rounded-2xl border border-amber-300 bg-amber-50/90 space-y-2 shrink-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-black text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                                <AlertCircle size={14} className="text-amber-600 shrink-0" />
                                {isEksKm ? 'Lengkapi Data Mandiri (Eks-KostManager)' : 'Permintaan Revisi Admin'}
                            </p>
                            <span className="text-[10px] font-bold text-amber-800">Klik tab langkah mana saja di bawah untuk langsung loncat</span>
                        </div>
                        {revNote && (
                            <p className="text-[11px] font-semibold text-amber-900 bg-white/80 px-3 py-2 rounded-xl border border-amber-200/80">
                                Catatan: {revNote}
                            </p>
                        )}
                        {missingItems.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {missingItems.map((m) => (
                                    <button
                                        key={m.label}
                                        type="button"
                                        onClick={() => { setError(''); setStep(m.targetStep); }}
                                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-orange-50 text-amber-900 border border-amber-300 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                        <span>{m.label}</span> <ChevronRight size={11} />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                );
            })()}

            {/* Step Indicators */}
            <div className="px-5 pt-4 pb-2 shrink-0">
                <div className="flex items-center gap-1">
                    {activeSteps.map((s, i) => {
                        const canClick = isEditing ? i !== step : i < step;
                        return (
                        <React.Fragment key={s.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    if (canClick) {
                                        setError('');
                                        saveDraftDirect(form, i, managementOption, newPhotoItems, isAdditionalFeeActive);
                                        setStep(i);
                                    }
                                }}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wide transition-all ${
                                    i === step ? 'bg-orange-500 text-white shadow-md' :
                                    i < step ? 'bg-green-100 text-green-600 cursor-pointer' :
                                    isEditing ? 'bg-orange-50 text-orange-700 hover:bg-orange-100 cursor-pointer border border-orange-200' :
                                    'bg-gray-100 text-gray-400'
                                }`}>
                                {i < step ? <Check size={10} /> : s.icon}
                                <span className="hidden sm:inline">{s.label}</span>
                            </button>
                            {i < activeSteps.length - 1 && (
                                <div className={`flex-1 h-0.5 rounded-full transition-all ${i < step ? 'bg-green-300' : 'bg-gray-100'}`} />
                            )}
                        </React.Fragment>
                        );
                    })}
                </div>
                <div className="h-1 bg-gray-100 rounded-full mt-3 overflow-hidden">
                    <div className="h-full bg-orange-500 rounded-full transition-all duration-500" style={{ width: `${((step + 1) / activeSteps.length) * 100}%` }} />
                </div>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="mx-5 mt-2 p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2 shrink-0">
                    <AlertCircle size={16} className="text-rose-500 shrink-0 mt-0.5" />
                    <p className="text-xs font-bold text-rose-600">{error}</p>
                    <button onClick={() => setError('')} className="ml-auto text-rose-400 cursor-pointer"><X size={14}/></button>
                </div>
            )}

            {/* Scrollable Form Content */}
            <div className="flex-1 overflow-y-auto px-5 py-5">
                {renderStep()}
            </div>

            {/* Footer Navigation */}
            <div className="px-5 py-4 border-t border-gray-100 shrink-0 bg-white">
                <div className="flex gap-3">
                    {step > 0 && (
                        <button type="button" onClick={handlePrevStep}
                            className="h-14 px-6 rounded-2xl border-2 border-gray-200 text-gray-600 font-black text-sm flex items-center gap-2 hover:border-gray-300 transition-colors shrink-0 cursor-pointer">
                            <ChevronLeft size={18}/> Kembali
                        </button>
                    )}

                    {step < activeSteps.length - 1 ? (
                        <button type="button" onClick={handleNextStep}
                            className="flex-1 h-14 bg-orange-500 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-orange-100 active:scale-95 transition-transform cursor-pointer">
                            Lanjut <ChevronRight size={18}/>
                        </button>
                    ) : (
                        <button type="button" disabled={submitting} onClick={handleSubmit}
                            className={`flex-1 h-14 rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 ${submitting ? 'bg-gray-300 text-gray-400' : 'bg-gray-900 text-white shadow-gray-200 cursor-pointer'}`}>
                            {submitting ? (
                                <><Loader2 size={18} className="animate-spin" /> Menyimpan...</>
                            ) : (
                                <><Upload size={18} /> {isEditing ? 'Simpan Perubahan' : 'Publikasikan Kost'}</>
                            )}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default KostFormMitra;
