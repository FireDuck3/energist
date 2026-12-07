-- Знахідки ревю 2026-12-07 (решта): бронювання точки на паузі й доступ заблокованого акаунта.

begin;

-- ---- 1. Точку на паузі не можна забронювати навіть «у гонці» ----
-- request_pilot_booking перевіряє paused без блокування: якщо господар ставить паузу в ту ж мить,
-- запит проскакував. Тригер уже блокує рядок точки (for share) — додаємо до його умови паузу,
-- тож пауза, що встигла закомітитись, відхиляє вставку.
-- Тіло — з 202611240001_admin.sql, додано лише «and not paused».
create or replace function public.require_active_pilot_spot() returns trigger
language plpgsql set search_path = '' as $$
begin
 perform 1 from public.pilot_spots
 where id = new.spot_id and archived_at is null and hidden_at is null and not owner_blocked and not paused for share;
 if not found then raise exception 'Point is no longer available' using errcode = '22023'; end if;
 return new;
end;
$$;

-- ---- 2. Заблокований акаунт із ще дійсним токеном не бачить точних адрес і своїх прихованих точок ----
-- Блокування забороняє нові входи, але виданий токен живе до години. Тіло — з 202611230001_spot_area.sql.
create or replace function public.my_exact_spot_locations()
returns table (spot_id uuid, lat numeric, lng numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.lat, s.lng
  from public.pilot_spots s
  where auth.uid() is not null and public.account_is_active()
    and (s.owner_id = auth.uid() or exists (
      select 1 from public.pilot_bookings b
      where b.spot_id = s.id and b.guest_id = auth.uid() and b.status in ('confirmed', 'completed')));
$$;
revoke all on function public.my_exact_spot_locations() from public, anon;
grant execute on function public.my_exact_spot_locations() to authenticated;

-- Політика — з 202611240001_admin.sql; власник бачить свої (приховані, архівні) точки лише з активним акаунтом.
-- (select …) — щоб функція рахувалась раз на запит, а не на кожен рядок.
-- Політика діє й для anon (карта без входу), а порядок обчислення умов Postgres не гарантує:
-- без права на виконання anon отримав би «permission denied» замість точок. Для anon auth.uid() — null,
-- тож функція просто повертає false.
grant execute on function public.account_is_active() to anon;
drop policy "Read pilot points" on public.pilot_spots;
create policy "Read pilot points" on public.pilot_spots for select to anon, authenticated
 using ((owner_id = auth.uid() and (select public.account_is_active()))
  or (archived_at is null and hidden_at is null and not owner_blocked
   and (not paused or public.has_active_pilot_booking(id))));

commit;
