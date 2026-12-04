-- Replace the source orders of a print-only consolidated invoice atomically.
-- The invoice number and issue date remain unchanged; totals and item snapshots are rebuilt.
create or replace function public.update_consolidated_invoice_orders(
  p_invoice_id uuid,
  p_order_ids uuid[],
  p_note text,
  p_expected_updated_at timestamptz
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.consolidated_invoices%rowtype;
  v_order_count integer;
  v_conflicting_order text;
begin
  select * into v_invoice
  from public.consolidated_invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Không tìm thấy đơn gộp' using errcode = 'P0002';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'Không thể sửa đơn gộp đã hủy' using errcode = 'P0001';
  end if;
  if v_invoice.updated_at is distinct from p_expected_updated_at then
    raise exception 'Đơn gộp đã được sửa ở nơi khác. Vui lòng tải lại trước khi lưu.' using errcode = 'P0001';
  end if;
  if p_order_ids is null
    or cardinality(p_order_ids) < 2
    or cardinality(p_order_ids) <> (select count(distinct order_id) from unnest(p_order_ids) as selected(order_id))
  then
    raise exception 'Cần chọn ít nhất 2 đơn hàng khác nhau' using errcode = 'P0001';
  end if;

  -- Lock every source order while validating and rebuilding the invoice.
  perform 1 from public.sales_orders
  where id = any(p_order_ids)
  order by id
  for update;

  select count(*) into v_order_count
  from public.sales_orders
  where id = any(p_order_ids);
  if v_order_count <> cardinality(p_order_ids) then
    raise exception 'Có đơn hàng không còn tồn tại' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.sales_orders
    where id = any(p_order_ids)
      and (status <> 'completed' or customer_id is distinct from v_invoice.customer_id
        or branch_id is distinct from v_invoice.branch_id)
  ) then
    raise exception 'Chỉ có thể chọn đơn đã hoàn thành, cùng khách hàng và chi nhánh' using errcode = 'P0001';
  end if;

  select source_order_no into v_conflicting_order
  from public.consolidated_invoice_orders
  where sales_order_id = any(p_order_ids)
    and consolidated_invoice_id <> p_invoice_id
  limit 1;
  if v_conflicting_order is not null then
    raise exception 'Đơn % đã nằm trong đơn gộp khác', v_conflicting_order using errcode = 'P0001';
  end if;

  delete from public.consolidated_invoice_orders
  where consolidated_invoice_id = p_invoice_id;

  insert into public.consolidated_invoice_orders (
    consolidated_invoice_id, sales_order_id, source_order_no, source_sold_at, source_total_amount
  )
  select p_invoice_id, id, order_no, sold_at, total_amount
  from public.sales_orders
  where id = any(p_order_ids);

  delete from public.consolidated_invoice_items
  where consolidated_invoice_id = p_invoice_id;

  insert into public.consolidated_invoice_items (
    consolidated_invoice_id, product_id, product_name, sku, unit_name,
    quantity, unit_price, discount_amount, line_total, sort_order
  )
  with grouped as (
    select
      case when i.product_id is not null
        then 'product:' || i.product_id::text || '|unit:' || coalesce(i.unit_name, '')
        else 'manual:' || coalesce(i.sku, '') || '|' || i.product_name || '|unit:' || coalesce(i.unit_name, '')
      end as group_key,
      min(i.product_id::text)::uuid as product_id,
      min(i.product_name) as product_name,
      min(i.sku) as sku,
      coalesce(min(i.unit_name), 'cái') as unit_name,
      sum(i.quantity) as quantity,
      sum(i.quantity * i.unit_price) as gross_amount,
      sum(i.discount_amount) as discount_amount,
      sum(case when i.line_total <> 0 then i.line_total
        else i.quantity * i.unit_price - i.discount_amount end) as line_total,
      min(o.sold_at) as first_sold_at,
      min(i.sort_order) as first_sort_order
    from public.sales_order_items i
    join public.sales_orders o on o.id = i.sales_order_id
    where o.id = any(p_order_ids)
    group by 1
  )
  select
    p_invoice_id, product_id, product_name, sku, unit_name,
    quantity, round(gross_amount / nullif(quantity, 0), 4), discount_amount, line_total,
    (row_number() over (order by first_sold_at, first_sort_order, group_key) - 1)::integer
  from grouped;

  update public.consolidated_invoices
  set subtotal = totals.subtotal,
      discount_amount = totals.discount_amount,
      shipping_fee = totals.shipping_fee,
      tax_amount = totals.tax_amount,
      total_amount = totals.total_amount,
      paid_amount = totals.paid_amount,
      note = nullif(btrim(p_note), '')
  from (
    select
      sum(subtotal) as subtotal,
      sum(discount_amount) as discount_amount,
      sum(shipping_fee) as shipping_fee,
      sum(tax_amount) as tax_amount,
      sum(total_amount) as total_amount,
      sum(paid_amount) as paid_amount
    from public.sales_orders
    where id = any(p_order_ids)
  ) totals
  where id = p_invoice_id;
end;
$$;

revoke all on function public.update_consolidated_invoice_orders(uuid, uuid[], text, timestamptz) from public, anon, authenticated;
grant execute on function public.update_consolidated_invoice_orders(uuid, uuid[], text, timestamptz) to service_role;
