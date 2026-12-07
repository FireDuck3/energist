import { signInWithGoogle, finishGoogleOAuth } from './oauth.js';
import { checkedCredentials } from './credentials.js';
import { detailsFromRow, detailsToColumns, toHostCard, DETAIL_COLUMNS, FORM_COLUMNS } from './host-profile.js';
// Адаптер до Supabase — єдиний модуль, що знає про supabase-js.
// Решта коду бачить лише AuthService (контракт описано в js/auth.js).
// Власна копія supabase-js 2.45.4 (vendor/README.md): сторонній CDN не може підмінити код, що бачить сесію.
export const SDK_SRC = 'vendor/supabase/supabase.js';

const CODES = {
  user_banned: 'auth/account-disabled',
  email_not_confirmed: 'auth/email-not-confirmed',
  invalid_credentials: 'auth/invalid-credential',
  user_already_exists: 'auth/email-already-in-use',
  email_exists: 'auth/email-already-in-use',
  weak_password: 'auth/weak-password',
  otp_expired: 'auth/invalid-code',
  over_email_send_rate_limit: 'auth/email-rate-limit',
  over_request_rate_limit: 'auth/too-many-requests',
  email_address_not_authorized: 'auth/email-not-allowed',
  email_address_invalid: 'auth/invalid-email',
  validation_failed: 'auth/invalid-email',
  signup_disabled: 'auth/operation-not-allowed',
  email_provider_disabled: 'auth/operation-not-allowed',
};

// Помилка Supabase (або збій fetch) → код сесії з таблиці повідомлень js/auth.js.
export function toAuthCode(error) {
  if (!error) return 'auth/unknown';
  if (error instanceof TypeError || error.status === 0) return 'auth/network-request-failed';
  // GoTrue загортає виняток тригера sync_auth_user (недопустиме ім'я, 23514) у 500 «Database error saving new user».
  if (/database error saving new user/i.test(error.message ?? '')) return 'auth/signup-rejected';
  return CODES[error.code] ?? 'auth/unknown';
}

// Відповідь бази (PostgREST) без мережі має status 0 і порожній code — це теж «немає з'єднання».
export function responseCode(res) {
  if (res?.status === 0) return 'auth/network-request-failed';
  return toAuthCode(res?.error);
}

const fail = (error, code = toAuthCode(error)) => Object.assign(new Error(error?.message ?? 'auth error'), { code });

async function call(request) {
  let res;
  try { res = await request; } catch (e) { throw fail(e); }
  // Ці коди бази зберігаємо як є (а не 'auth/unknown'), щоб викликач міг показати своє повідомлення:
  // 23P01 — перетин бронювань, WW429 — ліміт, 23505 — дубль, 22023 — перевірка сервера (текст — у message).
  if (res.error) throw fail(res.error, ['23P01', 'WW429', '23505', '22023'].includes(res.error.code) ? res.error.code : responseCode(res));
  return res.data;
}

const toUser = (u) => ({ uid: u.id, email: u.email, name: u.user_metadata?.full_name ?? u.user_metadata?.name ?? null, photoURL: u.user_metadata?.avatar_url ?? null, provider: u.app_metadata?.provider ?? 'email', emailVerified: Boolean(u.email_confirmed_at) });

const PHOTO_BUCKET = 'spot-photos';

// Колонки pilot_spots, які сервер віддає всім. Точних lat/lng серед них немає (міграція 202611230002):
// усі бачать центр зони area_lat/area_lng, а точне місце — лише господар і гість з підтвердженим бронюванням.
export const PILOT_SPOT_COLUMNS = ['id', 'owner_id', 'title', 'district', 'area_lat', 'area_lng', 'source', 'connector',
  'power_kw', 'price_per_kwh', 'devices', 'opens', 'closes', 'archived_at', 'paused', 'closed_weekdays', 'photos',
  'verified_at', 'hidden_at', 'hidden_reason', 'review_requested_at', ...DETAIL_COLUMNS, ...FORM_COLUMNS].join(',');

// Рядок pilot_spots → точка для карти. photoUrl перетворює шлях у Storage на публічну адресу.
// exact — точне місце {lat, lng}, якщо цьому користувачу його можна знати; інакше точка стоїть у центрі зони.
export function toPilotSpot(row, feedback, photoUrl, reviewsUnavailable = false, exact = null) {
  // Захист від зіпсованого рядка: один порожній шлях не повинен ламати карту для всіх.
  const photoPaths = (row.photos ?? []).filter(p => typeof p === 'string' && p);
  const area = { lat: Number(row.area_lat ?? row.lat), lng: Number(row.area_lng ?? row.lng) };
  return {
    id: row.id, archivedAt: row.archived_at, ownerId: row.owner_id, pilot: true, hostName: 'Господар точки',
    title: row.title, district: row.district,
    lat: exact ? Number(exact.lat) : area.lat, lng: exact ? Number(exact.lng) : area.lng,
    exactLocation: Boolean(exact), area,
    source: row.source, connector: row.connector, powerKw: Number(row.power_kw),
    pricePerKwh: Number(row.price_per_kwh), devices: row.devices, reviewsUnavailable,
    reviews: feedback.filter(r => r.spot_id === row.id).map(r => ({
      author: r.author_name || 'Учасник WattWay', stars: r.rating, text: r.body, date: r.created_at,
    })),
    schedule: { from: row.opens.slice(0, 5), to: row.closes.slice(0, 5) },
    paused: Boolean(row.paused), closedWeekdays: row.closed_weekdays ?? [],
    photoPaths, photos: photoPaths.map(photoUrl),
    verified: Boolean(row.verified_at),
    // Сховав адміністратор (міграція 202611240001): такий рядок сервер віддає лише власнику.
    hiddenAt: row.hidden_at ?? null, hiddenReason: row.hidden_reason ?? null,
    reviewRequestedAt: row.review_requested_at ?? null, // господар попросив перевірити знову (202611240002)
    details: detailsFromRow(row),
  };
}

// supabase-js (UMD-збірка) підвантажується звичайним <script> лише коли потрібна. Повертає window.supabase.
const sdkLoading = new WeakMap(); // одне завантаження на вікно, навіть якщо попросили кілька разів
export function loadSdk(env = window) {
  if (env.supabase?.createClient) return Promise.resolve(env.supabase);
  if (!sdkLoading.has(env)) {
    sdkLoading.set(env, new Promise((resolve, reject) => {
      const script = env.document.createElement('script');
      script.src = SDK_SRC;
      script.async = true;
      script.onload = () => (env.supabase?.createClient ? resolve(env.supabase) : reject(new Error('supabase-js missing')));
      script.onerror = () => { sdkLoading.delete(env); reject(new Error('supabase-js failed to load')); };
      env.document.head.append(script);
    }));
  }
  return sdkLoading.get(env);
}

// null — немає інтернету або бібліотека чи конфіг не завантажились: тоді сайт пропонує демо-режим.
// Бібліотека лежить на самому сайті, тож без мережі вона завантажилась би — перевіряємо мережу окремо.
export async function loadSupabase({ env = window } = {}) {
  if (env.navigator?.onLine === false) return null;
  try {
    const [{ createClient }, { supabaseConfig }] = await Promise.all([
      loadSdk(env),
      import('./supabase-config.js'),
    ]);
    const client = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
    });
    const auth = client.auth;
    // Promise, а не значення: обмін коду чекає createSession окремо від таймауту завантаження (js/auth.js).
    const oauthResult = finishGoogleOAuth(auth);

    return {
      oauthResult,
      async listPilotSpots() {
        const rows = await call(client.from('pilot_spots').select(PILOT_SPOT_COLUMNS).order('title'));
        let feedback = [], reviewsUnavailable = false;
        try { feedback = await call(client.rpc('list_public_spot_reviews')); }
        catch { reviewsUnavailable = true; }
        // Точне місце — лише власних точок і тих, де бронювання підтвердили. Не вдалося — лишаються зони.
        const exact = new Map();
        if ((await auth.getSession()).data?.session) {
          try { for (const r of await call(client.rpc('my_exact_spot_locations'))) exact.set(r.spot_id, r); }
          catch { /* точки показуються зонами */ }
        }
        const photoUrl = path => client.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
        return rows.map(row => toPilotSpot(row, feedback, photoUrl, reviewsUnavailable, exact.get(row.id)));
      },
      // lat/lng = null — місце не змінювали (сервер лишає старе).
      updatePilotSpot: (id, input) => call(client.rpc('update_pilot_spot', {
        point_id: id, new_title: input.title, new_district: input.district, new_lat: input.lat ?? null, new_lng: input.lng ?? null,
        new_source: input.source, new_connector: input.connector, new_power_kw: input.powerKw, new_price: input.pricePerKwh,
        new_devices: input.devices, new_opens: input.schedule.from, new_closes: input.schedule.to,
      })),
      setPilotSpotPaused: (id, paused) => call(client.rpc('set_pilot_spot_paused', { point_id: id, is_paused: paused })),
      setPilotSpotSchedule: (id, { weekdays, days }) => call(client.rpc('set_pilot_spot_schedule', { point_id: id, weekdays, days })),
      listDaysOff: async id => (await call(client.from('pilot_spot_days_off').select('day').eq('spot_id', id))).map(r => r.day),
      pilotAvailability: (id, from, to) => call(client.rpc('pilot_spot_availability', { point_id: id, from_day: from, to_day: to })),
      uploadSpotPhoto: async (path, blob) => {
        const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
        if (error) throw fail(error);
      },
      removeSpotPhoto: async path => {
        const { error } = await client.storage.from(PHOTO_BUCKET).remove([path]);
        if (error) throw fail(error);
      },
      setPilotSpotPhotos: (id, paths) => call(client.rpc('set_pilot_spot_photos', { point_id: id, paths })),
      requestSpotReview: id => call(client.rpc('request_spot_review', { point_id: id })),
      listMyChats: () => call(client.rpc('list_my_chats')),
      submitReport: ({ targetType, targetId, reason, details, bookingId }) => call(client.rpc('submit_report', {
        target_type: targetType, target_id: String(targetId), reason, details: details ?? '', booking_id: bookingId ?? null,
      })),
      markBookingRead: id => call(client.rpc('mark_booking_read', { booking: id })),
      // Realtime: RLS гарантує, що подію отримають лише учасники. Повертає функцію відписки.
      subscribeToChat(bookingId, onInsert) {
        const channel = client.channel(`chat-${bookingId}-${crypto.randomUUID()}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'booking_messages', filter: `booking_id=eq.${bookingId}` },
            payload => onInsert(payload.new))
          .subscribe();
        return () => { client.removeChannel(channel); };
      },
      // ✓✓: подія, коли хтось у цьому чаті позначив його прочитаним (RLS — лише учасники).
      subscribeToReads(bookingId, onChange) {
        const channel = client.channel(`reads-${bookingId}-${crypto.randomUUID()}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_reads', filter: `booking_id=eq.${bookingId}` },
            payload => onChange(payload.new))
          .subscribe();
        return () => { client.removeChannel(channel); };
      },
      // «Друкує…»: приватний broadcast-канал chat:<id>, без запису в базу.
      openTypingChannel(bookingId, onTyping) {
        const channel = client.channel(`chat:${bookingId}`, { config: { private: true, broadcast: { self: false } } })
          .on('broadcast', { event: 'typing' }, ({ payload }) => onTyping(payload?.user_id))
          .subscribe();
        return {
          sendTyping: userId => { channel.send({ type: 'broadcast', event: 'typing', payload: { user_id: userId } }).catch?.(() => {}); },
          close: () => { client.removeChannel(channel); },
        };
      },
      listChatReads: id => call(client.from('booking_reads').select('user_id,last_read_at').eq('booking_id', id)),
      subscribeToNotifications(userId, onInsert) {
        const channel = client.channel(`notices-${userId}-${crypto.randomUUID()}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'booking_notifications', filter: `recipient_id=eq.${userId}` },
            payload => onInsert(payload.new))
          .subscribe();
        return () => { client.removeChannel(channel); };
      },
      savePushSubscription: sub => call(client.rpc('save_push_subscription', {
        sub_endpoint: sub.endpoint, sub_p256dh: sub.keys?.p256dh, sub_auth: sub.keys?.auth,
      })),
      ownsPushSubscription: async endpoint =>
        (await call(client.from('push_subscriptions').select('id').eq('endpoint', endpoint).limit(1))).length > 0,
      deletePushSubscription: endpoint => call(client.rpc('delete_push_subscription', { sub_endpoint: endpoint })),
      archivePilotSpot: id => call(client.rpc('archive_pilot_spot', { point_id: id })),
      // Повертає id нової точки: форма одразу додає до неї фото й робочі дні.
      publishPilotSpot: async (input, uid) => (await call(client.from('pilot_spots').insert({
        owner_id: uid, title: input.title, district: input.district, lat: input.lat, lng: input.lng,
        source: input.source, connector: input.connector, power_kw: input.powerKw,
        price_per_kwh: input.pricePerKwh, devices: input.devices, opens: input.schedule.from, closes: input.schedule.to,
        // Лише заповнені поля опису: без них точка додається й на базі до міграції 202611200001.
        ...Object.fromEntries(Object.entries(detailsToColumns(input.details)).filter(([, v]) => v !== null)),
      }).select('id').single()))?.id,
      updatePilotSpotForm: (id, details) => {
        const c = detailsToColumns(details);
        return call(client.rpc('update_pilot_spot_form', {
          point_id: id, new_description: c.description, new_ses_type: c.ses_type, new_ses_power_kw: c.ses_power_kw,
          new_has_evse: c.has_evse, new_parking_type: c.parking_type,
        }));
      },
      // Ім'я, прізвище, телефон і фото господаря (users змінює лише ця серверна функція).
      setMyHostContact: ({ firstName, lastName, phone, avatarPath }) => call(client.rpc('set_my_host_contact', {
        new_first_name: firstName, new_last_name: lastName, new_phone: phone, new_avatar_path: avatarPath,
      })),
      photoUrl: path => client.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl,
      updatePilotSpotDetails: (id, details) => {
        const c = detailsToColumns(details);
        return call(client.rpc('update_pilot_spot_details', {
          point_id: id, new_install_year: c.install_year, new_voltage_v: c.voltage_v, new_inverter: c.inverter,
          new_storage_kwh: c.storage_kwh, new_charging_terms: c.charging_terms, new_has_wifi: c.has_wifi,
          new_territory: c.territory, new_can_leave_car: c.can_leave_car,
        }));
      },
      setMyContactChannels: ids => call(client.rpc('set_my_contact_channels', { channels: ids })),
      // Картка господаря: телефон і email у ній лише для самого господаря й гостя з підтвердженим бронюванням.
      pilotSpotHostCard: async id => toHostCard((await call(client.rpc('pilot_spot_host_card', { point_id: id })))[0],
        path => client.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl),
      // Решті увійшлих — на запит: лише обрані господарем канали, з денним лімітом (міграція 202611240004).
      revealHostContacts: async id => {
        const row = (await call(client.rpc('reveal_host_contacts', { point_id: id })))?.[0];
        return { phone: row?.phone ?? null, email: row?.email ?? null, limited: Boolean(row?.limited) };
      },
      listPilotBookings: () => call(client.rpc('list_my_pilot_bookings')),
      // Адмінпанель: кожна функція admin_* на сервері спершу перевіряє, що викликає адміністратор.
      admin: {
        overview: () => call(client.rpc('admin_overview')),
        listReports: (includeClosed = false) => call(client.rpc('admin_list_reports', { include_closed: includeClosed })),
        resolveReport: (id, decision, note = '') => call(client.rpc('admin_resolve_report', { report_id: id, decision, note })),
        // Сховати точку чи заблокувати людину за скаргою й закрити скаргу — одна транзакція на сервері.
        actOnReport: (id, act, note) => call(client.rpc('admin_act_on_report', { report_id: id, act, note })),
        listSpots: () => call(client.rpc('admin_list_spots')),
        setSpotHidden: (id, hide, reason = '') => call(client.rpc('admin_set_spot_hidden', { point_id: id, hide, reason })),
        setSpotVerified: (id, verified) => call(client.rpc('admin_set_spot_verified', { point_id: id, verified })),
        listUsers: (search = '') => call(client.rpc('admin_list_users', { search })),
        setUserStatus: (id, status, note = '') => call(client.rpc('admin_set_user_status', { target: id, new_status: status, note })),
        setHostVerified: (id, verified) => call(client.rpc('admin_set_host_verified', { target: id, verified })),
        listBookings: (problemsOnly = true) => call(client.rpc('admin_list_bookings', { problems_only: problemsOnly })),
        cancelBooking: (id, note = '') => call(client.rpc('admin_cancel_booking', { booking_id: id, note })),
        listSyncRuns: () => call(client.rpc('admin_list_sync_runs')),
        listActions: () => call(client.rpc('admin_list_actions')),
      },
      listNotifications: () => call(client.from('booking_notifications').select('*').order('created_at', { ascending: false }).limit(100)),
      readNotification: id => call(client.from('booking_notifications').update({ read_at: new Date().toISOString() }).eq('id', id)),
      listMessages: async id => (await call(client.from('booking_messages').select('*').eq('booking_id', id).order('created_at', { ascending: false }).limit(500))).reverse(),
      sendMessage: message => call(client.from('booking_messages').insert(message)),
      listReviews: id => call(client.from('booking_reviews').select('*').eq('booking_id', id).order('created_at')),
      sendReview: review => call(client.from('booking_reviews').insert(review)),
      completeBooking: id => call(client.rpc('complete_pilot_booking', { booking: id })),
      requestPilotBooking: (id, { date, start, hours, device }) => call(client.rpc('request_pilot_booking', {
        point_id: id, requested_day: date, starts: start, hours, requested_device: device,
      })),
      respondPilotBooking: (id, status) => call(client.rpc('respond_to_pilot_booking', { booking_id: id, decision: status })),
      signInWithGoogle: () => signInWithGoogle(auth),
      emailCodes: supabaseConfig.emailCodes !== false,
      onUser(cb) {
        auth.onAuthStateChange((event, session) => {
          if (event === 'TOKEN_REFRESHED') return;
          // Не кличемо Supabase всередині колбека: supabase-js тримає там блокування сесії.
          setTimeout(() => cb(session?.user ? toUser(session.user) : null), 0);
        });
      },
      async signUpWithPassword(email, password, names = {}) {
        const v = checkedCredentials({ email, password, ...names }, { signup: true });
        const data = await call(auth.signUp({ email: v.email, password: v.password,
          options: { data: { first_name: v.firstName, last_name: v.lastName } } }));
        if (data.user?.identities?.length === 0) throw fail(null, 'auth/email-already-in-use');
        if (!data.session) throw fail(null, 'auth/email-not-confirmed');
        return data;
      },
      async signInWithPassword(email, password) {
        const v = checkedCredentials({ email, password });
        return call(auth.signInWithPassword(v));
      },
      // Performs a server request; never trust a locally decoded token as identity proof.
      async verifyUser() {
        const { user } = await call(auth.getUser());
        if (!user) throw fail(null, 'auth/invalid-credential');
        const [account, isAdmin] = await Promise.all([
          call(client.from('users').select('status, first_name, last_name, email').eq('id', user.id).single()),
          // Лише щоб показати посилання на адмінпанель; кожну адмінську дію сервер перевіряє сам.
          call(client.rpc('is_admin')).then(Boolean, () => false),
        ]);
        if (account.status !== 'active') throw fail(null, 'auth/account-disabled');
        return {
          ...toUser(user),
          firstName: account.first_name,
          lastName: account.last_name,
          email: account.email ?? user.email,
          isAdmin,
        };
      },
      sendLoginCode: (email) => call(auth.signInWithOtp({ email, options: { shouldCreateUser: true } })),
      verifyLoginCode: (email, code) => call(auth.verifyOtp({ email, token: code, type: 'email' })),
      sendResetCode: (email) => call(auth.resetPasswordForEmail(email)),
      async resetPassword(email, code, newPassword) {
        await call(auth.verifyOtp({ email, token: code, type: 'recovery' }));
        await call(auth.updateUser({ password: newPassword }));
      },
      signOut: () => call(auth.signOut()),
      // select('*'): телефон з'являється після міграції 202611200001, вхід працює і без неї.
      loadProfile: (uid) => call(client.from('profiles').select('*').eq('id', uid).maybeSingle()),
      savePhone: (uid, phone) => call(client.from('profiles').update({ phone }).eq('id', uid)),
      saveProfile: (uid, { name, role }) => call(client.from('profiles').upsert({ id: uid, name, role })),

      // Історія: по 50 останніх, новіші першими. Postgres віддає numeric рядком — перетворюємо на числа.
      async loadHistory(uid) {
        const [searches, charges] = await Promise.all([
          call(client.from('search_history').select('kind, value, created_at')
            .eq('user_id', uid).order('created_at', { ascending: false }).limit(50)),
          call(client.from('charge_history').select('spot_id, spot_title, district, kwh, total, charged_at')
            .eq('user_id', uid).order('charged_at', { ascending: false }).limit(50)),
        ]);
        return { searches, charges: charges.map((c) => ({ ...c, kwh: Number(c.kwh), total: Number(c.total) })) };
      },
      addSearch: (uid, { kind, value }) => call(client.from('search_history').insert({ user_id: uid, kind, value })),
      removeSearch: (uid, { kind, value }) =>
        call(client.from('search_history').delete().eq('user_id', uid).eq('kind', kind).eq('value', value)),
      clearSearches: (uid) => call(client.from('search_history').delete().eq('user_id', uid).eq('kind', 'query')),
      addCharge: (uid, { spot_id, spot_title, district, kwh, total }) =>
        call(client.from('charge_history').insert({ user_id: uid, spot_id, spot_title, district, kwh, total })),
    };
  } catch {
    return null;
  }
}


