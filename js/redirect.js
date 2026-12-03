// Сайт переїхав: стара адреса веде на нову з тією ж сторінкою (#/map, #/spot/… тощо).
// Окремий файл, а не вбудований <script>: Content-Security-Policy в index.html дозволяє лише скрипти сайту.
if (location.hostname === 'energist.onrender.com') location.replace('https://wattway.onrender.com/' + location.hash);

// Статичний вміст головної (для пошуковиків) не має блимати, коли відкривають сторінку застосунку (#/map тощо):
// клас ставиться до першого малювання, а CSS ховає .prerender.
if (location.hash && !/^#\/?$/.test(location.hash)) document.documentElement.classList.add('app-route');
