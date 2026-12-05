begin;
-- Ім'я, прізвище й юзернейм — лише літери (латиниця, кирилиця) і пробіл, апостроф, дефіс, крапка між ними.
-- Баг беты 2026-12-05: юзернейм «⁸Марат Сельник» — у кружечку-аватарці показувалось «8».
-- Те саме правило на клієнті: isPersonName у js/credentials.js.

create function public.is_person_name(value text) returns boolean
language sql immutable set search_path = '' as $$
 select coalesce(value ~ '^[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ][A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ ''’ʼ.-]*$', false);
$$;

-- Прибирає зайві символи; порожній результат — коли літер не лишилось (тоді викликач ставить запасне ім'я).
create function public.clean_person_name(value text) returns text
language sql immutable set search_path = '' as $$
 select left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(value, ''),
  '[^A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ ''’ʼ.-]', '', 'g'),
  '^[^A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ]+', ''),
  '[[:space:]]+', ' ', 'g')), 60);
$$;

-- ---- Уже збережені імена: чистимо, інакше нові перевірки не дадуть оновити ці рядки ----
update public.users set first_name = coalesce(nullif(public.clean_person_name(first_name), ''), 'Користувач')
 where not public.is_person_name(first_name);
update public.users set last_name = public.clean_person_name(last_name)
 where last_name <> '' and not public.is_person_name(last_name);
update public.profiles set name = coalesce(nullif(public.clean_person_name(name), ''), 'Користувач')
 where not public.is_person_name(name);

alter table public.users add constraint users_first_name_chars check (public.is_person_name(first_name));
alter table public.users add constraint users_last_name_chars check (last_name = '' or public.is_person_name(last_name));
alter table public.profiles add constraint profiles_name_chars check (public.is_person_name(name));

-- ---- Реєстрація: Google-імена чистимо (вони не наші), email-реєстрація з поганим ім'ям — помилка ----
create or replace function public.sync_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_value text; last_value text;
begin
  if TG_OP = 'INSERT' then
    if NEW.raw_app_meta_data->>'provider' = 'google' then
      -- Provider metadata is optional: mononymous Google users have no surname.
      first_value := public.clean_person_name(coalesce(
        nullif(NEW.raw_user_meta_data->>'given_name', ''),
        nullif(NEW.raw_user_meta_data->>'full_name', ''),
        nullif(NEW.raw_user_meta_data->>'name', ''), ''));
      if first_value = '' then first_value := 'Користувач'; end if;
      last_value := public.clean_person_name(NEW.raw_user_meta_data->>'family_name');
    else
      first_value := btrim(coalesce(NEW.raw_user_meta_data->>'first_name', ''));
      last_value := btrim(coalesce(NEW.raw_user_meta_data->>'last_name', ''));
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

-- ---- Форма господаря: та сама перевірка, що й на клієнті ----
create or replace function public.set_my_host_contact(new_first_name text, new_last_name text, new_phone text, new_avatar_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
 f text := btrim(coalesce(new_first_name, ''));
 l text := btrim(coalesce(new_last_name, ''));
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
