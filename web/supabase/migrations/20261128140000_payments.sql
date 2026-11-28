-- Payments: only the Next.js server may turn a hold into an order.
--
-- The server proves itself with a shared key kept in Supabase Vault
-- ('checkout_server_key') and in the server's CHECKOUT_SERVER_KEY env var.
-- Browsers never see it, so they can no longer call confirm_order directly
-- and skip paying. Create the Vault entry once per project:
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'checkout_server_key');
--   select decrypted_secret from vault.decrypted_secrets where name = 'checkout_server_key';

create or replace function public._check_server(p_key text)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  want text;
begin
  select decrypted_secret into want from vault.decrypted_secrets where name = 'checkout_server_key';
  if want is null or p_key is null or p_key <> want then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;

-- What this buyer's live holds cost, in paise, priced from the events table.
-- Used by the server before it creates a Razorpay order.
create or replace function public.quote_hold(p_server_key text, p_event text, p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  h text := public._holder_hash(p_token);
  ev public.events;
  n int;
  sub int;
  until timestamptz;
begin
  perform public._check_server(p_server_key);
  select * into ev from public.events where id = p_event;
  if not found then
    raise exception 'Unknown event';
  end if;
  select count(*), sum((ev.prices->>vs.category)::int), min(ss.held_until)
    into n, sub, until
  from public.seat_states ss
  join public.venue_sections vs
    on vs.venue_id = ev.venue_id
   and ss.seat_index >= vs.seat_start
   and ss.seat_index < vs.seat_start + vs.seat_count
  where ss.event_id = p_event and ss.status = 2 and ss.holder_hash = h and ss.held_until > now();
  if n = 0 then
    return jsonb_build_object('seats', 0, 'amount_paise', 0, 'held_until', null);
  end if;
  return jsonb_build_object(
    'seats', n,
    'amount_paise', (sub + round(n * 30 * 1.18)::int) * 100,
    'held_until', until,
    'title', ev.title);
end $$;

create unique index orders_payment_ref_key on public.orders (payment_ref);

drop function public.confirm_order(text, uuid, jsonb, text, text, text, text);

-- Turn this buyer's held seats into an order once the server has verified
-- the payment. p_amount_paid (paise) must match the price of the seats.
create or replace function public.confirm_order(
  p_server_key text, p_event text, p_token uuid, p_seats jsonb,
  p_name text, p_email text, p_phone text, p_payment_ref text, p_amount_paid int
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  h text := public._holder_hash(p_token);
  ev public.events;
  idx int[];
  n int;
  v_locked int;
  seats_out jsonb;
  sub int;
  fee int;
  v_id text := 'TIX-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));
  created timestamptz := now();
  existing text;
begin
  perform public._check_server(p_server_key);
  -- the same payment confirmed twice (double click, retry): hand back the order
  select id into existing from public.orders where payment_ref = p_payment_ref and holder_hash = h;
  if existing is not null then
    return public._order_json(existing);
  end if;
  if length(trim(p_name)) < 2 or p_email !~ '^\S+@\S+\.\S+$' or length(regexp_replace(p_phone, '\D', '', 'g')) < 10 then
    raise exception 'Check your name, email and phone number';
  end if;
  select * into ev from public.events where id = p_event;
  if not found then
    raise exception 'Unknown event';
  end if;

  select array_agg((e->>'index')::int) into idx from jsonb_array_elements(p_seats) e;
  n := coalesce(cardinality(idx), 0);
  if n not between 1 and 10 or (select count(distinct x) from unnest(idx) x) <> n then
    raise exception 'Choose between 1 and 10 seats';
  end if;

  select count(*) into v_locked from (
    select 1 from public.seat_states
    where event_id = p_event and seat_index = any (idx)
      and status = 2 and holder_hash = h and held_until > now()
    for update
  ) t;
  if v_locked <> n then
    -- a concurrent confirm of this same payment may have just finished
    select id into existing from public.orders where payment_ref = p_payment_ref and holder_hash = h;
    if existing is not null then
      return public._order_json(existing);
    end if;
    raise exception 'Your hold expired. Pick your seats again.';
  end if;

  select jsonb_agg(jsonb_build_object(
           'index', (e->>'index')::int,
           'id', e->>'id',
           'label', e->>'label',
           'category', vs.category,
           'price', (ev.prices->>vs.category)::int
         ) order by (e->>'index')::int),
         sum((ev.prices->>vs.category)::int)
    into seats_out, sub
  from jsonb_array_elements(p_seats) e
  join public.venue_sections vs
    on vs.venue_id = ev.venue_id
   and (e->>'index')::int >= vs.seat_start
   and (e->>'index')::int < vs.seat_start + vs.seat_count;

  fee := round(n * 30 * 1.18);
  if p_amount_paid is distinct from (sub + fee) * 100 then
    raise exception 'The amount paid doesn''t match these seats';
  end if;

  insert into public.orders (id, event_id, holder_hash, seats, subtotal, fees, total, name, email, phone, payment_ref, created_at)
  values (v_id, p_event, h, seats_out, sub, fee, sub + fee, trim(p_name), trim(p_email), trim(p_phone), p_payment_ref, created);

  update public.seat_states
     set status = 1, order_id = v_id, held_until = null, updated_at = now()
   where event_id = p_event and seat_index = any (idx);

  return public._order_json(v_id);
end $$;

revoke execute on function public._check_server(text) from public, anon, authenticated;
revoke execute on function public.quote_hold(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.confirm_order(text, text, uuid, jsonb, text, text, text, text, int) from public, anon, authenticated;
-- The server calls these with the publishable key, so anon may execute them;
-- the Vault key check inside is what keeps browsers out.
grant execute on function public.quote_hold(text, text, uuid) to anon;
grant execute on function public.confirm_order(text, text, uuid, jsonb, text, text, text, text, int) to anon;
