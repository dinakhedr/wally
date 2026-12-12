-- Wally migration 006: item quantities and splitting an item by units
-- Run once in Supabase → SQL Editor, after 004_receipts.sql. Safe to re-run.
-- Only adds two columns; nothing that exists today is changed.
--
-- quantity      how many units a receipt line covers (6 juices), null = 1
-- person_units  how many of those units each ticked person had, in the same
--               order as person_ids (you 4, Rana 2); null = split equally

alter table public.receipt_items add column if not exists quantity numeric(10, 3);
alter table public.receipt_items add column if not exists person_units numeric[];
