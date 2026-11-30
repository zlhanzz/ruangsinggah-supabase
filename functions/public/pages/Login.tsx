
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Compass,
  Building2,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Store,
  Layers,
  Wallet,
  ArrowRight,
  User,
  RotateCcw,
  Eye,
  EyeOff,
  AlertCircle,
  Mail,
  Edit3
} from 'lucide-react';
import { supabase } from '../supabase';
import { Page } from '../types';
import { sendWhatsAppTemplate, sendWaOtpVerification } from '../whatsappService';
import { TurnstileWidget, isTurnstileConfigured } from '../components/common/TurnstileWidget';

interface LoginProps {
  onLoginSuccess?: () => void;
}

type AuthMode = 'LOGIN' | 'REGISTER' | 'FORGOT_PASSWORD' | 'PASSWORD_UPDATE';

// --- REUSABLE PASSWORD FIELD COMPONENT (DEFINED OUTSIDE TO PREVENT RE-MOUNTING/FOCUS LOSS) ---
const PasswordInput = ({
  label,
  rightLabel,
  value,
  onChange,
  show,
  setShow,
  placeholder = "••••••••",
  required = true
}: any) => (
  <div>
    <div className="flex justify-between items-center mb-2">
      <label className="block text-xs font-bold text-gray-400 uppercase">{label}</label>
      {rightLabel}
    </div>
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        required={required}
        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 pr-12 focus:outline-none focus:ring-2 focus:ring-orange-500/10 focus:border-orange-500 transition-all font-medium"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none transition-colors"
      >
        {show ? (
          <EyeOff className="w-5 h-5 text-gray-400 hover:text-gray-600" />
        ) : (
          <Eye className="w-5 h-5 text-gray-400 hover:text-gray-600" />
        )}
      </button>
    </div>
  </div>
);

const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<AuthMode>('LOGIN');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [activeRole, setActiveRole] = useState<'user' | 'owner'>(() => {
    const saved = localStorage.getItem('portal_view');
    return (saved === 'owner' || saved === 'user') ? saved : 'user';
  });
  const [isRoleSelected, setIsRoleSelected] = useState<boolean>(() => {
    const roleParam = searchParams.get('role');
    const modeParam = searchParams.get('mode');
    const verifiedParam = searchParams.get('verified');
    const upgradeToOwnerParam = searchParams.get('upgrade_to_owner');
    const upgradeSuccessParam = searchParams.get('upgrade_success');
    if (roleParam === 'owner' || roleParam === 'user' || roleParam === 'mitra' || modeParam || verifiedParam || upgradeToOwnerParam || upgradeSuccessParam) {
      return true;
    }
    return false;
  });
  const [referralCode, setReferralCode] = useState('');

  useEffect(() => {
    localStorage.setItem('portal_view', activeRole);
  }, [activeRole]);

  // WhatsApp OTP states
  const [waOtpCode, setWaOtpCode] = useState('');
  const [waOtpInput, setWaOtpInput] = useState('');
  const [isVerifyingWaOtp, setIsVerifyingWaOtp] = useState(false);
  const [waOtpVerified, setWaOtpVerified] = useState(false);
  const [waResendTimer, setWaResendTimer] = useState(0);
  const [showUpgradeOffer, setShowUpgradeOffer] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeModalError, setUpgradeModalError] = useState('');
  const [upgradeEmailSent, setUpgradeEmailSent] = useState(false);
  const [upgradeResendTimer, setUpgradeResendTimer] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    newPassword: '',
    confirmPassword: '',
    name: '',
    phone: ''
  });

  const getErrorMessage = (message: string) => {
    if (message.includes('Email not confirmed')) return 'Email Anda belum diverifikasi. Silakan cek inbox/spam email Anda.';
    if (message.includes('Invalid login credentials')) return 'Email atau kata sandi salah.';
    if (message.includes('User already registered')) return 'Email sudah terdaftar. Silakan login.';
    if (message.includes('Password should be at least')) return 'Kata sandi terlalu lemah (min. 6 karakter).';
    if (message.includes('Unable to validate email')) return 'Format email tidak valid.';
    if (message.includes('Email rate limit exceeded')) return 'Terlalu banyak percobaan. Coba lagi nanti.';
    if (message.includes('Auth session missing')) return 'Sesi kedaluwarsa. Silakan minta link reset baru.';
    return `Terjadi kesalahan: ${message}`;
  };

  const resetForm = () => {
    setFormData({ email: '', password: '', newPassword: '', confirmPassword: '', name: '', phone: '' });
    setErrorMsg('');
    setSuccessMsg('');
    setShowPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setResendTimer(0);
    setReferralCode('');
    setWaOtpCode('');
    setWaOtpInput('');
    setIsVerifyingWaOtp(false);
    setWaOtpVerified(false);
    setWaResendTimer(0);
    setShowUpgradeOffer(false);
    setShowUpgradeModal(false);
    setUpgradeModalError('');
    setUpgradeEmailSent(false);
    setUpgradeResendTimer(0);
    setTurnstileToken('');
    setTurnstileResetSignal(prev => prev + 1);
  };

  useEffect(() => {
    const mode = searchParams.get('mode');
    const verified = searchParams.get('verified');
    const error = searchParams.get('error');
    const upgradeToOwner = searchParams.get('upgrade_to_owner');
    const upgradeSuccess = searchParams.get('upgrade_success');

    // ── 0. Cek hash URL untuk error Supabase Auth terlebih dahulu ─────────────
    const hash = window.location.hash || '';
    const hasHashError = hash.includes('error=') || hash.includes('error_code=') || error === 'access_denied';

    if (hasHashError) {
      setSuccessMsg('');
      setIsRoleSelected(true);
      if (hash.includes('otp_expired') || searchParams.get('error_code') === 'otp_expired') {
        setErrorMsg('Tautan verifikasi email Anda telah kedaluwarsa atau sudah pernah digunakan. Silakan minta tautan baru.');
      } else {
        setErrorMsg('Terjadi kendala saat memverifikasi tautan email. Silakan coba masuk atau kirim ulang tautan verifikasi.');
      }
      setSearchParams({}, { replace: true });
      if (window.location.hash) {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      }
      return;
    }

    if (mode === 'recovery') {
      setMode('PASSWORD_UPDATE');
      setIsRoleSelected(true);
      setErrorMsg('');
      setSuccessMsg('Silakan masukkan kata sandi baru Anda.');

      const checkSession = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          console.warn("Recovery mode detected but no session found yet.");
        }
      };
      checkSession();
    } else if (verified === 'true') {
      const targetRole = searchParams.get('role') || 'owner';
      localStorage.setItem('portal_view', targetRole);
      setActiveRole(targetRole === 'user' ? 'user' : 'owner');
      setIsRoleSelected(true);
      setErrorMsg('');

      const checkConfirmedSession = async () => {
        // Berikan waktu sejenak agar Supabase Client selesai memproses token dari URL hash/search
        await new Promise((r) => setTimeout(r, 500));
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const userRole = session.user.user_metadata?.role || targetRole;
          localStorage.setItem('portal_view', userRole);
          if (userRole === 'owner' || userRole === 'mitra') {
            window.location.href = Page.DASHBOARD_MITRA;
            return;
          } else {
            window.location.href = Page.HOME;
            return;
          }
        }

        // Jika sesi belum terurai, pasang listener sesaat
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
          if (event === 'SIGNED_IN' && newSession?.user) {
            subscription.unsubscribe();
            const userRole = newSession.user.user_metadata?.role || targetRole;
            localStorage.setItem('portal_view', userRole);
            if (userRole === 'owner' || userRole === 'mitra') {
              window.location.href = Page.DASHBOARD_MITRA;
            } else {
              window.location.href = Page.HOME;
            }
          }
        });

        setTimeout(() => {
          subscription.unsubscribe();
          setErrorMsg('');
          setSuccessMsg('Email berhasil diverifikasi! Silakan masuk dengan email dan kata sandi Anda.');
          setSearchParams({}, { replace: true });
        }, 3000);
      };

      checkConfirmedSession();
    } else if (error === 'blocked') {
      setErrorMsg('Akun Anda telah ditangguhkan. Silakan hubungi admin untuk informasi lebih lanjut.');
      setSuccessMsg('');
      setIsRoleSelected(true);
      setSearchParams({}, { replace: true });
    } else if (error === 'role_mismatch') {
      setErrorMsg('Akun Anda terdaftar sebagai Pencari Kost. Untuk menjadi Pemilik Kost menggunakan email ini, pilih tab Daftar lalu konfirmasi upgrade akun Anda.');
      setActiveRole('user');
      setIsRoleSelected(true);
      setSuccessMsg('');
      setSearchParams({}, { replace: true });
    } else if (error === 'role_mismatch_owner') {
      setErrorMsg('Akun Anda terdaftar sebagai Pemilik Kost. Silakan masuk melalui gerbang Pemilik Kost (Mitra).');
      setActiveRole('owner');
      setIsRoleSelected(true);
      setSuccessMsg('');
      setSearchParams({}, { replace: true });
    } else if (upgradeToOwner === 'true') {
      setMode('LOGIN');
      setActiveRole('owner');
      setIsRoleSelected(true);
      setSearchParams({}, { replace: true });
    } else if (upgradeSuccess === 'true') {
      setMode('LOGIN');
      setActiveRole('owner');
      setIsRoleSelected(true);
      setErrorMsg('');
      setSuccessMsg('✅ Akun berhasil diupgrade ke Pemilik Kost! Silakan login kembali untuk akses dashboard Mitra.');
      setSearchParams({}, { replace: true });
    } else {
      const roleParam = searchParams.get('role');
      if (roleParam === 'owner' || roleParam === 'mitra') {
        setActiveRole('owner');
        setIsRoleSelected(true);
      } else if (roleParam === 'user') {
        setActiveRole('user');
        setIsRoleSelected(true);
      }
      if (mode === 'register' || mode === 'signup') {
        setMode('REGISTER');
      }
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let interval: any;
    if (resendTimer > 0 || waResendTimer > 0 || upgradeResendTimer > 0) {
      interval = setInterval(() => {
        if (resendTimer > 0) setResendTimer((prev) => prev - 1);
        if (waResendTimer > 0) setWaResendTimer((prev) => prev - 1);
        if (upgradeResendTimer > 0) setUpgradeResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer, waResendTimer, upgradeResendTimer]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTurnstileConfigured() && !turnstileToken) {
      setErrorMsg('Mohon selesaikan verifikasi keamanan (Anti-Bot) terlebih dahulu.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    localStorage.setItem('portal_view', activeRole);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password,
        options: turnstileToken ? { captchaToken: turnstileToken } : undefined
      });

      if (error) {
        setErrorMsg(getErrorMessage(error.message));
        setTurnstileToken('');
        setTurnstileResetSignal(prev => prev + 1);
        return;
      }

      if (!data.user?.email_confirmed_at) {
        await supabase.auth.signOut();
        setErrorMsg('Email Anda belum diverifikasi. Silakan cek inbox/spam email Anda untuk verifikasi akun.');
        setTurnstileToken('');
        setTurnstileResetSignal(prev => prev + 1);
        return;
      }

      try {
        sessionStorage.removeItem('km_promo_popup_closed_session');
      } catch { }

      if (onLoginSuccess) onLoginSuccess();
    } catch (error: any) {
      setErrorMsg(getErrorMessage(error.message || 'unknown'));
      setTurnstileToken('');
      setTurnstileResetSignal(prev => prev + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isTurnstileConfigured() && !turnstileToken) {
      setErrorMsg('Mohon selesaikan verifikasi keamanan (Anti-Bot) terlebih dahulu.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    const normalizePhone = (p: string) => {
      if (!p) return '';
      let clean = p.replace(/\D/g, '');
      if (clean.startsWith('0')) clean = clean.substring(1);
      if (clean.startsWith('62')) clean = clean.substring(2);
      return `+62${clean}`;
    };

    const finalPhone = normalizePhone(formData.phone);

    if (!formData.name || !finalPhone || !formData.email || !formData.password) {
      setErrorMsg('Mohon lengkapi Nama, Nomor WhatsApp, Email, dan Kata Sandi.');
      setLoading(false);
      return;
    }

    if (formData.password.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      setLoading(false);
      return;
    }

    try {
      const trimmedReferral = referralCode.trim().toUpperCase();
      const response = await fetch('https://handlecustomauthemail-hzxlewhsuq-uc.a.run.app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'signup',
          email: formData.email.trim(),
          password: formData.password,
          turnstileToken,
          redirectTo: `${window.location.origin}${Page.LOGIN}?verified=true&role=${activeRole}`,
          metadata: {
            full_name: formData.name,
            name: formData.name,
            phone: finalPhone,
            whatsapp_verified: false, // Opsi B: Diverifikasi pada tab Verifikasi Identitas (KYC) Dashboard Mitra
            role: activeRole,
            referred_by: activeRole === 'owner' && trimmedReferral ? trimmedReferral : undefined
          }
        })
      });
      setTurnstileToken('');
      setTurnstileResetSignal(prev => prev + 1);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const rawMsg = errData.message || 'Gagal mendaftar';

        // Deteksi email sudah terdaftar saat mendaftar sebagai Pemilik Kost
        if (activeRole === 'owner' &&
          (rawMsg.includes('already been registered') || rawMsg.includes('already registered') || rawMsg.includes('User already registered'))) {
          setShowUpgradeModal(true);
          return;
        }

        setErrorMsg(getErrorMessage(rawMsg));
        return;
      }

      setVerificationSent(true);
      setResendTimer(120);
    } catch (error: any) {
      setErrorMsg(getErrorMessage(error.message || 'unknown'));
    } finally {
      setLoading(false);
    }
  };

  // ── Upgrade role: Pencari Kost → Pemilik Kost ─────────────────────────────
  const handleUpgradeToOwner = async () => {
    setLoading(true);
    setUpgradeModalError('');

    try {
      // Step 1: Pertama-tama login untuk memvalidasi password user demi keamanan
      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password,
      });

      if (loginError || !data.user) {
        setUpgradeModalError(
          loginError?.message.includes('Email not confirmed')
            ? 'Email belum diverifikasi. Cek inbox email Anda dulu.'
            : 'Kata sandi salah. Silakan periksa kembali.'
        );
        return;
      }

      // Sesi langsung kita log out dulu agar tautan konfirmasi nanti memicu log in ulang dengan token baru
      await supabase.auth.signOut();

      // Step 2: Kirim email magiclink konfirmasi upgrade ke pemilik kost
      const response = await fetch('https://handlecustomauthemail-hzxlewhsuq-uc.a.run.app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'magiclink',
          email: formData.email,
          turnstileToken,
          redirectTo: window.location.origin + Page.LOGIN + '?upgrade_to_owner=true'
        })
      });
      setTurnstileToken('');
      setTurnstileResetSignal(prev => prev + 1);

      if (!response.ok) {
        const errData = await response.json();
        setUpgradeModalError(errData.message || 'Gagal mengirim email konfirmasi upgrade');
        return;
      }

      setShowUpgradeModal(false);
      setUpgradeEmailSent(true);
      setUpgradeResendTimer(120);
    } catch (error: any) {
      setUpgradeModalError('Terjadi kesalahan: ' + (error.message || 'unknown'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendUpgradeEmail = async () => {
    if (upgradeResendTimer > 0) return;
    setLoading(true);
    setUpgradeModalError('');
    try {
      const response = await fetch('https://handlecustomauthemail-hzxlewhsuq-uc.a.run.app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'magiclink',
          email: formData.email,
          turnstileToken,
          redirectTo: window.location.origin + Page.LOGIN + '?upgrade_to_owner=true'
        })
      });
      setTurnstileToken('');
      setTurnstileResetSignal(prev => prev + 1);

      if (!response.ok) {
        const errData = await response.json();
        setErrorMsg(errData.message || 'Gagal mengirim ulang email konfirmasi upgrade');
      } else {
        setSuccessMsg('Email konfirmasi upgrade berhasil dikirim ulang.');
        setUpgradeResendTimer(120);
      }
    } catch (error: any) {
      setErrorMsg('Terjadi kesalahan: ' + (error.message || 'unknown'));
    } finally {
      setLoading(false);
    }
  };
  // ──────────────────────────────────────────────────────────────────────────

  const handleForgotPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isTurnstileConfigured() && !turnstileToken) {
      setErrorMsg('Mohon selesaikan verifikasi keamanan (Anti-Bot) terlebih dahulu.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    if (!formData.email) {
      setErrorMsg('Mohon isi email Anda.');
      setLoading(false);
      return;
    }

    try {
      const response = await fetch('https://handlecustomauthemail-hzxlewhsuq-uc.a.run.app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'recovery',
          email: formData.email,
          turnstileToken
        })
      });
      setTurnstileToken('');
      setTurnstileResetSignal(prev => prev + 1);

      if (!response.ok) {
        const errData = await response.json();
        setErrorMsg(getErrorMessage(errData.message || 'Gagal mengirim link reset'));
      } else {
        setSuccessMsg(`Link reset password telah dikirim ke ${formData.email}`);
        setResendTimer(120);
      }
    } catch (error: any) {
      setErrorMsg(getErrorMessage(error.message || 'unknown'));
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    if (formData.newPassword !== formData.confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      setLoading(false);
      return;
    }

    if (formData.newPassword.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      setLoading(false);
      return;
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setErrorMsg('Sesi tidak ditemukan. Link mungkin sudah kedaluwarsa atau tidak valid.');
        setLoading(false);
        return;
      }

      const { error } = await supabase.auth.updateUser({
        password: formData.newPassword
      });

      if (error) {
        setErrorMsg(getErrorMessage(error.message));
      } else {
        await supabase.auth.signOut();
        resetForm();
        setMode('LOGIN');
        setSuccessMsg('Kata sandi berhasil diperbarui! Silakan login kembali.');
      }
    } catch (error: any) {
      setErrorMsg(getErrorMessage(error.message || 'unknown'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg('');
    localStorage.setItem('portal_view', activeRole);
    try {
      localStorage.setItem('oauth_pending_role', activeRole);
      localStorage.setItem('oauth_pending_mode', mode);
      if (activeRole === 'owner' && referralCode.trim()) {
        localStorage.setItem('oauth_pending_referral', referralCode.trim().toUpperCase());
      } else {
        localStorage.removeItem('oauth_pending_referral');
      }
    } catch {}

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/?oauth_portal=${activeRole}`,
        }
      });
      if (error) {
        setErrorMsg(getErrorMessage(error.message));
        setLoading(false);
      }
    } catch (error: any) {
      setErrorMsg(getErrorMessage(error.message || 'unknown'));
      setLoading(false);
    }
  };

  if (verificationSent) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 animate-in fade-in duration-300">
        <div className="max-w-md w-full bg-white rounded-[2.5rem] shadow-xl border border-gray-100 overflow-hidden p-8 text-center animate-in zoom-in-95">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <Mail className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-black text-gray-900 mb-2 leading-tight">Verifikasi Email Terkirim</h2>
          <p className="text-gray-500 mb-2 leading-relaxed text-sm">
            Link verifikasi telah dikirim ke <strong>{formData.email}</strong>.<br />
            Silakan cek kotak masuk atau folder spam Anda.
          </p>

          <button
            type="button"
            onClick={() => setVerificationSent(false)}
            className="text-[10px] uppercase tracking-widest font-bold text-orange-500 hover:text-orange-600 mb-6 flex items-center gap-1 mx-auto transition-colors"
          >
            <Edit3 className="w-3 h-3" />
            Salah email? Ubah disini
          </button>

          <div className="space-y-3 mb-8">
            {resendTimer > 0 ? (
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Kirim ulang tersedia dalam {resendTimer} detik
              </p>
            ) : (
              <div className="space-y-3">
                <TurnstileWidget
                  onVerify={(tok) => setTurnstileToken(tok)}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => setTurnstileToken('')}
                  resetSignal={turnstileResetSignal}
                />
                <button
                  type="button"
                  onClick={() => handleRegister()}
                  disabled={loading}
                  className="text-orange-500 font-bold text-sm hover:underline flex items-center justify-center gap-2 mx-auto"
                >
                  Belum terima email? Kirim Ulang
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => { setVerificationSent(false); setMode('LOGIN'); resetForm(); }}
              className="w-full bg-orange-500 text-white font-bold py-3 rounded-xl shadow-lg hover:bg-orange-600 transition-all active:scale-95"
            >
              Kembali ke Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Layar Konfirmasi Email Upgrade ──────────────────────────────────────────
  if (upgradeEmailSent) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 animate-in fade-in duration-300">
        <div className="max-w-md w-full bg-white rounded-[2.5rem] shadow-xl border border-gray-100 overflow-hidden p-8 text-center animate-in zoom-in-95">
          <div className="w-20 h-20 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-6 text-4xl">
            📧
          </div>
          <h2 className="text-2xl font-black text-gray-900 mb-2 leading-tight">Verifikasi Email Upgrade</h2>
          <p className="text-gray-500 mb-2 leading-relaxed text-sm">
            Link konfirmasi telah dikirim ke{' '}
            <strong className="text-gray-800">{formData.email}</strong>.
          </p>
          <p className="text-xs text-gray-400 mb-6 leading-relaxed">
            Klik link tersebut untuk menyelesaikan upgrade akun Anda menjadi{' '}
            <span className="text-orange-500 font-bold">Pemilik Kost</span>. Cek folder spam jika tidak muncul di inbox.
          </p>
          <div className="space-y-3">
            {upgradeResendTimer > 0 ? (
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Kirim ulang dalam {upgradeResendTimer} detik
              </p>
            ) : (
              <div className="space-y-3">
                <TurnstileWidget
                  onVerify={(tok) => setTurnstileToken(tok)}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => setTurnstileToken('')}
                  resetSignal={turnstileResetSignal}
                />
                <button
                  onClick={handleResendUpgradeEmail}
                  disabled={loading}
                  className="text-orange-500 font-bold text-sm hover:underline disabled:opacity-60"
                >
                  Belum terima email? Kirim Ulang
                </button>
              </div>
            )}
            <button
              onClick={() => { setUpgradeEmailSent(false); resetForm(); setMode('REGISTER'); setActiveRole('owner'); }}
              className="w-full bg-gray-100 text-gray-600 font-bold py-3 rounded-xl hover:bg-gray-200 transition-all text-sm"
            >
              Batal & Kembali ke Form
            </button>
          </div>
        </div>
      </div>
    );
  }
  // ──────────────────────────────────────────────────────────────────────────

  // ── Layar Portal Pemilihan Akses Masuk & Daftar (Sebelum Masuk ke Form) ──
  if (!isRoleSelected && (mode === 'LOGIN' || mode === 'REGISTER')) {
    return (
      <div className="min-h-[calc(100vh-4.5rem)] md:min-h-screen bg-gradient-to-b from-gray-50 via-white to-orange-50/20 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
          {/* Logo & Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-orange-500/10 text-orange-600 mb-4 shadow-sm border border-orange-100">
              <img src="/logo.png" alt="RuangSinggah" className="h-9 w-auto" />
            </div>
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">
              Masuk ke <span className="text-orange-500">RuangSinggah</span>
            </h2>
            <p className="text-xs font-semibold text-gray-400 mt-1.5">
              Pilih peran Anda untuk melanjutkan ke halaman login
            </p>
          </div>

          {/* 2 Pilihan Tombol Yang Jelas */}
          <div className="space-y-4">
            {/* Tombol 1: Pencari Kost */}
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('portal_view', 'user');
                setActiveRole('user');
                setIsRoleSelected(true);
                resetForm();
              }}
              className="w-full group bg-white hover:bg-orange-50/60 border-2 border-orange-200 hover:border-orange-500 rounded-2xl p-4 sm:p-5 flex items-center justify-between text-left transition-all duration-200 shadow-sm hover:shadow-md active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-orange-500/30 group-hover:scale-105 transition-transform">
                  <Compass size={24} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-gray-900 text-base group-hover:text-orange-600 transition-colors">
                      Pencari Kost
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[9px] font-black uppercase tracking-wider">
                      User
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 font-medium truncate mt-0.5">
                    Cari, sewa, & survey kamar kost
                  </p>
                </div>
              </div>

              <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 ml-2 group-hover:bg-orange-500 group-hover:text-white transition-all">
                <ArrowRight size={18} />
              </div>
            </button>

            {/* Tombol 2: Pemilik Kost */}
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('portal_view', 'owner');
                setActiveRole('owner');
                setIsRoleSelected(true);
                resetForm();
              }}
              className="w-full group bg-white hover:bg-indigo-50/60 border-2 border-indigo-200 hover:border-indigo-600 rounded-2xl p-4 sm:p-5 flex items-center justify-between text-left transition-all duration-200 shadow-sm hover:shadow-md active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-600/30 group-hover:scale-105 transition-transform">
                  <Building2 size={24} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-gray-900 text-base group-hover:text-indigo-600 transition-colors">
                      Pemilik Kost
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[9px] font-black uppercase tracking-wider">
                      Mitra
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 font-medium truncate mt-0.5">
                    Kelola kamar & pantau sewa kost
                  </p>
                </div>
              </div>

              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 ml-2 group-hover:bg-indigo-600 group-hover:text-white transition-all">
                <ArrowRight size={18} />
              </div>
            </button>
          </div>

          {/* Footer Back */}
          <div className="mt-8 text-center pt-4 border-t border-gray-100">
            <a
              href="/"
              className="text-xs font-bold text-gray-400 hover:text-orange-500 transition-colors inline-flex items-center gap-1.5"
            >
              ← Kembali ke Beranda
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4.5rem)] md:min-h-screen bg-gray-50 flex items-center justify-center py-6 sm:py-10 px-4 sm:px-6 lg:px-8">

      {/* ── MODAL KONFIRMASI UPGRADE ROLE ───────────────────────────────────── */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200">

            {/* Icon + Header */}
            <div className="text-center mb-5">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center mx-auto mb-4 shadow-lg shadow-orange-500/20">
                <Building2 size={30} />
              </div>
              <h3 className="text-xl font-black text-gray-900 mb-2">Upgrade Akun</h3>
              <p className="text-sm text-gray-500 leading-relaxed">
                Email <strong className="text-gray-800">{formData.email}</strong> sudah terdaftar sebagai{' '}
                <span className="text-blue-600 font-bold">Pencari Kost</span>.
              </p>
              <div className="mt-3 p-3 rounded-2xl bg-orange-50/70 border border-orange-100 text-left space-y-1.5 text-[11px] text-gray-700 font-medium">
                <p className="font-black text-orange-800 uppercase tracking-wider text-[10px]">Ringkasan Perubahan Akses</p>
                <p className="flex items-center gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0" /> Riwayat akun pencari kost tetap tersimpan aman</p>
                <p className="flex items-center gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0" /> Verifikasi WhatsApp &amp; KTP diperlukan (~2 menit) sebelum terbit</p>
                <p className="flex items-center gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0" /> Bebas pilih Kelola Mandiri atau KostManager Auto-Pilot</p>
              </div>
              <p className="text-xs text-gray-400 mt-3 leading-relaxed">
                Klik <span className="font-bold text-orange-500">Ya, Upgrade Sekarang</span> untuk mengkonfirmasi kata sandi dan mengubah akun menjadi <span className="text-orange-600 font-bold">Pemilik Kost</span>.
              </p>
            </div>

            {/* Error di dalam modal */}
            {upgradeModalError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl flex items-center gap-2">
                <svg className="w-4 h-4 text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-xs font-bold text-red-500">{upgradeModalError}</p>
              </div>
            )}

            <TurnstileWidget
              onVerify={(tok) => setTurnstileToken(tok)}
              onExpire={() => setTurnstileToken('')}
              onError={() => setTurnstileToken('')}
              resetSignal={turnstileResetSignal}
              className="mb-4"
            />

            {/* Tombol Aksi */}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => { setShowUpgradeModal(false); setUpgradeModalError(''); }}
                disabled={loading}
                className="flex-1 bg-gray-100 text-gray-700 font-bold py-3.5 rounded-xl hover:bg-gray-200 transition-all disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleUpgradeToOwner}
                disabled={loading}
                className={`flex-1 bg-orange-500 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 ${loading ? 'opacity-70 cursor-not-allowed' : 'hover:bg-orange-600 active:scale-95'
                  }`}
              >
                {loading && (
                  <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                )}
                {loading ? 'Memproses...' : 'Ya, Upgrade Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ───────────────────────────────────────────────────────────────────── */}

      <div className="max-w-md w-full bg-white rounded-[2.5rem] shadow-xl border border-gray-100 overflow-hidden">
        <div className="p-8 sm:p-12">

          {/* Header Status Peran Aktif & Tombol Ganti Peran */}
          {(mode === 'LOGIN' || mode === 'REGISTER') && (
            <div className="mb-6 pb-5 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm ${activeRole === 'user' ? 'bg-orange-100 text-orange-600' : 'bg-indigo-100 text-indigo-600'
                  }`}>
                  {activeRole === 'user' ? <User className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">
                    Akses Masuk
                  </span>
                  <span className={`text-xs font-extrabold ${activeRole === 'user' ? 'text-orange-600' : 'text-indigo-600'
                    }`}>
                    {activeRole === 'user' ? 'Pencari Kost' : 'Pemilik / Mitra Kost'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsRoleSelected(false);
                  resetForm();
                }}
                className="text-[11px] font-extrabold text-gray-500 hover:text-orange-600 transition-colors flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-50 hover:bg-orange-50 border border-gray-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ganti Peran</span>
              </button>
            </div>
          )}

          <div className="text-center mb-8">
            <h2 className="text-2xl font-extrabold text-gray-900 leading-tight">
              {mode === 'LOGIN' && (activeRole === 'user' ? 'Masuk Pencari Kost' : 'Masuk Pemilik Kost')}
              {mode === 'REGISTER' && (activeRole === 'user' ? 'Daftar Pencari Kost' : 'Daftar Pemilik Kost')}
              {mode === 'FORGOT_PASSWORD' && 'Reset Kata Sandi'}
              {mode === 'PASSWORD_UPDATE' && 'Setel Sandi Baru'}
            </h2>
            <p className="mt-2 text-xs text-gray-500">
              {mode === 'LOGIN' && (activeRole === 'user' ? 'Masuk dan temukan kost favoritmu' : 'Masuk untuk mengelola kost & langganan')}
              {mode === 'REGISTER' && (activeRole === 'user' ? 'Daftar & Verifikasi untuk akses penuh' : 'Daftar sebagai mitra untuk mengelola properti Anda')}
              {mode === 'FORGOT_PASSWORD' && 'Masukkan email yang terdaftar'}
              {mode === 'PASSWORD_UPDATE' && 'Masukkan kata sandi baru Anda'}
            </p>
          </div>

          {errorMsg && (
            <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-xl flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
              <svg className="w-5 h-5 text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <p className="text-xs font-bold text-red-500 text-left">{errorMsg}</p>
            </div>
          )}


          {!errorMsg && successMsg && (
            <div className="mb-6 p-4 bg-green-50 border border-green-100 rounded-xl flex flex-col gap-2 animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center gap-3">
                <svg className="w-5 h-5 text-green-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <p className="text-xs font-bold text-green-500 text-left">{successMsg}</p>
              </div>
              {mode === 'FORGOT_PASSWORD' && (
                <div className="pl-8">
                  {resendTimer > 0 ? (
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Kirim ulang tersedia dalam {resendTimer}s</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleForgotPassword()}
                      className="text-[10px] font-bold text-green-600 hover:text-green-700 hover:underline uppercase tracking-widest transition-all"
                    >
                      Kirim Ulang Sekarang
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <form className="space-y-4" onSubmit={
            mode === 'LOGIN' ? handleLogin :
              mode === 'REGISTER' ? handleRegister :
                mode === 'PASSWORD_UPDATE' ? handleUpdatePassword :
                  handleForgotPassword
          }>
            {mode === 'REGISTER' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500/10 focus:border-orange-500 transition-all font-medium"
                    placeholder="Budi Santoso"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Nomor WhatsApp</label>
                  <div className="flex bg-gray-50 border border-gray-100 rounded-xl focus-within:ring-2 focus-within:ring-orange-500/10 focus-within:border-orange-500 transition-all overflow-hidden group">
                    <div className="px-4 py-3 bg-gray-100 border-r border-gray-200 text-gray-400 font-black text-xs flex items-center group-focus-within:text-orange-500">+62</div>
                    <input
                      type="tel"
                      required
                      className="flex-1 px-4 py-3 bg-transparent outline-none font-medium"
                      placeholder="8xxxxxxxxxx"
                      value={formData.phone}
                      onChange={(e) => {
                        let val = e.target.value.replace(/\D/g, '');
                        if (val.startsWith('0')) val = val.substring(1);
                        if (val.startsWith('62')) val = val.substring(2);
                        setFormData({ ...formData, phone: val });
                      }}
                    />
                  </div>
                </div>
                {activeRole === 'owner' && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-xs font-bold text-gray-400 uppercase">Kode Referral Agen (Opsional)</label>
                      <span className="text-[10px] font-black text-orange-500 bg-orange-50 px-2 py-0.5 rounded-md">Mitra Baru</span>
                    </div>
                    <input
                      type="text"
                      className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500/10 focus:border-orange-500 transition-all font-mono placeholder:font-sans uppercase"
                      placeholder="AGXXXXXX"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            {(mode === 'LOGIN' || mode === 'REGISTER' || mode === 'FORGOT_PASSWORD') && (
              <div className={mode === 'REGISTER' ? 'pt-0' : 'pt-2'}>
                <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Email</label>
                <input
                  type="email"
                  required
                  className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500/10 focus:border-orange-500 transition-all font-medium"
                  placeholder="nama@gmail.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
            )}

            {mode === 'LOGIN' && (
              <PasswordInput
                label="Kata Sandi"
                rightLabel={
                  <button
                    type="button"
                    onClick={() => { setMode('FORGOT_PASSWORD'); setErrorMsg(''); setSuccessMsg(''); }}
                    className="text-xs font-bold text-orange-500 hover:text-orange-600"
                  >
                    Lupa Sandi?
                  </button>
                }
                value={formData.password}
                onChange={(val: string) => setFormData({ ...formData, password: val })}
                show={showPassword}
                setShow={setShowPassword}
              />
            )}

            {mode === 'REGISTER' && (
              <PasswordInput
                label="Kata Sandi"
                value={formData.password}
                onChange={(val: string) => setFormData({ ...formData, password: val })}
                show={showPassword}
                setShow={setShowPassword}
              />
            )}

            {mode === 'PASSWORD_UPDATE' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                <PasswordInput
                  label="Kata Sandi Baru"
                  value={formData.newPassword}
                  onChange={(val: string) => setFormData({ ...formData, newPassword: val })}
                  show={showNewPassword}
                  setShow={setShowNewPassword}
                />
                <PasswordInput
                  label="Konfirmasi Kata Sandi"
                  value={formData.confirmPassword}
                  onChange={(val: string) => setFormData({ ...formData, confirmPassword: val })}
                  show={showConfirmPassword}
                  setShow={setShowConfirmPassword}
                />
              </div>
            )}

            {(mode === 'LOGIN' || mode === 'REGISTER' || mode === 'FORGOT_PASSWORD') && (
              <TurnstileWidget
                onVerify={(tok) => setTurnstileToken(tok)}
                onExpire={() => setTurnstileToken('')}
                onError={() => setTurnstileToken('')}
                resetSignal={turnstileResetSignal}
                className="pt-2"
              />
            )}

            <button
              type="submit"
              disabled={loading || (mode === 'FORGOT_PASSWORD' && !!successMsg && resendTimer > 0)}
              className={`w-full bg-orange-500 text-white font-bold py-4 rounded-xl shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 mt-6 ${(loading || (mode === 'FORGOT_PASSWORD' && !!successMsg && resendTimer > 0)) ? 'opacity-70 cursor-not-allowed' : 'hover:bg-orange-600'}`}
            >
              {loading && (
                <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              )}
              {mode === 'LOGIN' && 'Masuk Sekarang'}
              {mode === 'REGISTER' && 'Daftar & Verifikasi'}
              {mode === 'FORGOT_PASSWORD' && 'Kirim Link Reset'}
              {mode === 'PASSWORD_UPDATE' && 'Simpan Kata Sandi'}
            </button>

            {(mode === 'FORGOT_PASSWORD' || mode === 'PASSWORD_UPDATE') && (
              <button
                type="button"
                onClick={() => { setMode('LOGIN'); resetForm(); }}
                className="w-full text-gray-500 font-bold text-sm py-2 hover:text-gray-900"
              >
                Batal
              </button>
            )}
          </form>

          {(mode === 'LOGIN' || mode === 'REGISTER') && (
            <div className="mt-8">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-100"></div>
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="px-2 bg-white text-gray-400 font-bold">Atau lanjut dengan</span>
                </div>
              </div>

              <div className="mt-6">
                <button
                  onClick={handleGoogleLogin}
                  type="button"
                  className="w-full flex items-center justify-center py-3 border border-gray-100 rounded-xl hover:bg-gray-50 transition-colors gap-2 text-sm font-semibold text-gray-700"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                  </svg>
                  Google
                </button>
              </div>

              <div className="mt-8 text-center">
                <p className="text-sm font-medium text-gray-500">
                  {mode === 'LOGIN' ? 'Belum punya akun? ' : 'Sudah punya akun? '}
                  <button
                    type="button"
                    onClick={() => { setMode(mode === 'LOGIN' ? 'REGISTER' : 'LOGIN'); resetForm(); }}
                    className="text-orange-500 font-bold hover:text-orange-600 transition-colors hover:underline"
                  >
                    {mode === 'LOGIN' ? 'Daftar Sekarang' : 'Masuk Disini'}
                  </button>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Login;
