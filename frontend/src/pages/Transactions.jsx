import { useEffect, useMemo, useState } from "react";
import api from "../services/api";
import Receipt from "../components/Receipt";
import { inDateRange } from "../utils/dateRange";

const peso = (value) =>
    Number(value || 0).toLocaleString("en-PH", {
        style: "currency",
        currency: "PHP",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

const paymentLabels = {
    cash: "Cash",
    gcash: "GCash",
    maya: "Maya",
    credit: "Credit",
};

const shopTimeZone = "Asia/Manila";

function shopDateToday() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: shopTimeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type)?.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
}

function shiftCalendarDays(key, days) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + days))
        .toISOString()
        .slice(0, 10);
}

function displayCalendarDate(key) {
    if (!key) return "";
    const date = new Date(`${key}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return key;
    return new Intl.DateTimeFormat("en-PH", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
    }).format(date);
}

function describeDates(from, to) {
    if (!from && !to) return "All recorded transactions";
    if (from && from === to) return displayCalendarDate(from);
    if (from && to)
        return `${displayCalendarDate(from)} – ${displayCalendarDate(to)}`;
    if (from) return `From ${displayCalendarDate(from)}`;
    return `Up to ${displayCalendarDate(to)}`;
}

function displaySaleDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("en-PH", {
        timeZone: shopTimeZone,
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

function sortTimestamp(sale) {
    const date = new Date(sale.created_at).getTime();
    return Number.isFinite(date) ? date : 0;
}

function Icon({ name, size = 20 }) {
    const paths = {
        refresh: <><path d="M20 11a8 8 0 0 0-14.6-4.4L3 9" /><path d="M3 4v5h5" /><path d="M4 13a8 8 0 0 0 14.6 4.4L21 15" /><path d="M21 20v-5h-5" /></>,
        download: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 17v4h16v-4" /></>,
        search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
        receipt: <><path d="M4 3h16v18l-4-2-4 2-4-2-4 2V3Z" /><path d="M8 8h8M8 12h8M8 16h4" /></>,
        peso: <><path d="M7 4h7a5 5 0 0 1 0 10H7" /><path d="M7 4v16M4 8h14M4 11h14" /></>,
        trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
        credit: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /><path d="M7 15h4" /></>,
        filter: <><path d="M4 7h16M7 12h10M10 17h4" /></>,
        calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18" /></>,
        close: <><path d="M5 5 19 19M19 5 5 19" /></>,
        chevronLeft: <path d="m15 18-6-6 6-6" />,
        chevronRight: <path d="m9 18 6-6-6-6" />,
        eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="3" /></>,
        info: <><circle cx="12" cy="12" r="10" /><path d="M12 11v5M12 8h.01" /></>,
    };

    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true" focusable="false">
            {paths[name]}
        </svg>
    );
}

function SummaryCard({ label, value, note, icon, tone }) {
    return (
        <div className={`txn-summary-card txn-summary-card--${tone}`}>
            <div className="txn-summary-card__top">
                <span className="txn-summary-card__label">{label}</span>
                <span className="txn-summary-card__icon"><Icon name={icon} size={20} /></span>
            </div>
            <strong className="txn-summary-card__value">{value}</strong>
            <span className="txn-summary-card__note">{note}</span>
        </div>
    );
}

function csvCell(value, protectFormula = false) {
    let text = String(value ?? "");
    // Stop customer names and receipt numbers from being treated as spreadsheet formulas.
    if (protectFormula && /^\s*[=+\-@]/.test(text)) {
        text = `'${text}`;
    }
    return `"${text.replaceAll('"', '""')}"`;
}

export default function Transactions() {
    const [sales, setSales] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [method, setMethod] = useState("");
    const [sort, setSort] = useState("latest");
    const [pageSize, setPageSize] = useState(10);
    const [page, setPage] = useState(1);
    const [receipt, setReceipt] = useState(null);
    const [openingId, setOpeningId] = useState(null);
    const [refresh, setRefresh] = useState(0);

    const reloadSales = () => {
        setLoading(true);
        setError("");
        setRefresh((value) => value + 1);
    };

    useEffect(() => {
        let cancelled = false;

        api.get("/sales")
            .then((response) => {
                if (!response.data.success) {
                    throw new Error("Failed to load transactions.");
                }
                if (!cancelled) {
                    setSales(response.data.data || []);
                }
            })
            .catch((requestError) => {
                if (!cancelled) {
                    setError(requestError.response?.data?.message || requestError.message);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [refresh]);

    const today = shopDateToday();
    const presets = [
        { id: "all", text: "All time", from: "", to: "" },
        { id: "today", text: "Today", from: today, to: today },
        { id: "week", text: "Last 7 days", from: shiftCalendarDays(today, -6), to: today },
        { id: "month30", text: "Last 30 days", from: shiftCalendarDays(today, -29), to: today },
        { id: "thisMonth", text: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    ];
    const activePreset = presets.find((preset) => preset.from === from && preset.to === to);
    const invalidDates = Boolean(from && to && from > to);
    const hasFilters = Boolean(search.trim() || from || to || method);

    const filtered = useMemo(() => {
        if (invalidDates) return [];
        const term = search.trim().toLowerCase();
        const matches = sales.filter((sale) =>
            inDateRange(sale.created_at, from, to) &&
            (!method || sale.payment_method === method) &&
            (!term || `${sale.receipt_no || ""} ${sale.customer_name || ""}`.toLowerCase().includes(term))
        );

        return matches.sort((a, b) => {
            if (sort === "amountHigh") return Number(b.total) - Number(a.total) || Number(b.id) - Number(a.id);
            if (sort === "amountLow") return Number(a.total) - Number(b.total) || Number(b.id) - Number(a.id);
            if (sort === "oldest") return sortTimestamp(a) - sortTimestamp(b) || Number(a.id) - Number(b.id);
            return sortTimestamp(b) - sortTimestamp(a) || Number(b.id) - Number(a.id);
        });
    }, [sales, from, to, method, search, sort, invalidDates]);

    const summary = useMemo(() => {
        const total = filtered.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
        const credit = filtered.reduce((sum, sale) =>
            sum + (sale.payment_method === "credit" ? Number(sale.total || 0) : 0), 0);
        return {
            count: filtered.length,
            total,
            average: filtered.length ? total / filtered.length : 0,
            credit,
        };
    }, [filtered]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const currentPage = Math.min(page, totalPages);
    const pageStart = (currentPage - 1) * pageSize;
    const visibleSales = filtered.slice(pageStart, pageStart + pageSize);
    const firstShown = filtered.length ? pageStart + 1 : 0;
    const lastShown = Math.min(pageStart + pageSize, filtered.length);

    const changeDates = (newFrom, newTo) => {
        setFrom(newFrom);
        setTo(newTo);
        setPage(1);
    };

    const clearFilters = () => {
        setSearch("");
        setMethod("");
        changeDates("", "");
    };

    const openReceipt = async (id) => {
        setOpeningId(id);
        setError("");
        try {
            const response = await api.get(`/sales/${id}`);
            if (!response.data.success) throw new Error("Receipt unavailable.");
            setReceipt(response.data.data);
        } catch (requestError) {
            setError(requestError.response?.data?.message || requestError.message);
        } finally {
            setOpeningId(null);
        }
    };

    const exportCsv = () => {
        if (!filtered.length) return;
        const headings = ["Receipt No.", "Date (Philippines)", "Customer", "Payment Method", "Subtotal (PHP)", "Discount (PHP)", "Total (PHP)"];
        const lines = filtered.map((sale) => [
            csvCell(sale.receipt_no, true),
            csvCell(displaySaleDate(sale.created_at)),
            csvCell(sale.customer_name || "Walk-in", true),
            csvCell(paymentLabels[sale.payment_method] || sale.payment_method),
            csvCell(Number(sale.subtotal || 0).toFixed(2)),
            csvCell(Number(sale.discount || 0).toFixed(2)),
            csvCell(Number(sale.total || 0).toFixed(2)),
        ].join(","));
        const csv = `\uFEFF${headings.map((heading) => csvCell(heading)).join(",")}\r\n${lines.join("\r\n")}`;
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `meljune-transactions-${today}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="page-content transactions-page">
            <div className="page-header txn-page-header">
                <div className="page-header-left">
                    <span className="txn-eyebrow">SALES HISTORY</span>
                    <h1>Transactions</h1>
                    <p>Find sales, review payments, and reprint customer receipts.</p>
                </div>
                <div className="txn-header-actions">
                    <button type="button" className="btn btn-ghost txn-header-button"
                        onClick={reloadSales} disabled={loading}>
                        <Icon name="refresh" size={17} /> {loading ? "Refreshing..." : "Refresh"}
                    </button>
                    <button type="button" className="btn btn-primary txn-header-button"
                        onClick={exportCsv} disabled={loading || !filtered.length || Boolean(error && !sales.length)}>
                        <Icon name="download" size={17} /> Export CSV
                    </button>
                </div>
            </div>

            <section className="txn-summary-grid" aria-label="Summary for the selected transactions">
                <SummaryCard label="Total sales value" value={peso(summary.total)}
                    note="Includes sales made on credit" icon="peso" tone="orange" />
                <SummaryCard label="Transactions" value={summary.count.toLocaleString("en-PH")}
                    note="Matching the filters below" icon="receipt" tone="blue" />
                <SummaryCard label="Average sale" value={peso(summary.average)}
                    note="Per transaction" icon="trend" tone="green" />
                <SummaryCard label="Credit sales" value={peso(summary.credit)}
                    note="Not necessarily collected" icon="credit" tone="purple" />
            </section>

            <section className="card txn-filter-panel" aria-labelledby="txn-filters-heading">
                <div className="txn-panel-heading">
                    <div className="txn-panel-title">
                        <span className="txn-heading-icon"><Icon name="filter" size={19} /></span>
                        <div>
                            <h2 id="txn-filters-heading">Filter transactions</h2>
                            <p>Choose a date range, then narrow down your results.</p>
                        </div>
                    </div>
                    <button type="button" className="txn-clear-button" onClick={clearFilters}
                        disabled={!hasFilters}>
                        <Icon name="close" size={15} /> Clear filters
                    </button>
                </div>

                <div className="txn-filter-body">
                    <div>
                        <p className="txn-field-label">Quick date range</p>
                        <div className="txn-date-presets" role="group" aria-label="Quick date range">
                            {presets.map((preset) => (
                                <button key={preset.id} type="button"
                                    className={`txn-date-preset${activePreset?.id === preset.id ? " is-active" : ""}`}
                                    aria-pressed={activePreset?.id === preset.id}
                                    onClick={() => changeDates(preset.from, preset.to)}>
                                    {preset.text}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="txn-filter-fields">
                        <label className="txn-filter-field txn-search-field">
                            <span className="txn-field-label">Search</span>
                            <span className="txn-search-wrap">
                                <Icon name="search" size={18} />
                                <input className="form-control" type="search" value={search}
                                    placeholder="Receipt no. or customer"
                                    onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
                            </span>
                        </label>
                        <label className="txn-filter-field">
                            <span className="txn-field-label">Payment method</span>
                            <select className="form-control" value={method}
                                onChange={(event) => { setMethod(event.target.value); setPage(1); }}>
                                <option value="">All payment methods</option>
                                <option value="cash">Cash</option>
                                <option value="gcash">GCash</option>
                                <option value="maya">Maya</option>
                                <option value="credit">Credit</option>
                            </select>
                        </label>
                        <label className="txn-filter-field">
                            <span className="txn-field-label">From date</span>
                            <input className="form-control" type="date" value={from}
                                max={to || undefined} aria-invalid={invalidDates}
                                onChange={(event) => changeDates(event.target.value, to)} />
                        </label>
                        <label className="txn-filter-field">
                            <span className="txn-field-label">To date</span>
                            <input className="form-control" type="date" value={to}
                                min={from || undefined} aria-invalid={invalidDates}
                                onChange={(event) => changeDates(from, event.target.value)} />
                        </label>
                    </div>

                    <div className="txn-filter-footnote" role="status" aria-live="polite">
                        <Icon name="calendar" size={16} />
                        <span><strong>Selected period:</strong> {invalidDates ? "Invalid date range" : describeDates(from, to)}</span>
                        {method && <span className="txn-active-filter">{paymentLabels[method] || method}</span>}
                    </div>
                    {invalidDates && <p className="txn-inline-error" role="alert">The start date cannot be later than the end date.</p>}
                </div>
            </section>

            {error && (
                <div className="txn-error-banner" role="alert">
                    <Icon name="info" size={19} />
                    <span>{error}</span>
                    <button type="button" onClick={reloadSales}>Retry</button>
                </div>
            )}

            <section className="card txn-list-card" aria-labelledby="txn-list-heading">
                <div className="txn-list-header">
                    <div>
                        <h2 id="txn-list-heading">Transaction history</h2>
                        <p>{loading ? "Loading sales records..." : `${filtered.length.toLocaleString("en-PH")} ${filtered.length === 1 ? "transaction" : "transactions"} found`}</p>
                    </div>
                    <label className="txn-sort-control">
                        <span>Sort by</span>
                        <select className="form-control" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
                            <option value="latest">Newest first</option>
                            <option value="oldest">Oldest first</option>
                            <option value="amountHigh">Highest amount</option>
                            <option value="amountLow">Lowest amount</option>
                        </select>
                    </label>
                </div>

                {loading ? (
                    <div className="txn-state" role="status">
                        <span className="txn-loading-spinner" aria-hidden="true" />
                        <strong>Loading transactions</strong>
                        <p>Retrieving the latest sales history.</p>
                    </div>
                ) : !filtered.length ? (
                    <div className="txn-state">
                        <span className="txn-empty-icon"><Icon name={error && !sales.length ? "info" : "receipt"} size={30} /></span>
                        <strong>{error && !sales.length
                            ? "Unable to load transactions"
                            : hasFilters ? "No matching transactions" : "No transactions yet"}</strong>
                        <p>{error && !sales.length
                            ? "Your sales history could not be retrieved. Try refreshing the page."
                            : hasFilters
                                ? "Try another date range, payment method, or search term."
                                : "Completed sales will appear here once recorded in the POS."}</p>
                        {error && !sales.length
                            ? <button type="button" className="btn btn-ghost" onClick={reloadSales}>Try again</button>
                            : hasFilters && <button type="button" className="btn btn-ghost" onClick={clearFilters}>Reset filters</button>}
                    </div>
                ) : (
                    <>
                        <div className="txn-table-scroll">
                            <table className="txn-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Receipt</th>
                                        <th scope="col">Date &amp; time</th>
                                        <th scope="col">Customer</th>
                                        <th scope="col">Payment</th>
                                        <th scope="col" className="txn-align-right">Total</th>
                                        <th scope="col" className="txn-align-right">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleSales.map((sale) => (
                                        <tr key={sale.id}>
                                            <td data-label="Receipt">
                                                <span className="txn-receipt-number"><Icon name="receipt" size={17} />{sale.receipt_no || `Sale #${sale.id}`}</span>
                                            </td>
                                            <td data-label="Date & time" className="txn-date-cell">{displaySaleDate(sale.created_at)}</td>
                                            <td data-label="Customer"><span className="txn-customer-name">{sale.customer_name || "Walk-in customer"}</span></td>
                                            <td data-label="Payment">
                                                <span className={`txn-payment-badge txn-payment-badge--${sale.payment_method || "other"}`}>
                                                    <span className="txn-badge-dot" />{paymentLabels[sale.payment_method] || sale.payment_method || "Other"}
                                                </span>
                                            </td>
                                            <td data-label="Total" className="txn-align-right txn-total-cell">{peso(sale.total)}</td>
                                            <td data-label="Action" className="txn-align-right txn-action-cell">
                                                <button type="button" className="txn-view-button"
                                                    disabled={openingId !== null} onClick={() => openReceipt(sale.id)}
                                                    aria-label={`View receipt ${sale.receipt_no || sale.id}`}>
                                                    <Icon name="eye" size={17} />
                                                    {openingId === sale.id ? "Opening..." : "View receipt"}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="txn-table-footer">
                            <div className="txn-paging-summary">
                                Showing <strong>{firstShown}–{lastShown}</strong> of <strong>{filtered.length}</strong>
                            </div>
                            <div className="txn-paging-actions">
                                <label className="txn-page-size">
                                    Rows per page
                                    <select className="form-control" value={pageSize}
                                        onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
                                        <option value={10}>10</option>
                                        <option value={25}>25</option>
                                        <option value={50}>50</option>
                                    </select>
                                </label>
                                <div className="txn-page-controls">
                                    <button type="button" aria-label="Previous page" title="Previous page"
                                        onClick={() => setPage((value) => Math.max(1, value - 1))}
                                        disabled={currentPage <= 1}><Icon name="chevronLeft" size={17} /></button>
                                    <span>Page {currentPage} of {totalPages}</span>
                                    <button type="button" aria-label="Next page" title="Next page"
                                        onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                                        disabled={currentPage >= totalPages}><Icon name="chevronRight" size={17} /></button>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </section>

            {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
        </div>
    );
}
