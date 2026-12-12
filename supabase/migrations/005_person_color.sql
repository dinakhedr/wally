-- Wally: a colour of your choice for each person you split receipts with.
-- Safe to run more than once. Changes nothing else; people without a colour keep the automatic one.
alter table public.people add column if not exists color text;
