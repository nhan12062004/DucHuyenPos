import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pencil, Printer, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/apiClient';
import { consolidatedInvoicesService, type ConsolidatedInvoiceList, type ConsolidatedInvoiceSummary } from '../services/consolidatedInvoicesService';

let listCache: { userId: string; page: number; search: string; result: ConsolidatedInvoiceList } | null = null;

function formatCurrency(value: number) {
  return Number(value ?? 0).toLocaleString('vi-VN');
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

export function ConsolidatedInvoices() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const initialCache = listCache?.userId === user?.id ? listCache : null;
  const [invoices, setInvoices] = useState<ConsolidatedInvoiceSummary[]>(() => initialCache?.result.data ?? []);
  const [search, setSearch] = useState(() => initialCache?.search ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => initialCache?.search ?? '');
  const [page, setPage] = useState(() => initialCache?.page ?? 1);
  const [total, setTotal] = useState(() => initialCache?.result.total ?? 0);
  const [totalPages, setTotalPages] = useState(() => initialCache?.result.totalPages ?? 0);
  const [isLoading, setIsLoading] = useState(() => !initialCache);
  const [dataUserId, setDataUserId] = useState(user?.id);
  const [error, setError] = useState<string | null>(null);
  const visibleInvoices = dataUserId === user?.id ? invoices : [];
  const visibleTotalPages = dataUserId === user?.id ? totalPages : 0;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    const cachedPage = listCache?.userId === user?.id && listCache.page === page && listCache.search === debouncedSearch ? listCache : null;
    if (cachedPage) {
      setDataUserId(user?.id);
      setInvoices(cachedPage.result.data);
      setTotal(cachedPage.result.total);
      setTotalPages(cachedPage.result.totalPages);
      setIsLoading(false);
    } else {
      setDataUserId(user?.id);
      setIsLoading(true);
      setInvoices([]);
      setTotal(0);
      setTotalPages(0);
    }
    setError(null);

    consolidatedInvoicesService.getAll({ page, limit: 20, search: debouncedSearch || undefined })
      .then((result) => {
        if (!active) return;
        listCache = { userId: user?.id ?? '', page, search: debouncedSearch, result };
        setInvoices(result.data);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      })
      .catch((nextError: any) => {
        if (!active) return;
        if (!cachedPage) {
          setInvoices([]);
          setTotal(0);
          setTotalPages(0);
        }
        setError(nextError instanceof ApiError && nextError.status === 404
          ? 'Máy chủ chưa được cập nhật chức năng danh sách đơn gộp. Vui lòng cập nhật bản backend mới.'
          : nextError?.message ?? 'Không tải được danh sách đơn gộp.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [page, debouncedSearch, user?.id]);

  const openInvoice = (id: string, autoPrint = false) => {
    navigate(`/invoice?consolidatedInvoiceId=${encodeURIComponent(id)}${autoPrint ? '&autoPrint=1' : ''}`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#182537]">Danh sách đơn gộp</h1>
        <p className="mt-1 text-sm text-slate-500">Các đơn gộp đã tạo được lưu tại đây để xem và in lại bất cứ lúc nào.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex h-10 w-full max-w-sm items-center gap-2 border border-slate-300 bg-white px-3 focus-within:border-[#0088FF]">
          <Search size={17} className="shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Tìm mã đơn gộp hoặc đơn gốc"
            aria-label="Tìm mã đơn gộp hoặc đơn gốc"
            className="w-full bg-transparent text-sm outline-none"
          />
        </label>
        {!error && dataUserId === user?.id && (!isLoading || visibleInvoices.length > 0) ? <span className="text-sm text-slate-500">{total} đơn gộp</span> : null}
      </div>

      {error ? <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {isLoading && !visibleInvoices.length ? (
        <div className="border border-slate-200 bg-white px-5 py-8 text-sm text-slate-500">Đang tải danh sách đơn gộp...</div>
      ) : !visibleInvoices.length && !error ? (
        <div className="border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          {debouncedSearch ? 'Không tìm thấy đơn gộp theo mã này.' : 'Chưa có đơn gộp nào.'}
        </div>
      ) : visibleInvoices.length ? (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã đơn gộp</th>
                <th className="px-4 py-3">Ngày tạo</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Đơn gốc</th>
                <th className="px-4 py-3 text-right">Tổng tiền</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleInvoices.map((invoice) => (
                <tr key={invoice.id} className="border-b border-slate-100 last:border-b-0">
                  <td className="px-4 py-3 font-semibold text-[#182537]">{invoice.invoice_no}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDateTime(invoice.issued_at)}</td>
                  <td className="px-4 py-3 text-slate-700">{invoice.customers?.full_name ?? '---'}</td>
                  <td className="max-w-[260px] px-4 py-3 text-slate-600">
                    {invoice.consolidated_invoice_orders.map((order) => order.source_order_no).join(', ') || '---'}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#182537]">{formatCurrency(invoice.total_amount)} đ</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openInvoice(invoice.id)} className="flex items-center gap-1 border border-[#0088FF] px-2.5 py-1.5 font-medium text-[#0088FF] hover:bg-blue-50">
                        <Eye size={15} /> Xem
                      </button>
                      <button type="button" onClick={() => navigate(`/consolidated-invoices/${encodeURIComponent(invoice.id)}/edit`)} disabled={invoice.status === 'cancelled'} className="flex items-center gap-1 border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <Pencil size={15} /> Sửa
                      </button>
                      <button type="button" onClick={() => openInvoice(invoice.id, true)} className="flex items-center gap-1 bg-[#0088FF] px-2.5 py-1.5 font-medium text-white hover:bg-blue-700">
                        <Printer size={15} /> In lại
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {visibleTotalPages > 1 ? (
        <div className="flex items-center justify-end gap-3 text-sm text-slate-600">
          <span>Trang {page}/{totalPages}</span>
          <button type="button" aria-label="Trang trước" disabled={page <= 1 || isLoading} onClick={() => setPage((current) => current - 1)} className="border border-slate-300 bg-white p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Trang sau" disabled={page >= totalPages || isLoading} onClick={() => setPage((current) => current + 1)} className="border border-slate-300 bg-white p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
        </div>
      ) : null}
    </div>
  );
}
