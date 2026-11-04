const peso = value => Number(value || 0).toLocaleString("en-PH", {
    style: "currency", currency: "PHP", minimumFractionDigits: 2
});
const count = value => Number(value || 0).toLocaleString("en-PH");
const paymentNames = { cash: "Cash", gcash: "GCash", maya: "Maya", credit: "Credit" };
const dateTime = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-PH", {
        year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
    });
};

export default function DashboardOverview({ dashboard, navigate }) {
    const payments = dashboard.payment_methods || [];
    const sales = dashboard.recent_sales || [];
    const expiry = dashboard.expiry_products || [];
    const hasExtendedData = dashboard.credit != null;
    const total = payments.reduce((sum, item) => sum + Number(item.total), 0);
    return (
        <section className="dashboard-overview" aria-label="Business overview">
            <div className="page-header">
                <div><h2>Business Overview</h2><p>Customer accounts, sales activity, and stock that needs attention.</p></div>
                <button className="btn btn-primary btn-sm" onClick={() => navigate("/pos")}>Open POS</button>
            </div>
            {!hasExtendedData && <p role="status">Restart the backend after installing the Dashboard update to load the additional summaries.</p>}
            <div className="dashboard-summary-grid">
                {[
                    ["Active Customers", count(dashboard.customers?.total_customers), "/credit"],
                    ["Suppliers", count(dashboard.suppliers?.total_suppliers), "/suppliers"],
                    ["Outstanding Customer Credit", hasExtendedData ? peso(dashboard.credit.outstanding) : "—", "/credit"],
                    ["Customers With Balance", hasExtendedData ? count(dashboard.credit.customers_with_balance) : "—", "/credit"]
                ].map(([label, value, path]) => (
                    <button className="stat-card dashboard-summary-link" key={label} onClick={() => navigate(path)}>
                        <span className="stat-info"><span className="stat-value">{value}</span><span className="stat-label">{label}</span></span>
                    </button>
                ))}
            </div>
            <div className="dashboard-detail-grid">
                <section className="card">
                    <div className="card-header"><h3 className="card-title">Sales by Payment Method</h3><span className="chip">All time</span></div>
                    <div className="card-body">
                        <p className="dashboard-note">Sales totals by checkout method. Credit sales are not cash collected; later credit repayments are excluded.</p>
                        {!payments.length ? <p className="empty-state">{hasExtendedData ? "No sales recorded yet." : "Payment summary unavailable."}</p> : payments.map(item => (
                            <div className="dashboard-payment" key={item.payment_method}>
                                <div><strong>{paymentNames[item.payment_method] || item.payment_method}</strong><span>{peso(item.total)}</span></div>
                                <progress value={Number(item.total)} max={total || 1} aria-label={`${paymentNames[item.payment_method] || item.payment_method} share of sales`} />
                                <small>{count(item.sales_count)} transactions · {total > 0 ? (Number(item.total) / total * 100).toFixed(1) : "0.0"}%</small>
                            </div>
                        ))}
                    </div>
                </section>
                <section className="card">
                    <div className="card-header"><h3 className="card-title">Expiry Watchlist</h3><button className="btn btn-ghost btn-sm" onClick={() => navigate("/inventory")}>Open Inventory</button></div>
                    <p className="dashboard-note dashboard-inset">Up to 8 earliest-expiring active products with stock on hand. Includes expired items and items expiring within 30 days.</p>
                    {!expiry.length ? <p className="empty-state">{hasExtendedData ? "No stocked products approaching expiry." : "Expiry details unavailable."}</p> : <div className="table-wrap"><table>
                        <thead><tr><th>Product</th><th>Stock</th><th>Expiry Date</th><th>Status</th></tr></thead>
                        <tbody>{expiry.map(item => <tr key={item.id}>
                            <td>{item.name}</td><td>{count(item.quantity)}</td><td>{item.expiration_date}</td>
                            <td><span className={`chip ${Number(item.days_remaining) < 0 ? "chip-danger" : "chip-warning"}`}>
                                {Number(item.days_remaining) < 0 ? "Expired" : Number(item.days_remaining) === 0 ? "Expires today" : `${item.days_remaining} days left`}
                            </span></td>
                        </tr>)}</tbody>
                    </table></div>}
                </section>
            </div>
            <section className="card">
                <div className="card-header"><h3 className="card-title">Recent Sales</h3><button className="btn btn-ghost btn-sm" onClick={() => navigate("/reports")}>View Reports</button></div>
                {!sales.length ? <p className="empty-state">{hasExtendedData ? "No sales recorded yet." : "Recent sales unavailable."}</p> : <div className="table-wrap"><table>
                    <thead><tr><th>Receipt</th><th>Cashier</th><th>Payment</th><th>Total</th><th>Date & Time</th></tr></thead>
                    <tbody>{sales.map(sale => <tr key={sale.id}>
                        <td>{sale.receipt_no}</td><td>{sale.cashier || "—"}</td><td>{paymentNames[sale.payment_method] || sale.payment_method}</td><td>{peso(sale.total)}</td><td>{dateTime(sale.created_at)}</td>
                    </tr>)}</tbody>
                </table></div>}
            </section>
        </section>
    );
}
