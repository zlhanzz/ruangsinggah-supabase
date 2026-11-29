import { supabase } from './supabase';
import { sendNotification } from './notificationService';
import { notifyAdminNewChatMessage } from './emailService';

// Primary Administrator UUID (admin@ruangsinggah.id) terdaftar di public.users
export const SYSTEM_ADMIN_ID = '8c8b8d89-0114-4c0c-a814-27055fc777fc';

function isValidUUID(uuid: string) {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

export interface ChatSession {
  id: string;
  user_id: string;
  owner_id: string;
  property_id?: string;
  last_message?: string;
  last_message_at?: string;
  created_at: string;
  updated_at: string;
  unread_count?: number;
  owner?: any;
  user?: any;
  property?: any;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_id: string;
  sender_type: 'user' | 'owner';
  message: string;
  is_read: boolean;
  created_at: string;
}

/**
 * Memastikan profil user ada di tabel public.users sebelum melakukan operasi yang memerlukan foreign key
 */
async function ensureUserProfileExists(expectedUserId?: string): Promise<void> {
  // Ambil data auth terlebih dahulu untuk mendapatkan data terbaru
  const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
  
  if (authError || !authUser) {
    throw new Error('Gagal memverifikasi identitas Anda. Silakan login ulang.');
  }

  // Sinkronisasi profil hanya dilakukan untuk akun yang sedang aktif login (auth.uid() = id)
  const userId = authUser.id;
  const metadata = authUser.user_metadata || {};
  const userName = metadata.full_name || metadata.name || metadata.displayName || authUser.email?.split('@')[0] || 'User Baru';
  const photoUrl = metadata.avatar_url || metadata.picture || '';

  // 1. Cek apakah email ini sudah digunakan oleh ID LAIN (Conflict Prevention)
  if (authUser.email) {
    const { data: conflictingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', authUser.email)
      .neq('id', userId) // Cari yang ID-nya bukan ID saya
      .maybeSingle();

    if (conflictingUser) {
      console.warn(`Email conflict detected: ${authUser.email} is already owned by user ${conflictingUser.id}. Skipping automatic profile update.`);
      // Kita skip upsert untuk menghindari Error 23505
      return; 
    }
  }

  // 2. Gunakan UPSERT: Masukkan data jika belum ada, abaikan jika sudah ada (id sebagai kunci utama)
  const { error: upsertError } = await supabase
    .from('users')
    .upsert({
      id: userId,
      email: authUser.email,
      name: userName,
      full_name: userName, // Synchronize both name fields to satisfy NOT NULL constraint
      photo_url: photoUrl,
      updated_at: new Date().toISOString()
    }, { onConflict: 'id' });

  if (upsertError) {
    console.error('CRITICAL: Failed to sync user profile:', upsertError);
    // Jika bukan error fatal, jangan memblokir jika profil sudah ada
    if (upsertError.code !== '42501' && upsertError.code !== '23505') {
      throw new Error(`Sistem gagal mendaftarkan profil Anda (Error: ${upsertError.code}). Silakan hubungi Admin RS.`);
    }
  }
}

/**
 * Mendapatkan atau membuat sesi chat antara user dan owner (Dukungan dwiarah: User -> Owner atau Owner -> User)
 */
export async function getOrCreateChatSession(
  userId: string, 
  ownerId: string, 
  propertyId?: string,
  requesterName?: string,
  requesterPhoto?: string
): Promise<ChatSession> {
  // Ambil auth user saat ini untuk otorisasi dan sinkronisasi
  const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
  if (authError || !authUser) {
    throw new Error('Sesi login Anda tidak valid atau telah berakhir. Silakan login kembali.');
  }

  // Normalize ownerId if it matches legacy placeholder
  const finalOwnerId = (ownerId === 'admin-system-id' || !isValidUUID(ownerId)) 
    ? SYSTEM_ADMIN_ID 
    : ownerId;

  // 0a. Validasi Otorisasi Partisipan Dwiarah:
  // Pemanggil HARUS salah satu dari:
  // - Penghuni yang bersangkutan (userId)
  // - Pemilik/Pengelola Kost (finalOwnerId)
  // - Admin sistem
  const isParticipant = (authUser.id === userId || authUser.id === finalOwnerId);
  if (!isParticipant) {
    const { data: adminCheck } = await supabase
      .from('users')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (adminCheck?.role !== 'admin') {
      throw new Error('Gagal memverifikasi identitas Anda. Anda tidak berwenang mengakses percakapan ini.');
    }
  }

  // 0b. Pastikan profil pemanggil aktif (authUser) ada di public.users untuk menjamin Foreign Key
  await ensureUserProfileExists();

  // 1. Cek apakah sudah ada sesi untuk user dan properti ini (cegah duplikasi)
  let query = supabase
    .from('chat_sessions')
    .select('*')
    .eq('user_id', userId);
    
  if (propertyId) {
    query = query.eq('property_id', propertyId);
  } else {
    query = query.eq('owner_id', finalOwnerId).is('property_id', null);
  }

  const { data: existingSessions, error: fetchError } = await query.order('created_at', { ascending: false });

  if (fetchError) {
    console.error('Error fetching chat session:', fetchError);
    throw fetchError;
  }

  if (existingSessions && existingSessions.length > 0) {
    const existing = existingSessions[0];
    // Jika status kelola properti berubah (misal upgrade ke KostManager), sinkronkan owner_id
    if (existing.owner_id !== finalOwnerId) {
      await supabase
        .from('chat_sessions')
        .update({ owner_id: finalOwnerId })
        .eq('id', existing.id);
      existing.owner_id = finalOwnerId;
    }
    return existing;
  }

  // Buat sesi baru jika belum ada
  // RLS BYPASS: Proactively tunnel the requester's name/photo so the Mitra can see it immediately
  let initialMetadata = '';
  
  if (authUser.id === finalOwnerId) {
    // Mitra/Owner yang memulai sesi chat baru ke penghuni
    let tenantName = requesterName || 'Penghuni';
    let tenantPhoto = requesterPhoto || '';
    if (!requesterName) {
      const { data: tenantProfile } = await supabase
        .from('users')
        .select('name, full_name, photo_url')
        .eq('id', userId)
        .maybeSingle();
      if (tenantProfile) {
        tenantName = tenantProfile.full_name || tenantProfile.name || tenantName;
        tenantPhoto = tenantProfile.photo_url || tenantPhoto;
      }
    }
    initialMetadata = `${tenantName}|||${tenantPhoto}|||Percakapan dibuka oleh Pengelola...`;
  } else {
    // Penghuni yang memulai percakapan
    const name = requesterName || 'Calon Penghuni';
    const photo = requesterPhoto || '';
    initialMetadata = `${name}|||${photo}|||Mulai percakapan...`;
  }

  const { data: newSession, error: createError } = await supabase
    .from('chat_sessions')
    .insert({
      user_id: userId,
      owner_id: finalOwnerId,
      property_id: propertyId,
      last_message: initialMetadata
    })
    .select()
    .single();

  if (createError) {
    console.error('Error creating chat session:', createError);
    throw createError;
  }

  return newSession;
}

export async function getChatMessages(sessionId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching chat messages:', error);
    return [];
  }

  return data || [];
}

import { notifyMitra } from './notificationBridge';

/**
 * Memeriksa apakah teks pesan mengandung nomor telepon / kontak luar.
 * Digunakan untuk mencegah transaksi dan komunikasi di luar platform resmi (anti-disintermediation).
 */
export function containsPhoneNumber(text: string): { blocked: boolean; reason?: string } {
  if (!text || typeof text !== 'string') return { blocked: false };

  const lower = text.toLowerCase();

  // 1. Cek tautan WhatsApp langsung
  if (
    lower.includes('wa.me/') || 
    lower.includes('api.whatsapp.com') || 
    lower.includes('chat.whatsapp.com') ||
    lower.includes('wa.link/')
  ) {
    return {
      blocked: true,
      reason: 'Pengiriman tautan WhatsApp langsung tidak diperbolehkan demi keamanan transaksi di RuangSinggah.'
    };
  }

  // 2. Cek keyword kontak yang diikuti angka/karakter (misal "wa: 0812...", "no hp 0857...", "hubungi 08...")
  const contactKeywordRegex = /(?:wa|whatsapp|no\s*hp|nomor\s*hp|telepon|telp|telpon|kontak|hubungi|call)\s*[:=.-]?\s*([0-9\s.-]{6,})/i;
  const keywordMatch = text.match(contactKeywordRegex);
  if (keywordMatch) {
    const rawDigits = keywordMatch[1].replace(/\D/g, '');
    if (rawDigits.length >= 6) {
      return {
        blocked: true,
        reason: 'Pengiriman nomor kontak telepon/WhatsApp dilarang demi menjaga keamanan dan perlindungan transaksi di aplikasi RuangSinggah.'
      };
    }
  }

  // 3. Normalisasi string: hapus karakter pemisah umum (spasi, strip, titik, koma, kurung, garis miring, underscore, plus)
  const cleaned = text.replace(/[\s\.\-_/\\,():+*~]/g, '');

  // 4. Pola nomor telepon seluler Indonesia (08xx, 628xx, +628xx) dengan panjang 9 s/d 14 digit
  const idnPhoneRegex = /(?:^|\D)(?:08|628)\d{7,12}(?:\D|$)/;
  if (idnPhoneRegex.test(cleaned)) {
    return {
      blocked: true,
      reason: 'Pengiriman nomor telepon/WhatsApp dilarang demi menjaga keamanan transaksi resmi di RuangSinggah.'
    };
  }

  // 5. Pola angka berurutan yang disamarkan dengan spasi/simbol antar angka (misal "0 8 1 2 3 4 5 6 7 8 9")
  const separatedDigitsMatch = text.match(/(?:\d[\s\.\-_/\\,():+*~]*){9,}\d/);
  if (separatedDigitsMatch) {
    const rawDigits = separatedDigitsMatch[0].replace(/\D/g, '');
    // Jika diawali 08, 628, atau 021/022/031
    if (
      rawDigits.startsWith('08') || 
      rawDigits.startsWith('628') || 
      (rawDigits.startsWith('0') && rawDigits.length >= 10)
    ) {
      return {
        blocked: true,
        reason: 'Pengiriman nomor telepon/kontak langsung tidak diperbolehkan demi keamanan dan perlindungan akun Anda.'
      };
    }
  }

  return { blocked: false };
}

/**
 * Mengirim pesan baru
 */
export async function sendMessage(
  sessionId: string, 
  senderId: string, 
  senderType: 'user' | 'owner', 
  content: string,
  optName?: string,
  optPhoto?: string
) {
  // Validasi pencegahan nomor HP / kontak luar (Anti-Disintermediation)
  const phoneCheck = containsPhoneNumber(content);
  if (phoneCheck.blocked) {
    throw new Error(phoneCheck.reason || 'Pesan mengandung nomor telepon/kontak luar yang dilarang sistem.');
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      session_id: sessionId,
      sender_id: senderId,
      sender_type: senderType,
      message: content
    })
    .select()
    .single();

  if (error) {
    console.error('[Ultra-Log] Error sending message to DB:', error);
    throw new Error(`Gagal mengirim ke DB: ${error.message}`);
  }

  // Update last_message di sesi untuk preview di daftar chat
  // RLS BYPASS: Store sender metadata in last_message so the recipient can read it
  let tunneledMessage = content;
  
  if (senderType === 'user') {
    const name = optName || 'Calon Penghuni';
    const photo = optPhoto || '';
    tunneledMessage = `${name}|||${photo}|||${content}`;
  } else {
    // If sender is OWNER, we must PRESERVE the existing tenant metadata from the previous last_message
    try {
      const { data: currentSession } = await supabase
        .from('chat_sessions')
        .select('last_message')
        .eq('id', sessionId)
        .single();
      
      if (currentSession?.last_message?.includes('|||')) {
        const parts = currentSession.last_message.split('|||');
        if (parts.length >= 3) {
          const tenantName = parts[0];
          const tenantPhoto = parts[1];
          tunneledMessage = `${tenantName}|||${tenantPhoto}|||${content}`;
        }
      }
    } catch (e) {
      console.error('Failed to preserve metadata during owner reply:', e);
    }
  }

  const { error: sessionError } = await supabase
    .from('chat_sessions')
    .update({
      last_message: tunneledMessage,
      last_message_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('id', sessionId);

  if (sessionError) {
    console.error('Error updating session last message:', sessionError);
  }

  // AUTO-READ: Tandai semua pesan lawan bicara sebelumnya dalam sesi ini sebagai terbaca (is_read = true)
  try {
    await markMessagesAsRead(sessionId, senderType, senderId);
  } catch (markErr) {
    console.warn('Auto-mark read error in sendMessage:', markErr);
  }

  // Notify recipient
  try {
    const { data: session } = await supabase
      .from('chat_sessions')
      .select(`
        user_id, 
        owner_id, 
        property_id,
        property:property_id (id, title, city, address, managed_by, is_managed, metadata, owner_id)
      `)
      .eq('id', sessionId)
      .single();

    if (session && senderType === 'user') {
      // RLS RESILIENT NAME & CONTACT LOOKUP:
      let senderName = optName;
      let senderEmail = '';
      let senderPhone = '';

      const { data: senderProfile } = await supabase
        .from('users')
        .select('name, full_name, email, phone, phone_number')
        .eq('id', senderId)
        .maybeSingle();

      if (senderProfile) {
        senderName = senderName || senderProfile.name || senderProfile.full_name;
        senderEmail = senderProfile.email || '';
        senderPhone = senderProfile.phone || senderProfile.phone_number || '';
      }

      // Deteksi kelolaan properti KostManager: status live `properties.is_managed` sebagai Source of Truth
      let propTitle = (session as any).property?.title;
      let propCity = (session as any).property?.city;
      let propAddress = (session as any).property?.address;
      let propManagedBy = (session as any).property?.managed_by;
      let propIsManaged = (session as any).property?.is_managed;
      let propMeta = (session as any).property?.metadata;
      let propOwnerUid = (session as any).property?.owner_uid || (session as any).property?.owner_id;

      if ((session as any).property_id && (propIsManaged === undefined || propIsManaged === null || !propTitle)) {
        const { data: propData } = await supabase
          .from('properties')
          .select('id, title, city, address, managed_by, is_managed, metadata, owner_uid')
          .eq('id', (session as any).property_id)
          .maybeSingle();
        if (propData) {
          propTitle = propData.title;
          propCity = propData.city;
          propAddress = propData.address;
          propManagedBy = propData.managed_by;
          propIsManaged = propData.is_managed;
          propMeta = propData.metadata;
          propOwnerUid = propData.owner_uid;
        }
      }

      const hasLivePropertyState = propIsManaged !== undefined && propIsManaged !== null;
      const isKostManager = hasLivePropertyState
        ? Boolean(propIsManaged)
        : (
            session.owner_id === SYSTEM_ADMIN_ID ||
            !(session as any).owner_id ||
            propManagedBy === 'kostmanager' ||
            propMeta?.managed_by === 'kostmanager' ||
            propMeta?.is_managed_kost === true ||
            propMeta?.isKostManager === true
          );

      if (isKostManager) {
        // User -> KostManager (Admin): Kirim Notifikasi Email Otomatis ke Seluruh Admin
        notifyAdminNewChatMessage({
          customerName: senderName || 'Calon Penghuni',
          customerEmail: senderEmail,
          customerPhone: senderPhone,
          propertyTitle: propTitle || 'Kost Kelolaan KostManager',
          propertyAddress: propAddress,
          propertyCity: propCity,
          messageSnippet: content,
          sessionId: sessionId,
          propertyId: (session as any).property_id
        }).catch(emailErr => console.warn('Gagal memicu notifikasi email admin:', emailErr));

        // In-App Notification untuk Admin
        sendNotification(
          SYSTEM_ADMIN_ID,
          `💬 Pesan KostManager: ${propTitle || 'Properti'}`,
          `${senderName || 'Calon Penghuni'}: ${content.length > 60 ? content.substring(0, 60) + '...' : content}`,
          'info',
          { sessionId, link: '/dashboard-admin/km_chats' }
        ).catch(err => console.error("Failed to create admin in-app notification:", err));
      } else {
        // User -> Mitra Reguler: Notify Mitra via WhatsApp (prioritaskan owner_uid properti live bila sebelumnya eks-KM)
        const targetNotifyOwnerId = (propOwnerUid && propOwnerUid !== SYSTEM_ADMIN_ID) ? propOwnerUid : session.owner_id;
        await notifyMitra({
          ownerId: targetNotifyOwnerId,
          propertyId: (session as any).property_id,
          type: 'chat',
          details: {
            propertyTitle: propTitle || 'Kost Anda',
            senderName: senderName || 'Calon Penghuni',
            messageSnippet: content.length > 50 ? content.substring(0, 50) + '...' : content,
            sessionId: sessionId
          }
        }).catch(err => console.warn('Gagal memicu notifikasi mitra WhatsApp:', err));
      }
    } else if (session && senderType === 'owner') {
      // Owner -> User: Site notification only for now
      sendNotification(
        session.user_id,
        'Pesan Baru',
        content.length > 60 ? content.substring(0, 60) + '...' : content,
        'info',
        { sessionId, link: '/my-bookings' }
      ).catch(err => console.error("Failed to create chat notification:", err));
    }
  } catch (err) {
    console.error("Error in notification trigger:", err);
  }

  return data;
}

/**
 * Menandai semua pesan dalam sesi yang ditujukan kepada pembaca sebagai sudah dibaca (is_read = true)
 */
export async function markMessagesAsRead(sessionId: string, readerSenderType: 'user' | 'owner', readerId?: string) {
  try {
    const targetSenderType = readerSenderType === 'user' ? 'owner' : 'user';
    let query = supabase
      .from('chat_messages')
      .update({ is_read: true })
      .eq('session_id', sessionId)
      .eq('is_read', false);

    if (readerId) {
      query = query.neq('sender_id', readerId);
    } else {
      query = query.eq('sender_type', targetSenderType);
    }

    const { error } = await query;
    if (error) {
      console.warn('Error marking messages as read:', error);
    }
  } catch (err) {
    console.warn('Failed to mark messages as read:', err);
  }
}

/**
 * Subscribe ke pesan baru & status update pembacaan secara real-time
 */
export function subscribeToMessages(
  sessionId: string, 
  onMessage: (message: ChatMessage, eventType?: 'INSERT' | 'UPDATE') => void
) {
  return supabase
    .channel(`chat:${sessionId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'chat_messages',
        filter: `session_id=eq.${sessionId}`
      },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          onMessage(payload.new as ChatMessage, payload.eventType as 'INSERT' | 'UPDATE');
        }
      }
    )
    .subscribe();
}

/**
 * Subscribe ke update sesi chat (misal penambahan sesi baru atau pembaruan last_message)
 */
export function subscribeToChatSessions(onSessionChange: () => void) {
  return supabase
    .channel('public:chat_sessions_realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'chat_sessions'
      },
      () => {
        onSessionChange();
      }
    )
    .subscribe();
}

/**
 * Mendapatkan daftar semua sesi chat milik user dengan dukungan filter role ('owner' | 'user')
 */
export async function getMyChatSessions(userId: string, roleFilter?: 'owner' | 'user'): Promise<ChatSession[]> {
  // 1. Fetch raw sessions with property details
  let query = supabase
    .from('chat_sessions')
    .select(`
      *,
      property:property_id (title)
    `);

  if (roleFilter === 'owner') {
    query = query.eq('owner_id', userId);
  } else if (roleFilter === 'user') {
    query = query.eq('user_id', userId);
  } else {
    query = query.or(`user_id.eq.${userId},owner_id.eq.${userId}`);
  }

  const { data: sessions, error } = await query.order('updated_at', { ascending: false });

  if (error) {
    console.error('Error fetching my chat sessions:', error);
    return [];
  }

  if (!sessions || sessions.length === 0) return [];

  // 2. Fetch Profiles separately to prevent join issues
  const uniqueUserIds = [...new Set([
    ...sessions.map(s => s.user_id),
    ...sessions.map(s => s.owner_id)
  ])].filter(Boolean);

  const { data: profiles } = await supabase
    .from('users')
    .select('id, name, photo_url')
    .in('id', uniqueUserIds);

  const profileMap = new Map();
  profiles?.forEach((p: any) => {
    profileMap.set(p.id, {
      name: p.name,
      photo_url: p.photo_url || p.avatar_url || ''
    });
  });

  // 3. RLS BYPASS: If names are still missing (due to Supabase restrictions),
  // try to find them via 'transactions' table which usually allows owner-to-tenant joins.
  const missingIds = uniqueUserIds.filter(id => !profileMap.get(id)?.name);
  if (missingIds.length > 0) {
    const { data: transProfiles } = await supabase
      .from('transactions')
      .select(`
        user_id,
        user:user_id (name, photo_url)
      `)
      .in('user_id', missingIds);

    transProfiles?.forEach(tp => {
      const u = (tp as any).user;
      if (u && !profileMap.get(tp.user_id)?.name) {
        profileMap.set(tp.user_id, {
          name: u.name || 'Calon Penghuni',
          photo_url: u.photo_url || ''
        });
      }
    });
  }

  // 3.5. Fetch unread messages for user with role perspective filter
  const sessionIds = sessions.map(s => s.id);
  let unreadQuery = supabase
    .from('chat_messages')
    .select('session_id, sender_id, sender_type, created_at')
    .in('session_id', sessionIds)
    .neq('sender_id', userId)
    .eq('is_read', false);

  if (roleFilter === 'owner') {
    unreadQuery = unreadQuery.eq('sender_type', 'user');
  } else if (roleFilter === 'user') {
    unreadQuery = unreadQuery.eq('sender_type', 'owner');
  }

  const { data: unreadRows } = sessionIds.length > 0
    ? await unreadQuery
    : { data: [] };

  // Fetch recent messages to check if user/owner already replied after unread messages
  const { data: latestSenderRows } = sessionIds.length > 0
    ? await supabase
        .from('chat_messages')
        .select('session_id, sender_id, sender_type, created_at')
        .in('session_id', sessionIds)
        .order('created_at', { ascending: false })
    : { data: [] };

  // Group latest message sender by session
  const latestMessageBySession = new Map<string, any>();
  latestSenderRows?.forEach((msg: any) => {
    if (!latestMessageBySession.has(msg.session_id)) {
      latestMessageBySession.set(msg.session_id, msg);
    }
  });

  const unreadMap = new Map<string, number>();
  const sessionsToAutoHeal: string[] = [];

  unreadRows?.forEach((r: any) => {
    const latestMsg = latestMessageBySession.get(r.session_id);
    // SMART UNREAD RESOLUTION: Jika pesan terakhir dalam sesi ini dikirim oleh saya (userId),
    // artinya saya sudah membaca dan membalas pesan sebelumnya!
    if (latestMsg && (latestMsg.sender_id === userId || (roleFilter && latestMsg.sender_type === roleFilter))) {
      sessionsToAutoHeal.push(r.session_id);
      return; // Jangan hitung sebagai unread
    }
    unreadMap.set(r.session_id, (unreadMap.get(r.session_id) || 0) + 1);
  });

  // Background auto-heal database is_read for sessions where user already replied
  if (sessionsToAutoHeal.length > 0) {
    const uniqueHealIds = [...new Set(sessionsToAutoHeal)];
    uniqueHealIds.forEach(sId => {
      markMessagesAsRead(sId, roleFilter || 'owner', userId).catch(() => {});
    });
  }

  // 3.6. Fetch session IDs with actual messages (filter out empty sessions)
  const { data: messageCounts } = sessionIds.length > 0
    ? await supabase
        .from('chat_messages')
        .select('session_id')
        .in('session_id', sessionIds)
    : { data: [] };

  const activeSessionIds = new Set((messageCounts || []).map(m => m.session_id));

  // 4. Map back to sessions, filter empty ones, and parse tunneled metadata
  return sessions
    .filter(s => activeSessionIds.has(s.id))
    .map(s => {
    let ownerInfo = profileMap.get(s.owner_id) || { name: 'Pemilik', photo_url: '' };
    let userInfo = profileMap.get(s.user_id) || { name: 'Calon Penghuni', photo_url: '' };
    let cleanMessage = s.last_message || '';

    // PARSE TUNNELED METADATA: NAME|||PHOTO|||MESSAGE
    if (s.last_message?.includes('|||')) {
      const parts = s.last_message.split('|||');
      if (parts.length >= 3) {
        const tunneledName = parts[0];
        const tunneledPhoto = parts[1];
        cleanMessage = parts.slice(2).join('|||');

        // Update userInfo if it's currently generic
        if (userInfo.name === 'Calon Penghuni' || !userInfo.name) {
          userInfo = {
            name: tunneledName,
            photo_url: tunneledPhoto || userInfo.photo_url
          };
        }
      }
    }
    
    return {
      ...s,
      last_message: cleanMessage,
      unread_count: unreadMap.get(s.id) || 0,
      user: userInfo,
      owner: ownerInfo
    };
  }) as ChatSession[];
}

/**
 * Mendapatkan daftar sesi chat untuk seluruh properti yang dikelola KostManager
 */
export async function getKostManagerChatSessions(managedPropertyIds: string[]): Promise<ChatSession[]> {
  try {
    // 1. Fetch raw sessions where owner_id = SYSTEM_ADMIN_ID (Hanya chat yang masuk di era KostManager)
    let query = supabase.from('chat_sessions').select('*').eq('owner_id', SYSTEM_ADMIN_ID);
    
    if (managedPropertyIds && managedPropertyIds.length > 0) {
      query = query.in('property_id', managedPropertyIds);
    }

    const { data: sessions, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      console.error('Error fetching KostManager chat sessions:', error);
      return [];
    }

    if (!sessions || sessions.length === 0) return [];

    // 2. Fetch Properties details separately to avoid schema relationship / column errors
    const propIds = [...new Set(sessions.map(s => s.property_id))].filter(Boolean);
    const { data: propRows } = propIds.length > 0
      ? await supabase.from('properties').select('id, title, address, city, price, type, images, image_urls, room_types').in('id', propIds)
      : { data: [] };

    const propMap = new Map();
    propRows?.forEach((p: any) => {
      propMap.set(p.id, p);
    });

    // 3. Fetch User profiles
    const uniqueUserIds = [...new Set(sessions.map(s => s.user_id))].filter(Boolean);
    const { data: profiles } = uniqueUserIds.length > 0
      ? await supabase.from('users').select('id, name, photo_url').in('id', uniqueUserIds)
      : { data: [] };

    const profileMap = new Map();
    profiles?.forEach((p: any) => {
      profileMap.set(p.id, {
        name: p.name,
        photo_url: p.photo_url || p.avatar_url || ''
      });
    });

    // 3.5. Fetch Unread Message Counts for CS
    const sessionIds = sessions.map(s => s.id);
    const { data: unreadRows } = sessionIds.length > 0
      ? await supabase
          .from('chat_messages')
          .select('session_id')
          .in('session_id', sessionIds)
          .eq('sender_type', 'user')
          .eq('is_read', false)
      : { data: [] };

    const unreadMap = new Map<string, number>();
    unreadRows?.forEach((r: any) => {
      unreadMap.set(r.session_id, (unreadMap.get(r.session_id) || 0) + 1);
    });

    // 3.6. Fetch session IDs with actual messages (filter out empty sessions)
    const { data: messageCounts } = sessionIds.length > 0
      ? await supabase
          .from('chat_messages')
          .select('session_id')
          .in('session_id', sessionIds)
      : { data: [] };

    const activeSessionIds = new Set((messageCounts || []).map(m => m.session_id));

    // 4. Map back to sessions, filter empty ones, and parse tunneled metadata
    return sessions
      .filter(s => activeSessionIds.has(s.id))
      .map(s => {
      let userInfo = profileMap.get(s.user_id) || { name: 'Calon Penghuni', photo_url: '' };
      let cleanMessage = s.last_message || '';

      if (s.last_message?.includes('|||')) {
        const parts = s.last_message.split('|||');
        if (parts.length >= 3) {
          const tunneledName = parts[0];
          const tunneledPhoto = parts[1];
          cleanMessage = parts.slice(2).join('|||');

          if (userInfo.name === 'Calon Penghuni' || !userInfo.name) {
            userInfo = {
              name: tunneledName,
              photo_url: tunneledPhoto || userInfo.photo_url
            };
          }
        }
      }

      const propData = propMap.get(s.property_id) || null;

      return {
        ...s,
        property: propData,
        last_message: cleanMessage,
        unread_count: unreadMap.get(s.id) || 0,
        user: userInfo,
        owner: { name: 'Tim KostManager RuangSinggah', photo_url: '' }
      };
    }) as ChatSession[];
  } catch (err) {
    console.error('Exception fetching KostManager chat sessions:', err);
    return [];
  }
}
