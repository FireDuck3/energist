import { test, eq } from './runner.js';
import { render } from '../js/views/chats.js';
import { setLang } from '../js/i18n.js';

const CYR = /[А-Яа-яІіЇїЄєҐґ]/;
const cyrWords = (s) => s.match(/\S*[А-Яа-яІіЇїЄєҐґ]+\S*/g)?.join(' ') ?? '';
const visible = (root) => [root.textContent, ...[...root.querySelectorAll('[aria-label],[placeholder]')]
  .map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('placeholder') ?? ''}`)].join(' ');
const session = (status) => ({ getState: () => ({ status, user: { uid: 'me' } }), subscribe: () => () => {}, requireAuth() {} });
const pilot = (chats) => ({ chats: () => chats, chatsReady: () => true, subscribe: () => () => {}, refresh: async () => {} });

function show(params, status, chats) {
  const root = document.createElement('div');
  const cleanup = render(params, root, null, session(status), null, pilot(chats));
  const text = visible(root);
  cleanup();
  return text;
}

test('чати англійською: список, пошук і порожні стани без кирилиці', () => {
  const chat = { id: 'c1', counterpart_name: 'Olia', spot_title: 'Solar roof', last_message_body: 'Hi', last_message_at: null, unread_count: 0 };
  setLang('en');
  try {
    for (const [label, text] of [
      ['список', show({}, 'signedIn', [chat])],
      ['без імені й точки', show({}, 'signedIn', [{ ...chat, counterpart_name: '', spot_title: '' }])],
      ['порожньо', show({}, 'signedIn', [])],
      ['чат не знайдено', show({ id: 'zzz' }, 'signedIn', [chat])],
      ['без входу', show({}, 'signedOut', [])],
    ]) eq(CYR.test(text), false, `${label}: ${cyrWords(text)}`);
  } finally { setLang('uk'); }
});

test('відкрита розмова англійською: шапка, меню, кнопки, відгук і системні події без кирилиці', async () => {
  const msgs = [{ id: 'm1', booking_id: 'c1', author_id: 'other', body: 'Hi', created_at: '2026-11-18T10:00:00Z' }];
  const service = {
    listMessages: async () => ({ data: msgs, error: null }), listReviews: async () => [], listChatReads: async () => null,
    sendMessage: async () => ({ error: null }), sendReview: async () => {}, markBookingRead: async () => {},
    subscribeToChat: () => () => {}, subscribeToReads: () => () => {}, openTypingChannel: () => ({ send() {}, close() {} }),
  };
  const s = { ...session('signedIn'), service };
  setLang('en');
  try {
    // Слот — завтра: чат закривається через 14 днів після слоту, тож стала дата з часом «зачинила» б розмову.
    const tomorrow = new Date(Date.now() + 86400000);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(tomorrow);
    const dayLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short' }).format(tomorrow);
    for (const [status, me] of [['pending', 'host'], ['completed', 'guest']]) {
      const chat = { id: 'c1', owner_id: 'host', guest_id: 'guest', status, counterpart_name: '', spot_title: '', slot: `["${day} 10:00:00","${day} 12:00:00")`,
        created_at: '2026-11-17T09:00:00Z', status_changed_at: '2026-11-17T10:00:00Z', unread_count: 0 };
      const root = document.createElement('div');
      const cleanup = render({ id: 'c1' }, root, null, { ...s, getState: () => ({ status: 'signedIn', user: { uid: me } }) }, null, { ...pilot([chat]), act: async () => {} });
      await new Promise((r) => setTimeout(r, 100));
      const text = visible(root).replace(/\bHi\b/g, '');
      cleanup();
      eq(CYR.test(text), false, `${status}: ${cyrWords(text)}`);
      const expected = status === 'pending' ? ['Booking participant', 'Chat menu', 'Open spot', 'Report', 'Confirm', 'Decline', 'Awaiting confirmation', `${dayLabel}, 10:00–12:00`, 'Message…']
        : ['Booking completed — leave a review', 'Rate the charge', 'How did it go?', 'Leave a review', 'Booking request sent'];
      eq(expected.filter((x) => !text.includes(x)), [], status);
    }
  } finally { setLang('uk'); }
});

test('чат у фоновій вкладці не позначає повідомлення прочитаними, доки вкладку не відкрили', async () => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(Date.now() + 86400000));
  const chat = { id: 'c1', owner_id: 'host', guest_id: 'me', status: 'confirmed', counterpart_name: 'Оля', spot_title: 'Дах',
    slot: `["${day} 10:00:00","${day} 12:00:00")`, created_at: '2026-11-17T09:00:00Z', unread_count: 1 };
  let marks = 0;
  const service = {
    listMessages: async () => [{ id: 'm1', booking_id: 'c1', author_id: 'host', body: 'Привіт', created_at: new Date().toISOString() }],
    listReviews: async () => [], listChatReads: async () => null, markBookingRead: async () => { marks++; },
    subscribeToChat: () => () => {}, subscribeToReads: () => () => {}, openTypingChannel: () => ({ sendTyping() {}, close() {} }),
  };
  const s = { getState: () => ({ status: 'signedIn', user: { uid: 'me' } }), subscribe: () => () => {}, requireAuth() {}, service };
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  const root = document.createElement('div');
  let cleanup = () => {};
  try {
    cleanup = render({ id: 'c1' }, root, null, s, null, { ...pilot([chat]), act: async () => {} });
    await new Promise((r) => setTimeout(r, 50));
    eq(marks, 0, 'вкладка схована');
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 50));
    eq(marks, 1, 'вкладку відкрили');
  } finally {
    delete document.visibilityState;
    cleanup();
  }
});
