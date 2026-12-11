-- Wally migration 004: Receipt Split
-- Run once in Supabase → SQL Editor on a project that already ran schema.sql
-- and migrations 002–003. Safe to re-run. Only adds new tables; nothing that
-- exists today is changed.
--
-- people          who you split receipts with ("Me" is created automatically)
-- receipt_types   Grocery, Cafe, … — each can point at the expense category
--                 your own share is saved under
-- receipt_vendors shops and cafes you've bought from
-- receipts        one row per split receipt, with everyone's share
-- receipt_items   its lines: items, delivery, service, tax, tips, discounts

create table if not exists public.people (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  is_me      boolean not null default false,
  sort_order integer not null default 0,
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

-- At most one "Me" per user.
create unique index if not exists people_one_me_idx on public.people (user_id) where is_me;

create table if not exists public.receipt_types (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  emoji       text not null default '🧾',
  category_id uuid, -- expense category for your own share
  sort_order  integer not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id)
);

create table if not exists public.receipt_vendors (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  type_id      uuid,
  last_used_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name),
  foreign key (type_id, user_id) references public.receipt_types (id, user_id) on delete set null (type_id)
);

create table if not exists public.receipts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type_id      uuid,
  vendor_id    uuid,
  vendor_name  text check (char_length(vendor_name) <= 60),
  purchased_on date not null default current_date,
  total        numeric(12, 2) not null check (total >= 0),
  -- [{ "person_id": uuid, "name": text, "amount": number }]
  shares       jsonb not null default '[]'::jsonb,
  expense_id   uuid references public.expenses (id) on delete set null,
  note         text check (char_length(note) <= 200),
  created_at   timestamptz not null default now(),
  unique (id, user_id),
  foreign key (type_id, user_id) references public.receipt_types (id, user_id) on delete set null (type_id),
  foreign key (vendor_id, user_id) references public.receipt_vendors (id, user_id) on delete set null (vendor_id)
);

create index if not exists receipts_user_date_idx on public.receipts (user_id, purchased_on desc);

create table if not exists public.receipt_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  receipt_id uuid not null,
  position   integer not null default 0,
  kind       text not null default 'item'
             check (kind in ('item', 'delivery', 'service', 'tax', 'tip', 'fee', 'discount')),
  name       text not null check (char_length(name) between 1 and 80),
  amount     numeric(12, 2) not null, -- negative for discounts
  person_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (receipt_id, user_id) references public.receipts (id, user_id) on delete cascade
);

create index if not exists receipt_items_receipt_idx on public.receipt_items (receipt_id, position);

-- ─── Row Level Security ──────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['people', 'receipt_types', 'receipt_vendors', 'receipts', 'receipt_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())',
      t
    );
  end loop;
end $$;
