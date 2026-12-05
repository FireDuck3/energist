begin;
-- Доповнення до 202612050001_person_names.sql (перевірка після беты 2026-12-05):
--  * «Д‘Артаньян», «Мар`яна», «Олекса́ндр», «José» з окремим наголосом не мають відхилятися —
--    перед перевіркою ім'я нормалізуємо, як normalizePersonName у js/credentials.js;
--  * Google: якщо given_name після чистки порожнє (напр., «⁸»), беремо full_name/name, а не одразу «Користувач».

-- NFC, без знаків наголосу (U+0300–U+036F), рідкісні апострофи ‘ ` ´ ʻ → ', пробіли й табуляції — один пробіл
-- (перенесення рядка лишається — і не пройде is_person_name).
create function public.normalize_person_name(value text) returns text
language sql immutable set search_path = '' as $$
 select btrim(regexp_replace(
  translate(regexp_replace(normalize(coalesce(value, ''), NFC), '[̀-ͯ]', '', 'g'), '‘`´ʻ', repeat('''', 4)),
  '[ \t ]+', ' ', 'g'));
$$;

-- Як cleanPersonName у js/credentials.js: сторонні символи геть, нормалізація, з літери, до 60 символів.
create or replace function public.clean_person_name(value text) returns text
language sql immutable set search_path = '' as $$
 select btrim(left(regexp_replace(public.normalize_person_name(
  regexp_replace(regexp_replace(coalesce(value, ''), '[[:space:]]', ' ', 'g'), '[^A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ ''’ʼ‘`´ʻ.̀-ͯ-]', '', 'g')),
  '^[^A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ]+', ''), 60));
$$;

create or replace function public.sync_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_value text; last_value text;
begin
  if TG_OP = 'INSERT' then
    if NEW.raw_app_meta_data->>'provider' = 'google' then
      -- Provider metadata is optional: mononymous Google users have no surname.
      first_value := coalesce(
        nullif(public.clean_person_name(NEW.raw_user_meta_data->>'given_name'), ''),
        nullif(public.clean_person_name(NEW.raw_user_meta_data->>'full_name'), ''),
        nullif(public.clean_person_name(NEW.raw_user_meta_data->>'name'), ''),
        'Користувач');
      last_value := public.clean_person_name(NEW.raw_user_meta_data->>'family_name');
    else
      first_value := public.normalize_person_name(NEW.raw_user_meta_data->>'first_name');
      last_value := public.normalize_person_name(NEW.raw_user_meta_data->>'last_name');
      -- Older clients collect names after signup.
      if first_value = '' and last_value = '' then
        first_value := 'Користувач';
      elsif char_length(first_value) not between 1 and 60 or char_length(last_value) not between 1 and 60
         or not public.is_person_name(first_value) or not public.is_person_name(last_value) then
        raise exception 'First and last names must be 1 to 60 letters' using errcode = '23514';
      end if;
    end if;
    insert into public.users(id, first_name, last_name, email, registered_at)
      values(NEW.id, first_value, last_value, lower(btrim(NEW.email)), NEW.created_at);
  else
    update public.users set email = lower(btrim(NEW.email)) where id = NEW.id;
  end if;
  return NEW;
end;
$$;
revoke all on function public.sync_auth_user() from public;

create or replace function public.set_my_host_contact(new_first_name text, new_last_name text, new_phone text, new_avatar_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
 f text := public.normalize_person_name(new_first_name);
 l text := public.normalize_person_name(new_last_name);
 prefix text := auth.uid()::text || '/avatar/';
begin
 if me is null or not public.account_is_active() then
  raise exception 'Sign-in required' using errcode = '42501';
 end if;
 if char_length(f) not between 1 and 60 or char_length(l) not between 1 and 60
  or not public.is_person_name(f) or not public.is_person_name(l) then
  raise exception 'Invalid name' using errcode = '22023';
 end if;
 if new_avatar_path is not null and (left(new_avatar_path, length(prefix)) <> prefix or new_avatar_path like '%..%') then
  raise exception 'Invalid avatar path' using errcode = '22023';
 end if;
 update public.profiles set phone = new_phone, avatar_path = new_avatar_path where id = me;
 if not found then raise exception 'Profile required' using errcode = '22023'; end if;
 update public.users set first_name = f, last_name = l where id = me;
end;
$$;
revoke all on function public.set_my_host_contact(text,text,text,text) from public, anon;
grant execute on function public.set_my_host_contact(text,text,text,text) to authenticated;
commit;
