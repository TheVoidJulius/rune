-- Stadia booking backend: seat availability, 10-minute seat holds and orders.
--
-- Browsers never write to tables directly. Every change goes through the
-- security-definer functions at the bottom, which take the buyer's private
-- holder token. Only sha256(token) is stored, so the public seat_states feed
-- never reveals a token that could confirm someone else's held seats.

-- ---------------------------------------------------------------- venues
create table public.venues (
  id text primary key,
  name text not null,
  seat_count int not null check (seat_count > 0)
);

-- Seat indexes are global per venue: sections are laid out back to back in
-- the order of web/public/models/stadium-layout.json.
create table public.venue_sections (
  venue_id text not null references public.venues on delete cascade,
  idx int not null,
  block text not null,
  category text not null check (category in ('Premium', 'Gold', 'Silver', 'Bronze')),
  seat_start int not null,
  seat_count int not null,
  primary key (venue_id, idx)
);

-- ---------------------------------------------------------------- events
create table public.events (
  id text primary key,
  venue_id text not null references public.venues,
  title text not null,
  starts_at timestamptz not null,
  venue_label text not null,
  prices jsonb not null, -- {"Premium": 4500, "Gold": 2500, ...} in rupees
  presold bytea not null, -- bit i set = seat i sold before launch (LSB first, like get_bit)
  on_sale boolean not null default true
);

-- One row per seat that is held or sold. A missing row means available.
create table public.seat_states (
  event_id text not null references public.events on delete cascade,
  seat_index int not null,
  status smallint not null check (status in (1, 2)), -- 1 sold, 2 held
  held_until timestamptz,
  holder_hash text,
  order_id text,
  updated_at timestamptz not null default now(),
  primary key (event_id, seat_index)
);

create table public.orders (
  id text primary key,
  event_id text not null references public.events,
  holder_hash text not null,
  seats jsonb not null,
  subtotal int not null,
  fees int not null,
  total int not null,
  name text not null,
  email text not null,
  phone text not null,
  payment_ref text not null,
  created_at timestamptz not null default now()
);
create index orders_holder_idx on public.orders (holder_hash, created_at desc);

-- ---------------------------------------------------------------- access
alter table public.venues enable row level security;
alter table public.venue_sections enable row level security;
alter table public.events enable row level security;
alter table public.seat_states enable row level security;
alter table public.orders enable row level security;

create policy "venues are public" on public.venues for select using (true);
create policy "sections are public" on public.venue_sections for select using (true);
create policy "events are public" on public.events for select using (true);
create policy "seat states are public" on public.seat_states for select using (true);
-- orders: no policies. Read them through my_orders() with your token.

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
-- newer projects don't grant table access to the API roles by default
grant select on public.venues, public.venue_sections, public.events, public.seat_states to anon, authenticated;

alter publication supabase_realtime add table public.seat_states;

-- ---------------------------------------------------------------- functions
create or replace function public._holder_hash(p_token uuid)
returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p_token::text, 'UTF8')), 'hex') $$;

-- Hold seats for 10 minutes. Replaces any other holds this buyer has for the
-- event. Returns {"taken": [...], "held_until": ...}: if "taken" is not empty,
-- nothing is held and those seats belong to someone else.
create or replace function public.hold_seats(p_event text, p_token uuid, p_seats int[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  h text := public._holder_hash(p_token);
  ev public.events;
  n_seats int;
  taken int[];
  v_until timestamptz := now() + interval '10 minutes';
begin
  if coalesce(cardinality(p_seats), 0) not between 1 and 10 then
    raise exception 'Choose between 1 and 10 seats';
  end if;
  select * into ev from public.events where id = p_event and on_sale;
  if not found then
    raise exception 'This event is not on sale';
  end if;
  select seat_count into n_seats from public.venues where id = ev.venue_id;

  delete from public.seat_states
  where event_id = p_event and status = 2 and holder_hash = h and seat_index <> all (p_seats);

  select coalesce(array_agg(s), '{}') into taken
  from unnest(p_seats) s
  where s < 0 or s >= n_seats or get_bit(ev.presold, s) = 1;
  if cardinality(taken) > 0 then
    return jsonb_build_object('taken', to_jsonb(taken), 'held_until', null);
  end if;

  -- The primary key serialises buyers: a seat held by someone else (and not
  -- expired) or sold is left alone by the conflict clause.
  insert into public.seat_states (event_id, seat_index, status, held_until, holder_hash)
  select p_event, s, 2, v_until, h from unnest(p_seats) s
  on conflict (event_id, seat_index) do update
    set held_until = excluded.held_until, holder_hash = excluded.holder_hash, updated_at = now()
    where public.seat_states.status = 2
      and (public.seat_states.holder_hash = excluded.holder_hash or public.seat_states.held_until < now());

  select coalesce(array_agg(s), '{}') into taken
  from unnest(p_seats) s
  where not exists (
    select 1 from public.seat_states x
    where x.event_id = p_event and x.seat_index = s and x.status = 2 and x.holder_hash = h
  );
  if cardinality(taken) > 0 then
    delete from public.seat_states where event_id = p_event and status = 2 and holder_hash = h;
    return jsonb_build_object('taken', to_jsonb(taken), 'held_until', null);
  end if;
  return jsonb_build_object('taken', '[]'::jsonb, 'held_until', v_until);
end $$;

create or replace function public.release_seats(p_event text, p_token uuid)
returns void language sql security definer set search_path = ''
as $$
  delete from public.seat_states
  where event_id = p_event and status = 2 and holder_hash = public._holder_hash(p_token)
$$;

-- Turn this buyer's held seats into an order. Prices come from the events
-- table, not from the browser. p_seats: [{"index": 123, "id": "...", "label": "..."}]
create or replace function public.confirm_order(
  p_event text, p_token uuid, p_seats jsonb,
  p_name text, p_email text, p_phone text, p_payment_ref text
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
begin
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

  insert into public.orders (id, event_id, holder_hash, seats, subtotal, fees, total, name, email, phone, payment_ref, created_at)
  values (v_id, p_event, h, seats_out, sub, fee, sub + fee, trim(p_name), trim(p_email), trim(p_phone), p_payment_ref, created);

  update public.seat_states
     set status = 1, order_id = v_id, held_until = null, updated_at = now()
   where event_id = p_event and seat_index = any (idx);

  return public._order_json(v_id);
end $$;

create or replace function public._order_json(p_order text)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'eventId', o.event_id, 'eventTitle', e.title, 'eventDate', e.starts_at,
    'venue', e.venue_label, 'seats', o.seats, 'subtotal', o.subtotal, 'fees', o.fees,
    'total', o.total, 'name', o.name, 'email', o.email, 'phone', o.phone,
    'paymentRef', o.payment_ref, 'createdAt', o.created_at)
  from public.orders o join public.events e on e.id = o.event_id
  where o.id = p_order
$$;

create or replace function public.my_orders(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(public._order_json(id) order by created_at desc), '[]'::jsonb)
  from public.orders where holder_hash = public._holder_hash(p_token)
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.hold_seats(text, uuid, int[]) to anon, authenticated;
grant execute on function public.release_seats(text, uuid) to anon, authenticated;
grant execute on function public.confirm_order(text, uuid, jsonb, text, text, text, text) to anon, authenticated;
grant execute on function public.my_orders(uuid) to anon, authenticated;
