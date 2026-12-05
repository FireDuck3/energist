import { test, eq } from './runner.js';
import { validateCredentials, checkedCredentials, isPersonName, nameInitial } from '../js/credentials.js';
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
