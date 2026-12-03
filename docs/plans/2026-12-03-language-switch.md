# Перемикач мови UA / ENG — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** перемикач UA | EN у шапці; шлях журі й кабінет господаря показуються англійською.

**Architecture:** модуль `js/i18n.js` з `t()`, де ключ — сама українська фраза; англійський словник `js/i18n/en.js`;
нема перекладу — показуємо українську. Зміна мови перемальовує шапку, вкладки, футер і поточний маршрут.

**Tech Stack:** ванільний JS (ES-модулі), без збірки; браузерні тести `tests/*.test.js` через `tests/runner.js`.

**Spec:** `docs/specs/2026-12-03-language-switch-design.md`

## Global Constraints

- Мови: `'uk'` (за замовчуванням) і `'en'`. Ключ `localStorage`: `wattway-lang`. Інше значення в сховищі → `'uk'`.
- Локалі дат: `uk` → `'uk-UA'`, `en` → `'en-GB'`.
- `t()` викликається лише під час малювання/виклику функції, ніколи при імпорті модуля (константи `MODES`, `NAV`, `SOURCES`… лишаються українськими, перекладаються в місці показу).
- Неперекладена фраза = українська фраза; ніколи `undefined`, порожньо чи ключ.
- Плейсхолдери — `{name}`; однаковий набір у ключі й перекладі.
- Наявні тести не змінюються і проходять (українська за замовчуванням). Тест, що ставить `'en'`, повертає `'uk'` у `finally`.
- Тон англійської — простий і дружній, як українська. Гривня — `UAH`, кВт·год — `kWh`.
- Запуск тестів: сервер `py tests/serve.py 8420` (preview «wattway»), потім `bash tests/run-headless.sh` → `PASS n/n`.
- Нові тестові файли додаються в масив у `tests/index.html`.

## Review Focus

- Перемикання на сторінці з відкритою модалкою (бронювання, «Додати розетку») — модалка не ламається і не дублюється; закривається разом зі сторінкою або лишається як була. → Task 2, ручна перевірка.
- Перемикання на карті — карта перемальовується без помилок у консолі, фільтри (`store.filters`) зберігаються. → Task 2, Task 7.
- Числа з множиною (0, 1, 2, 5, 11, 21) англійською: `1 spot`, `2 spots`, `21 spots`. → Task 1, тест `tPlural`.
- Заблокований `localStorage` (приватний режим) — перемикач працює в межах сесії, без винятків. → Task 1, тест з `storage = null`.
- Українська фраза змінилась у коді, а словник ні → тест словника падає з назвою ключа. → Task 3.

---

### Task 1: Ядро i18n

**Files:**
- Create: `js/i18n.js`, `js/i18n/en.js`, `tests/i18n.test.js`
- Modify: `tests/index.html` (додати `'i18n'`)

**Interfaces:**
- Produces:
  - `createI18n({ storage, dict }) → { getLang(), setLang(lang), onLangChange(fn) → unsubscribe, t(text, params?), tPlural(n, forms), locale() }` — фабрика для тестів.
  - Модуль також експортує готовий екземпляр з `safeLocalStorage()` (з `store.js`) і `EN`: `export const { getLang, setLang, onLangChange, t, tPlural, locale } = createI18n(...)`.
  - `js/i18n/en.js`: `export const EN = { 'укр фраза': 'English', 'точку|точки|точок': ['spot', 'spots'] }`.
  - `tPlural(n, [one, few, many])` повертає лише слово (без числа), як нинішній `plural`.

- [ ] **Step 1: Тести** у `tests/i18n.test.js` (кожен створює свій `createI18n` з `memoryStorage()` і маленьким `dict`):
  - `t` в `uk` повертає ключ; в `en` — переклад; в `en` без перекладу — ключ.
  - `t('Привіт, {name}', { name: 'Оля' })` → `'Привіт, Оля'` (uk) і `'Hi, Оля'` (en, dict `{'Привіт, {name}': 'Hi, {name}'}`).
  - `tPlural` в `uk` для n = 1, 2, 5, 11, 21 → `точку, точки, точок, точок, точку`; в `en` → `spot, spots, spots, spots, spots` (en: `n === 1 ? one : other`).
  - `tPlural` в `en` без перекладу → українська форма.
  - `setLang('en')` пише `'en'` у сховище; новий `createI18n` з тим самим сховищем стартує в `'en'`; значення `'fr'` у сховищі → `'uk'`; `setLang('fr')` ігнорується.
  - `onLangChange` викликається один раз на справжню зміну, не викликається при `setLang` тієї самої мови, відписка працює.
  - `storage: null` → `setLang('en')` не кидає, `getLang()` → `'en'`.
  - `locale()` → `'uk-UA'` / `'en-GB'`.
- [ ] **Step 2:** запустити тести — падають (модуля нема).
- [ ] **Step 3:** реалізувати `js/i18n.js`, порожній `EN = {}` в `js/i18n/en.js`. `ui.js` `plural` лишається і делегує на ту ж українську логіку (не дублювати правило).
- [ ] **Step 4:** тести — `PASS`.
- [ ] **Step 5:** commit `feat(i18n): ядро перекладу з українською фразою як ключем`.

### Task 2: Перемикач у шапці й перемальовування

**Files:**
- Modify: `js/app.js` (`renderHeader`, нова `renderFooter`, підписка `onLangChange`), `js/router.js` (`startRouter` повертає `{ refresh }`), `index.html` (футер → порожній `<footer id="site-footer" class="site-footer">`), `css/styles.css` (стиль `.lang-switch`)
- Test: `tests/router.test.js` (новий; додати в `tests/index.html`)

**Interfaces:**
- Consumes: `getLang, setLang, onLangChange, t` з Task 1.
- Produces: `startRouter(...) → { refresh() }` — заново викликає cleanup і view поточного шляху без зміни `location.hash` і без прокрутки нагору.

- [ ] **Step 1: Тест** `router.test.js`: `refresh()` викликає cleanup попереднього view і view поточного маршруту ще раз (лічильники), hash не змінюється.
- [ ] **Step 2:** тест падає.
- [ ] **Step 3:** `router.js` — винести тіло `handle` в `render({ scroll })`, `refresh` = `render({ scroll: false })`.
- [ ] **Step 4:** `app.js`:
  - у `header-right` перед блекаутом — `h('div', { class: 'segmented lang-switch', role: 'group', 'aria-label': t('Мова') }, ...)` з двома кнопками `UA` / `EN`, `aria-pressed`, клік → `setLang`.
  - усі тексти шапки, меню акаунта, вкладок (`t(label)` з `NAV`, `t(MODES[m].label)`, `t(MODES[m].short)`) — через `t`.
  - футер малюється з JS (`renderFooter`) з тими ж посиланнями й класами, що зараз в `index.html`.
  - `onLangChange(() => { document.documentElement.lang = getLang() === 'en' ? 'en' : 'uk'; document.title = t('WattWay — енергетичний Airbnb'); renderHeader(); renderTabbar(); renderFooter(); router.refresh(); })`; те саме для `lang`/`title` при старті.
  - відкриті модалки (`.modal-overlay`) при зміні мови закриваються — вони належать старій сторінці (додати в `ui.js` `closeAllModals()`, викликати перед `refresh`).
- [ ] **Step 5:** тести — `PASS`; у браузері (preview «wattway») перемикач видно на ширині 1280 і 375, клік змінює `html[lang]`, помилок у консолі нема.
- [ ] **Step 6:** commit `feat(i18n): перемикач UA | EN у шапці`.

### Task 3: Спільні хелпери й тест словника

**Files:**
- Modify: `js/ui.js` (`formatDate`, `monthLabel`, `stars`, `openModal` aria-label), `js/views/map.js:100` і `js/views/spot.js:94` (локаль дат → `locale()`), `js/trust.js`, `js/map-filters.js` (`plural` → `tPlural` + `t`)
- Create: `tests/i18n-dictionary.test.js` (додати в `tests/index.html`)

**Interfaces:**
- Consumes: `t, tPlural, locale` (Task 1).

- [ ] **Step 1: Тести словника** `i18n-dictionary.test.js`:
  - «кожен ключ EN є в коді»: `fetch('/js/')` і `fetch('/js/views/')` (лістинг `serve.py`), зібрати всі `*.js`, склеїти текст; для звичайного ключа — шукати підрядок ключа; для ключа з `|` — кожну частину. Падає зі списком відсутніх ключів.
  - «плейсхолдери збігаються»: для кожного рядкового перекладу множина `{…}` ключа = множина `{…}` перекладу.
  - «переклади не порожні»: кожне значення — непорожній рядок або масив з 2 непорожніх рядків.
- [ ] **Step 2: Тести хелперів** у `tests/ui.test.js`: `formatDate('2026-10-30')` → `'30 жов'` (uk), `'30 Oct'` (en); `stars(4.5, 3)` en містить `4.5`, uk — `4,5`; `stars(0)` en → `new`.
- [ ] **Step 3:** тести падають.
- [ ] **Step 4:** реалізувати; короткі місяці en — з `Intl.DateTimeFormat('en-GB', { month: 'short' })`. Додати переклади в `EN`.
- [ ] **Step 5:** `PASS`; commit `feat(i18n): дати, рейтинг і множина мовою інтерфейсу`.

### Task 4: Шлях гостя — головна, карта, точка, бронювання

**Files:**
- Modify: `js/views/landing.js`, `js/views/map.js`, `js/map-filters.js`, `js/views/search-box.js`, `js/stations.js`, `js/views/spot.js`, `js/views/booking.js`, `js/booking-errors.js`, `js/pricing.js` (лише тексти), `js/views/hidden-notice.js`, `js/views/report.js`, `js/views/bell.js`, `js/notifications.js`, `js/geolocate.js`, `js/data.js` (лише місця показу — див. нижче), `js/i18n/en.js`
- Test: `tests/landing.test.js`, `tests/spot.test.js` (додати по одному тесту в `en`)

- [ ] **Step 1: Тести:** `landing.test.js` — у `en` головна містить `t(MODES.guest.cta)`-переклад і жодного кириличного символу в `root.textContent`, крім імен з демо-даних (перевірка: `/[а-яіїєґ]/i` не знаходиться). `spot.test.js` — у `en` сторінка засіяної точки `Сонячний дах Олега` показує англійську назву.
- [ ] **Step 2:** тести падають.
- [ ] **Step 3:** обгорнути видимі тексти цих файлів у `t()` / `tPlural()` у місці показу. Демо-дані: `t(spot.name)`, `t(spot.description)`, `t(review.text)`, `t(SOURCES[x].label)`, `t(DEVICES[i].label)`, `t(CONNECTORS[c])`, `t(SES_TYPES[x])` у views; імена людей (`Олег`, `Максим`) — транслітерацією в словнику (`'Олег': 'Oleh'`). Точки з Supabase (створені користувачами, публічні станції) не перекладаються.
- [ ] **Step 4:** заповнити `EN` для всіх обгорнутих фраз.
- [ ] **Step 5:** `PASS` (усі тести, включно зі словником); commit `feat(i18n): головна, карта, точка й бронювання англійською`.

### Task 5: Вхід і реєстрація

**Files:**
- Modify: `js/views/auth-page.js`, `js/views/auth-modal.js`, `js/auth-forms.js`, `js/auth.js` (повідомлення помилок), `js/validate.js` (повідомлення полів входу/профілю), `js/credentials.js`, `js/oauth.js` (тексти, якщо є), `js/i18n/en.js`
- Test: `tests/auth-page.test.js` (один тест в `en`)

- [ ] **Step 1: Тест:** у `en` сторінка `#/login` не містить кирилиці; помилка `'auth/email-rate-limit'` в `en` — англійською.
- [ ] **Step 2:** падає.
- [ ] **Step 3:** обгорнути; помилки, що зберігаються в стані сесії як рядок, перекладати в місці показу (`t(state.error)`), не при створенні — щоб зміна мови перекладала вже показану помилку.
- [ ] **Step 4:** `EN`; `PASS`; commit `feat(i18n): вхід і реєстрація англійською`.

### Task 6: Кабінет господаря

**Files:**
- Modify: `js/views/host.js`, `js/views/bookings.js`, `js/validate.js` (`validateSpotForm`), `js/calendar.js`, `js/views/host-contacts.js`, `js/photos.js`, `js/host-profile.js` (`на WattWay з …` → через `locale()` і `t('на WattWay з {date}')`), `js/i18n/en.js`
- Test: `tests/validate.test.js`, `tests/host-profile.test.js` (по тесту в `en`)

- [ ] **Step 1: Тести:** `validateSpotForm({})` в `en` повертає англійські повідомлення (жодної кирилиці); `host-profile` у `en` → `on WattWay since October 2026` для дати жовтня 2026.
- [ ] **Step 2:** падають.
- [ ] **Step 3:** обгорнути всі видимі тексти перелічених файлів; `validate.js` перекладає при виклику функції (повідомлення не зберігаються).
- [ ] **Step 4:** `EN`; `PASS`; commit `feat(i18n): кабінет господаря англійською`.

### Task 7: Перевірка в браузері

- [ ] **Step 1:** `bash tests/run-headless.sh` → `PASS n/n`.
- [ ] **Step 2:** preview «wattway», `EN`: пройти сценарій пітчу з README (головна → карта → блекаут → точка → бронювання → «Я ділюсь енергією» → «Додати розетку»), на 1280 і 375. Записати кожен кириличний фрагмент поза свідомо відкладеними екранами і перекласти.
- [ ] **Step 3:** перемкнути на карті з активним фільтром — фільтр лишився, помилок у консолі нема; перемкнути з відкритою модалкою бронювання — модалка закрилась, сторінка англійською.
- [ ] **Step 4:** README — короткий розділ «Мови»: як додати переклад (`t('фраза')` + рядок у `js/i18n/en.js`), що тест словника ловить загублені ключі.
- [ ] **Step 5:** commit `docs: як перекладати нові тексти`.
