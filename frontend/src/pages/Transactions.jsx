import { useEffect, useMemo, useState } from "react";
import api from "../services/api";
import Receipt from "../components/Receipt";
import { inDateRange } from "../utils/dateRange";
const peso = value => Number(value || 0).toLocaleString("en-PH", {style:"currency",currency:"PHP"});
export default function Transactions() {
    const [sales,setSales] = useState([]);
    const [loading,setLoading] = useState(true);
    const [error,setError] = useState("");
    const [search,setSearch] = useState("");
    const [from,setFrom] = useState("");
    const [to,setTo] = useState("");
    const [method,setMethod] = useState("");
    const [receipt,setReceipt] = useState(null);
    const [opening,setOpening] = useState(false);
    const [refresh,setRefresh] = useState(0);
    useEffect(() => {
        let cancelled = false;
        setLoading(true); setError("");
        api.get("/sales").then(response => {
            if (!response.data.success) throw new Error("Failed to load transactions.");
            if (!cancelled) setSales(response.data.data || []);
        }).catch(e => { if (!cancelled) setError(e.response?.data?.message || e.message); })
        .finally(() => { if (!cancelled) setLoading(false); });
        return () => {cancelled = true;};
    },[refresh]);
    const filtered = useMemo(() => sales.filter(sale =>
        inDateRange(sale.created_at,from,to) && (!method || sale.payment_method === method) &&
        `${sale.receipt_no} ${sale.customer_name || ""}`.toLowerCase().includes(search.trim().toLowerCase())
    ),[sales,from,to,method,search]);
    const openReceipt = async id => {
        setOpening(true);setError("");
        try { const response = await api.get(`/sales/${id}`); if (!response.data.success) throw new Error("Receipt unavailable."); setReceipt(response.data.data); }
        catch(e) { setError(e.response?.data?.message || e.message); }
        finally {setOpening(false);}
    };
    return <div className="page-content transactions-page">
        <div className="page-header"><div className="page-header-left"><h1>Transactions</h1><p>Completed sales and receipt history.</p></div><button className="btn btn-ghost" disabled={loading} onClick={() => setRefresh(v=>v+1)}>Refresh</button></div>
        <div className="card professor-date-filters">
            <label>Search<input className="form-control" type="search" placeholder="Receipt or customer" value={search} onChange={e=>setSearch(e.target.value)} /></label>
            <label>From<input className="form-control" type="date" max={to || undefined} value={from} onChange={e=>setFrom(e.target.value)} /></label>
            <label>To<input className="form-control" type="date" min={from || undefined} value={to} onChange={e=>setTo(e.target.value)} /></label>
            <label>Payment<select className="form-control" value={method} onChange={e=>setMethod(e.target.value)}><option value="">All methods</option>{["cash","gcash","maya","credit"].map(m=><option key={m} value={m}>{m.toUpperCase()}</option>)}</select></label>
            <button className="btn btn-ghost" onClick={()=>{setSearch("");setFrom("");setTo("");setMethod("");}}>Clear</button>
        </div>
        {from && to && from > to && <p role="alert">From date must not be after To date.</p>}
        {error && <p role="alert">{error}</p>}
        {loading ? <p role="status">Loading transactions…</p> : <>
            <p className="professor-filter-note">{filtered.length} transactions · Sales total {peso(filtered.reduce((sum,s)=>sum+Number(s.total),0))}</p>
            <div className="card table-wrap"><table><thead><tr><th>Receipt</th><th>Date</th><th>Customer</th><th>Payment</th><th>Total</th><th>Action</th></tr></thead><tbody>
                {filtered.map(sale=><tr key={sale.id}><td>{sale.receipt_no}</td><td>{new Date(sale.created_at).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</td><td>{sale.customer_name || "Walk-in"}</td><td>{sale.payment_method.toUpperCase()}</td><td>{peso(sale.total)}</td><td><button className="btn btn-ghost btn-sm" disabled={opening} onClick={()=>openReceipt(sale.id)}>View Receipt</button></td></tr>)}
                {!filtered.length && <tr><td colSpan="6">No transactions match these filters.</td></tr>}
            </tbody></table></div>
        </>}
        {receipt && <Receipt sale={receipt} onClose={()=>setReceipt(null)} />}
    </div>;
}
