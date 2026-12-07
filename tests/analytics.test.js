import { test, eq } from './runner.js';
import { cleanLocation, resetAnalyticsConsent } from '../js/analytics.js';

test('cleanLocation: id бронювань, точок і чатів не потрапляють в аналітику', () => {
  eq(cleanLocation('https://wattway.onrender.com/#/chats/3f1c2a9e-1b2c-4d5e-8f90-123456789abc'), 'https://wattway.onrender.com/#/chats/:id');
  eq(cleanLocation('https://wattway.onrender.com/#/spot/42?x=1'), 'https://wattway.onrender.com/#/spot/:id');
  eq(cleanLocation('https://wattway.onrender.com/charging-stations/kyiv/?utm=1#/map'), 'https://wattway.onrender.com/charging-stations/kyiv/#/map');
});

test('resetAnalyticsConsent: збережену згоду стерто — сайт спитає знову', () => {
  localStorage.setItem('wattway-analytics-consent', 'granted');
  resetAnalyticsConsent();
  eq(localStorage.getItem('wattway-analytics-consent'), null);
});
