-- ============================================================
-- MommyOffice — mo_order_invoices (additive, S66 follow-up)
-- Run in: Supabase Dashboard -> SQL Editor  (BEFORE deploying the resume fix)
-- Does NOT alter mo_orders / mo_enrollments / mo_users / mo_business_settings.
-- ============================================================
-- Every QPay invoice ever created for an order. The resume page used to OVERWRITE
-- mo_orders.qpay_invoice_id, so a payment made on the earlier invoice became invisible
-- to /api/qpay/check. Now old invoices are kept and all of them are checked.
create table if not exists mo_order_invoices (
  id                uuid        primary key default gen_random_uuid(),
  order_id          uuid        not null references mo_orders(id) on delete cascade,
  qpay_invoice_id   text        not null,
  created_at        timestamptz not null default now(),
  unique (order_id, qpay_invoice_id)
);

create index if not exists mo_order_invoices_order_idx on mo_order_invoices(order_id);

alter table mo_order_invoices enable row level security;

create policy "Service role full access to order_invoices"
  on mo_order_invoices for all
  using (auth.jwt() ->> 'role' = 'service_role');

-- Verify: select * from mo_order_invoices limit 5;
