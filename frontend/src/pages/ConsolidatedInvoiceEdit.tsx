import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckSquare, Loader2, Save, Search, Square } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageLoader } from '../components/PageLoader';
import { consolidatedInvoicesService, type ConsolidatedInvoice } from '../services/consolidatedInvoicesService';

type OrderChoice = {
  id: string;
  orderNo: string;
  soldAt?: string | null;
  totalAmount: number;
  current: boolean;
};

function formatCurrency(value: number) {
  return Number(value ?? 0).toLocaleString('vi-VN');
}

function formatDateTime(value?: string | null) {
  if (!value) return '---';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

export function ConsolidatedInvoiceEdit() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<ConsolidatedInvoice | null>(null);
  const [choices, setChoices] = useState<OrderChoice[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!id) {
      setError('Thiếu mã đơn gộp.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    consolidatedInvoicesService.getOne(id)
      .then(async (detail) => {
        const available = await consolidatedInvoicesService.getEligible(detail.customer_id);
        if (!active) return;

        const currentChoices: OrderChoice[] = detail.consolidated_invoice_orders
          .filter((order) => Boolean(order.sales_order_id))
          .map((order) => ({
            id: order.sales_order_id!,
            orderNo: order.source_order_no,
            soldAt: order.sales_orders?.sold_at ?? order.source_sold_at,
            totalAmount: Number(order.sales_orders?.total_amount ?? order.source_total_amount ?? 0),
            current: true,
          }));
        const currentIds = new Set(currentChoices.map((order) => order.id));
        const availableChoices: OrderChoice[] = available
          .filter((order) => order.branch_id === detail.branch_id && !currentIds.has(order.id))
          .map((order) => ({
            id: order.id,
            orderNo: order.order_no,
            soldAt: order.sold_at,
            totalAmount: Number(order.total_amount ?? 0),
            current: false,
          }));

        setInvoice(detail);
        setChoices([...currentChoices, ...availableChoices]);
        setSelectedIds(currentChoices.map((order) => order.id));
        setNote(detail.note ?? '');
      })
      .catch((nextError: any) => {
        if (active) setError(nextError?.message ?? 'Không tải được đơn gộp để sửa.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [id]);

  const missingOrders = invoice?.consolidated_invoice_orders.filter((order) => !order.sales_order_id) ?? [];
  const originalIds = useMemo(
    () => invoice?.consolidated_invoice_orders.map((order) => order.sales_order_id).filter((orderId): orderId is string => Boolean(orderId)) ?? [],
    [invoice],
  );
  const hasChanges = Boolean(invoice) && (
    note.trim() !== (invoice?.note ?? '').trim()
    || selectedIds.length !== originalIds.length
    || selectedIds.some((orderId) => !originalIds.includes(orderId))
  );
  const totalAmount = choices
    .filter((order) => selectedIds.includes(order.id))
    .reduce((sum, order) => sum + order.totalAmount, 0);
  const visibleChoices = choices.filter((order) =>
    `${order.orderNo}`.toLocaleLowerCase('vi-VN').includes(search.trim().toLocaleLowerCase('vi-VN')),
  );

  const openInvoice = () => {
    if (id) navigate(`/invoice?consolidatedInvoiceId=${encodeURIComponent(id)}`);
    else navigate('/consolidated-invoices');
  };

  const backToList = () => navigate('/consolidated-invoices');

  const handleSave = async () => {
    if (!id || !invoice || isSaving) return;
    if (selectedIds.length < 2) {
      setError('Đơn gộp phải còn ít nhất 2 đơn lẻ.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await consolidatedInvoicesService.update(id, {
        sales_order_ids: selectedIds,
        note: note.trim(),
        expected_updated_at: invoice.updated_at,
      });
      openInvoice();
    } catch (nextError: any) {
      // A timed-out response may arrive after the update has committed.
      try {
        const latest = await consolidatedInvoicesService.getOne(id);
        const latestIds = latest.consolidated_invoice_orders.map((order) => order.sales_order_id).filter(Boolean);
        if (latestIds.length === selectedIds.length
          && selectedIds.every((orderId) => latestIds.includes(orderId))
          && (latest.note ?? '').trim() === note.trim()) {
          openInvoice();
          return;
        }
      } catch {
        // Show the original save error when the follow-up read is unavailable.
      }
      setError(nextError?.message ?? 'Không lưu được thay đổi.');
      setIsSaving(false);
    }
  };

  if (isLoading) return <PageLoader text="Đang tải đơn gộp..." fullScreen />;
  if (!invoice) {
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={backToList} className="flex items-center gap-2 self-start text-sm font-medium text-slate-600 hover:text-[#0088FF]">
          <ArrowLeft size={16} /> Quay lại danh sách đơn gộp
        </button>
        <div className="border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">{error ?? 'Không tìm thấy đơn gộp.'}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button type="button" onClick={backToList} className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0088FF]">
            <ArrowLeft size={16} /> Quay lại danh sách đơn gộp
          </button>
          <h1 className="text-2xl font-semibold text-[#182537]">Sửa đơn gộp {invoice.invoice_no}</h1>
          <p className="mt-1 text-sm text-slate-500">Chọn hoặc bỏ đơn lẻ. Mã đơn gộp giữ nguyên; hàng hóa và tổng tiền sẽ được tính lại khi lưu.</p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !hasChanges || selectedIds.length < 2 || missingOrders.length > 0 || invoice.status === 'cancelled'}
          className="flex h-10 items-center gap-2 bg-[#0088FF] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {isSaving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
          {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
        </button>
      </div>

      <div className="border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-slate-700">
        Khách hàng: <strong>{invoice.customers?.full_name ?? '---'}</strong>
        {invoice.branches?.name ? ` · Chi nhánh: ${invoice.branches.name}` : ''}
      </div>
      <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Nếu đơn gộp đã được in, bản in cũ sẽ khác với nội dung sau khi sửa. Hãy in lại sau khi lưu.
      </div>
      {missingOrders.length > 0 ? (
        <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Đơn gốc {missingOrders.map((order) => order.source_order_no).join(', ')} không còn trong hệ thống nên chưa thể tính lại đơn gộp này.
        </div>
      ) : null}
      {invoice.status === 'cancelled' ? (
        <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Không thể sửa đơn gộp đã hủy.</div>
      ) : null}
      {error ? <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <label className="flex h-10 max-w-sm items-center gap-2 border border-slate-300 bg-white px-3 focus-within:border-[#0088FF]">
        <Search size={17} className="shrink-0 text-slate-400" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm mã đơn lẻ" aria-label="Tìm mã đơn lẻ" className="w-full bg-transparent text-sm outline-none" />
      </label>

      <div className="overflow-x-auto border border-slate-200 bg-white">
        <table className="w-full min-w-[620px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr><th className="w-12 px-4 py-3" /><th className="px-4 py-3">Mã đơn lẻ</th><th className="px-4 py-3">Ngày bán</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Tổng tiền</th></tr>
          </thead>
          <tbody>
            {visibleChoices.map((order) => {
              const selected = selectedIds.includes(order.id);
              return (
                <tr key={order.id} className="border-b border-slate-100 last:border-b-0">
                  <td colSpan={5} className="p-0">
                    <button type="button" disabled={isSaving || invoice.status === 'cancelled'} onClick={() => { setSelectedIds((current) => selected ? current.filter((orderId) => orderId !== order.id) : [...current, order.id]); setError(null); }} className={`grid w-full grid-cols-[48px_minmax(130px,1fr)_minmax(150px,1fr)_130px_130px] items-center px-4 py-3 text-left hover:bg-slate-50 disabled:cursor-not-allowed ${selected ? 'bg-blue-50' : ''}`}>
                      <span className="text-[#0088FF]">{selected ? <CheckSquare size={19} /> : <Square size={19} className="text-slate-300" />}</span>
                      <span className="font-semibold text-[#182537]">{order.orderNo}</span>
                      <span className="text-slate-600">{formatDateTime(order.soldAt)}</span>
                      <span className={order.current ? 'text-blue-700' : 'text-slate-500'}>{order.current ? 'Đang trong đơn gộp' : 'Có thể thêm'}</span>
                      <span className="text-right font-semibold text-[#182537]">{formatCurrency(order.totalAmount)} đ</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visibleChoices.length ? <div className="px-4 py-8 text-center text-sm text-slate-500">Không có đơn lẻ phù hợp.</div> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <label className="block border border-slate-200 bg-white p-4">
          <span className="mb-2 block text-sm font-semibold text-[#182537]">Ghi chú trên đơn gộp (tùy chọn)</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} className="w-full resize-none border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0088FF]" />
        </label>
        <div className="border border-slate-200 bg-white p-4 text-sm">
          <div className="flex justify-between py-1 text-slate-600"><span>Đơn đã chọn</span><strong>{selectedIds.length}</strong></div>
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-3 text-base text-[#182537]"><span>Tổng cộng sau sửa</span><strong>{formatCurrency(totalAmount)} đ</strong></div>
        </div>
      </div>
    </div>
  );
}
