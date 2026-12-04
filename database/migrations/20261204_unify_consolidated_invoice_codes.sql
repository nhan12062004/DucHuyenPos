-- Keep the already issued DHG codes and renumber legacy HDT invoices into
-- the next available DHG codes. Preserve old codes for printed-paper lookup.
begin;

lock table public.consolidated_invoices in access exclusive mode;

alter table public.consolidated_invoices
  add column if not exists previous_invoice_no text;

create unique index if not exists idx_consolidated_invoices_previous_invoice_no
  on public.consolidated_invoices(previous_invoice_no)
  where previous_invoice_no is not null;

do $$
begin
  if exists (
    select 1 from public.consolidated_invoices
    where invoice_no !~ '^(DHG|HDT)[0-9]+$'
  ) then
    raise exception 'Có mã đơn gộp khác DHG/HDT. Cần kiểm tra trước khi đổi mã.';
  end if;
end;
$$;

create temporary table consolidated_invoice_code_mapping on commit drop as
with highest_dhg as (
  select coalesce(max(substring(invoice_no from 4)::bigint), 0) as last_number
  from public.consolidated_invoices
  where invoice_no ~ '^DHG[0-9]+$'
), legacy as (
  select id, invoice_no as old_code,
    row_number() over (order by issued_at, created_at, id) as position
  from public.consolidated_invoices
  where invoice_no ~ '^HDT[0-9]+$'
)
select legacy.id, legacy.old_code,
  'DHG' || lpad((highest_dhg.last_number + legacy.position)::text, 7, '0') as new_code
from legacy cross join highest_dhg;

update public.consolidated_invoices as invoice
set previous_invoice_no = mapping.old_code,
    invoice_no = mapping.new_code
from consolidated_invoice_code_mapping as mapping
where invoice.id = mapping.id;

insert into public.activity_logs(action, entity_type, entity_id, description, metadata)
select 'renumber', 'consolidated_invoice', id,
  'Đã đổi mã đơn gộp ' || old_code || ' thành ' || new_code,
  jsonb_build_object(
    'old_invoice_no', old_code,
    'new_invoice_no', new_code,
    'actor_name', 'Hệ thống'
  )
from consolidated_invoice_code_mapping;

commit;
