
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Kost, RoomType, PricingPeriod, Page } from '../types';
import { FORMAT_CURRENCY } from '../constants';
import BookingModal from '../components/BookingModal';
import PaymentGateway from '../components/PaymentGateway';
import ChatWindow from '../components/ChatWindow';
import { incrementPropertyView, createBookingRequest, submitPropertyReport, uploadReportEvidence } from '../userService';
import { notifyAdminPropertyReport } from '../emailService';
import { getOrCreateChatSession, SYSTEM_ADMIN_ID } from '../chatService';
import { supabase } from '../supabase';
import {
  Bed, Home, Camera, Sparkles, CheckCircle2, ChevronDown, Layers, Flag,
  ShieldAlert, AlertTriangle, AlertCircle, X, Check, Upload, Image as ImageIcon, Send,
  Phone, User as UserIcon, MessageSquare, Clock, Wifi, CookingPot, Car,
  Bike, Bath, ShieldCheck, KeyRound, Shirt, Sun, Building2, Armchair,
  Wind, Tv, Droplets, Utensils, Refrigerator, Lock, MapPin, Navigation,
  GraduationCap, RotateCcw, Star, Flame, UtensilsCrossed, ShowerHead, Fan,
  Dumbbell, CupSoda, ThermometerSun, Waves, Trash2, Zap, Share2, Heart, Search
} from 'lucide-react';
import { createKostSlug } from '../utils/slugUtils';
import {
  toggleFavoriteProperty,
  getUserFavoriteIds,
  isPropertyFavoritedLocally,
  FAVORITES_UPDATED_EVENT
} from '../favoriteService';
import { showToast, showConfirm } from '../utils/uiFeedback';
import { getApproximateCoordinates, maskStreetAddress } from '../utils/locationPrivacy';

interface KostDetailProps {
  kost: Kost;
  onBack: () => void;
  onStartChat?: (id: string) => void;
  user?: any;
  onLoginRedirect?: () => void;
  validateProfile?: () => boolean;
  hideBookingAndChat?: boolean;
}

const InfoSection: React.FC<{ title: string; children: React.ReactNode; defaultOpen?: boolean; className?: string }> = ({ title, children, defaultOpen = true, className = "" }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className={`bg-white lg:bg-transparent rounded-3xl lg:rounded-none overflow-hidden ${className}`}>
      <div
        onClick={() => { if (window.innerWidth < 1024) setIsOpen(!isOpen); }}
        className="w-full flex items-center justify-between py-5 lg:py-0 lg:mb-6 cursor-pointer lg:cursor-default group px-6 lg:px-0 border-b lg:border-0 border-gray-50"
      >
        <h3 className="text-lg lg:text-xl font-black text-gray-900 uppercase tracking-tight group-hover:text-orange-500 lg:group-hover:text-gray-900 transition-colors">
          {title}
        </h3>
        <div className={`lg:hidden p-2 rounded-full transition-all duration-300 ${isOpen ? 'bg-orange-500 text-white rotate-180' : 'bg-gray-50 text-gray-400'}`}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      <div className={`transition-all duration-500 ease-in-out overflow-hidden lg:max-h-none lg:opacity-100 lg:block ${isOpen ? 'max-h-[2000px] opacity-100 pb-8 px-6 lg:px-0' : 'max-h-0 opacity-0'}`}>
        {children}
      </div>
    </div>
  );
};



const KostDetail: React.FC<KostDetailProps> = ({ kost, onBack, onStartChat, user, onLoginRedirect, validateProfile, hideBookingAndChat = false }) => {
  const [currentPhoto, setCurrentPhoto] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDraggingSlide, setIsDraggingSlide] = useState(false);
  const galleryViewportRef = React.useRef<HTMLDivElement>(null);
  const thumbnailStripRef = React.useRef<HTMLDivElement>(null);
  const swipeStateRef = React.useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'x' | 'y' | null;
    lastDx: number;
  }>({ active: false, startX: 0, startY: 0, startTime: 0, lockedAxis: null, lastDx: 0 });
  const [selectedParentTypeIdx, setSelectedParentTypeIdx] = useState(0);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [hasSelectedSpecificRoom, setHasSelectedSpecificRoom] = useState(false);
  const [expandedFacilityTypeIdxs, setExpandedFacilityTypeIdxs] = useState<number[]>([]);

  const toggleFacilityDropdown = (pIdx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedFacilityTypeIdxs(prev =>
      prev.includes(pIdx) ? prev.filter(i => i !== pIdx) : [...prev, pIdx]
    );
  };

  // === PRIVASI LOKASI GAYA AIRBNB (Opsi A: Non-login melihat area ±300m) ===
  const canSeeExactLocation = Boolean(user?.uid || (user as any)?.id || hideBookingAndChat);
  const displayAddress = canSeeExactLocation
    ? (kost.address || '')
    : maskStreetAddress(kost.address, kost.area, kost.city);

  // === SEO: Dynamic Meta Tags ===
  const kostName = kost.name || 'Kost Makassar';
  const kostArea = kost.area || (canSeeExactLocation ? kost.address : '') || 'Makassar';
  const kostPrice = kost.price ? FORMAT_CURRENCY(kost.price) : '';
  const kostGender = (kost as any).gender === 'putra' ? 'Putra' : (kost as any).gender === 'putri' ? 'Putri' : (kost as any).gender === 'campur' ? 'Campur' : '';
  const genderLabel = kostGender ? ` Kost ${kostGender}` : ' Kost';
  const campusNearby = (kost.campuses || []).find((c: any) => {
    const cat = (c?.category || '').toLowerCase();
    const n = (c?.name || '').toLowerCase();
    return cat === 'campus' || n.includes('universitas') || n.includes('institut') || n.includes('politeknik') || n.includes('unhas') || n.includes('uim') || n.includes('pnup');
  })?.name || kost.campuses?.[0]?.name || '';
  const campusLabel = campusNearby ? ` Dekat ${campusNearby}` : '';

  const seoTitle = `${kostName}${campusLabel} - ${kostArea} | RuangSinggah.id`;
  const seoDescription = [
    `${genderLabel.trim()} di ${kostArea}`,
    kostPrice ? `Harga mulai ${kostPrice}/bulan` : '',
    kost.facilities?.slice(0, 3).join(', ') || '',
    campusNearby ? `Dekat ${campusNearby}.` : '',
    'Cek detail, foto, dan booking langsung di RuangSinggah.id.'
  ].filter(Boolean).join('. ');

  // First valid image URL for OG image
  const firstImage = (() => {
    const img = kost.imageUrls?.[0];
    if (!img) return 'https://ruangsinggah.id/logo.png';
    if (typeof img === 'string') return img;
    return (img as any).url || (img as any).thumbnail || 'https://ruangsinggah.id/logo.png';
  })();

  const canonicalUrl = `https://ruangsinggah.id/kost/${createKostSlug(kost)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Accommodation',
    name: kostName,
    description: seoDescription,
    url: canonicalUrl,
    image: firstImage,
    address: {
      '@type': 'PostalAddress',
      streetAddress: displayAddress,
      addressLocality: kostArea,
      addressRegion: 'Sulawesi Selatan',
      addressCountry: 'ID'
    },
    ...(kost.price ? { priceRange: `Rp ${kost.price.toLocaleString('id-ID')}/bulan` } : {}),
    amenityFeature: (kost.facilities || []).map((f: string) => ({
      '@type': 'LocationFeatureSpecification',
      name: f,
      value: true
    })),
    ...(canSeeExactLocation && kost.lat && kost.lng ? {
      geo: {
        '@type': 'GeoCoordinates',
        latitude: kost.lat,
        longitude: kost.lng
      }
    } : {})
  };
  // === END SEO ===

  // Auto-track view (only when not in isolated preview mode)
  useEffect(() => {
    if (kost.id && !hideBookingAndChat) {
      incrementPropertyView(kost.id, user?.uid);
    }
  }, [kost.id, hideBookingAndChat, user?.uid]);

  const [selectedPeriod, setSelectedPeriod] = useState<PricingPeriod>('bulanan');
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isPaymentGatewayOpen, setIsPaymentGatewayOpen] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [tempBookingData, setTempBookingData] = useState<any>(null);
  const [showChatWindow, setShowChatWindow] = useState(false);
  const [activeChatSession, setActiveChatSession] = useState<any>(null);
  const [isSubmittingChat, setIsSubmittingChat] = useState(false);

  // --- PROTEKSI GENDER MISMATCH MODAL STATE ---
  const navigate = useNavigate();
  const [isGenderMismatchModalOpen, setIsGenderMismatchModalOpen] = useState(false);
  const [genderMismatchInfo, setGenderMismatchInfo] = useState({
    userGenderLabel: '',
    kostGenderLabel: '',
    allowedGender: ''
  });

  const checkGenderMismatch = () => {
    if (!user) return { isMismatch: false, userGenderLabel: '', kostGenderLabel: '', allowedGender: '' };

    const rawKostType = (kost.type || (kost as any).gender || '').toLowerCase().trim();
    const rawUserGender = (user.gender || '').toLowerCase().trim();

    const isKostPutri = rawKostType === 'putri';
    const isKostPutra = rawKostType === 'putra';

    const isUserPria = rawUserGender === 'pria' || rawUserGender.includes('laki') || rawUserGender === 'male';
    const isUserWanita = rawUserGender === 'wanita' || rawUserGender.includes('perempuan') || rawUserGender === 'female';

    if (isKostPutri && isUserPria) {
      return {
        isMismatch: true,
        userGenderLabel: 'Pria (Laki-Laki)',
        kostGenderLabel: 'Khusus Putri',
        allowedGender: 'Putra / Campur'
      };
    }

    if (isKostPutra && isUserWanita) {
      return {
        isMismatch: true,
        userGenderLabel: 'Wanita (Perempuan)',
        kostGenderLabel: 'Khusus Putra',
        allowedGender: 'Putri / Campur'
      };
    }

    return { isMismatch: false, userGenderLabel: '', kostGenderLabel: '', allowedGender: '' };
  };

  // --- FITUR SIMPAN (WISHLIST) & BAGIKAN (SHARE) ---
  const [isSaved, setIsSaved] = useState<boolean>(() => {
    return isPropertyFavoritedLocally(kost.id);
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    getUserFavoriteIds(user?.uid || user?.id).then((ids) => {
      if (isMounted) {
        setIsSaved(ids.includes(kost.id));
      }
    });

    const handleFavoritesChange = (e: any) => {
      if (e.detail?.propertyId === kost.id) {
        setIsSaved(e.detail.isFavorited);
      }
    };
    window.addEventListener(FAVORITES_UPDATED_EVENT, handleFavoritesChange);
    return () => {
      isMounted = false;
      window.removeEventListener(FAVORITES_UPDATED_EVENT, handleFavoritesChange);
    };
  }, [kost.id, user?.uid, user?.id]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => {
        setToastMessage(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareData = {
      title: `${kost.title} - RuangSinggah`,
      text: `Sewa ${kost.title} di ${kost.city}. Cek detail dan booking langsung di RuangSinggah:`,
      url: shareUrl,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          try {
            await navigator.clipboard.writeText(shareUrl);
            setToastMessage('Tautan kost berhasil disalin ke clipboard!');
          } catch {
            setToastMessage('Gagal menyalin tautan');
          }
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setToastMessage('Tautan kost berhasil disalin ke clipboard!');
      } catch {
        setToastMessage('Gagal menyalin tautan');
      }
    }
  };

  const handleToggleSave = async () => {
    try {
      const result = await toggleFavoriteProperty(kost.id, user?.uid || user?.id);
      setIsSaved(result.isFavorited);
      setToastMessage(
        result.isFavorited
          ? 'Kost berhasil disimpan ke favorit!'
          : 'Kost dihapus dari daftar simpanan'
      );
    } catch (err) {
      console.error('Error toggling saved kost:', err);
    }
  };

  // --- LAPOR IKLAN KOST STATES ---
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<string>('fraud');
  const [reportDescription, setReportDescription] = useState('');
  const [reporterName, setReporterName] = useState(user?.displayName || user?.name || '');
  const [reporterPhone, setReporterPhone] = useState(user?.phoneNumber || user?.phone || '');
  const [reportEvidenceFile, setReportEvidenceFile] = useState<File | null>(null);
  const [reportEvidencePreview, setReportEvidencePreview] = useState<string>('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);

  useEffect(() => {
    if (user) {
      if (!reporterName) setReporterName(user.displayName || user.name || '');
      if (!reporterPhone) setReporterPhone(user.phoneNumber || user.phone || '');
    }
  }, [user]);

  const compressImageToWebP = async (file: File, quality = 0.82, maxDimension = 1920): Promise<File> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  const newFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", {
                    type: "image/webp",
                    lastModified: Date.now()
                  });
                  resolve(newFile);
                } else {
                  resolve(file);
                }
              },
              'image/webp',
              quality
            );
          } else {
            resolve(file);
          }
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleEvidenceChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await compressImageToWebP(file, 0.82, 1920);
      setReportEvidenceFile(compressed);
      setReportEvidencePreview(URL.createObjectURL(compressed));
    } catch (err) {
      console.error("Compression failed, using original:", err);
      setReportEvidenceFile(file);
      setReportEvidencePreview(URL.createObjectURL(file));
    }
  };

  const handleOpenReportModal = () => {
    setReportSuccess(false);
    setReportCategory('fraud');
    setReportDescription('');
    setReportEvidenceFile(null);
    setReportEvidencePreview('');
    setIsReportModalOpen(true);
  };

  const categoryOptions = [
    { id: 'fraud', label: 'Indikasi Penipuan / Minta Transfer di Luar Sistem', icon: '🚨' },
    { id: 'mismatch', label: 'Harga atau Fasilitas Tidak Sesuai Realita', icon: '🏷️' },
    { id: 'fake_location', label: 'Lokasi Titik Peta Palsu / Tidak Akurat', icon: '📍' },
    { id: 'closed_or_full', label: 'Kost Sudah Penuh / Tidak Beroperasi', icon: '🚫' },
    { id: 'inappropriate', label: 'Foto / Konten Tidak Pantas', icon: '🔞' },
    { id: 'other', label: 'Lainnya / Masalah Lain', icon: '📝' }
  ];

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportDescription.trim()) {
      showToast.warning("Harap tuliskan penjelasan kendala atau rincian masalah yang ditemukan.");
      return;
    }
    if (!reporterPhone.trim()) {
      showToast.warning("Harap masukkan nomor WhatsApp aktif Anda untuk konfirmasi.");
      return;
    }

    setIsSubmittingReport(true);
    try {
      let evidenceUrl = '';
      if (reportEvidenceFile) {
        evidenceUrl = await uploadReportEvidence(reportEvidenceFile, kost.id);
      }

      const selectedCatObj = categoryOptions.find(c => c.id === reportCategory);
      const catLabel = selectedCatObj ? `${selectedCatObj.icon} ${selectedCatObj.label}` : reportCategory;

      await submitPropertyReport({
        propertyId: kost.id,
        propertyName: kost.title || (kost as any).namaKost || 'Kost',
        reporterId: user?.id || user?.uid,
        reporterName: reporterName.trim() || 'Pengguna',
        reporterPhone: reporterPhone.trim(),
        category: reportCategory,
        categoryLabel: catLabel,
        description: reportDescription.trim(),
        evidenceUrls: evidenceUrl ? [evidenceUrl] : []
      });

      // Send async non-blocking notification to Admin email
      notifyAdminPropertyReport({
        propertyName: kost.title || (kost as any).namaKost || 'Kost',
        propertyId: kost.id,
        categoryLabel: catLabel,
        description: reportDescription.trim(),
        reporterName: reporterName.trim() || 'Pengguna',
        reporterPhone: reporterPhone.trim(),
        ownerName: (kost as any).ownerName || (kost as any).users?.name || '-',
        evidenceUrl: evidenceUrl || '-'
      }).catch(err => console.warn("Email alert failed (non-critical):", err));

      setReportSuccess(true);
    } catch (err: any) {
      showToast.error("Gagal mengirim laporan: " + (err.message || err));
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const defaultRoom: RoomType = {
    name: 'Standard Room',
    size: '3x3',
    price: kost.price,
    pricing: [{ period: 'bulanan', price: kost.price }],
    features: [],
    roomFacilities: ['Kasur', 'Lemari'],
    bathroomFacilities: [],
    isAvailable: true
  };

  const selectedRoom = (kost.roomTypes && kost.roomTypes.length > 0)
    ? kost.roomTypes[selectedVariantIdx]
    : defaultRoom;

  // Auto-select the first available pricing period when room type changes
  useEffect(() => {
    if (selectedRoom.pricing && selectedRoom.pricing.length > 0) {
      // Prefer monthly if available, otherwise first available
      const hasMonthly = selectedRoom.pricing.find(p => p.period === 'bulanan');
      if (hasMonthly) {
        setSelectedPeriod('bulanan');
      } else {
        setSelectedPeriod(selectedRoom.pricing[0].period);
      }
    } else {
      // Fallback for legacy data
      setSelectedPeriod('bulanan');
    }
  }, [selectedVariantIdx, selectedRoom]);

  // --- EMPTY ROOMS PHOTO ISOLATION & GALLERY STATE ---
  const [activePhotoFilter, setActivePhotoFilter] = useState<'all' | string>('all');

  interface PhotoItem {
    url: string;
    label: string;
    category?: string;
    caption?: string;
    isRoom: boolean;
    roomName?: string;
  }

  // Helper to sanitize survey category labels from administrative tags like *Wajib, (Opsional), etc.
  const cleanPhotoCategoryLabel = (label: string): string => {
    if (!label) return '';
    return label
      .replace(/\*wajib/gi, '')
      .replace(/\*opsional/gi, '')
      .replace(/\(wajib\)/gi, '')
      .replace(/\(opsional\)/gi, '')
      .replace(/\*/g, '')
      .trim();
  };

  // Helper map from photosMeta if available from database
  const photosMetaMap = useMemo(() => {
    const map = new Map<string, { label?: string; category?: string; caption?: string }>();
    if (Array.isArray(kost.photosMeta)) {
      kost.photosMeta.forEach(pm => {
        const u = pm.url || pm.original;
        if (u) {
          map.set(u, {
            label: pm.label || pm.category,
            category: pm.category || pm.label,
            caption: pm.caption
          });
        }
      });
    }
    return map;
  }, [kost.photosMeta]);

  // Extract all property-level photos with their surveyed category labels and captions (Only if present in database)
  const propertyPhotos: PhotoItem[] = (kost.imageUrls || []).map((img: any, idx: number) => {
    const url = typeof img === 'string' ? img : (img?.url || img?.original || img?.thumbnail || '');
    let label = '';
    let category = '';
    let caption = '';

    const meta = photosMetaMap.get(url);
    if (meta) {
      label = meta.label || '';
      category = meta.category || '';
      caption = meta.caption || '';
    }

    if (!label && typeof img === 'object') {
      label = img.label || img.category || img.title || '';
      category = img.category || img.label || '';
      caption = img.caption || '';
    }

    if (!label) {
      if (Array.isArray(kost.photoCategories) && kost.photoCategories[idx]) {
        label = kost.photoCategories[idx];
      } else if (Array.isArray((kost as any).photo_categories) && (kost as any).photo_categories[idx]) {
        label = (kost as any).photo_categories[idx];
      } else if (kost.categorizedPhotos && typeof kost.categorizedPhotos === 'object') {
        for (const [catName, catUrls] of Object.entries(kost.categorizedPhotos)) {
          if (Array.isArray(catUrls) && catUrls.includes(url)) {
            label = catName;
            break;
          }
        }
      } else if ((kost as any).categorized_photos && typeof (kost as any).categorized_photos === 'object') {
        for (const [catName, catUrls] of Object.entries((kost as any).categorized_photos)) {
          if (Array.isArray(catUrls) && (catUrls as any[]).includes(url)) {
            label = catName;
            break;
          }
        }
      }
    }

    const cleanLabel = cleanPhotoCategoryLabel(label || category);
    const cleanCategory = cleanPhotoCategoryLabel(category || label);
    const finalCaption = caption && caption.trim() ? caption.trim() : cleanLabel;

    return {
      url,
      label: cleanLabel,
      category: cleanCategory,
      caption: finalCaption,
      isRoom: false
    };
  }).filter(p => !!p.url);

  // Normalize all individual room units and extract their photos with survey category labels
  const normalizedRooms = (kost.roomTypes || []).flatMap((rt: any, rtIdx: number) => {
    if (Array.isArray(rt.rooms) && rt.rooms.length > 0) {
      return rt.rooms.map((r: any, rSubIdx: number) => {
        const isAvail = r.status?.toLowerCase() === 'kosong' || r.status?.toLowerCase() === 'available' || r.isAvailable !== false;
        const rName = r.name || r.roomNumber ? (String(r.name || r.roomNumber).trim().toLowerCase().startsWith('kamar') ? (r.name || r.roomNumber) : `Kamar ${r.name || r.roomNumber}`) : `Kamar ${rSubIdx + 1}`;

        const rawImages = r.images || r.image_urls || [];
        const roomPhotoItems: PhotoItem[] = rawImages.map((img: any, imgIdx: number) => {
          const url = typeof img === 'string' ? img : (img?.url || img?.original || '');
          let label = '';
          if (typeof img === 'object' && (img.label || img.category || img.caption || img.title)) {
            label = img.label || img.category || img.caption || img.title;
          } else if (Array.isArray(r.photoCategories) && r.photoCategories[imgIdx]) {
            label = r.photoCategories[imgIdx];
          } else if (Array.isArray(r.photo_categories) && r.photo_categories[imgIdx]) {
            label = r.photo_categories[imgIdx];
          } else if (Array.isArray(rt.photoCategories) && rt.photoCategories[imgIdx]) {
            label = rt.photoCategories[imgIdx];
          } else if (Array.isArray(rt.photo_categories) && rt.photo_categories[imgIdx]) {
            label = rt.photo_categories[imgIdx];
          } else if (r.categorizedPhotos && typeof r.categorizedPhotos === 'object') {
            for (const [catName, catUrls] of Object.entries(r.categorizedPhotos)) {
              if (Array.isArray(catUrls) && catUrls.includes(url)) {
                label = catName;
                break;
              }
            }
          }

          if (!label) {
            const defaultRoomCats = ['Interior Kamar', 'Kamar Mandi', 'Tempat Tidur', 'Lemari / Storage'];
            label = defaultRoomCats[imgIdx] || `Foto Kamar ${imgIdx + 1}`;
          }

          return { url, label: cleanPhotoCategoryLabel(label), isRoom: true, roomName: rName };
        }).filter(p => !!p.url);

        return {
          id: r.id || `room_${rtIdx}_${rSubIdx}`,
          name: rName,
          rawName: r.name || r.roomNumber,
          variantIdx: rtIdx,
          isAvailable: isAvail,
          status: r.status || (isAvail ? 'Kosong' : 'Terisi'),
          price: Number(r.price) || Number(rt.price) || Number(kost.price) || 0,
          size: r.size || rt.size || '3x3',
          images: roomPhotoItems.map(p => p.url),
          photoItems: roomPhotoItems
        };
      });
    }

    const countVal = (rt.availableRoomCount !== undefined && rt.availableRoomCount !== null)
      ? Number(rt.availableRoomCount)
      : (rt.availableRooms !== undefined && rt.availableRooms !== null ? Number(rt.availableRooms) : null);
    const isAvail = countVal !== null
      ? countVal > 0
      : (rt.isAvailable !== false && rt.status?.toLowerCase() !== 'terisi' && rt.status?.toLowerCase() !== 'penuh');
    const rName = rt.name ? (String(rt.name).trim().toLowerCase().startsWith('kamar') ? rt.name : `Kamar ${rt.name}`) : `Kamar ${rtIdx + 1}`;
    const rawImages = rt.images || rt.image_urls || [];

    // --- FALLBACK: Untuk kost biasa (non-managed), jika rt.images kosong,
    // coba ekstrak foto dari propertyPhotos yang labelnya mengandung nama tipe kamar ini.
    // Contoh: foto berlabel "Interior Kamar: Standard" atau "Kamar Mandi: VIP" akan dicocokkan
    // ke roomType dengan name "Standard" atau "VIP".
    const buildRoomPhotoItemsFromRaw = (): PhotoItem[] => {
      return rawImages.map((img: any, imgIdx: number) => {
        const url = typeof img === 'string' ? img : (img?.url || img?.original || '');
        let label = '';
        if (typeof img === 'object' && (img.label || img.category || img.caption || img.title)) {
          label = img.label || img.category || img.caption || img.title;
        } else if (Array.isArray(rt.photoCategories) && rt.photoCategories[imgIdx]) {
          label = rt.photoCategories[imgIdx];
        } else if (Array.isArray(rt.photo_categories) && rt.photo_categories[imgIdx]) {
          label = rt.photo_categories[imgIdx];
        } else if (rt.categorizedPhotos && typeof rt.categorizedPhotos === 'object') {
          for (const [catName, catUrls] of Object.entries(rt.categorizedPhotos)) {
            if (Array.isArray(catUrls) && catUrls.includes(url)) {
              label = catName;
              break;
            }
          }
        }
        if (!label) {
          const defaultRoomCats = ['Interior Kamar', 'Kamar Mandi', 'Tempat Tidur', 'Lemari / Storage'];
          label = defaultRoomCats[imgIdx] || `Foto Kamar ${imgIdx + 1}`;
        }
        return { url, label: cleanPhotoCategoryLabel(label), isRoom: true, roomName: rName };
      }).filter((p: PhotoItem) => !!p.url);
    };

    let roomPhotoItems: PhotoItem[] = buildRoomPhotoItemsFromRaw();

    // Fallback: jika foto unit kosong dan ini adalah kost biasa (non-managed),
    // gunakan propertyPhotos yang labelnya relevan dengan nama tipe kamar ini.
    if (roomPhotoItems.length === 0 && !kost.isManaged && rt.name) {
      const rtNameLower = String(rt.name).trim().toLowerCase();
      // Coba cocokkan: "Interior Kamar: Standard" mengandung "standard" → match dengan rt.name "Standard"
      const matchedFromPropertyPhotos = propertyPhotos.filter(pp => {
        const lbl = (pp.label || pp.category || '').toLowerCase();
        return lbl.includes(rtNameLower);
      });

      if (matchedFromPropertyPhotos.length > 0) {
        // Tandai sebagai foto kamar (isRoom: true) dengan roomName tipe ini
        roomPhotoItems = matchedFromPropertyPhotos.map(pp => ({
          ...pp,
          isRoom: true,
          roomName: rName
        }));
      }
    }

    return [{
      id: rt.id || `room_${rtIdx}`,
      name: rName,
      rawName: rt.name,
      variantIdx: rtIdx,
      isAvailable: isAvail,
      status: rt.status || (isAvail ? 'Kosong' : 'Terisi'),
      price: Number(rt.price) || Number(kost.price) || 0,
      size: rt.size || '3x3',
      images: roomPhotoItems.map(p => p.url),
      photoItems: roomPhotoItems
    }];
  });

  // Interface for Parent-Child room grouping
  interface ChildRoomUnit {
    id: string;
    variantIdx: number;
    roomNumber: string;
    displayName: string;
    floor: string;
    status: string;
    isAvailable: boolean;
    price: number;
    size: string;
    pricing: any[];
    roomFacilities: string[];
    bathroomFacilities: string[];
    kitchenFacilities: string[];
    images: string[];
    photoItems: PhotoItem[];
    rawRoom: any;
  }

  interface ParentRoomGroup {
    typeName: string;
    minPrice: number;
    size: string;
    roomFacilities: string[];
    availableCount: number;
    totalCount: number;
    isAvailable: boolean;
    rooms: ChildRoomUnit[];
  }

  // Compute Parent-Child room groups
  const parentRoomGroups: ParentRoomGroup[] = useMemo(() => {
    if (!kost.roomTypes || kost.roomTypes.length === 0) {
      return [{
        typeName: defaultRoom.name,
        minPrice: defaultRoom.price,
        size: defaultRoom.size,
        roomFacilities: defaultRoom.roomFacilities || [],
        availableCount: 1,
        totalCount: 1,
        isAvailable: true,
        rooms: [{
          id: 'default_room',
          variantIdx: 0,
          roomNumber: '1',
          displayName: 'Kamar 1',
          floor: 'Lantai 1',
          status: 'Kosong',
          isAvailable: true,
          price: defaultRoom.price,
          size: defaultRoom.size,
          pricing: defaultRoom.pricing || [],
          roomFacilities: defaultRoom.roomFacilities || [],
          bathroomFacilities: [],
          kitchenFacilities: [],
          images: [],
          photoItems: [],
          rawRoom: defaultRoom
        }]
      }];
    }

    if (!kost.isManaged) {
      // For regular kost: each item in kost.roomTypes is its own parent type
      return kost.roomTypes.map((rt: any, idx: number) => {
        const countVal = (rt.availableRoomCount !== undefined && rt.availableRoomCount !== null)
          ? Number(rt.availableRoomCount)
          : (rt.availableRooms !== undefined && rt.availableRooms !== null ? Number(rt.availableRooms) : null);
        const isAvail = countVal !== null
          ? countVal > 0
          : (rt.isAvailable !== false && rt.status?.toLowerCase() !== 'terisi' && rt.status?.toLowerCase() !== 'penuh');
        const rName = rt.name || `Tipe ${idx + 1}`;
        const matchedNorm = normalizedRooms.find(r => r.variantIdx === idx);

        const rawAvailCount = countVal !== null
          ? countVal
          : Number(rt.availableRooms ?? rt.availableCount ?? (isAvail ? 1 : 0));
        const finalAvailCount = isAvail ? (rawAvailCount > 0 ? rawAvailCount : 1) : 0;
        const totalCount = Number(rt.totalRooms ?? rt.roomCount ?? rt.totalCount ?? rt.quantity ?? (finalAvailCount > 0 ? finalAvailCount : 1));

        return {
          typeName: rName,
          minPrice: Number(rt.pricing?.find((p: any) => p.period === 'bulanan')?.price || rt.pricing?.[0]?.price || rt.price || kost.price || 0),
          size: rt.size || '3x3',
          roomFacilities: rt.roomFacilities || [],
          availableCount: finalAvailCount,
          totalCount: Math.max(totalCount, finalAvailCount),
          isAvailable: isAvail && finalAvailCount > 0,
          rooms: [{
            id: rt.id || `room_${idx}`,
            variantIdx: idx,
            roomNumber: rName,
            displayName: rName,
            floor: rt.floor || '',
            status: (isAvail && finalAvailCount > 0) ? 'Kosong' : 'Terisi',
            isAvailable: isAvail && finalAvailCount > 0,
            price: Number(rt.price || kost.price || 0),
            size: rt.size || '3x3',
            pricing: rt.pricing || [{ period: 'bulanan', price: rt.price || kost.price }],
            roomFacilities: rt.roomFacilities || [],
            bathroomFacilities: rt.bathroomFacilities || [],
            kitchenFacilities: rt.kitchenFacilities || [],
            images: matchedNorm?.images || [],
            photoItems: matchedNorm?.photoItems || [],
            rawRoom: rt
          }]
        };
      });
    }

    // For KostManager: Group rooms by type (e.g. 'Standard', 'VIP', etc.)
    const groupsMap = new Map<string, ChildRoomUnit[]>();

    kost.roomTypes.forEach((rt: any, idx: number) => {
      const typeKey = (rt.type && rt.type.trim()) ? rt.type.trim() : (rt.roomTypeName || 'Standard');
      const isAvail = rt.isAvailable !== false && rt.status?.toLowerCase() !== 'terisi' && rt.status?.toLowerCase() !== 'penuh';
      const rNum = String(rt.name || rt.roomNumber || idx + 1).trim();
      const displayName = rNum.toLowerCase().startsWith('kamar') ? rNum : `Kamar ${rNum}`;
      const matchedNorm = normalizedRooms.find(r => r.variantIdx === idx);

      const childUnit: ChildRoomUnit = {
        id: rt.id || `room_${idx}`,
        variantIdx: idx,
        roomNumber: rNum,
        displayName: displayName,
        floor: rt.floor || 'Lantai 1',
        status: isAvail ? 'Kosong' : 'Terisi',
        isAvailable: isAvail,
        price: Number(rt.price || kost.price || 0),
        size: rt.size || '3x3',
        pricing: rt.pricing || [{ period: 'bulanan', price: rt.price || kost.price }],
        roomFacilities: rt.roomFacilities || [],
        bathroomFacilities: rt.bathroomFacilities || [],
        kitchenFacilities: rt.kitchenFacilities || [],
        images: matchedNorm?.images || [],
        photoItems: matchedNorm?.photoItems || [],
        rawRoom: rt
      };

      if (!groupsMap.has(typeKey)) {
        groupsMap.set(typeKey, []);
      }
      groupsMap.get(typeKey)!.push(childUnit);
    });

    return Array.from(groupsMap.entries()).map(([typeName, rooms]) => {
      const sortedRooms = [...rooms].sort((a, b) => {
        return a.displayName.localeCompare(b.displayName, undefined, { numeric: true, sensitivity: 'base' });
      });
      const availableRooms = sortedRooms.filter(r => r.isAvailable);
      const minPrice = Math.min(...sortedRooms.map(r => {
        const bulanan = r.pricing?.find(p => p.period === 'bulanan');
        return bulanan?.price || r.pricing?.[0]?.price || r.price || 0;
      }).filter(p => p > 0)) || Number(kost.price || 0);

      // Common facilities from rooms
      const facSet = new Set<string>();
      sortedRooms.forEach(r => (r.roomFacilities || []).forEach(f => facSet.add(f)));

      return {
        typeName: typeName.toLowerCase().startsWith('tipe') ? typeName : `Tipe ${typeName}`,
        minPrice,
        size: sortedRooms[0]?.size || '3x3',
        roomFacilities: Array.from(facSet),
        availableCount: availableRooms.length,
        totalCount: sortedRooms.length,
        isAvailable: availableRooms.length > 0,
        rooms: sortedRooms
      };
    });
  }, [kost.roomTypes, kost.isManaged, kost.price, normalizedRooms]);

  const currentParentGroup = parentRoomGroups[selectedParentTypeIdx] || parentRoomGroups[0];
  const selectedChildRoom = hasSelectedSpecificRoom
    ? (currentParentGroup?.rooms.find(r => r.variantIdx === selectedVariantIdx) || null)
    : null;

  // Filter rooms for photo navigation bar:
  // - KostManager: hanya tampilkan unit kamar yang masih kosong/tersedia
  // - Kost biasa (non-managed): tampilkan semua tipe kamar yang memiliki foto (tidak peduli status)
  const emptyRooms = kost.isManaged
    ? normalizedRooms.filter(r => r.isAvailable)
    : normalizedRooms.filter(r => r.photoItems && r.photoItems.length > 0);

  // Active room if a specific room filter is selected
  const activeFilteredRoom = activePhotoFilter !== 'all'
    ? normalizedRooms.find(r => r.id === activePhotoFilter || r.name === activePhotoFilter || r.rawName === activePhotoFilter)
    : null;

  // Only show room photo navigation bar if there are rooms with distinct photos
  const hasDistinctRoomPhotos = emptyRooms.some(r => r.photoItems && r.photoItems.length > 0 && r.images && r.images.length > 0);
  const showRoomPhotoNav = emptyRooms.length > 0 && hasDistinctRoomPhotos;

  // Compute displayed photo items with surveyed labels based on active filter
  const displayedPhotoItems: PhotoItem[] = (() => {
    if (activeFilteredRoom) {
      if (activeFilteredRoom.photoItems && activeFilteredRoom.photoItems.length > 0) {
        return activeFilteredRoom.photoItems;
      }
      // If room has no specific photos, fallback to property photos
      return propertyPhotos.length > 0 ? propertyPhotos : [{ url: 'https://ruangsinggah.id/logo.png', label: '', isRoom: false }];
    }

    // Helper normalisasi URL kanonikal untuk deduplikasi akurat
    const canonicalPhotoUrl = (raw: any): string => {
      if (!raw) return '';
      const str = typeof raw === 'string' ? raw : (raw.url || raw.original || raw.thumbnail || '');
      if (!str) return '';
      try {
        const parsed = new URL(str);
        return (parsed.origin + parsed.pathname).toLowerCase().trim();
      } catch {
        return str.split('?')[0].toLowerCase().trim();
      }
    };

    // Default 'all': Property photos + all empty rooms photos combined
    const allVacantPhotos = emptyRooms.flatMap(r => r.photoItems || []);
    const combined = [...propertyPhotos, ...allVacantPhotos];

    // De-duplicate ketat berbasis canonical URL agar tidak melipatgandakan foto
    const seen = new Set<string>();
    const unique: PhotoItem[] = [];
    combined.forEach(p => {
      const canon = canonicalPhotoUrl(p?.url);
      if (canon && !seen.has(canon)) {
        seen.add(canon);
        unique.push(p);
      }
    });

    return unique.length > 0 ? unique : (propertyPhotos.length > 0 ? propertyPhotos : [{ url: 'https://ruangsinggah.id/logo.png', label: '', isRoom: false }]);
  })();

  const displayedImages: string[] = displayedPhotoItems.map(p => p.url);
  const currentPhotoItem = displayedPhotoItems[currentPhoto] || displayedPhotoItems[0];

  const nextPhoto = () => setCurrentPhoto((prev) => (prev + 1) % (displayedImages.length || 1));
  const prevPhoto = () => setCurrentPhoto((prev) => (prev - 1 + (displayedImages.length || 1)) % (displayedImages.length || 1));

  // Auto-center active thumbnail inside horizontal strip without scrolling page vertically
  useEffect(() => {
    const strip = thumbnailStripRef.current;
    if (!strip) return;
    const activeBtn = strip.children[currentPhoto] as HTMLElement | undefined;
    if (!activeBtn) return;
    const targetLeft = activeBtn.offsetLeft - strip.clientWidth / 2 + activeBtn.clientWidth / 2;
    strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [currentPhoto, displayedImages.length]);

  const startGalleryDrag = (clientX: number, clientY: number, target: EventTarget | null) => {
    if (displayedImages.length <= 1) return;
    if (target instanceof Element && target.closest('button')) return;
    swipeStateRef.current = {
      active: true,
      startX: clientX,
      startY: clientY,
      startTime: Date.now(),
      lockedAxis: null,
      lastDx: 0
    };
  };

  const moveGalleryDrag = (clientX: number, clientY: number, isTouch: boolean) => {
    const st = swipeStateRef.current;
    if (!st.active) return;

    const dx = clientX - st.startX;
    const dy = clientY - st.startY;

    if (!st.lockedAxis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (isTouch && Math.abs(dy) > Math.abs(dx)) {
        // User intends vertical page scrolling -> yield immediately
        st.active = false;
        st.lockedAxis = 'y';
        setIsDraggingSlide(false);
        setDragOffsetPx(0);
        return;
      }
      st.lockedAxis = 'x';
      setIsDraggingSlide(true);
    }

    if (st.lockedAxis === 'x') {
      const atStart = currentPhoto === 0 && dx > 0;
      const atEnd = currentPhoto >= displayedImages.length - 1 && dx < 0;
      const damped = (atStart || atEnd) ? dx * 0.28 : dx;
      st.lastDx = dx;
      setDragOffsetPx(damped);
    }
  };

  const endGalleryDrag = () => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    st.active = false;

    const rawDx = st.lastDx;
    const elapsed = Date.now() - st.startTime;
    const width = galleryViewportRef.current?.clientWidth || 360;
    const threshold = Math.min(72, Math.max(36, width * 0.14));
    const isQuickFlick = elapsed < 240 && Math.abs(rawDx) > 22;

    if (st.lockedAxis === 'x' && (Math.abs(rawDx) > threshold || isQuickFlick)) {
      if (rawDx < 0 && currentPhoto < displayedImages.length - 1) {
        setCurrentPhoto((prev) => Math.min(displayedImages.length - 1, prev + 1));
      } else if (rawDx > 0 && currentPhoto > 0) {
        setCurrentPhoto((prev) => Math.max(0, prev - 1));
      }
    }

    setIsDraggingSlide(false);
    setDragOffsetPx(0);
  };

  const handleBookingClick = async () => {
    if (kost.isManaged) {
      if (!selectedChildRoom || !selectedChildRoom.isAvailable) {
        showToast.warning("Silakan pilih nomor kamar yang masih tersedia terlebih dahulu.");
        return;
      }
    } else {
      if (!selectedRoom.isAvailable) {
        showToast.warning("Mohon maaf, tipe kamar ini sedang penuh.");
        return;
      }
    }

    if (!user) {
      const ok = await showConfirm({
        title: 'Login Diperlukan',
        message: 'Anda harus masuk ke akun terlebih dahulu untuk mengajukan booking kamar ini. Lanjut ke halaman login?',
        confirmText: 'Masuk / Daftar'
      });
      if (ok) {
        onLoginRedirect?.();
      }
      return;
    }

    if (validateProfile) {
      const isValid = validateProfile();
      if (!isValid) return;
    }

    // Pengecekan Kesesuaian Gender Profil vs Tipe Kost
    const mismatch = checkGenderMismatch();
    if (mismatch.isMismatch) {
      setGenderMismatchInfo(mismatch);
      setIsGenderMismatchModalOpen(true);
      return;
    }

    setIsBookingModalOpen(true);
  };

  const handleConfirmBooking = async (data: any) => {
    try {
      setTempBookingData(data);
      setIsBookingModalOpen(false);

      if (!user) {
        showToast.warning('Anda harus login untuk melakukan pengajuan sewa.');
        return;
      }

      // Safeguard anti-bypass check
      const mismatch = checkGenderMismatch();
      if (mismatch.isMismatch) {
        setGenderMismatchInfo(mismatch);
        setIsGenderMismatchModalOpen(true);
        return;
      }

      const isKm = Boolean(kost.isManaged || (kost as any).is_managed);

      await createBookingRequest({
        userId: user.id || user.uid,
        productId: kost.id,
        productType: 'kost_booking',
        amount: data.total,
        metadata: {
          kostId: kost.id,
          kostName: kost.title,
          is_managed_kost: isKm,
          isManaged: isKm,
          managed_by: isKm ? 'kostmanager' : 'mitra',
          imageUrls: kost.image_urls,
          periodLabel: periodLabels[selectedPeriod] || selectedPeriod,
          roomType: isKm
            ? (currentParentGroup?.typeName || selectedRoom.type || selectedRoom.name || '-')
            : (data.variantName || selectedRoom.name || '-'),

          roomNumber: kost.isManaged
            ? (selectedChildRoom?.roomNumber || selectedRoom.displayName || selectedRoom.name || null)
            : null,
          roomId: kost.isManaged
            ? (selectedChildRoom?.id || selectedRoom.id || null)
            : null,
          startDate: data.startDate || new Date().toISOString().split('T')[0],
          endDate: data.endDate || (() => {
            const d = new Date(data.startDate || new Date());
            const p = data.period;
            if (p === 'harian') d.setDate(d.getDate() + 1);
            else if (p === 'mingguan') d.setDate(d.getDate() + 7);
            else if (p === 'bulanan') d.setMonth(d.getMonth() + 1);
            else if (p === '3bulanan') d.setMonth(d.getMonth() + 3);
            else if (p === '6bulanan') d.setMonth(d.getMonth() + 6);
            else if (p === 'tahunan') d.setFullYear(d.getFullYear() + 1);
            return d.toISOString().split('T')[0];
          })(),
          formattedStartDate: data.formattedStartDate,
          formattedEndDate: data.formattedEndDate,
          checkInEta: data.checkInEta || null,
          checkInTime: data.checkInTime || '14:00 WIB',
          checkOutTime: data.checkOutTime || '12:00 WIB',
          ...data
        }
      });

      setBookingSuccess(true);
    } catch (err) {
      console.error('Failed to submit booking request:', err);
      showToast.error('Gagal mengirim pengajuan sewa. Silakan coba lagi.');
    }
  };

  const handlePaymentSuccess = () => {
    setIsPaymentGatewayOpen(false);
    setBookingSuccess(true);
    console.log('Payment Success for Booking:', { ...tempBookingData, kostId: kost.id });
  };

  const getPriceForPeriod = (period: string) => {
    const scheme = selectedRoom.pricing?.find(p => p.period === period);
    return scheme ? scheme.price : (period === 'bulanan' ? selectedRoom.price : 0);
  };

  const activePrice = getPriceForPeriod(selectedPeriod);

  const handleOpenChat = async () => {
    if (!user) {
      const ok = await showConfirm({
        title: 'Login Diperlukan',
        message: 'Anda harus masuk ke akun terlebih dahulu untuk memulai chat dengan pengelola kost. Login sekarang?',
        confirmText: 'Masuk / Daftar'
      });
      if (ok) {
        onLoginRedirect?.();
      }
      return;
    }

    try {
      setIsSubmittingChat(true);
      // Jika properti dikelola KostManager, arahkan chat ke KostManager Admin (SYSTEM_ADMIN_ID)
      const isKostManagerManaged =
        kost.isManaged === true ||
        (kost as any).is_managed === true ||
        (kost as any).isKostManager === true ||
        (kost as any).managed_by === 'kostmanager' ||
        (kost as any).metadata?.managed_by === 'kostmanager' ||
        (kost as any).metadata?.is_managed_kost === true ||
        (kost as any).metadata?.isKostManager === true;
      const targetOwnerId = isKostManagerManaged ? SYSTEM_ADMIN_ID : (kost.ownerUid || SYSTEM_ADMIN_ID);

      const session = await getOrCreateChatSession(
        user.uid,
        targetOwnerId,
        kost.id,
        user.displayName || user.name || user.email?.split('@')[0] || 'Calon Penghuni',
        user.photoURL || user.avatar_url || ''
      );
      setActiveChatSession(session);
      setShowChatWindow(true);
    } catch (error) {
      console.error('Failed to open chat:', error);
      showToast.error('Gagal membuka chat. Silakan coba lagi nanti.');
    } finally {
      setIsSubmittingChat(false);
    }
  };

  // Check if location data is valid (non-zero coordinates)
  const hasValidLocation = kost.location && (kost.location.lat !== 0 || kost.location.lng !== 0);

  // --- UNIVERSAL SMART SEGREGATOR: PISAHKAN TEGAS KAMPUS vs FASILITAS PUBLIK EKSTERNAL ---
  const { segregatedCampuses, segregatedPublicFacilities } = useMemo(() => {
    // 1. Kumpulkan semua entitas kandidat dari kost.campuses dan kost.publicFacilities
    const rawCampuses = Array.isArray(kost.campuses) ? kost.campuses : [];
    const rawPublicFacilities = Array.isArray(kost.publicFacilities) ? kost.publicFacilities : [];

    // Gabungkan seluruh item kandidat
    const allCandidates: any[] = [];

    const pushItem = (item: any) => {
      if (!item) return;
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed.length > 0) {
          allCandidates.push({ name: trimmed, distance: '-', walkDuration: '', motoDuration: '', carDuration: '' });
        }
      } else if (typeof item === 'object' && item.name) {
        const trimmed = String(item.name).trim();
        if (trimmed.length > 0) {
          allCandidates.push({ ...item, name: trimmed });
        }
      }
    };

    rawCampuses.forEach(pushItem);
    rawPublicFacilities.forEach(pushItem);

    // 2. Daftar kata kunci fasilitas internal gedung kost (bukan landmark luar lingkungan)
    const INTERNAL_AMENITY_PATTERNS = [
      'parkir motor', 'parkir mobil', 'parkir sepeda', 'garasi motor', 'garasi mobil', 'area parkir', 'parkir',
      'kompor', 'dapur bersama', 'dapur umum', 'dapur', 'wastafel cuci piring', 'wastafel', 'kulkas bersama', 'kulkas',
      'dispenser air', 'dispenser', 'peralatan masak', 'meja makan bersama', 'meja makan', 'kitchen set', 'rice cooker',
      'microwave', 'tabung gas', 'peralatan makan',
      'wc umum', 'toilet umum', 'kamar mandi luar', 'wc luar', 'kloset duduk', 'kloset jongkok', 'shower', 'bak mandi', 'gayung',
      'ruang tamu', 'ruang bersama', 'ruang santai', 'sofa', 'tv bersama', 'meja tamu', 'kursi santai',
      'wifi', 'cctv', 'cctv 24 jam', 'akses 24 jam', 'ruang jemur', 'jemuran', 'mesin cuci', 'listrik umum',
      'ac', 'kasur', 'lemari', 'meja belajar', 'kursi belajar', 'ventilasi', 'jendela'
    ];

    const isInternalKostFacility = (item: any): boolean => {
      const name = (item.name || '').toLowerCase().trim();
      if (!name) return true;
      // Jika memiliki kategori eksternal resmi (misal: 'laundry', 'gas_station', 'minimarket', 'mall', 'hospital'), bukan fasilitas kost
      const cat = (item.category || '').toLowerCase().trim();
      const validExternalCats = [
        'minimarket', 'supermarket', 'mall', 'hospital', 'gas_station', 'spbu',
        'mosque', 'church', 'laundry', 'transport', 'industrial', 'atm', 'bank',
        'pharmacy', 'restaurant', 'cafe', 'culinary', 'campus', 'university', 'school'
      ];
      if (cat && validExternalCats.includes(cat)) {
        return false;
      }
      // Jika memiliki koordinat valid dan live Google API serta namanya bukan persis perabot kost
      if (item.lat && item.lng && item.isLiveGoogleApi && !['parkir motor', 'kompor', 'wastafel cuci piring'].includes(name)) {
        return false;
      }
      // Cocokkan dengan daftar fasilitas internal kost
      return INTERNAL_AMENITY_PATTERNS.some(p => name === p || name.startsWith(p + ' ') || name.endsWith(' ' + p));
    };

    // 3. Helper deteksi Kampus Murni (Perguruan Tinggi)
    const isCampus = (item: any): boolean => {
      if (isInternalKostFacility(item)) return false;
      const cat = (item.category || '').toLowerCase().trim();
      if (cat === 'campus' || cat === 'kampus' || cat === 'universitas' || cat === 'university' || cat === 'college') {
        return true;
      }
      const name = (item.name || '').toLowerCase().trim();
      // Blacklist non-kampus (rumah sakit, mall, minimarket, tempat ibadah, SPBU, laundry, dll.)
      const nonCampusKeywords = [
        'rsup', 'rumah sakit', 'rs ', 'klinik', 'puskesmas',
        'mall', 'square', 'plaza', 'town square',
        'indomaret', 'alfamart', 'alfamidi', 'mart', 'supermarket',
        'spbu', 'pertamina', 'shell',
        'masjid', 'musholla', 'gereja', 'pura', 'vihara',
        'laundry', 'express',
        'terminal', 'stasiun', 'pelabuhan', 'bandara',
        'kima', 'kawasan industri', 'industri', 'pabrik'
      ];
      if (nonCampusKeywords.some(nc => name.includes(nc))) {
        return false;
      }
      const campusKeywords = [
        'universitas', 'univ', 'institut', 'politeknik', 'akademi',
        'stie', 'stikes', 'stmik', 'sekolah tinggi', 'fakultas',
        'unhas', 'uim', 'pnup', 'unm', 'umi', 'uin', 'atmajaya', 'bosowa'
      ];
      return campusKeywords.some(ck => name.includes(ck));
    };

    // 4. Pisahkan ke 2 kategori terpisah tanpa tumpang tindih
    const seenCampusNames = new Set<string>();
    const campusResult: any[] = [];

    const seenPublicNames = new Set<string>();
    const publicResult: any[] = [];

    allCandidates.forEach(item => {
      // Buang fasilitas internal kost dari seksi landmark eksternal
      if (isInternalKostFacility(item)) return;

      const normName = (item.name || '').toLowerCase().trim();

      if (isCampus(item)) {
        if (!seenCampusNames.has(normName)) {
          seenCampusNames.add(normName);
          campusResult.push(item);
        }
      } else {
        // Fasilitas Publik Eksternal (Landmark sekitar lingkungan kost)
        // Hanya masukkan jika memiliki koordinat nyata atau jarak nyata yang bukan '-'
        const hasDistance = item.distance && item.distance !== '-';
        const hasCoords = item.lat && item.lng;
        if ((hasDistance || hasCoords) && !seenPublicNames.has(normName)) {
          seenPublicNames.add(normName);
          publicResult.push(item);
        }
      }
    });

    // Urutkan berdasarkan jarak (km) terdekat jika memungkinkan
    const sortByDistance = (a: any, b: any) => {
      const getKm = (str?: string) => {
        if (!str) return 999;
        const match = str.match(/[\d.]+/);
        return match ? parseFloat(match[0]) : 999;
      };
      return getKm(a.distance) - getKm(b.distance);
    };

    campusResult.sort(sortByDistance);
    publicResult.sort(sortByDistance);

    return {
      segregatedCampuses: campusResult,
      segregatedPublicFacilities: publicResult
    };
  }, [kost.campuses, kost.publicFacilities]);

  const campusList = segregatedCampuses;
  const publicFacilitiesList = segregatedPublicFacilities;
  const hasCampuses = campusList.length > 0;
  const hasPublicFacilities = publicFacilitiesList.length > 0;
  const hasLocationSection = hasValidLocation || hasCampuses || hasPublicFacilities;

  // --- INTERACTIVE IN-APP ROUTE PREVIEW STATE ---
  interface ActiveRouteInfo {
    name: string;
    lat: number;
    lng: number;
    type: 'campus' | 'facility';
    distance?: string;
    walkDuration?: string;
    motoDuration?: string;
    carDuration?: string;
  }

  const [activeRoute, setActiveRoute] = useState<ActiveRouteInfo | null>(null);
  const mapPreviewRef = React.useRef<HTMLDivElement>(null);

  const triggerLocationLoginPrompt = () => {
    showToast.info('Silakan login untuk melihat titik lokasi akurat dan rute interaktif menuju lokasi.');
    if (onLoginRedirect) {
      onLoginRedirect();
    } else {
      navigate(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
  };

  const handleSelectRoute = (dest: ActiveRouteInfo) => {
    if (!canSeeExactLocation) {
      triggerLocationLoginPrompt();
      return;
    }
    // Jika rute yang sama diklik lagi, toggle off (kembali ke titik kost)
    if (activeRoute && activeRoute.name === dest.name && activeRoute.lat === dest.lat && activeRoute.lng === dest.lng) {
      setActiveRoute(null);
      return;
    }
    setActiveRoute(dest);
    // Smooth scroll ke layar mini map
    if (mapPreviewRef.current) {
      mapPreviewRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleResetRoute = () => {
    setActiveRoute(null);
  };

  const originLat = kost.location?.lat || 0;
  const originLng = kost.location?.lng || 0;

  const approxCoords = useMemo(
    () => getApproximateCoordinates(originLat, originLng, kost.id || kost.title || ''),
    [originLat, originLng, kost.id, kost.title]
  );

  // Dynamic Embed URL: Exact vs Approximate Area (Opsi A)
  const currentEmbedUrl = useMemo(() => {
    if (!canSeeExactLocation) {
      return `https://maps.google.com/maps?q=${approxCoords.lat},${approxCoords.lng}&z=15&output=embed`;
    }
    if (activeRoute && activeRoute.lat && activeRoute.lng && originLat && originLng) {
      return `https://maps.google.com/maps?saddr=${originLat},${originLng}&daddr=${activeRoute.lat},${activeRoute.lng}&output=embed`;
    }
    return `https://maps.google.com/maps?q=${originLat},${originLng}&z=16&output=embed`;
  }, [canSeeExactLocation, approxCoords.lat, approxCoords.lng, originLat, originLng, activeRoute]);

  // Dynamic External Navigation URL
  const externalMapsUrl = useMemo(() => {
    if (!canSeeExactLocation) {
      return `https://www.google.com/maps/search/?api=1&query=${approxCoords.lat},${approxCoords.lng}`;
    }
    if (activeRoute && activeRoute.lat && activeRoute.lng && originLat && originLng) {
      return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${activeRoute.lat},${activeRoute.lng}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${originLat},${originLng}`;
  }, [canSeeExactLocation, approxCoords.lat, approxCoords.lng, originLat, originLng, activeRoute]);

  const periodLabels: Record<string, string> = {
    'harian': 'Per Hari',
    'mingguan': 'Per Minggu',
    'bulanan': 'Per Bulan',
    '3bulanan': 'Per 3 Bulan',
    '6bulanan': 'Per 6 Bulan',
    'tahunan': 'Per Tahun'
  };

  const periodWeights: Record<string, number> = {
    'harian': 1,
    'mingguan': 7,
    'bulanan': 30,
    '3bulanan': 90,
    '6bulanan': 180,
    'tahunan': 365
  };

  // --- STRUCTURED PUBLIC & ROOM FACILITIES PARSER ---
  interface StructuredFacilityGroup {
    id: string;
    title: string;
    icon: React.ReactNode;
    subItems: string[];
  }

  interface StandaloneFacilityItem {
    name: string;
    icon: React.ReactNode;
  }

  const getFacilityItemIcon = (name: string, customClass?: string): React.ReactNode => {
    const lower = name.toLowerCase().trim();
    const cls = customClass || "w-4 h-4 text-orange-500 shrink-0";

    // 1. Dapur & Masak / Makanan & Minuman
    if (lower.includes('kompor') || lower.includes('gas') || lower.includes('tabung gas')) return <Flame className={cls} />;
    if (lower.includes('kulkas') || lower.includes('lemari es') || lower.includes('freezer')) return <Refrigerator className={cls} />;
    if (lower.includes('peralatan masak') || lower.includes('alat masak') || lower.includes('wajan') || lower.includes('panci')) return <UtensilsCrossed className={cls} />;
    if (lower.includes('peralatan makan') || lower.includes('alat makan') || lower.includes('piring') || lower.includes('sendok') || lower.includes('garpu')) return <Utensils className={cls} />;
    if (lower.includes('dispenser') || lower.includes('galon') || lower.includes('air minum') || lower.includes('air mineral')) return <CupSoda className={cls} />;
    if (lower.includes('wastafel') || lower.includes('cuci piring') || lower.includes('sink')) return <Droplets className={cls} />;
    if (lower.includes('rice cooker') || lower.includes('magic com') || lower.includes('penanak nasi')) return <CookingPot className={cls} />;
    if (lower.includes('microwave') || lower.includes('oven')) return <Zap className={cls} />;
    if (lower.includes('meja makan')) return <Utensils className={cls} />;
    if (lower.includes('kitchen') || lower.includes('dapur')) return <CookingPot className={cls} />;

    // 2. Area Parkir & Kendaraan
    if (lower.includes('motor') || lower.includes('sepeda') || lower.includes('garasi motor') || lower.includes('parkir motor')) return <Bike className={cls} />;
    if (lower.includes('mobil') || lower.includes('garasi mobil') || lower.includes('parkir mobil')) return <Car className={cls} />;
    if (lower.includes('parkir')) return <Car className={cls} />;

    // 3. Kamar Mandi / WC
    if (lower.includes('shower')) return <ShowerHead className={cls} />;
    if (lower.includes('water heater') || lower.includes('air panas')) return <ThermometerSun className={cls} />;
    if (lower.includes('bak mandi') || lower.includes('ember') || lower.includes('gayung')) return <Waves className={cls} />;
    if (lower.includes('kloset') || lower.includes('wc') || lower.includes('toilet') || lower.includes('kamar mandi')) return <Bath className={cls} />;

    // 4. Perabot Kamar Tidur
    if (lower.includes('kasur') || lower.includes('bed') || lower.includes('springbed') || lower.includes('tempat tidur') || lower.includes('bantal') || lower.includes('guling')) return <Bed className={cls} />;
    if (lower.includes('lemari') || lower.includes('wardrobe') || lower.includes('storage') || lower.includes('pakaian') || lower.includes('rak')) return <Layers className={cls} />;
    if (lower.includes('meja') || lower.includes('kursi') || lower.includes('sofa') || lower.includes('belajar') || lower.includes('santai') || lower.includes('kerja')) return <Armchair className={cls} />;
    if (lower.includes('ac') || lower.includes('air conditioner')) return <Wind className={cls} />;
    if (lower.includes('kipas')) return <Fan className={cls} />;
    if (lower.includes('tv') || lower.includes('televisi')) return <Tv className={cls} />;
    if (lower.includes('jendela') || lower.includes('ventilasi')) return <Sun className={cls} />;
    if (lower.includes('balkon') || lower.includes('teras')) return <Home className={cls} />;
    if (lower.includes('cermin') || lower.includes('kaca')) return <Sparkles className={cls} />;
    if (lower.includes('colokan') || lower.includes('listrik') || lower.includes('stop kontak')) return <Zap className={cls} />;
    if (lower.includes('sampah')) return <Trash2 className={cls} />;

    // 5. Gedung & Keamanan
    if (lower.includes('wifi') || lower.includes('internet') || lower.includes('hotspot')) return <Wifi className={cls} />;
    if (lower.includes('cctv') || lower.includes('kamera')) return <Camera className={cls} />;
    if (lower.includes('security') || lower.includes('keamanan') || lower.includes('satpam') || lower.includes('penjaga')) return <ShieldCheck className={cls} />;
    if (lower.includes('24 jam') || lower.includes('akses') || lower.includes('gerbang') || lower.includes('bebas')) return <KeyRound className={cls} />;
    if (lower.includes('laundry') || lower.includes('cuci') || lower.includes('mesin cuci')) return <Shirt className={cls} />;
    if (lower.includes('jemuran') || lower.includes('jemur')) return <Sun className={cls} />;
    if (lower.includes('mushola') || lower.includes('musholla') || lower.includes('ibadah') || lower.includes('sholat')) return <Sparkles className={cls} />;
    if (lower.includes('lift') || lower.includes('elevator')) return <Building2 className={cls} />;
    if (lower.includes('cleaning') || lower.includes('kebersihan')) return <Sparkles className={cls} />;
    if (lower.includes('kolam') || lower.includes('renang')) return <Waves className={cls} />;
    if (lower.includes('gym') || lower.includes('fitness')) return <Dumbbell className={cls} />;
    if (lower.includes('rooftop')) return <Sun className={cls} />;

    return <Sparkles className={cls} />;
  };

  const getRoomItemIcon = (name: string): React.ReactNode => {
    return getFacilityItemIcon(name, "w-3.5 h-3.5 text-orange-500 shrink-0");
  };

  const structuredPublicFacilities = useMemo(() => {
    const rawFacilities = kost.facilities || [];
    const extraKitchen = (kost as any).publicKitchenFacilities || (kost as any).public_kitchen_facilities || (kost.metadata && (kost.metadata.publicKitchenFacilities || (kost.metadata as any).public_kitchen_facilities)) || [];
    const extraParking = (kost as any).publicParkingFacilities || (kost as any).public_parking_facilities || (kost.metadata && (kost.metadata.publicParkingFacilities || (kost.metadata as any).public_parking_facilities)) || [];
    const rawPublicStrings = (Array.isArray(kost.publicFacilities) ? kost.publicFacilities : [])
      .filter((item: any) => typeof item === 'string' && item.trim().length > 0)
      .map((item: string) => item.trim());

    const allFacilities = Array.from(new Set([
      ...rawFacilities,
      ...extraKitchen,
      ...extraParking,
      ...rawPublicStrings
    ])).filter(f => f && typeof f === 'string' && f.trim().length > 0);

    const matchedItems = new Set<string>();

    // 1. DAPUR BERSAMA
    const kitchenKeywords = ['dapur bersama', 'dapur umum', 'dapur'];
    const kitchenSubOptions = [
      'kompor', 'kulkas bersama', 'kulkas', 'dispenser air', 'dispenser',
      'wastafel cuci piring', 'wastafel', 'peralatan masak', 'meja makan bersama', 'meja makan',
      'kitchen set', 'tabung gas', 'peralatan makan', 'rice cooker', 'microwave'
    ];

    const hasKitchenParent = allFacilities.some(f => kitchenKeywords.includes(f.toLowerCase().trim()));
    const kitchenSubs: string[] = [];

    allFacilities.forEach(f => {
      const lower = f.toLowerCase().trim();
      if (kitchenKeywords.includes(lower)) {
        matchedItems.add(f);
      } else if (kitchenSubOptions.some(sub => lower === sub || lower.includes(sub))) {
        if (hasKitchenParent || lower.includes('kompor') || lower.includes('kulkas') || lower.includes('masak') || lower.includes('dispenser') || lower.includes('cuci piring')) {
          kitchenSubs.push(f);
          matchedItems.add(f);
        }
      }
    });

    // 2. AREA PARKIR
    const parkingKeywords = ['area parkir', 'parkir', 'parkiran', 'tempat parkir'];
    const parkingSubOptions = ['parkir motor', 'parkir mobil', 'parkir sepeda', 'garasi motor', 'garasi mobil', 'parkir gratis', 'parkir luas'];
    const hasParkingParent = allFacilities.some(f => parkingKeywords.includes(f.toLowerCase().trim()));
    const parkingSubs: string[] = [];

    allFacilities.forEach(f => {
      const lower = f.toLowerCase().trim();
      if (parkingKeywords.includes(lower)) {
        matchedItems.add(f);
      } else if (parkingSubOptions.some(sub => lower === sub || lower.includes(sub))) {
        parkingSubs.push(f);
        matchedItems.add(f);
      }
    });

    // 3. WC UMUM / LUAR
    const wcKeywords = ['wc umum', 'toilet umum', 'kamar mandi luar', 'wc luar'];
    const wcSubOptions = ['kloset duduk', 'kloset jongkok', 'shower', 'wastafel', 'bak mandi', 'ember & gayung'];
    const hasWcParent = allFacilities.some(f => kitchenKeywords.includes(f.toLowerCase().trim()) ? false : wcKeywords.includes(f.toLowerCase().trim()));
    const wcSubs: string[] = [];

    allFacilities.forEach(f => {
      const lower = f.toLowerCase().trim();
      if (wcKeywords.includes(lower)) {
        matchedItems.add(f);
      } else if (hasWcParent && wcSubOptions.some(sub => lower === sub || lower.includes(sub))) {
        wcSubs.push(f);
        matchedItems.add(f);
      }
    });

    // 4. RUANG TAMU & BERSAMA
    const livingKeywords = ['ruang tamu', 'ruang tamu bersama', 'ruang santai', 'ruang bersama'];
    const livingSubOptions = ['sofa', 'tv bersama', 'meja tamu', 'kursi santai'];
    const hasLivingParent = allFacilities.some(f => livingKeywords.includes(f.toLowerCase().trim()));
    const livingSubs: string[] = [];

    allFacilities.forEach(f => {
      const lower = f.toLowerCase().trim();
      if (livingKeywords.includes(lower)) {
        matchedItems.add(f);
      } else if (hasLivingParent && livingSubOptions.some(sub => lower === sub || lower.includes(sub))) {
        livingSubs.push(f);
        matchedItems.add(f);
      }
    });

    const groups: StructuredFacilityGroup[] = [];

    if (hasKitchenParent || kitchenSubs.length > 0) {
      groups.push({
        id: 'dapur',
        title: 'Dapur Bersama',
        icon: <CookingPot className="w-5 h-5 text-orange-500" />,
        subItems: Array.from(new Set(kitchenSubs))
      });
    }

    if (hasParkingParent || parkingSubs.length > 0) {
      groups.push({
        id: 'parkir',
        title: 'Area Parkir',
        icon: <Car className="w-5 h-5 text-orange-500" />,
        subItems: Array.from(new Set(parkingSubs))
      });
    }

    if (hasWcParent || wcSubs.length > 0) {
      groups.push({
        id: 'wc',
        title: 'WC Umum / Luar',
        icon: <Bath className="w-5 h-5 text-orange-500" />,
        subItems: Array.from(new Set(wcSubs))
      });
    }

    if (hasLivingParent || livingSubs.length > 0) {
      groups.push({
        id: 'living',
        title: 'Ruang Tamu & Bersama',
        icon: <Armchair className="w-5 h-5 text-orange-500" />,
        subItems: Array.from(new Set(livingSubs))
      });
    }

    const standalones: StandaloneFacilityItem[] = [];
    allFacilities.forEach(f => {
      if (!matchedItems.has(f)) {
        standalones.push({
          name: f,
          icon: getFacilityItemIcon(f, "w-4 h-4 text-orange-500")
        });
      }
    });

    return { groups, standalones, totalCount: allFacilities.length };
  }, [kost.facilities, (kost as any).publicKitchenFacilities, (kost as any).publicParkingFacilities, kost.metadata, kost.publicFacilities]);


  const getGroupStructuredFacilities = (group: ParentRoomGroup) => {
    const repRoom = group.rooms[0]?.rawRoom || group.rooms[0] || {};
    const rawRoomFacs: string[] = (group.roomFacilities && group.roomFacilities.length > 0)
      ? group.roomFacilities
      : (repRoom.roomFacilities || []);
    const rawBathFacs: string[] = repRoom.bathroomFacilities || [];
    const rawKitchenFacs: string[] = repRoom.kitchenFacilities || [];

    const isKosongan = rawRoomFacs.some(f => f.toLowerCase().includes('kosongan'));

    const bedroomItems = rawRoomFacs.filter(f => {
      const lower = f.toLowerCase().trim();
      return !lower.includes('kamar mandi') && !lower.includes('dapur dalam') && !lower.includes('kosongan');
    });

    const bathroomItems = Array.from(new Set([
      ...rawBathFacs,
      ...rawRoomFacs.filter(f => {
        const l = f.toLowerCase().trim();
        return l.includes('kamar mandi') || l.includes('kloset') || l.includes('shower') || l.includes('bak mandi') || l.includes('gayung') || l.includes('wastafel') || l.includes('water heater');
      })
    ]));

    const kitchenItems = Array.from(new Set([
      ...rawKitchenFacs,
      ...rawRoomFacs.filter(f => {
        const l = f.toLowerCase().trim();
        return l.includes('dapur dalam') || l.includes('kompor') || l.includes('sink') || l.includes('kitchen set');
      })
    ]));

    return {
      isKosongan,
      bedroomItems,
      bathroomItems,
      kitchenItems,
      size: group.size || repRoom.size || '3x3'
    };
  };


  // Helper to calculate discount percentage
  const calculateDiscount = (scheme: { period: PricingPeriod; price: number }) => {
    // Determine base monthly price (prioritize explicit 'bulanan', else fallback)
    const monthlyScheme = selectedRoom.pricing?.find(p => p.period === 'bulanan');
    const baseMonthlyPrice = monthlyScheme ? monthlyScheme.price : selectedRoom.price;

    let durationInMonths = 0;
    if (scheme.period === '3bulanan') durationInMonths = 3;
    if (scheme.period === '6bulanan') durationInMonths = 6;
    if (scheme.period === 'tahunan') durationInMonths = 12;

    if (durationInMonths > 1) {
      const standardPrice = baseMonthlyPrice * durationInMonths;
      if (scheme.price < standardPrice) {
        const saving = standardPrice - scheme.price;
        const percent = Math.round((saving / standardPrice) * 100);
        return percent > 0 ? percent : 0;
      }
    }
    return 0;
  };

  if (bookingSuccess) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center space-y-8 animate-in fade-in zoom-in-95 duration-500">
          <div className="relative">
            <div className="w-24 h-24 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto shadow-xl shadow-green-50 relative z-10">
              <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
            </div>
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-green-50 rounded-full animate-ping opacity-20"></div>
          </div>
          <div>
            <h2 className="text-3xl font-black text-gray-900 uppercase tracking-tight mb-4 text-center">Pengajuan Terkirim!</h2>
            <p className="text-gray-500 font-medium text-center">
              {kost.isManaged
                ? 'Pengajuan sewa Anda telah terkirim ke Tim KostManager RuangSinggah. Mohon tunggu verifikasi ketersediaan unit kamar Anda.'
                : 'Pengajuan sewa Anda telah terkirim ke pemilik kost. Mohon tunggu konfirmasi ketersediaan kamar. Anda akan menerima notifikasi untuk langkah pembayaran selanjutnya.'}
            </p>
          </div>
          <div className="flex flex-col gap-4">
            <button
              onClick={() => navigate(`${Page.MY_BOOKINGS}/diajukan`)}
              className="bg-orange-500 hover:bg-orange-600 text-white py-5 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-orange-100 active:scale-95 transition-all cursor-pointer"
            >
              Lihat Status Pengajuan Sewa
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50/30 min-h-screen pb-24 lg:pb-20">
      {/* ===== SEO: Dynamic Meta Tags per Listing ===== */}
      <Helmet>
        <title>{seoTitle}</title>
        <meta name="description" content={seoDescription} />
        <link rel="canonical" href={canonicalUrl} />
        <meta name="robots" content="index, follow" />

        {/* Open Graph */}
        <meta property="og:title" content={seoTitle} />
        <meta property="og:description" content={seoDescription} />
        <meta property="og:image" content={firstImage} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="id_ID" />
        <meta property="og:site_name" content="RuangSinggah.id" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={seoTitle} />
        <meta name="twitter:description" content={seoDescription} />
        <meta name="twitter:image" content={firstImage} />

        {/* JSON-LD Accommodation Schema */}
        <script type="application/ld+json">
          {JSON.stringify(jsonLd)}
        </script>
      </Helmet>
      {/* ===== END SEO ===== */}

      {/* Banner Mode Pratinjau Pemilik / Admin jika belum published */}
      {kost.status !== 'published' && (
        <div className="sticky top-0 z-50 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white px-4 py-3 shadow-md border-b border-amber-600">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 font-bold">
              <Clock size={16} className="shrink-0 animate-pulse" />
              <span>
                <strong>MODE PRATINJAU:</strong> Listing ini saat ini <strong>{kost.status === 'suspended' ? 'DITANGGUHKAN' : 'DALAM TAHAP PENINJAUAN ADMIN'}</strong> dan belum dapat dilihat oleh publik.
              </span>
            </div>
            <button
              onClick={onBack}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg font-black uppercase text-[10px] tracking-wider shrink-0 transition-colors cursor-pointer"
            >
              Kembali
            </button>
          </div>
        </div>
      )}

      {/* Mobile Sticky Header */}
      <div className="lg:hidden sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-gray-100 px-4 py-4 flex items-center justify-between">
        <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span className="font-bold text-gray-900 truncate max-w-[200px] uppercase tracking-tight text-xs">{kost.title}</span>
        {hideBookingAndChat ? (
          <div className="w-8" />
        ) : (
          <button
            onClick={handleOpenChat}
            disabled={isSubmittingChat}
            className="text-orange-500 font-black text-sm uppercase tracking-widest disabled:opacity-50"
          >
            {isSubmittingChat ? '...' : 'Tanya'}
          </button>
        )}
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 lg:py-12">
        {/* Breadcrumb Desktop */}
        <div className="hidden lg:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-8">
          <button onClick={onBack} className="hover:text-orange-500 transition-colors">Semua Listing</button>
          <span>/</span>
          <span className="text-gray-900">{kost.title}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">
          <div className="lg:col-span-2 space-y-8 lg:space-y-12">
            {/* Gallery Section with Isolated Room Photos */}
            <div>
              <div
                ref={galleryViewportRef}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    startGalleryDrag(e.touches[0].clientX, e.touches[0].clientY, e.target);
                  }
                }}
                onTouchMove={(e) => {
                  if (e.touches.length === 1) {
                    moveGalleryDrag(e.touches[0].clientX, e.touches[0].clientY, true);
                  }
                }}
                onTouchEnd={endGalleryDrag}
                onTouchCancel={endGalleryDrag}
                onMouseDown={(e) => {
                  if (e.button === 0) {
                    startGalleryDrag(e.clientX, e.clientY, e.target);
                  }
                }}
                onMouseMove={(e) => moveGalleryDrag(e.clientX, e.clientY, false)}
                onMouseUp={endGalleryDrag}
                onMouseLeave={endGalleryDrag}
                className={`relative group aspect-square lg:aspect-video rounded-3xl lg:rounded-[3rem] overflow-hidden shadow-2xl bg-gray-900 border border-gray-100 mb-4 touch-pan-y select-none ${displayedImages.length > 1 ? (isDraggingSlide ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
              >
                <div
                  className={`absolute inset-0 flex ${isDraggingSlide ? 'transition-none' : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'}`}
                  style={{ transform: `translate3d(calc(-${currentPhoto * 100}% + ${dragOffsetPx}px), 0, 0)` }}
                >
                  {displayedImages.map((img, idx) => (
                    <img key={idx} src={img} draggable={false} className="w-full h-full object-cover shrink-0 select-none" alt={`Slide ${idx + 1}`} />
                  ))}
                </div>

                {/* Left/Right Navigation Controls */}
                {displayedImages.length > 1 && (
                  <div className="absolute inset-0 flex items-center justify-between p-4 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    <button onClick={prevPhoto} className="pointer-events-auto p-3 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-white hover:text-orange-500 transition-all border border-white/20 cursor-pointer">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" /></svg>
                    </button>
                    <button onClick={nextPhoto} className="pointer-events-auto p-3 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-white hover:text-orange-500 transition-all border border-white/20 cursor-pointer">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg>
                    </button>
                  </div>
                )}

                {/* Active Photo Info & Counter Badge */}
                <div className="pointer-events-none absolute bottom-6 right-6 max-w-[85%] bg-black/60 backdrop-blur-md text-white px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest border border-white/15 flex items-center gap-2">
                  <Camera size={12} className="text-orange-400 shrink-0" />
                  <span className="shrink-0">{currentPhoto + 1} / {displayedImages.length} FOTO</span>
                  {(currentPhotoItem?.label || currentPhotoItem?.category) ? (
                    <>
                      <span className="text-white/40 shrink-0">•</span>
                      <span className="truncate text-orange-400 font-bold">
                        {currentPhotoItem.isRoom
                          ? (currentPhotoItem.roomName ? `${currentPhotoItem.roomName} - ${currentPhotoItem.label || currentPhotoItem.category}` : (currentPhotoItem.label || currentPhotoItem.category))
                          : (currentPhotoItem.label || currentPhotoItem.category)}
                      </span>
                    </>
                  ) : null}
                </div>

                {/* Photo Caption Overlay (Bottom Left) - Tampil jika caption ada dan berbeda dari kategori */}
                {currentPhotoItem?.caption && (
                  currentPhotoItem.caption.trim().toLowerCase() !== (currentPhotoItem.label || currentPhotoItem.category || '').trim().toLowerCase()
                ) && (
                    <div className="absolute bottom-6 left-6 max-w-[55%] hidden sm:flex items-center gap-1.5 bg-black/60 backdrop-blur-md text-white/95 px-3.5 py-2 rounded-2xl text-[11px] font-medium border border-white/15 shadow-md">
                      <MessageSquare size={13} className="text-orange-400 shrink-0" />
                      <span className="truncate" title={currentPhotoItem.caption}>{currentPhotoItem.caption}</span>
                    </div>
                  )}
              </div>

              {/* Thumbnails Strip (Preview Foto Carousel - 1 Baris Horizontal Rapi) */}
              {displayedImages.length > 1 && (
                <div ref={thumbnailStripRef} className="flex gap-3 overflow-x-auto pb-2 px-1 scrollbar-hide mb-4">
                  {displayedImages.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCurrentPhoto(idx)}
                      className={`relative w-20 h-20 lg:w-24 lg:h-24 shrink-0 rounded-2xl overflow-hidden transition-all duration-300 cursor-pointer ${currentPhoto === idx
                        ? 'ring-2 ring-orange-500 ring-offset-2 opacity-100 scale-95'
                        : 'opacity-50 hover:opacity-100 hover:scale-105'
                        }`}
                    >
                      <img src={img} className="w-full h-full object-cover" alt={`Thumbnail ${idx + 1}`} />
                    </button>
                  ))}
                </div>
              )}

              {/* Bilah Tombol Navigasi Foto Kamar — tampil jika ada foto spesifik per tipe/unit kamar */}
              {showRoomPhotoNav && (
                <div className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-black text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                      <Camera size={14} className="text-orange-500" />
                      {kost.isManaged ? 'Pilih Foto Unit Kamar' : 'Pilih Foto Tipe Kamar'}
                    </span>
                    {activePhotoFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePhotoFilter('all');
                          setCurrentPhoto(0);
                        }}
                        className="text-[10px] font-black text-orange-600 hover:text-orange-700 uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1 bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-100"
                      >
                        Lihat Semua Foto ↺
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {/* Tombol 1: Semua Foto */}
                    <button
                      type="button"
                      onClick={() => {
                        setActivePhotoFilter('all');
                        setCurrentPhoto(0);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${activePhotoFilter === 'all'
                        ? 'bg-slate-900 text-white shadow-md ring-2 ring-slate-900 ring-offset-1'
                        : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                    >
                      <Home size={13} />
                      <span>Semua Foto</span>
                    </button>

                    {/* Tombol per tipe/unit kamar yang memiliki foto */}
                    {emptyRooms.map((room) => {
                      const isSelected = activePhotoFilter === room.id || activePhotoFilter === room.name || activePhotoFilter === room.rawName;

                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => {
                            setActivePhotoFilter(room.id);
                            setCurrentPhoto(0);
                            setSelectedVariantIdx(room.variantIdx);
                            if (kost.isManaged) {
                              setHasSelectedSpecificRoom(true);
                            }
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${isSelected
                            ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20 ring-2 ring-orange-500 ring-offset-1'
                            : 'bg-white text-slate-700 border border-slate-200 hover:border-orange-300 hover:bg-orange-50/30'
                            }`}
                        >
                          <Bed size={13} className={isSelected ? 'text-white' : 'text-orange-500'} />
                          <span>{room.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Social Media Review Section */}
            {(kost.instagramUrl || kost.tiktokUrl) && (
              <div className="flex flex-col sm:flex-row gap-4">
                {kost.instagramUrl && (
                  <a href={kost.instagramUrl} target="_blank" rel="noopener noreferrer" className="flex-1 bg-gradient-to-r from-pink-500 via-purple-500 to-orange-500 text-white p-4 rounded-2xl flex items-center justify-center gap-3 hover:opacity-90 transition-opacity shadow-lg shadow-pink-100">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M7.8 2H16.2C19.4 2 22 4.6 22 7.8V16.2C22 19.4 19.4 22 16.2 22H7.8C4.6 22 2 19.4 2 16.2V7.8C2 4.6 4.6 2 7.8 2M7.6 4C5.6 4 4 5.6 4 7.6V16.4C4 18.4 5.6 20 7.6 20H16.4C18.4 20 20 18.4 20 16.4V7.6C20 5.6 18.4 4 16.4 4H7.6M17.25 5.5C17.94 5.5 18.5 6.06 18.5 6.75C18.5 7.44 17.94 8 17.25 8C16.56 8 16 7.44 16 6.75C16 6.06 16.56 5.5 17.25 5.5M12 7C14.76 7 17 9.24 17 12C17 14.76 14.76 17 12 17C9.24 17 7 14.76 7 12C7 9.24 9.24 7 12 7M12 9C10.34 9 9 10.34 9 12C9 13.66 10.34 15 12 15C13.66 15 15 13.66 15 12C15 10.34 13.66 9 12 9Z" /></svg>
                    <span className="font-bold text-xs uppercase tracking-widest">Tonton Review di Instagram</span>
                  </a>
                )}
                {kost.tiktokUrl && (
                  <a href={kost.tiktokUrl} target="_blank" rel="noopener noreferrer" className="flex-1 bg-black text-white p-4 rounded-2xl flex items-center justify-center gap-3 hover:opacity-80 transition-opacity shadow-lg shadow-gray-200">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.17-2.89-.6-4.13-1.47-.12 3.35-.12 6.7 0 10.05-.1 1.63-.58 3.25-1.55 4.58-1.35 1.83-3.67 2.87-5.91 2.8-2.31-.01-4.6-.96-6.11-2.72-1.78-2.03-2.22-5.06-1.12-7.53.94-2.18 3.09-3.79 5.46-4.06.13 1.34.25 2.68.38 4.02-1.15.11-2.32.55-3.08 1.46-.73.91-.91 2.14-.52 3.24.4 1.15 1.43 2.03 2.62 2.23 1.28.2 2.64-.19 3.52-1.12.82-.9.99-2.19.98-3.37-.02-3.34-.02-6.67-.02-10.01V0c.01.01.01.01 0 .02z" /></svg>
                    <span className="font-bold text-xs uppercase tracking-widest">Tonton Review di TikTok</span>
                  </a>
                )}
              </div>
            )}

            {/* Video Tour Section */}
            {kost.videoUrls && kost.videoUrls.length > 0 && (
              <div className="bg-black rounded-[2rem] p-4 lg:p-6 border border-gray-900 shadow-sm overflow-hidden">
                <h3 className="text-white text-lg font-black uppercase tracking-tight mb-4 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span> Video Tour
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {kost.videoUrls.map((url, idx) => (
                    <video
                      key={idx}
                      src={url}
                      controls
                      className="w-full aspect-video rounded-xl object-cover bg-gray-800"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Main Header Information Card */}
            <div className="bg-white rounded-[2rem] p-6 sm:p-8 lg:p-10 border border-gray-100 shadow-sm space-y-4 sm:space-y-5">
              {/* Top Bar: Badges on Left, Action Buttons (Bagikan & Simpan) on Right */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Left Badges */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                  <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider ${kost.type?.toLowerCase() === 'putra' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                    kost.type?.toLowerCase() === 'putri' ? 'bg-pink-50 text-pink-700 border border-pink-200' :
                      'bg-purple-50 text-purple-700 border border-purple-200'
                    }`}>
                    <UserIcon size={12} className="shrink-0" />
                    <span>Kost {kost.type}</span>
                  </span>

                  {kost.isManaged && (
                    <span
                      title="Properti telah disurvei fisik langsung oleh tim agen KostManager RuangSinggah. Foto, ukuran kamar, dan fasilitas sesuai kondisi di lapangan."
                      className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-3.5 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider cursor-help"
                    >
                      <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                      <span>Terverifikasi Survei</span>
                    </span>
                  )}
                </div>

                {/* Right Action Buttons: Bagikan & Simpan */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-orange-50 border border-gray-200 hover:border-orange-300 text-gray-700 hover:text-orange-600 text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer"
                    title="Bagikan tautan kost ini"
                  >
                    <Share2 size={13} className="shrink-0 text-gray-500" />
                    <span>Bagikan</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleSave}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer border ${isSaved
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-white hover:bg-rose-50 border-gray-200 hover:border-rose-300 text-gray-700 hover:text-rose-600'
                      }`}
                    title={isSaved ? "Hapus dari simpanan" : "Simpan kost ke favorit"}
                  >
                    <Heart
                      size={13}
                      className={`shrink-0 transition-colors ${isSaved ? 'fill-rose-500 text-rose-500' : 'text-gray-500'
                        }`}
                    />
                    <span>{isSaved ? 'Tersimpan' : 'Simpan'}</span>
                  </button>
                </div>
              </div>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-gray-900 uppercase tracking-tight leading-tight">
                {kost.title}
              </h1>

              {/* Address / Location */}
              <div className="flex flex-wrap items-center text-gray-600 font-medium text-xs sm:text-sm lg:text-base gap-2">
                <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-orange-500 shrink-0" />
                <span className="leading-relaxed">
                  {canSeeExactLocation
                    ? `${displayAddress}${kost.city && !displayAddress.toLowerCase().includes(kost.city.toLowerCase()) ? `, ${kost.city}` : ''}`
                    : displayAddress}
                </span>
                {!canSeeExactLocation && (
                  <button
                    type="button"
                    onClick={triggerLocationLoginPrompt}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    <Lock size={11} />
                    <span>Login untuk alamat lengkap</span>
                  </button>
                )}
              </div>

              {/* Optional Highlights / Keunggulan Chips */}
              {((kost as any).features || (kost as any).highlights || []).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                  {((kost as any).features || (kost as any).highlights).map((feat: string, fIdx: number) => (
                    <span
                      key={fIdx}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gray-50 text-gray-700 text-[11px] font-bold border border-gray-200/80"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      <span>{feat}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {kost.description && (
              <InfoSection title="Deskripsi Lengkap">
                <p className="text-gray-600 leading-relaxed whitespace-pre-line text-sm lg:text-base">{kost.description}</p>
              </InfoSection>
            )}

            {(structuredPublicFacilities.groups.length > 0 || structuredPublicFacilities.standalones.length > 0) && (
              <InfoSection title="Fasilitas Umum">
                <div className="space-y-4">
                  {/* 1. Kartu Fasilitas Utama dengan Sub-Kelengkapan (Dapur Bersama, Area Parkir, WC Umum, Ruang Tamu) */}
                  {structuredPublicFacilities.groups.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {structuredPublicFacilities.groups.map(group => (
                        <div
                          key={group.id}
                          className="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-gray-100/90 shadow-2xs hover:border-orange-200 transition-all group flex flex-col justify-start gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-100 group-hover:scale-105 group-hover:bg-orange-500 group-hover:text-white transition-all duration-300">
                              {group.icon}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-black text-sm text-gray-900 tracking-tight">{group.title}</h4>
                              <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">
                                {group.subItems.length > 0 ? `${group.subItems.length} Kelengkapan Tersedia` : 'Fasilitas Bersama'}
                              </p>
                            </div>
                          </div>

                          {/* Chips Sub-Kelengkapan */}
                          {group.subItems.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-gray-100/80">
                              {group.subItems.map(sub => (
                                <span
                                  key={sub}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-orange-50/70 text-orange-950 text-xs font-bold border border-orange-100/80 hover:bg-orange-100 transition-colors shadow-2xs"
                                >
                                  {getFacilityItemIcon(sub, "w-3.5 h-3.5 text-orange-500 shrink-0")}
                                  <span>{sub}</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="pt-2 border-t border-gray-100/80">
                              <span className="text-[11px] font-medium text-gray-400 italic">
                                Tersedia untuk seluruh penghuni kost
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 2. Grid Fasilitas Mandiri & Spesifikasi Bangunan */}
                  {structuredPublicFacilities.standalones.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {structuredPublicFacilities.groups.length > 0 && (
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1">
                          Fasilitas Gedung & Keamanan
                        </p>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {structuredPublicFacilities.standalones.map(fac => (
                          <div
                            key={fac.name}
                            className="flex items-center gap-2.5 p-3 sm:p-3.5 rounded-2xl bg-white border border-gray-100 shadow-2xs hover:border-orange-200 transition-all group"
                          >
                            <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-100/60 group-hover:scale-105 group-hover:bg-orange-500 group-hover:text-white transition-all">
                              {fac.icon}
                            </div>
                            <span className="text-xs font-bold text-gray-800 truncate" title={fac.name}>
                              {fac.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </InfoSection>
            )}

            {/* Seksian Dinamis Fasilitas Kamar pada Badan Utama Listing */}
            {parentRoomGroups.length > 0 && (
              <InfoSection title="Fasilitas Kamar">
                <div className="space-y-4">
                  {/* Room Type Switcher Tabs (jika lebih dari 1 tipe kamar) */}
                  {parentRoomGroups.length > 1 && (
                    <div className="inline-flex flex-wrap p-1.5 bg-slate-100/90 rounded-2xl border border-slate-200/70 gap-1.5 shadow-2xs">
                      {parentRoomGroups.map((grp, gIdx) => {
                        const isSelected = selectedParentTypeIdx === gIdx;
                        return (
                          <button
                            key={gIdx}
                            type="button"
                            onClick={() => {
                              setSelectedParentTypeIdx(gIdx);
                              setHasSelectedSpecificRoom(false);
                              const firstChild = grp.rooms.find(r => r.isAvailable) || grp.rooms[0];
                              if (firstChild) {
                                setSelectedVariantIdx(firstChild.variantIdx);
                              }
                            }}
                            className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-colors duration-150 ease-out active:scale-[0.98] select-none border ${isSelected
                              ? 'bg-orange-500 text-white border-orange-600 shadow-sm shadow-orange-500/25'
                              : 'bg-white/80 hover:bg-white text-slate-700 border-slate-200/60 hover:border-slate-300'
                              }`}
                          >
                            <Layers size={14} className={`shrink-0 transition-colors ${isSelected ? "text-white" : "text-orange-500"}`} />
                            <span className="tracking-tight">{grp.typeName}</span>
                            {grp.size && (
                              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md transition-colors ${isSelected ? 'bg-orange-600/90 text-orange-50' : 'bg-slate-100 text-slate-600'
                                }`}>
                                {grp.size}
                              </span>
                            )}
                            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1.5 transition-colors border ${isSelected
                              ? 'bg-orange-600/90 text-white border-transparent'
                              : grp.isAvailable
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}>
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${isSelected
                                ? 'bg-white'
                                : (grp.isAvailable ? 'bg-emerald-500' : 'bg-rose-500')
                                }`}></span>
                              <span>{grp.isAvailable ? `${grp.availableCount} Tersedia` : 'Penuh'}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Rincian Lengkap Fasilitas Tipe Kamar Aktif */}
                  {(() => {
                    const activeGroup = parentRoomGroups[selectedParentTypeIdx] || parentRoomGroups[0];
                    if (!activeGroup) return null;
                    const facData = getGroupStructuredFacilities(activeGroup);

                    return (
                      <div
                        key={selectedParentTypeIdx}
                        className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-100 shadow-sm shadow-gray-100/50 space-y-6 animate-in fade-in duration-200"
                      >
                        {/* Header Info Tipe Kamar */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-100">
                              <Bed className="w-6 h-6 text-orange-500" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="font-black text-base text-gray-900 tracking-tight">{activeGroup.typeName}</h4>
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${activeGroup.isAvailable ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                  }`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${activeGroup.isAvailable ? 'bg-green-600' : 'bg-red-600'}`}></span>
                                  {activeGroup.isAvailable ? `${activeGroup.availableCount} Kamar Tersedia` : 'Penuh'}
                                </span>
                              </div>
                              <p className="text-xs font-bold text-orange-600 mt-0.5">
                                Mulai {FORMAT_CURRENCY(activeGroup.minPrice)} /bulan
                              </p>
                            </div>
                          </div>

                          {facData.size && (
                            <div className="flex items-center gap-1.5 self-start sm:self-auto bg-gray-50 border border-gray-200/80 px-3 py-1.5 rounded-xl">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Ukuran Kamar:</span>
                              <span className="text-xs font-extrabold text-gray-800">{facData.size}</span>
                            </div>
                          )}
                        </div>

                        {facData.isKosongan ? (
                          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-1">
                            <p className="text-sm font-black text-amber-900 flex items-center justify-center gap-2">
                              <AlertCircle size={16} className="text-amber-600 shrink-0" />
                              Kamar Kosongan (Tanpa Perabot)
                            </p>
                            <p className="text-xs text-amber-700 leading-relaxed">
                              Tipe kamar ini disewakan dalam kondisi kosongan tanpa kasur dan perabot kamar tidur.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-5">
                            {/* 1. Perabot & Ruangan */}
                            {facData.bedroomItems.length > 0 && (
                              <div className="space-y-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-black text-gray-900 uppercase tracking-wider">
                                    Perabot & Ruangan Kamar
                                  </span>
                                  <span className="text-[10px] font-bold text-gray-400">
                                    ({facData.bedroomItems.length} Fasilitas)
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                  {facData.bedroomItems.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gray-50/70 border border-gray-100 hover:border-orange-200 hover:bg-orange-50/30 transition-all group"
                                    >
                                      <div className="w-8 h-8 rounded-xl bg-white text-orange-600 flex items-center justify-center shrink-0 border border-gray-100 shadow-2xs group-hover:scale-105 group-hover:bg-orange-500 group-hover:text-white transition-all">
                                        {getRoomItemIcon(item)}
                                      </div>
                                      <span className="text-xs font-bold text-gray-800 truncate" title={item}>
                                        {item}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* 2. Kamar Mandi */}
                            {facData.bathroomItems.length > 0 && (
                              <div className="space-y-2.5 pt-3 border-t border-gray-100">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-black text-gray-900 uppercase tracking-wider">
                                    Kamar Mandi
                                  </span>
                                  <span className="text-[10px] font-bold text-gray-400">
                                    ({facData.bathroomItems.length} Fasilitas)
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                  {facData.bathroomItems.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gray-50/70 border border-gray-100 hover:border-blue-200 hover:bg-blue-50/30 transition-all group"
                                    >
                                      <div className="w-8 h-8 rounded-xl bg-white text-blue-600 flex items-center justify-center shrink-0 border border-gray-100 shadow-2xs group-hover:scale-105 group-hover:bg-blue-500 group-hover:text-white transition-all">
                                        {getFacilityItemIcon(item, "w-4 h-4 text-blue-500 group-hover:text-white transition-colors shrink-0")}
                                      </div>
                                      <span className="text-xs font-bold text-gray-800 truncate" title={item}>
                                        {item}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* 3. Dapur Pribadi */}
                            {facData.kitchenItems.length > 0 && (
                              <div className="space-y-2.5 pt-3 border-t border-gray-100">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-black text-gray-900 uppercase tracking-wider">
                                    Dapur Pribadi
                                  </span>
                                  <span className="text-[10px] font-bold text-gray-400">
                                    ({facData.kitchenItems.length} Fasilitas)
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                  {facData.kitchenItems.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-center gap-2.5 p-3 rounded-2xl bg-gray-50/70 border border-gray-100 hover:border-amber-200 hover:bg-amber-50/30 transition-all group"
                                    >
                                      <div className="w-8 h-8 rounded-xl bg-white text-amber-600 flex items-center justify-center shrink-0 border border-gray-100 shadow-2xs group-hover:scale-105 group-hover:bg-amber-500 group-hover:text-white transition-all">
                                        {getFacilityItemIcon(item, "w-4 h-4 text-amber-500 group-hover:text-white transition-colors shrink-0")}
                                      </div>
                                      <span className="text-xs font-bold text-gray-800 truncate" title={item}>
                                        {item}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </InfoSection>
            )}

            {kost.rules && kost.rules.length > 0 && (
              <InfoSection title="Peraturan Kost">
                <ul className="space-y-4">
                  {kost.rules.map((rule, index) => (
                    <li key={index} className="flex items-start text-gray-600 text-sm">
                      <svg className="w-5 h-5 text-red-500 mr-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                      {rule}
                    </li>
                  ))}
                </ul>
              </InfoSection>
            )}

            {hasLocationSection && (
              <InfoSection title="Lokasi & Lingkungan">
                <div className="space-y-6">
                  {hasValidLocation && (
                    <div ref={mapPreviewRef} className="scroll-mt-24">
                      <div className={`relative bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-100 group transition-all duration-500 ease-in-out ${activeRoute ? 'h-96 sm:h-[420px] md:h-[460px]' : 'h-60 sm:h-72'
                        }`}>
                        {/* Floating Pill: Reset ke Titik Kost (Hanya saat rute aktif) */}
                        {canSeeExactLocation && activeRoute && (
                          <button
                            type="button"
                            onClick={handleResetRoute}
                            className="absolute top-3 right-3 z-10 px-3 py-1.5 rounded-full bg-gray-900/80 hover:bg-gray-900 text-white backdrop-blur-md text-[11px] font-bold shadow-md transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer border border-white/20 animate-in fade-in zoom-in-95 duration-200"
                            title="Kembalikan Peta ke Titik Kost"
                          >
                            <RotateCcw size={12} className="text-orange-400" />
                            <span>Titik Kost</span>
                          </button>
                        )}

                        <iframe
                          key={currentEmbedUrl}
                          title={!canSeeExactLocation ? "Perkiraan Area Kost" : (activeRoute ? `Rute ke ${activeRoute.name}` : "Kost Location")}
                          width="100%"
                          height="100%"
                          style={{ border: 0 }}
                          loading="lazy"
                          allowFullScreen
                          src={currentEmbedUrl}
                          className={`w-full h-full object-cover ${!canSeeExactLocation ? 'pointer-events-none select-none' : ''}`}
                        ></iframe>

                        {!canSeeExactLocation && (
                          <>
                            {/* Airbnb-style approximate area ring */}
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/5">
                              <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-orange-500/18 border-2 border-dashed border-orange-500/70 shadow-inner flex items-center justify-center">
                                <div className="w-9 h-9 rounded-full bg-orange-600/90 text-white shadow-lg flex items-center justify-center">
                                  <MapPin size={18} />
                                </div>
                              </div>
                            </div>

                            {/* Floating Unlock Location Banner */}
                            <div className="absolute inset-x-3 bottom-3 z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white/95 backdrop-blur-md border border-orange-200/80 rounded-2xl px-4 py-3 shadow-lg">
                              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                                  <Lock size={15} />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-black text-gray-900 leading-tight">
                                    Pratinjau Terkunci!
                                  </p>
                                  <p className="text-[11px] font-medium text-gray-500 leading-snug mt-0.5">
                                    Login untuk melihat titik alamat &amp; rute menuju lokasi dibawah.
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={triggerLocationLoginPrompt}
                                className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-[11px] font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 shrink-0 cursor-pointer"
                              >
                                Masuk untuk Lihat Lokasi
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {(() => {
                    const formatTravelDuration = (raw: string): string => {
                      if (!raw) return '';
                      return raw
                        .replace(/hours?/gi, 'j')
                        .replace(/mins?/gi, 'm')
                        .replace(/sec(onds?)?/gi, 'dtk')
                        .replace(/(\d+)\s*j\s*(\d+)\s*m/gi, '$1j $2m')
                        .replace(/(\d+)\s*m\b/gi, '$1 mnt')
                        .trim();
                    };

                    return (
                      <>
                        {hasCampuses && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between pl-1">
                              <div className="flex items-center gap-1.5">
                                <GraduationCap size={15} className="text-orange-600" />
                                <h4 className="font-bold text-gray-900 text-xs uppercase tracking-wider">Kampus Terdekat</h4>
                              </div>
                              <span className="text-[10px] font-bold text-gray-400">
                                {campusList.length} Lokasi
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {campusList.map((campus, idx) => {
                                const kmMatch = campus.distance?.match(/[\d.]+/);
                                const km = kmMatch ? parseFloat(kmMatch[0]) : 1;
                                const walkText = campus.walkDuration || `${Math.ceil((km / 4.2) * 60)}m`;
                                const motoText = campus.motoDuration || `${Math.ceil((km / 28) * 60) + 1}m`;
                                const carText = campus.carDuration || `${Math.ceil((km / 18) * 60) + 2}m`;

                                const isRouteActive = activeRoute?.name === campus.name && activeRoute?.lat === campus.lat && activeRoute?.lng === campus.lng;

                                return (
                                  <div
                                    key={idx}
                                    className={`bg-white border rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition-all group shadow-2xs ${isRouteActive
                                      ? 'border-orange-500 bg-orange-50/40 ring-1 ring-orange-400'
                                      : 'border-gray-150 hover:border-orange-200 hover:bg-orange-50/20'
                                      }`}
                                  >
                                    {/* Baris 1: Icon + Nama Lengkap Kampus + Tombol Rute */}
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex items-start gap-2 flex-1 min-w-0">
                                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform ${isRouteActive ? 'bg-orange-500 text-white' : 'bg-orange-50 text-orange-600'
                                          }`}>
                                          <GraduationCap size={13} />
                                        </div>
                                        <h5 className="font-bold text-gray-900 text-xs leading-snug break-words">
                                          {campus.name}
                                        </h5>
                                      </div>

                                      {campus.lat && campus.lng ? (
                                        <button
                                          type="button"
                                          onClick={() => handleSelectRoute({
                                            name: campus.name,
                                            lat: campus.lat,
                                            lng: campus.lng,
                                            type: 'campus',
                                            distance: campus.distance,
                                            walkDuration: walkText,
                                            motoDuration: motoText,
                                            carDuration: carText
                                          })}
                                          className={`flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all active:scale-95 shrink-0 cursor-pointer shadow-2xs ${isRouteActive
                                            ? 'bg-orange-500 text-white border border-orange-500 shadow-xs'
                                            : 'text-orange-600 hover:text-white bg-orange-50 hover:bg-orange-500 border border-orange-100/80 hover:border-orange-500'
                                            }`}
                                          title={isRouteActive ? 'Klik untuk sembunyikan rute' : 'Tampilkan rute pada peta mini di atas'}
                                        >
                                          <Navigation size={10} className={`shrink-0 ${isRouteActive ? 'rotate-45' : ''}`} />
                                          <span>{isRouteActive ? 'Aktif ✓' : 'Rute'}</span>
                                        </button>
                                      ) : null}
                                    </div>

                                    {/* Baris 2: Badge Jarak km + Estimasi Durasi Tempuh */}
                                    <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[10px] font-medium text-gray-500 pt-1.5 border-t border-gray-100">
                                      <span className="font-bold text-orange-600 bg-orange-50 border border-orange-200/70 px-1.5 py-0.5 rounded-md text-[10px] shrink-0">
                                        {campus.distance}
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span title="Jalan Kaki" className="flex items-center gap-0.5">🚶 {formatTravelDuration(walkText)}</span>
                                        <span className="text-gray-300">•</span>
                                        <span title="Sepeda Motor" className="flex items-center gap-0.5">🏍️ {formatTravelDuration(motoText)}</span>
                                        <span className="text-gray-300">•</span>
                                        <span title="Mobil" className="flex items-center gap-0.5">🚗 {formatTravelDuration(carText)}</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {hasPublicFacilities && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between pl-1">
                              <div className="flex items-center gap-1.5">
                                <Building2 size={15} className="text-blue-600" />
                                <h4 className="font-bold text-gray-900 text-xs uppercase tracking-wider">Fasilitas Publik</h4>
                              </div>
                              <span className="text-[10px] font-bold text-gray-400">
                                {publicFacilitiesList.length} Lokasi
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {publicFacilitiesList.map((fac, idx) => {
                                const kmMatch = fac.distance?.match(/[\d.]+/);
                                const km = kmMatch ? parseFloat(kmMatch[0]) : 1;
                                const walkText = fac.walkDuration || `${Math.ceil((km / 4.2) * 60)}m`;
                                const motoText = fac.motoDuration || `${Math.ceil((km / 28) * 60) + 1}m`;
                                const carText = fac.carDuration || `${Math.ceil((km / 18) * 60) + 2}m`;

                                const isRouteActive = activeRoute?.name === fac.name && activeRoute?.lat === fac.lat && activeRoute?.lng === fac.lng;

                                return (
                                  <div
                                    key={idx}
                                    className={`bg-white border rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition-all group shadow-2xs ${isRouteActive
                                      ? 'border-blue-500 bg-blue-50/40 ring-1 ring-blue-400'
                                      : 'border-gray-150 hover:border-blue-200 hover:bg-blue-50/20'
                                      }`}
                                  >
                                    {/* Baris 1: Icon + Nama Lengkap Fasilitas + Tombol Rute */}
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex items-start gap-2 flex-1 min-w-0">
                                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform ${isRouteActive ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600'
                                          }`}>
                                          <Building2 size={13} />
                                        </div>
                                        <h5 className="font-bold text-gray-900 text-xs leading-snug break-words">
                                          {fac.name}
                                        </h5>
                                      </div>

                                      {fac.lat && fac.lng ? (
                                        <button
                                          type="button"
                                          onClick={() => handleSelectRoute({
                                            name: fac.name,
                                            lat: fac.lat,
                                            lng: fac.lng,
                                            type: 'facility',
                                            distance: fac.distance,
                                            walkDuration: walkText,
                                            motoDuration: motoText,
                                            carDuration: carText
                                          })}
                                          className={`flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all active:scale-95 shrink-0 cursor-pointer shadow-2xs ${isRouteActive
                                            ? 'bg-blue-600 text-white border border-blue-600 shadow-sm'
                                            : 'text-blue-600 hover:text-white bg-blue-50 hover:bg-blue-600 border border-blue-100/80 hover:border-blue-600'
                                            }`}
                                          title={isRouteActive ? 'Klik untuk sembunyikan rute' : 'Tampilkan rute pada peta mini di atas'}
                                        >
                                          <Navigation size={10} className={`shrink-0 ${isRouteActive ? 'rotate-45' : ''}`} />
                                          <span>{isRouteActive ? 'Aktif ✓' : 'Rute'}</span>
                                        </button>
                                      ) : null}
                                    </div>

                                    {/* Baris 2: Badge Jarak km + Estimasi Durasi Tempuh */}
                                    <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[10px] font-medium text-gray-500 pt-1.5 border-t border-gray-100">
                                      <span className="font-bold text-blue-600 bg-blue-50 border border-blue-200/70 px-1.5 py-0.5 rounded-md text-[10px] shrink-0">
                                        {fac.distance}
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span title="Jalan Kaki" className="flex items-center gap-0.5">🚶 {formatTravelDuration(walkText)}</span>
                                        <span className="text-gray-300">•</span>
                                        <span title="Sepeda Motor" className="flex items-center gap-0.5">🏍️ {formatTravelDuration(motoText)}</span>
                                        <span className="text-gray-300">•</span>
                                        <span title="Mobil" className="flex items-center gap-0.5">🚗 {formatTravelDuration(carText)}</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </InfoSection>
            )}

            {/* Seksian Ulasan Riil Penghuni Kost */}
            <InfoSection title="Ulasan Penghuni Kost" defaultOpen={true}>
              {(() => {
                const reviews = Array.isArray(kost.reviews) ? kost.reviews : [];
                const totalRev = reviews.length;
                const avg = totalRev > 0
                  ? (reviews.reduce((s: number, r: any) => s + (Number(r.rating) || 0), 0) / totalRev).toFixed(1)
                  : null;

                const starCounts = [5, 4, 3, 2, 1].map(stars => ({
                  stars,
                  count: reviews.filter((r: any) => Math.round(Number(r.rating) || 0) === stars).length,
                  pct: totalRev > 0 ? (reviews.filter((r: any) => Math.round(Number(r.rating) || 0) === stars).length / totalRev) * 100 : 0
                }));

                if (totalRev === 0) {
                  return (
                    <div className="p-8 text-center bg-gray-50/60 rounded-3xl border border-gray-100 space-y-2">
                      <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto text-amber-400 shadow-xs border border-gray-100">
                        <Star size={24} className="fill-amber-400 text-amber-400" />
                      </div>
                      <h4 className="font-black text-gray-900 text-sm uppercase tracking-tight">Belum Ada Ulasan</h4>
                      <p className="text-xs text-gray-500 max-w-md mx-auto">
                        Kost ini belum memiliki ulasan dari penghuni. Ulasan akan tampil secara otomatis setelah penghuni memberikan penilaian pengalaman tinggal mereka.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-6">
                    {/* Rating Overview Summary */}
                    <div className="bg-gray-50/70 p-6 rounded-3xl border border-gray-100 flex flex-col sm:flex-row gap-6 items-center sm:items-stretch">
                      {/* Left: Score Box */}
                      <div className="flex flex-col items-center justify-center sm:pr-8 sm:border-r border-gray-200/80 shrink-0">
                        <span className="text-5xl font-black text-gray-900 tracking-tight">{avg}</span>
                        <div className="flex gap-1 text-orange-500 my-1.5">
                          {[1, 2, 3, 4, 5].map(i => (
                            <Star key={i} size={16} className={`fill-orange-500 ${Number(avg) >= i ? 'text-orange-500' : 'text-gray-200'}`} />
                          ))}
                        </div>
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">{totalRev} Ulasan Terverifikasi</span>
                      </div>

                      {/* Right: Distribution Bars */}
                      <div className="flex-1 w-full space-y-2 justify-center flex flex-col">
                        {starCounts.map(item => (
                          <div key={item.stars} className="flex items-center gap-3 text-xs font-bold text-gray-600">
                            <span className="w-6 text-right shrink-0">{item.stars} ⭐</span>
                            <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-orange-500 rounded-full transition-all duration-500"
                                style={{ width: `${item.pct}%` }}
                              />
                            </div>
                            <span className="w-8 text-left text-[10px] text-gray-400 shrink-0 font-semibold">{item.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Review List */}
                    <div className="space-y-4">
                      {reviews.map((rev: any, idx: number) => {
                        const revDate = rev.date ? new Date(rev.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Baru saja';
                        return (
                          <div key={idx} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-2xs space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-orange-100 text-[#ff7a00] font-black text-xs flex items-center justify-center uppercase">
                                  {(rev.userName || 'P')[0]}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <h5 className="text-xs font-black text-gray-900">{rev.userName || 'Penghuni Kost'}</h5>
                                    <span className="bg-emerald-50 text-emerald-700 text-[9px] font-extrabold px-1.5 py-0.5 rounded border border-emerald-200">
                                      Penghuni Terverifikasi ✓
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-gray-400 font-medium">{revDate}</span>
                                </div>
                              </div>
                              <div className="flex gap-0.5 text-amber-400">
                                {[1, 2, 3, 4, 5].map(s => (
                                  <Star key={s} size={13} className={s <= Number(rev.rating) ? 'fill-amber-400 text-amber-400' : 'text-gray-200'} />
                                ))}
                              </div>
                            </div>
                            {rev.comment && (
                              <p className="text-xs text-gray-700 leading-relaxed pl-12">
                                "{rev.comment}"
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </InfoSection>

            {/* Lapor Listing Banner Card */}
            <div className="bg-gray-50/80 rounded-3xl p-6 border border-gray-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <ShieldAlert size={20} />
                </div>
                <div className="space-y-0.5">
                  <h4 className="font-black text-gray-900 text-sm">Menemukan Masalah pada Properti Ini?</h4>
                  <p className="text-xs text-gray-500">Laporkan jika ada indikasi penipuan, ketidaksesuaian harga, atau fasilitas palsu.</p>
                </div>
              </div>
              <button
                onClick={handleOpenReportModal}
                className="px-5 py-2.5 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-200 text-gray-700 hover:text-rose-600 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap active:scale-95 flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Flag size={13} /> Laporkan Properti
              </button>
            </div>

          </div>

          {/* Right Sidebar - Booking Card */}
          <div className="relative">
            <div className="lg:sticky lg:top-20">
              <div className="bg-white rounded-[2rem] lg:rounded-[2.5rem] p-5 sm:p-6 lg:p-7 border border-gray-100 shadow-xl shadow-gray-100/50">
                <div className="mb-6">
                  <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-2">Harga Sewa</p>
                  <div className="flex flex-col">
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-black text-gray-900 tracking-tighter">{FORMAT_CURRENCY(activePrice)}</span>
                      <span className="text-xs font-bold text-gray-400">/{selectedPeriod.replace('bulanan', 'bulan').replace('harian', 'hari').replace('mingguan', 'minggu').replace('tahunan', 'tahun')}</span>
                    </div>
                    {/* Dynamic Discount Badge in Header if current period is selected */}
                    {selectedRoom.pricing?.map(p => {
                      if (p.period === selectedPeriod) {
                        const discount = calculateDiscount(p);
                        if (discount > 0) {
                          return (
                            <div key={p.period} className="mt-2">
                              <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                                Hemat {discount}%
                              </span>
                            </div>
                          )
                        }
                      }
                      return null;
                    })}
                  </div>

                  {/* Additional Fee Display */}
                  {kost.additionalFeePrice && kost.additionalFeePrice > 0 ? (
                    <div className="mt-4 pt-4 border-t border-gray-100">
                      <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">Biaya Tambahan</p>
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-gray-900">+{FORMAT_CURRENCY(kost.additionalFeePrice)} <span className="text-xs font-medium text-gray-500">/bulan</span></span>
                        {kost.additionalFeeName && (
                          <p className="text-xs text-gray-500 mt-1 leading-relaxed">{kost.additionalFeeName}</p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Parent-Child Room Type & Room Number Selection */}
                {parentRoomGroups.length > 0 && (
                  <div className="mb-6">
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">
                      PILIH TIPE KAMAR
                    </label>
                    <div className="space-y-3">
                      {parentRoomGroups.map((group, pIdx) => {
                        const isSelectedParent = selectedParentTypeIdx === pIdx;
                        const isExpanded = expandedFacilityTypeIdxs.includes(pIdx);
                        const facData = getGroupStructuredFacilities(group);

                        return (
                          <div
                            key={pIdx}
                            onClick={() => {
                              setSelectedParentTypeIdx(pIdx);
                              setHasSelectedSpecificRoom(false);
                              const firstChild = group.rooms.find(r => r.isAvailable) || group.rooms[0];
                              if (firstChild) {
                                setSelectedVariantIdx(firstChild.variantIdx);
                                if (firstChild.isAvailable) {
                                  setActivePhotoFilter(firstChild.id);
                                  setCurrentPhoto(0);
                                }
                              }
                            }}
                            className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${isSelectedParent
                              ? 'border-orange-500 bg-orange-50/30 shadow-sm ring-1 ring-orange-500/30'
                              : 'border-gray-150 hover:border-orange-200 bg-white'
                              }`}
                          >
                            <div className="flex justify-between items-start mb-1">
                              <span className="text-xs font-black uppercase tracking-tight text-gray-900 flex items-center gap-1.5">
                                <Layers size={14} className={isSelectedParent ? "text-orange-500" : "text-gray-400"} />
                                {group.typeName}
                              </span>
                              {/* Availability Badge */}
                              <div className={`text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${group.isAvailable ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                }`}>
                                <div className={`w-1.5 h-1.5 rounded-full ${group.isAvailable ? 'bg-green-600' : 'bg-red-600'}`}></div>
                                <span>{group.isAvailable ? `${group.availableCount} Kamar Tersedia` : 'Penuh'}</span>
                              </div>
                            </div>

                            {/* Price */}
                            <p className="text-xs font-medium text-gray-500 mb-2">
                              Mulai {FORMAT_CURRENCY(group.minPrice)} /bln
                            </p>

                            {/* Specs/Features Compact Tags */}
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              <span className="text-[9px] font-bold bg-gray-100 text-gray-700 px-2 py-0.5 rounded-md border border-gray-200">
                                {group.size}
                              </span>
                              {group.roomFacilities.slice(0, 2).map((fac, fIdx) => (
                                <span key={fIdx} className="text-[9px] font-bold bg-gray-100 text-gray-600 px-2 py-0.5 rounded-md border border-gray-200 truncate max-w-[130px]">
                                  {fac}
                                </span>
                              ))}
                            </div>

                            {/* DROPDOWN TRIGGER BUTTON (Maximize / Minimize) */}
                            <div
                              onClick={(e) => toggleFacilityDropdown(pIdx, e)}
                              className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs font-black transition-colors group/btn cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 text-orange-600 group-hover/btn:text-orange-700 text-[11px]">
                                <Sparkles size={12} className="text-orange-500 shrink-0" />
                                {isExpanded ? 'Tutup Rincian Fasilitas' : 'Lihat Rincian Fasilitas'}
                              </span>
                              <div className="flex items-center gap-1 text-[10px] font-bold text-gray-400 group-hover/btn:text-orange-500">
                                <span>{isExpanded ? 'Minimize' : 'Maximize'}</span>
                                <ChevronDown size={14} className={`transform transition-transform duration-200 ${isExpanded ? 'rotate-180 text-orange-600' : 'text-gray-400'}`} />
                              </div>
                            </div>

                            {/* EXPANDED DROPDOWN CONTENT (Full Facility Breakdown) */}
                            {isExpanded && (
                              <div
                                className="mt-3 p-3.5 bg-gray-50/90 rounded-xl border border-gray-200/80 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200 cursor-default"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-between border-b border-gray-200/60 pb-2">
                                  <span className="text-[10px] font-black text-gray-700 uppercase tracking-widest flex items-center gap-1.5">
                                    <Bed size={13} className="text-orange-500" />
                                    Fasilitas {group.typeName}
                                  </span>
                                  {facData.size && (
                                    <span className="text-[9px] font-extrabold bg-white px-2 py-0.5 rounded-md border border-gray-200 text-gray-700 shadow-2xs">
                                      {facData.size}
                                    </span>
                                  )}
                                </div>

                                {facData.isKosongan ? (
                                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-center">
                                    <p className="text-[11px] font-black text-amber-900 flex items-center justify-center gap-1.5">
                                      <AlertCircle size={13} className="text-amber-600 shrink-0" />
                                      Kosongan (Tanpa Perabot)
                                    </p>
                                    <p className="text-[10px] text-amber-700 mt-0.5 leading-relaxed">
                                      Kamar disewakan tanpa kasur & perabot kamar.
                                    </p>
                                  </div>
                                ) : (
                                  <div className="space-y-2.5">
                                    {/* 1. Perabot & Ruangan */}
                                    {facData.bedroomItems.length > 0 && (
                                      <div>
                                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                                          Perabot & Ruangan
                                        </span>
                                        <div className="grid grid-cols-2 gap-1.5">
                                          {facData.bedroomItems.map((item, idx) => (
                                            <div key={idx} className="flex items-center gap-1.5 text-[11px] font-bold text-gray-700 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200/80 shadow-2xs">
                                              {getRoomItemIcon(item)}
                                              <span className="truncate" title={item}>{item}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* 2. Kamar Mandi */}
                                    {facData.bathroomItems.length > 0 && (
                                      <div className="pt-1.5 border-t border-gray-200/50">
                                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                                          Kamar Mandi
                                        </span>
                                        <div className="grid grid-cols-2 gap-1.5">
                                          {facData.bathroomItems.map((item, idx) => (
                                            <div key={idx} className="flex items-center gap-1.5 text-[11px] font-bold text-gray-700 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200/80 shadow-2xs">
                                              {getFacilityItemIcon(item, "w-3.5 h-3.5 text-blue-500 shrink-0")}
                                              <span className="truncate" title={item}>{item}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* 3. Dapur Pribadi */}
                                    {facData.kitchenItems.length > 0 && (
                                      <div className="pt-1.5 border-t border-gray-200/50">
                                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                                          Dapur Pribadi
                                        </span>
                                        <div className="grid grid-cols-2 gap-1.5">
                                          {facData.kitchenItems.map((item, idx) => (
                                            <div key={idx} className="flex items-center gap-1.5 text-[11px] font-bold text-gray-700 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200/80 shadow-2xs">
                                              {getFacilityItemIcon(item, "w-3.5 h-3.5 text-amber-500 shrink-0")}
                                              <span className="truncate" title={item}>{item}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* INTERACTIVE CHIP / PILL GRID: Nomor Kamar Tersedia */}
                            {kost.isManaged && isSelectedParent && (
                              <div
                                id="pilih-nomor-kamar-section"
                                className="mt-3 pt-3 border-t border-orange-200/70 flex flex-col gap-2 animate-in fade-in duration-200 rounded-xl transition-all"
                                onClick={e => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                                  <span className="flex items-center gap-1.5 text-orange-950 font-extrabold">
                                    <Bed size={13} className="text-orange-500" />
                                    PILIH NOMOR KAMAR:
                                  </span>
                                  <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                                    {group.availableCount} Unit Tersedia
                                  </span>
                                </div>

                                {(() => {
                                  const availableRooms = group.rooms.filter(r => r.isAvailable);
                                  if (availableRooms.length === 0) {
                                    return (
                                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-center">
                                        <p className="text-xs font-bold text-rose-600">Semua kamar pada tipe ini sedang penuh</p>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                      {availableRooms.map((room) => {
                                        const isSelected = selectedChildRoom?.id === room.id;
                                        return (
                                          <button
                                            key={room.id}
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSelectedVariantIdx(room.variantIdx);
                                              setActivePhotoFilter(room.id);
                                              setCurrentPhoto(0);
                                              setHasSelectedSpecificRoom(true);
                                            }}
                                            className={`p-2.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer group/chip ${isSelected
                                              ? 'bg-orange-500 border-orange-600 text-white shadow-sm ring-2 ring-orange-500/20'
                                              : 'bg-white hover:bg-orange-50/60 border-slate-200 hover:border-orange-300 text-slate-800'
                                              }`}
                                          >
                                            <div className="flex items-center justify-between gap-1 mb-1">
                                              <span className={`text-xs font-black tracking-tight ${isSelected ? 'text-white' : 'text-slate-900 group-hover/chip:text-orange-600'}`}>
                                                {room.displayName}
                                              </span>
                                              {isSelected ? (
                                                <CheckCircle2 size={13} className="text-white shrink-0" />
                                              ) : (
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                                              )}
                                            </div>

                                            <span className={`text-[10px] font-semibold block ${isSelected ? 'text-orange-100' : 'text-slate-500'}`}>
                                              {room.floor || 'Lantai 1'}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pricing Period Selector (Only if room has multiple pricing options) */}
                {selectedRoom.pricing && selectedRoom.pricing.length > 0 && (
                  <div className="mb-6">
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Pilih Durasi Sewa</label>
                    <div className="flex flex-wrap gap-2">
                      {[...selectedRoom.pricing]
                        .sort((a, b) => (periodWeights[a.period] || 999) - (periodWeights[b.period] || 999))
                        .map((scheme) => {
                          const discount = calculateDiscount(scheme);
                          return (
                            <button
                              key={scheme.period}
                              onClick={() => setSelectedPeriod(scheme.period)}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all relative ${selectedPeriod === scheme.period
                                ? 'bg-gray-900 text-white border-gray-900'
                                : 'bg-white text-gray-500 border-gray-200 hover:border-orange-500'
                                }`}
                            >
                              {periodLabels[scheme.period] || scheme.period}
                              {discount > 0 && (
                                <span className="absolute -top-2 -right-2 bg-green-500 text-white text-[8px] px-1.5 rounded-full z-10">
                                  -{discount}%
                                </span>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}


                {hideBookingAndChat ? (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-1.5">
                    <div className="text-xs font-black text-amber-900 flex items-center justify-center gap-1.5">
                      <Clock size={14} className="text-amber-600" /> Mode Pratinjau Mitra
                    </div>
                    <p className="text-[11px] text-amber-700 font-medium leading-relaxed">
                      Tombol transaksi sewa dan chat calon penyewa dinonaktifkan dalam mode pratinjau mitra.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(() => {
                      const isUnpublished = kost.status !== 'published';
                      const isManaged = Boolean(kost.isManaged);
                      const hasAvailableInGroup = isManaged ? Boolean(currentParentGroup?.isAvailable) : false;
                      const isAvailable = isManaged
                        ? hasAvailableInGroup
                        : Boolean(selectedRoom && selectedRoom.isAvailable !== false);

                      const buttonText = isUnpublished
                        ? 'Pratinjau (Belum Tayang)'
                        : isManaged
                          ? (!hasAvailableInGroup
                            ? 'Kamar Penuh'
                            : (!hasSelectedSpecificRoom || !selectedChildRoom || !selectedChildRoom.isAvailable)
                              ? 'Silahkan Pilih Kamar Tersedia'
                              : `Ajukan Sewa ${selectedChildRoom.displayName}`)
                          : (!isAvailable
                            ? 'Kamar Penuh'
                            : `Ajukan Sewa (${periodLabels[selectedPeriod] || selectedPeriod})`);

                      const handleMainActionClick = () => {
                        if (isUnpublished) {
                          showToast.info('Mode Pratinjau Pemilik: Calon penyewa belum dapat mengajukan sewa sampai listing disetujui dan berstatus tayang publik oleh admin.');
                          return;
                        }

                        if (isManaged && (!hasSelectedSpecificRoom || !selectedChildRoom || !selectedChildRoom.isAvailable)) {
                          const roomSelectorElem = document.getElementById('pilih-nomor-kamar-section');
                          if (roomSelectorElem) {
                            roomSelectorElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            roomSelectorElem.classList.add('ring-4', 'ring-orange-500/50', 'ring-offset-2', 'bg-orange-50/70');
                            setTimeout(() => {
                              roomSelectorElem.classList.remove('ring-4', 'ring-orange-500/50', 'ring-offset-2', 'bg-orange-50/70');
                            }, 1500);
                          }
                          return;
                        }

                        handleBookingClick();
                      };

                      return (
                        <button
                          onClick={handleMainActionClick}
                          disabled={!isAvailable && !isUnpublished}
                          className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl transition-all active:scale-95 ${isUnpublished
                            ? 'bg-amber-500 text-white shadow-amber-100 hover:bg-amber-600 cursor-pointer'
                            : !isAvailable
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none'
                              : 'bg-orange-500 text-white shadow-orange-100 hover:bg-orange-600 cursor-pointer'
                            }`}
                        >
                          {buttonText}
                        </button>
                      );
                    })()}
                    <button
                      onClick={handleOpenChat}
                      disabled={isSubmittingChat}
                      className="w-full bg-white text-gray-900 border-2 border-gray-100 py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:border-gray-900 transition-all active:scale-95 disabled:opacity-50"
                    >
                      {isSubmittingChat ? 'Membuka Chat...' : (kost.isManaged ? 'Chat Tim KostManager' : 'Chat Pemilik')}
                    </button>

                    <button
                      onClick={handleOpenReportModal}
                      className="w-full text-gray-400 hover:text-rose-600 font-bold text-xs flex items-center justify-center gap-1.5 py-2 hover:bg-rose-50/50 rounded-xl transition-all cursor-pointer"
                    >
                      <Flag size={12} />
                      <span>Laporkan Properti</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL PENOLAKAN GENDER MISMATCH (SIMPEL & ELEGAN) */}
      {isGenderMismatchModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div
            className="fixed inset-0 bg-gray-950/50 backdrop-blur-xs transition-opacity"
            onClick={() => setIsGenderMismatchModalOpen(false)}
          />

          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-gray-100 p-6 sm:p-7 text-center z-10 animate-in zoom-in-95 duration-200">
            {/* Close Button */}
            <button
              onClick={() => setIsGenderMismatchModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Icon */}
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500 mx-auto mb-4">
              <ShieldAlert className="w-7 h-7" />
            </div>

            {/* Title & Message */}
            <h3 className="text-lg font-black text-gray-900 mb-2">
              Kost {genderMismatchInfo.kostGenderLabel}
            </h3>

            <p className="text-sm text-gray-600 leading-relaxed mb-6">
              Mohon maaf, kost ini khusus untuk penyewa{' '}
              <strong className="text-rose-600 font-extrabold">
                {genderMismatchInfo.kostGenderLabel.toLowerCase().includes('putri') ? 'Putri / Wanita' : 'Putra / Pria'}
              </strong>
              , sedangkan profil Anda terdaftar sebagai{' '}
              <strong className="text-gray-900 font-extrabold">
                {genderMismatchInfo.userGenderLabel}
              </strong>.
            </p>

            {/* Buttons */}
            <div className="space-y-2">
              <button
                onClick={() => {
                  setIsGenderMismatchModalOpen(false);
                  const targetType = genderMismatchInfo.kostGenderLabel.toLowerCase().includes('putri') ? 'Putra' : 'Putri';
                  navigate(`${Page.LISTINGS}?type=${targetType}`);
                }}
                className="w-full flex items-center justify-center gap-2 bg-[#ff7a00] hover:bg-orange-600 text-white text-sm font-bold py-3.5 px-4 rounded-xl shadow-xs hover:shadow active:scale-98 transition-all cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Cari Kost {genderMismatchInfo.kostGenderLabel.toLowerCase().includes('putri') ? 'Putra / Campur' : 'Putri / Campur'}</span>
              </button>

              <button
                onClick={() => setIsGenderMismatchModalOpen(false)}
                className="w-full py-2.5 text-xs font-bold text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {isBookingModalOpen && (
        <BookingModal
          kost={kost}
          variant={selectedRoom}
          roomNumberLabel={kost.isManaged ? (selectedChildRoom?.displayName || selectedRoom?.name) : undefined}
          initialPeriod={selectedPeriod}
          onClose={() => setIsBookingModalOpen(false)}
          onConfirm={handleConfirmBooking}
        />
      )}

      {isPaymentGatewayOpen && tempBookingData && (
        <PaymentGateway
          amount={tempBookingData.total}
          orderId={`BOOK-${kost.id.substring(0, 4).toUpperCase()}-${Date.now().toString().substring(8)}`}
          productId={kost.id}
          productType="kost_booking"
          userId={user?.id}
          metadata={{
            userName: user?.displayName || user?.name || 'Customer',
            userEmail: user?.email || '',
            userPhone: user?.phoneNumber || user?.phone || '',
            userAddress: user?.address || '',
            bill_name: `Booking Kost: ${kost.title}`,
            kostName: kost.title,
            periodLabel: periodLabels[selectedPeriod] || selectedPeriod,
            roomType: tempBookingData.variantName,
            startDate: tempBookingData.startDate,
            endDate: (() => {
              const d = new Date(tempBookingData.startDate);
              const p = tempBookingData.period;
              if (p === 'harian') d.setDate(d.getDate() + 1);
              else if (p === 'mingguan') d.setDate(d.getDate() + 7);
              else if (p === 'bulanan') d.setMonth(d.getMonth() + 1);
              else if (p === '3bulanan') d.setMonth(d.getMonth() + 3);
              else if (p === '6bulanan') d.setMonth(d.getMonth() + 6);
              else if (p === 'tahunan') d.setFullYear(d.getFullYear() + 1);
              return d.toISOString().split('T')[0];
            })(),
            ...tempBookingData
          }}
          isAdmin={user?.role === 'admin'}
          onPaymentSuccess={handlePaymentSuccess}
          onCancel={() => setIsPaymentGatewayOpen(false)}
        />
      )}

      {showChatWindow && activeChatSession && (() => {
        const isManagedProp = Boolean(
          (kost as any).isManaged ||
          (kost as any).is_managed ||
          (kost as any).kostManager?.status === 'ACTIVE' ||
          (kost as any).kostManager?.isActive
        );
        const activePhoto = (() => {
          if (selectedChildRoom?.images?.[0]) return selectedChildRoom.images[0];
          if (selectedRoom?.images?.[0]) return selectedRoom.images[0];
          if (kost.imageUrls && kost.imageUrls.length > 0) {
            const first = kost.imageUrls[0];
            return typeof first === 'string' ? first : (first as any)?.url || (first as any)?.thumbnail || '';
          }
          if (kost.images && kost.images.length > 0) return kost.images[0];
          if ((kost as any).photos && (kost as any).photos.length > 0) return (kost as any).photos[0];
          if ((kost as any).image_urls && (kost as any).image_urls.length > 0) return (kost as any).image_urls[0];
          if (displayedImages && displayedImages.length > 0) return displayedImages[0];
          if (propertyPhotos && propertyPhotos.length > 0) return propertyPhotos[0].url;
          return '';
        })();
        const activeRoomNumber = selectedChildRoom?.roomNumber || (kost.isManaged ? (selectedChildRoom?.displayName || '') : '');
        const activeRoomType = currentParentGroup?.typeName || selectedRoom?.type || selectedRoom?.name || 'Standard';
        const activeRoomPrice = activePrice || selectedRoom?.price || kost.price;

        return (
          <ChatWindow
            session={activeChatSession}
            currentUser={user}
            onClose={() => setShowChatWindow(false)}
            propertyName={kost.title || (kost as any).name || 'Kost'}
            contactName={isManagedProp ? 'Tim KostManager RuangSinggah' : (kost.omnichannelContactName || 'Pemilik Kost')}
            contactType={isManagedProp ? 'caretaker' : (kost.omnichannelContactType || 'owner')}
            propertyPhoto={activePhoto}
            roomNumber={activeRoomNumber}
            roomType={activeRoomType}
            roomPrice={activeRoomPrice}
            propertyId={kost.id}
            onRentClick={() => {
              setShowChatWindow(false);
              handleBookingClick();
            }}
          />
        );
      })()}

      {/* MODAL LAPORKAN PROPERTI */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-gray-900/70 backdrop-blur-sm animate-in fade-in" onClick={() => setIsReportModalOpen(false)} />
          <div className="relative bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col z-10 animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-6 sm:p-7 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-rose-50/50 via-white to-white">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-rose-50 text-rose-600 rounded-full text-[10px] font-black uppercase tracking-widest">
                  <ShieldAlert size={12} />
                  Layanan Pengaduan
                </div>
                <h3 className="text-xl font-black text-gray-900 tracking-tight">
                  Laporkan Properti
                </h3>
                <p className="text-xs text-gray-500 font-medium truncate max-w-[280px]">
                  {kost.title || (kost as any).namaKost}
                </p>
              </div>
              <button
                onClick={() => setIsReportModalOpen(false)}
                className="w-9 h-9 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 sm:p-7 overflow-y-auto max-h-[75vh]">
              {reportSuccess ? (
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-3xl flex items-center justify-center mx-auto shadow-inner">
                    <Check size={32} />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-lg font-black text-gray-900">Laporan Berhasil Terkirim!</h4>
                    <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                      Terima kasih atas kepedulian Anda. Tim Moderasi RuangSinggah akan segera meninjau laporan ini dan mengambil tindakan tegas.
                    </p>
                  </div>
                  <button
                    onClick={() => setIsReportModalOpen(false)}
                    className="px-6 py-3 bg-gray-900 hover:bg-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-md transition-all active:scale-95"
                  >
                    Tutup
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitReport} className="space-y-4 text-left">
                  {/* Pilihan Kategori */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                      Pilih Masalah Utama <span className="text-rose-500">*</span>
                    </label>
                    <div className="space-y-1.5">
                      {categoryOptions.map(cat => {
                        const isSelected = reportCategory === cat.id;
                        return (
                          <div
                            key={cat.id}
                            onClick={() => setReportCategory(cat.id)}
                            className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center gap-3 ${isSelected
                              ? 'bg-rose-50/50 border-rose-400 ring-2 ring-rose-200'
                              : 'bg-gray-50/60 hover:bg-gray-50 border-gray-200/80 text-gray-700'
                              }`}
                          >
                            <span className="text-lg">{cat.icon}</span>
                            <span className={`text-xs font-bold ${isSelected ? 'text-rose-900' : 'text-gray-700'}`}>
                              {cat.label}
                            </span>
                            <input
                              type="radio"
                              name="reportCategory"
                              checked={isSelected}
                              onChange={() => setReportCategory(cat.id)}
                              className="ml-auto accent-rose-600"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Penjelasan Detail */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                      Rincian / Kronologi Masalah <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      required
                      value={reportDescription}
                      onChange={e => setReportDescription(e.target.value)}
                      placeholder="Jelaskan secara singkat apa yang tidak sesuai atau kronologi masalah yang Anda alami..."
                      className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none transition-all min-h-[90px]"
                    />
                  </div>

                  {/* Info Pelapor (Nama & WhatsApp) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                        Nama Anda
                      </label>
                      <div className="relative">
                        <UserIcon size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={reporterName}
                          onChange={e => setReporterName(e.target.value)}
                          placeholder="Nama lengkap"
                          className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                        No. WhatsApp <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="tel"
                          required
                          value={reporterPhone}
                          onChange={e => setReporterPhone(e.target.value)}
                          placeholder="08123456789"
                          className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Unggah Bukti Foto (WebP) */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                      Lampirkan Foto Bukti (Opsional)
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 flex items-center gap-2 cursor-pointer transition-all active:scale-95">
                        <Upload size={14} />
                        <span>{reportEvidenceFile ? 'Ganti Foto' : 'Pilih Foto Bukti'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleEvidenceChange}
                          className="hidden"
                        />
                      </label>
                      {reportEvidencePreview && (
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shadow-sm shrink-0">
                          <img src={reportEvidencePreview} alt="Bukti" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => { setReportEvidenceFile(null); setReportEvidencePreview(''); }}
                            className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full p-0.5"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div className="pt-3 border-t border-gray-100 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setIsReportModalOpen(false)}
                      className="flex-1 py-3.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-2xl font-black text-xs uppercase tracking-widest transition-all"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingReport}
                      className="flex-1 py-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-rose-200 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isSubmittingReport ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Mengirim...</span>
                        </>
                      ) : (
                        <>
                          <Send size={14} />
                          <span>Kirim Laporan</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-2xl shadow-2xl border border-white/15 flex items-center gap-2.5 text-xs font-bold animate-in fade-in slide-in-from-bottom-3 duration-200">
          <Sparkles className="w-4 h-4 text-orange-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-white/50 hover:text-white transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default KostDetail;
