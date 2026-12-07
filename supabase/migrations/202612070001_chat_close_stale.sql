-- Чат закривається і для забутих запитів та підтверджень.
-- Раніше (202611240008) у pending і confirmed писати можна було без кінця: господар не відповів,
-- слот давно минув, а гість і далі шле повідомлення й push. Тепер правило одне для pending,
-- confirmed і completed — ще 14 днів після кінця слоту (за Києвом); declined і cancelled — закриті.
-- Те саме правило — chatClosed у js/chat-view-model.js (CHAT_OPEN_DAYS_AFTER = 14).
create or replace function public.booking_chat_open(booking uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.pilot_bookings b where b.id = booking
  and b.status in ('pending', 'confirmed', 'completed')
  and upper(b.slot) + interval '14 days' > (now() at time zone 'Europe/Kyiv'));
$$;
revoke all on function public.booking_chat_open(uuid) from public, anon;
grant execute on function public.booking_chat_open(uuid) to authenticated;
