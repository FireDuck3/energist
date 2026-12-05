import { test, eq } from './runner.js';
import { validateCredentials, checkedCredentials, isPersonName, nameInitial, normalizePersonName, cleanPersonName } from '../js/credentials.js';
const valid = { email: '  Name@Example.com ', password: 'password8', firstName: ' Олена ', lastName: ' Коваль ' };
test('signup normalizes identity without modifying password', () => {
  const r = validateCredentials(valid, { signup: true });
  eq(r.ok, true);
  eq(r.value, { email: 'name@example.com', password: 'password8', firstName: 'Олена', lastName: 'Коваль' });
});
test('signup rejects missing names, control characters and password boundaries', () => {
  for (const patch of [{ firstName: '' }, { lastName: '' }, { firstName: 'a'.repeat(61) }, { lastName: 'a\nb' }, { password: '1234567' }, { password: 'a'.repeat(129) }, { email: 'invalid' }]) {
    eq(validateCredentials({ ...valid, ...patch }, { signup: true }).ok, false);
  }
});
test('signup rejects digits, superscripts and symbols in names', () => {
  for (const patch of [{ firstName: '⁸Марат' }, { firstName: 'Марат8' }, { lastName: 'Коваль😀' }, { lastName: '-Коваль' }, { firstName: '.' }]) {
    eq(validateCredentials({ ...valid, ...patch }, { signup: true }).ok, false);
  }
});
test('isPersonName: letters, spaces, apostrophes, hyphens and dots', () => {
  for (const ok of ['Олена', "Мар'яна", 'Мар’яна', 'Анна-Марія', 'Jean Luc', 'J. R.', 'Łukasz', 'Ґудзь', 'Їжак']) eq([ok, isPersonName(ok)], [ok, true]);
  for (const bad of ['', ' ', '⁸Марат', 'Марат 2', '@user', '-Ann', 'Ann!', 'a\nb']) eq([bad, isPersonName(bad)], [bad, false]);
});
test('normalizePersonName: other apostrophes become an ASCII one, stress marks are dropped, letters stay', () => {
  eq(normalizePersonName('Д‘Артаньян'), "Д'Артаньян");
  eq(normalizePersonName('Мар`яна'), "Мар'яна");
  eq(normalizePersonName('Мар´яна'), "Мар'яна");
  eq(normalizePersonName('Олекса́ндр'), 'Олександр'); // наголос
  eq(normalizePersonName('José'), 'José'); // NFD → NFC, буква не губиться
  eq(normalizePersonName('Їжак Йосип'), 'Їжак Йосип'); // ї та й не розкладаються
  eq(normalizePersonName('  Анна   Марія '), 'Анна Марія');
});
test('isPersonName accepts names after normalization', () => {
  for (const ok of ['Д‘Артаньян', 'Мар`яна', 'Олекса́ндр', 'José']) eq([ok, isPersonName(ok)], [ok, true]);
});
test('signup stores the normalized name', () => {
  eq(validateCredentials({ ...valid, firstName: 'Олекса́ндр', lastName: 'Д‘Артаньян' }, { signup: true }).value,
    { email: 'name@example.com', password: 'password8', firstName: 'Олександр', lastName: "Д'Артаньян" });
});
test('normalizePersonName keeps line breaks, so they stay invalid; cleanPersonName turns them into spaces', () => {
  eq(isPersonName('Анна\tМарія'), true);
  eq(isPersonName('Анна\nМарія'), false);
  eq(cleanPersonName('Анна\nМарія'), 'Анна Марія');
});
test('cleanPersonName: name from Google becomes a valid one (or empty)', () => {
  eq(cleanPersonName('Марат 2 😀 Сельник'), 'Марат Сельник');
  eq(cleanPersonName('⁸Марат'), 'Марат');
  eq(cleanPersonName('محمد Smith'), 'Smith');
  eq(cleanPersonName('12'), '');
  eq(cleanPersonName('a'.repeat(59) + ' bc').length <= 60, true);
  eq(isPersonName(cleanPersonName('a'.repeat(59) + ' bc')), true);
});
test('nameInitial: first letter, not a stray symbol', () => {
  eq(nameInitial('⁸Марат Сельник'), 'М');
  eq(nameInitial('олена'), 'О');
  eq(nameInitial(''), '?');
  eq(nameInitial('123'), '?');
  eq(nameInitial(null), '?');
});
test('login accepts legacy passwords; validation fails before transport', () => {
  eq(validateCredentials({ email: 'a@b.ua', password: 'legacy' }).ok, true);
  let error;
  try { checkedCredentials({ email: 'bad', password: '' }); } catch (e) { error = e; }
  eq(error.code, 'auth/invalid-input');
});
test('normalizePersonName: вузькі й нерозривні пробіли — звичайний пробіл, невидимі символи — геть', () => {
  eq(normalizePersonName('Анна Марія'), 'Анна Марія');
  eq(normalizePersonName('Анна  Марія'), 'Анна Марія');
  eq(normalizePersonName('Мар​ат﻿'), 'Марат');
  eq(isPersonName('Анна Марія'), false); // розрив рядка — недопустимий
});
test('cleanPersonName: U+FEFF зникає, як у базі (там він не пробіл)', () => {
  eq(cleanPersonName('Марат﻿Сельник'), 'МаратСельник');
  eq(cleanPersonName('Марат Сельник'), 'Марат Сельник');
});
test('nameInitial: одна літера, навіть коли велика форма довша', () => {
  eq(nameInitial('ßtraße'), 'S');
  eq(nameInitial('⁸Марат'), 'М');
  eq(nameInitial(''), '?');
});
