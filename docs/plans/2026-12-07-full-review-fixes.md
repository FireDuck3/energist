# Виправлення за повним ревю (пункти 1–7) — план

> **Для агентів:** обов'язковий підскіл — superpowers:subagent-driven-development або superpowers:executing-plans. Кроки — чекбокси `- [ ]`.

**Мета:** виправити сім підтверджених багів із ревю 2026-12-07: неправдива підказка про телефон, вічні чати, зависле «Завантаження точки…», вихід з акаунта при збої мережі, зрив входу через Google на повільному інтернеті, «відчинено зараз» не за Києвом, масове вимкнення станцій синхронізацією.

**Архітектура:** точкові правки в наявних модулях, без нових шарів. Одна нова міграція (чат), один новий файл тестів (`tests/pilot.test.js`). Кожне виправлення — окремий коміт з тестом.

**Стек:** ванільні ES-модулі без збірки, тести в браузері (`tests/runner.js`, `tests/index.html`), Supabase (PostgreSQL + RLS), Node-скрипт синхронізації (тестується в тому ж браузерному раннері).

**Спец:** ревю в чаті сесії 2026-12-07, розділ «Найважливіше» (пункти 1–7).

## Загальні правила

- Гілка `fix/full-review` від `main` (уже створена). У `main` не пушимо.
- Повідомлення комітів — українською, як в історії (`fix: …`), з рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Увесь новий текст в інтерфейсі — через `t()`, переклад — рядок у `js/i18n/en.js` (тест `i18n-dictionary` ловить пропуски).
- Міграцію з задачі 2 треба виконати в Supabase → SQL Editor **до** мерджу в `main` (сайт деплоїться одразу після пушу в `main`).
- Новий тестовий файл додати в список у `tests/index.html` (рядок 23).
- Python і Node на машині не в PATH. Тести запускаються так: `py tests/serve.py 8420` у фоні, потім `bash tests/run-headless.sh`. Очікуваний результат: `PASS N/N`. Правки файлів — інструментом Edit, не скриптами.

## Що найімовірніше зламається (Review Focus)

1. Користувач поза Україною (UTC+1, UTC−5) відкриває карту: «Відчинено» має рахуватися за Києвом. Тест у задачі 6 задає `now` в UTC.
2. Ранок, перехід на літній чи зимовий час: `kyivNow` бере зону з `Intl`, тест на 29 жовтня (уже UTC+2) це покриває.
3. Синхронізація при першому запуску (база порожня): поріг не повинен блокувати, бо попередніх станцій 0. Тест у задачі 7.
4. Google-вхід, коли код уже використаний (оновили сторінку): `exchangeCodeForSession` повертає помилку, показується вікно з помилкою, а не демо. Наявний тест `oauth` плюс тест у задачі 5.
5. Pending-бронювання, слот якого ще в майбутньому: чат мусить лишатися відкритим. Тест у задачі 2.

---

### Задача 1: підказка про телефон у профілі

**Файли:**
- Змінити: `js/views/profile.js:147`, `js/i18n/en.js:887`
- Тест: `tests/profile.test.js`

Поведінку визначає SQL `reveal_host_contacts` (202611240004): телефон бачать гості з бронюванням завжди, а решта тих, хто увійшов, кнопкою «Показати контакти», якщо господар обрав дзвінок, Telegram, Viber чи WhatsApp. Політика конфіденційності (`js/privacy-policy.js:121`, `:127`) уже пише правильно, її не чіпаємо.

- [ ] **Крок 1.** Тест у `tests/profile.test.js`: після рендеру профілю текст біля поля телефону не містить «лише гості» і містить «Показати контакти».
- [ ] **Крок 2.** Запустити, переконатися, що тест падає.
- [ ] **Крок 3.** Замінити рядок на `t('Бачать гості з бронюванням, а якщо ви обрали дзвінок чи месенджер — і всі, хто увійшов на сайт, кнопкою «Показати контакти».')`. В `en.js` замінити старий ключ новим: `'Guests with a booking can see it, and if you chose calls or a messenger, so can anyone signed in, via “Show contacts”.'`
- [ ] **Крок 4.** Запустити тести: `PASS`.
- [ ] **Крок 5.** Коміт `fix(profile): правдива підказка, хто бачить телефон`.

### Задача 2: чат закривається для забутих pending і confirmed

**Файли:**
- Створити: `supabase/migrations/202612070001_chat_close_stale.sql`
- Змінити: `js/chat-view-model.js:72-85` (`chatClosed`)
- Тест: `tests/chat-view-model.test.js:73`

Нове правило, однакове в SQL і JS: declined і cancelled закриті одразу. pending, confirmed і completed закриваються через `CHAT_OPEN_DAYS_AFTER` (14) днів після кінця слоту за Києвом. Якщо слот не розпарсився, чат лишається відкритим, як зараз.

- [ ] **Крок 1.** Змінити тест на рядку 76 і додати новий:
  - `chatClosed(b('pending', '2026-10-01 12:00:00'), NOW)` і те саме для `'confirmed'` дорівнюють `true` (якщо `NOW` у фікстурі пізніше 15 жовтня; інакше взяти слот на 20 днів раніше `NOW`);
  - pending і confirmed зі слотом, що закінчується через день після `NOW`, дають `false`.
- [ ] **Крок 2.** Запустити, переконатися, що тест падає.
- [ ] **Крок 3.** У `chatClosed` прибрати `if (booking.status !== 'completed') return false;`, щоб межа 14 днів діяла для pending, confirmed і completed. Оновити коментар над функцією.
- [ ] **Крок 4.** Міграція: `create or replace function public.booking_chat_open(booking uuid)` з тією самою сигнатурою, `security definer set search_path = ''`, тілом
  ```sql
  select exists (select 1 from public.pilot_bookings b where b.id = booking
    and b.status in ('pending', 'confirmed', 'completed')
    and upper(b.slot) + interval '14 days' > (now() at time zone 'Europe/Kyiv'));
  ```
  і тими самими `revoke`/`grant`, що й у 202611240008. Коментар зверху: що змінилось і що число збігається з `CHAT_OPEN_DAYS_AFTER`.
- [ ] **Крок 5.** Запустити тести: `PASS`.
- [ ] **Крок 6.** Коміт `fix(chats): чат закривається через 14 днів після слоту і для pending/confirmed`.

### Задача 3: сторінка точки не зависає на «Завантаження точки…»

**Файли:**
- Змінити: `js/pilot.js:38-67` (`refresh`), `js/pilot.js:93`
- Створити тест: `tests/pilot.test.js` (і додати `'pilot'` у `tests/index.html`)

**Інтерфейси:** `createPilot(session, store, { notifications })` — як є. Тест підставляє фейки: `session = { getState, ready: Promise, service, onChange? }` (подивитися в `pilot.js`, які методи сесії викликаються при створенні) і `store = { getState: () => ({ pilotReady }), setPilotSpots(list) }`.

- [ ] **Крок 1.** Тести в `tests/pilot.test.js`:
  - `listPilotSpots` кидає помилку, `pilotReady === false` → після `await pilot.refresh()` (або після `session.ready`) `setPilotSpots` викликано з `[]`;
  - сесія без сервісу (`service: null`, `ready` вже резолвлено) → після `session.ready` `setPilotSpots([])` викликано;
  - `listPilotSpots` кидає, але `pilotReady === true` → `setPilotSpots` не викликано (старі точки не стираємо).
- [ ] **Крок 2.** Запустити, переконатися, що тести падають.
- [ ] **Крок 3.** У `refresh`:
  - на рядку 40, коли сервісу немає і `!store.getState().pilotReady`, викликати `store.setPilotSpots([])` перед `return`;
  - після гілки `points.status === 'fulfilled'` додати: якщо `points.status === 'rejected'` і `!pilotReady`, викликати `store.setPilotSpots([])`;
  - прибрати недосяжний `catch`-блок (або лишити тільки для синхронних винятків, з коментарем).
  - Зважати на `setInterval` у рядку 94: тест не повинен залежати від нього.
- [ ] **Крок 4.** Запустити тести: `PASS`.
- [ ] **Крок 5.** Коміт `fix(pilot): точки позначаються завантаженими, навіть коли Supabase недоступний`.

### Задача 4: збій мережі під час перевірки користувача — не вихід з акаунта

**Файли:**
- Змінити: `js/auth.js:103-110`
- Тест: `tests/auth.test.js`

Правило: коди `auth/network-request-failed` і `auth/unknown` вважаються тимчасовими. `verifyUser` повторюється ще двічі з паузами `retryMs` і `retryMs * 3`. Інші коди (`auth/account-disabled`, `auth/invalid-credential`) одразу дають `signedOut`, як зараз. Якщо після повторів збій лишився, поведінка як зараз: `signedOut` з кодом помилки. Перевірку `seq !== userSeq` робити після кожної паузи.

- [ ] **Крок 1.** Тести (фейк отримує `verifyUser` з лічильником невдач):
  - дві мережеві помилки, потім успіх → `status === 'signedIn'`, `verifyUser` викликано 3 рази;
  - `{ code: 'auth/account-disabled' }` → одразу `signedOut` з цим кодом, виклик лише один;
  - три мережеві помилки підряд → `signedOut`, `error === 'auth/network-request-failed'`.
- [ ] **Крок 2.** Запустити, переконатися, що тести падають.
- [ ] **Крок 3.** Реалізувати повтори в `onUser`, з паузою через наявний `delay`.
- [ ] **Крок 4.** Запустити тести: `PASS`.
- [ ] **Крок 5.** Коміт `fix(auth): тимчасовий збій перевірки користувача не розлогінює`.

### Задача 5: обмін Google-коду поза 8-секундним таймаутом

**Файли:**
- Змінити: `js/supabase.js:119-122`, `js/auth.js:85-95`, `js/app.js:228-229`
- Тест: `tests/auth.test.js`

**Інтерфейси:**
- `loadSupabase()` повертає сервіс, у якому `oauthResult` — це **Promise** `{ returned, error }`, без `await` усередині лоадера: `const oauthResult = finishGoogleOAuth(auth);`.
- `createSession`: після `Promise.race([loadService(), timeout])` виконати `service.oauthResult = await Promise.race([Promise.resolve(service.oauthResult ?? { returned: false, error: null }), delay(oauthTimeoutMs).then(() => ({ returned: true, error: 'auth/oauth-failed' }))])`, і лише потім `service.onUser(...)`. Новий параметр `oauthTimeoutMs = 30000` у других аргументах `createSession`.
- `app.js:229` лишається `session.service?.oauthResult`, бо на момент `session.ready` там уже значення. Перевірити це і не міняти, якщо так.

- [ ] **Крок 1.** Тести:
  - `loadService` повертає сервіс за 1 мс, `oauthResult` резолвиться через 30 мс, `timeoutMs: 10` → статус **не** `unavailable`, а `session.service.oauthResult` дорівнює `{ returned: true, error: null }`;
  - `oauthResult` ніколи не резолвиться, `oauthTimeoutMs: 10` → `service.oauthResult.error === 'auth/oauth-failed'`, `onUser` все одно підписано.
- [ ] **Крок 2.** Запустити, переконатися, що тести падають.
- [ ] **Крок 3.** Реалізувати за інтерфейсом вище.
- [ ] **Крок 4.** Запустити тести, зокрема `oauth` і `third-party`: `PASS`.
- [ ] **Крок 5.** Коміт `fix(auth): обмін Google-коду не впирається в таймаут завантаження`.

### Задача 6: «Відчинено зараз» за Києвом, з паузою і вихідними

**Файли:**
- Змінити: `js/filters.js:32-35` (`isOpenAt`), `js/views/map.js:42-46` (`openingLine`), `js/views/spot.js:169-170`
- Тест: `tests/filters.test.js:9-10, 38-41`

**Інтерфейси:** `isOpenAt(spot, date) → boolean` — та сама сигнатура. Тіло: `false`, якщо `spot.paused` або `isoWeekday(kyivNow(date).day)` входить у `spot.closedWeekdays ?? []`, інакше перевірка розкладу за `kyivNow(date).minutes`. Імпорт `kyivNow`, `isoWeekday` з `./calendar.js` (calendar не імпортує filters, тож циклу немає).

- [ ] **Крок 1.** У тестах замінити `noon` і `late` на UTC: `new Date('2026-10-29T10:00:00Z')` (12:00 Київ) і `new Date('2026-10-29T19:00:00Z')` (21:00 Київ). Додати тести:
  - `isOpenAt({ ...s(), paused: true }, noon) === false`;
  - `isOpenAt({ ...s(), closedWeekdays: [4] }, noon) === false` (29.10.2026 — четвер);
  - `new Date('2026-10-29T06:30:00Z')` (08:30 Київ при розкладі з 08:00) дає `true` незалежно від поясу браузера.
- [ ] **Крок 2.** Запустити, переконатися, що нові тести падають.
- [ ] **Крок 3.** Реалізувати `isOpenAt`. У `map.js` `openingLine` і в `spot.js:169-170` брати текст і клас з `availabilityLabel(spot, now)` (`state === 'open'` → `open-now`, інакше `muted`). Так покажуться ще й «На паузі» та «Сьогодні вихідний». У `spot.js` додати `availabilityLabel` до імпорту з `../host-profile.js`; невикористаний імпорт `isOpenAt` прибрати.
- [ ] **Крок 4.** Запустити тести: `PASS`.
- [ ] **Крок 5.** Коміт `fix(filters): «відчинено зараз» за київським часом, з паузою і вихідними`.

### Задача 7: синхронізація не вимикає станції через биту відповідь

**Файли:**
- Змінити: `scripts/sync-stations/sync.js:9`, `:54-80`
- Тест: `tests/stations-sync.test.js`

**Інтерфейси:** `export const MIN_YIELD = 0.5;` і `export const MIN_YIELD_BASELINE = 20;` у `sync.js`. Правило: після `listActive()`, для кожного джерела з `succeeded` порахувати `prev`, тобто кількість активних записів, у чиїх `sources` є це джерело, і `got`, тобто кількість станцій у `collected` з `s.source === name` (перевірити в `normalize.js`, що це поле так зветься). Якщо `prev >= MIN_YIELD_BASELINE` і `got < prev * MIN_YIELD`, прибрати джерело з `succeeded` і записати `r.error = 'підозріло мало станцій: ${got} з ${prev}'`. Тоді `touchable` не чіпає записи цього джерела. Нові станції все одно upsert-яться. Перевірку робити одразу після наявного `listActive()`, до розрахунку `touchable`.

- [ ] **Крок 1.** Тести:
  - у базі 30 активних OSM-записів, OSM віддав 1 станцію → `db.deactivated` і `db.missed` порожні для OSM-записів, `out.results.osm.error` містить «підозріло мало», `out.ok === false`;
  - база порожня, джерела віддали по 1 станції → `ok === true` (поріг не діє без бази);
  - у базі 30, прийшло 20 → звичайна поведінка, зайві 10 отримують `missed_runs`.
- [ ] **Крок 2.** Запустити, переконатися, що тести падають.
- [ ] **Крок 3.** Реалізувати за інтерфейсом вище.
- [ ] **Крок 4.** Запустити тести: `PASS`.
- [ ] **Крок 5.** Коміт `fix(sync): не вимикати станції, коли джерело віддало підозріло мало`.

### Задача 8: фінальна перевірка

- [ ] Повний прогін `bash tests/run-headless.sh` дає `PASS N/N`, де N > 384.
- [ ] Ручна перевірка в прев'ю (`py tests/serve.py 8420`): карта показує «Відчинено до…» або «Сьогодні вихідний», профіль показує нову підказку, сторінка `#/spot/<випадковий-uuid>` при вимкненій мережі не висить вічно.
- [ ] Скіл `code-review` по всій гілці.
- [ ] Нагадати користувачу виконати `202612070001_chat_close_stale.sql` у Supabase до мерджу.
