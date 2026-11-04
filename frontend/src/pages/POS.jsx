import { useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";
import Receipt from "../components/Receipt";
import ProductImage from "../components/ProductImage";

const EMPTY_PAYMENT = {
  paymentMethod: "cash",
  customerId: "",
  amountTendered: "",
  discount: "",
  note: "",
};

// Only cash and customer credit are available for new POS sales.
// Existing historical GCash/Maya transactions remain unchanged in the database.
const PAYMENT_METHODS = [
  { value: "cash", name: "Cash", icon: "₱" },
  { value: "credit", name: "Credit", icon: "↗" },
];

const money = (amount) =>
  `₱${Number(amount || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const unwrapList = (response, name) => {
  const payload = response?.data?.data ?? response?.data ?? [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.[name])) return payload[name];
  return [];
};

const stockOf = (product) => Math.max(0, Number(product?.quantity) || 0);
const available = (product) => stockOf(product) > 0 && String(product?.status || "active").toLowerCase() === "active";

export default function POS() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [stockOnly, setStockOnly] = useState(false);
  const [sort, setSort] = useState("name");
  const [visibleCount, setVisibleCount] = useState(24);
  const [cart, setCart] = useState([]);
  const [payment, setPayment] = useState(EMPTY_PAYMENT);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [receipt, setReceipt] = useState(null);
  const searchRef = useRef(null);
  const codeInputRef = useRef(null);
  const [productCodeInput, setProductCodeInput] = useState("");
  const [productCodeFeedback, setProductCodeFeedback] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [p, c, customersResponse] = await Promise.all([
          api.get("/products"),
          api.get("/categories"),
          api.get("/customers"),
        ]);
        if (cancelled) return;
        setProducts(unwrapList(p, "products"));
        setCategories(unwrapList(c, "categories"));
        setCustomers(unwrapList(customersResponse, "customers"));
      } catch (err) {
        if (!cancelled) setError(err?.response?.data?.message || "Unable to load POS information. Please refresh the page.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "F2") {
        event.preventDefault();
        codeInputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const categoryName = useMemo(() =>
    categories.find((c) => String(c.id) === String(category))?.name?.toLowerCase() || "",
  [categories, category]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const result = products.filter((product) => {
      if (stockOnly && !available(product)) return false;
      if (term && ![product.name, product.product_code, product.brand, product.category_name]
        .some((value) => String(value || "").toLowerCase().includes(term))) return false;
      if (category === "all") return true;
      const id = product.category_id ?? product.categoryId ?? product.category?.id;
      const name = product.category_name ?? product.categoryName ?? (typeof product.category === "string" ? product.category : product.category?.name);
      return String(id) === String(category) || (categoryName && String(name || "").toLowerCase() === categoryName);
    });
    result.sort((a, b) => {
      if (sort === "price-low") return Number(a.price || 0) - Number(b.price || 0);
      if (sort === "price-high") return Number(b.price || 0) - Number(a.price || 0);
      if (sort === "stock") return stockOf(b) - stockOf(a);
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    return result;
  }, [products, search, category, stockOnly, sort, categoryName]);

  const quantities = useMemo(() => new Map(cart.map((item) => [String(item.id), Number(item.quantity)])), [cart]);
  const itemsCount = cart.reduce((n, item) => n + Number(item.quantity), 0);
  const subtotal = cart.reduce((n, item) => n + Number(item.price || 0) * Number(item.quantity), 0);
  const parsedDiscount = Number(payment.discount || 0);
  const discountInvalid = payment.discount !== "" && (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > subtotal);
  const discount = Number.isFinite(parsedDiscount) ? Math.max(0, parsedDiscount) : 0;
  const total = Math.max(0, subtotal - discount);
  const tendered = Number(payment.amountTendered || 0);
  const change = Math.max(0, tendered - total);
  const isCredit = payment.paymentMethod === "credit";
  const validPayment = isCredit
    ? Boolean(payment.customerId)
    : payment.amountTendered !== "" && Number.isFinite(tendered) && tendered >= total && tendered >= 0;
  const canCheckout = cart.length > 0 && !discountInvalid && validPayment && !processing;

  function addToCart(product) {
    if (processing) return false;
    setError("");
    setSuccess("");
    if (!available(product)) {
      setError(`“${product.name}” is currently unavailable.`);
      return false;
    }
    const stock = stockOf(product);
    const selectedBefore = cart.find((item) => String(item.id) === String(product.id));
    if (selectedBefore && Number(selectedBefore.quantity) >= stock) {
      setError(`Only ${stock} unit(s) of “${product.name}” are available.`);
      return false;
    }
    setCart((current) => {
      const selected = current.find((item) => String(item.id) === String(product.id));
      if (selected) {
        if (Number(selected.quantity) >= stock) {
          return current;
        }
        return current.map((item) => String(item.id) === String(product.id) ? { ...item, quantity: Number(item.quantity) + 1 } : item);
      }
      return [...current, { ...product, quantity: 1 }];
    });
    return true;
  }

  // Cashiers can type a code, paste it, or use a scanner that sends Enter.
  // Only match against the full product code, never partial product names.
  function addUsingProductCode(rawCode) {
    const code = String(rawCode ?? "").trim().toUpperCase();
    if (!code || loading || processing) return;

    const found = products.find((item) =>
      String(item.product_code ?? "").trim().toUpperCase() === code
    );

    if (!found) {
      setProductCodeFeedback({ kind: "error", text: `No product found with code “${code}”.` });
      return;
    }

    if (!available(found)) {
      setProductCodeFeedback({ kind: "error", text: `“${found.name}” is out of stock or unavailable.` });
      return;
    }

    if ((quantities.get(String(found.id)) || 0) >= stockOf(found)) {
      setProductCodeFeedback({ kind: "error", text: `Only ${stockOf(found)} unit(s) of “${found.name}” are available.` });
      return;
    }

    if (addToCart(found)) {
      setProductCodeInput("");
      setProductCodeFeedback({ kind: "success", text: `Added “${found.name}” to your order.` });
      codeInputRef.current?.focus();
    }
  }

  function handleProductCodeChange(event) {
    const value = event.target.value;
    setProductCodeInput(value);
    setProductCodeFeedback(null);
    const code = value.trim().toUpperCase();
    if (!code || loading || processing) return;

    const exact = products.find((item) =>
      String(item.product_code ?? "").trim().toUpperCase() === code
    );
    if (!exact) return;

    // Avoid prematurely matching a code that is the prefix of a longer code.
    const longerCodeExists = products.some((item) => {
      const candidate = String(item.product_code ?? "").trim().toUpperCase();
      return candidate.length > code.length && candidate.startsWith(code);
    });
    if (!longerCodeExists) addUsingProductCode(value);
  }

  function updateQty(id, direction) {
    setError("");
    const currentItem = cart.find((item) => String(item.id) === String(id));
    const latestProduct = products.find((p) => String(p.id) === String(id));
    const stock = stockOf(latestProduct || currentItem);
    if (direction > 0 && currentItem && Number(currentItem.quantity) + direction > stock) {
      setError(`Only ${stock} unit(s) of “${currentItem.name}” are available.`);
      return;
    }
    setCart((current) => current.flatMap((item) => {
      if (String(item.id) !== String(id)) return [item];
      const next = Number(item.quantity) + direction;
      if (next <= 0) return [];
      if (next > stock) return [item];
      return [{ ...item, quantity: next }];
    }));
  }

  function resetSale() {
    if (cart.length && !window.confirm("Clear the current sale and start over?")) return;
    setCart([]);
    setPayment(EMPTY_PAYMENT);
    setProductCodeInput("");
    setProductCodeFeedback(null);
    setError("");
    setSuccess("");
  }

  async function refreshProducts() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const result = await api.get("/products");
      setProducts(unwrapList(result, "products"));
      setError("");
    } catch (err) {
      setError(err?.response?.data?.message || "Could not refresh product stock.");
    } finally {
      setRefreshing(false);
    }
  }

  async function completeSale() {
    if (processing) return;
    setError("");
    setSuccess("");
    if (!cart.length) return setError("Add at least one product to the order.");
    if (discountInvalid) return setError("Enter a valid discount between ₱0 and the subtotal.");
    if (isCredit && !payment.customerId) return setError("Select a customer for credit sales.");
    if (!isCredit && !validPayment) return setError(`Enter a payment amount of at least ${money(total)}.`);

    try {
      setProcessing(true);
      const payload = {
        customer_id: isCredit ? Number(payment.customerId) : null,
        payment_method: payment.paymentMethod,
        amount_tendered: isCredit ? 0 : tendered,
        discount,
        note: payment.note.trim() || null,
        items: cart.map((item) => ({ product_id: Number(item.id), quantity: Number(item.quantity) })),
      };
      const response = await api.post("/sales", payload);
      if (response?.data?.success === false) throw new Error(response.data.message || "Sale could not be completed.");
      const sale = response?.data?.data;
      if (!sale) throw new Error("Server did not return receipt information.");

      setReceipt({
        ...sale,
        customer_name: sale.customer_name || customers.find((c) => Number(c.id) === Number(sale.customer_id))?.name || null,
        items: sale.items || [],
        created_at: sale.created_at || new Date().toISOString(),
      });
      setCart([]);
      setPayment(EMPTY_PAYMENT);
      setProductCodeInput("");
      setProductCodeFeedback(null);
      setSuccess("Sale completed successfully.");
      try {
        const p = await api.get("/products");
        setProducts(unwrapList(p, "products"));
      } catch (refreshError) {
        console.error("Sale completed, but stock could not be refreshed:", refreshError);
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Could not complete the sale.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <>
      <div className="page-content pos2-page">
        <div className="pos2-page-head">
          <div>
            <div className="pos2-eyebrow"><span className="pos2-online-dot" /> SALES TERMINAL</div>
            <h1>Point of Sale</h1>
            <p>Browse products, build an order, and check out in one place.</p>
          </div>
          <div className="pos2-head-actions">
            <div className="pos2-summary-pill"><strong>{products.length}</strong><span>Products</span></div>
            <div className="pos2-summary-pill"><strong>{products.filter(available).length}</strong><span>Available</span></div>
            <button className="pos2-refresh" type="button" onClick={refreshProducts} disabled={refreshing || loading} title="Refresh inventory">
              <span aria-hidden="true">↻</span> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        {error && <div className="alert alert-danger pos2-alert" role="alert">{error} <button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
        {success && !receipt && <div className="alert alert-success pos2-alert" role="status">{success}</div>}

        <div className="pos2-workspace">
          <section className="pos2-catalog" aria-label="Product catalog">
            <div className="pos2-section-top">
              <div><h2>Product catalog</h2><p>Choose an item to add it to this sale</p></div>
              <span className="pos2-count">{filtered.length} products</span>
            </div>

            <div className="pos2-toolbar">
              <label className="pos2-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>
                <input ref={searchRef} type="search" value={search} onChange={(e) => { setSearch(e.target.value); setVisibleCount(24); }} placeholder="Search products, code or brand…" aria-label="Search products" />
                {search ? <button type="button" onClick={() => { setSearch(""); setVisibleCount(24); }} aria-label="Clear search">×</button> : <kbd>Ctrl K</kbd>}
              </label>
              <label className="pos2-sort-label">
                <span>Sort</span>
                <select value={sort} onChange={(e) => { setSort(e.target.value); setVisibleCount(24); }} aria-label="Sort products">
                  <option value="name">Name A–Z</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="stock">Most Stock</option>
                </select>
              </label>
            </div>

            <div className="pos2-filter-line">
              <div className="pos2-category-list" aria-label="Product categories">
                <button type="button" className={category === "all" ? "pos2-category active" : "pos2-category"} onClick={() => { setCategory("all"); setVisibleCount(24); }}>All products</button>
                {categories.filter((c) => c && c.id != null).map((c) => (
                  <button type="button" key={c.id} className={String(category) === String(c.id) ? "pos2-category active" : "pos2-category"} onClick={() => { setCategory(String(c.id)); setVisibleCount(24); }}>{c.name}</button>
                ))}
              </div>
              <label className="pos2-stock-toggle"><input type="checkbox" checked={stockOnly} onChange={(e) => { setStockOnly(e.target.checked); setVisibleCount(24); }} /><span>In stock only</span></label>
            </div>

            {loading ? (
              <div className="pos2-loading" role="status">Loading products…</div>
            ) : filtered.length === 0 ? (
              <div className="pos2-no-results">
                <div className="pos2-empty-illustration">⌕</div>
                <h3>No matching products</h3>
                <p>Try a different search or clear your filters.</p>
                <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setCategory("all"); setStockOnly(false); setVisibleCount(24); }}>Clear filters</button>
              </div>
            ) : (
              <>
                <div className="pos2-products">
                  {filtered.slice(0, visibleCount).map((product) => {
                    const inCart = quantities.get(String(product.id)) || 0;
                    const inStock = available(product);
                    const low = inStock && stockOf(product) <= Number(product.low_stock_threshold ?? 10);
                    return (
                      <button type="button" className={`pos2-product ${!inStock ? "is-unavailable" : ""}`} key={product.id} disabled={!inStock || inCart >= stockOf(product)} onClick={() => addToCart(product)} title={inStock ? `Add ${product.name} to sale` : `${product.name} is unavailable`}>
                        <div className="pos2-photo-wrap">
                          <ProductImage product={product} />
                          {!inStock && <span className="pos2-photo-badge is-out">{stockOf(product) <= 0 ? "Out of stock" : "Unavailable"}</span>}
                          {low && <span className="pos2-photo-badge is-low">Low stock</span>}
                          {inCart > 0 && <span className="pos2-in-cart">{inCart} in cart</span>}
                        </div>
                        <div className="pos2-product-meta">
                          <span className="pos2-code" title={product.product_code || "Product code not assigned"}>
                            Code: {product.product_code || "Not assigned"}{product.brand ? ` · ${product.brand}` : ""}
                          </span>
                          <h3 title={product.name}>{product.name}</h3>
                          <div className="pos2-product-footer">
                            <div><strong>{money(product.price)}</strong><small>{inStock ? `${stockOf(product)} ${product.unit || "pcs"} available` : "Not available"}</small></div>
                            <span className="pos2-add-symbol" aria-hidden="true">{inCart >= stockOf(product) ? "✓" : "+"}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {filtered.length > visibleCount && <button type="button" className="pos2-load-more" onClick={() => setVisibleCount((n) => n + 24)}>Show more products <span>({filtered.length - visibleCount} remaining)</span></button>}
              </>
            )}
          </section>

          <aside className="pos2-order" aria-label="Current sale">
            <div className="pos2-order-top">
              <div><span className="pos2-order-overline">YOUR ORDER</span><h2>Current sale <span>{itemsCount}</span></h2></div>
              {cart.length > 0 && <button type="button" className="pos2-clear" onClick={resetSale} disabled={processing}>Clear all</button>}
            </div>

            <form
              className="pos2-code-entry"
              onSubmit={(event) => {
                event.preventDefault();
                if (productCodeInput.trim()) addUsingProductCode(productCodeInput);
              }}
            >
              <label htmlFor="pos-product-code">Add product by code</label>
              <div className="pos2-code-entry-controls">
                <input
                  ref={codeInputRef}
                  id="pos-product-code"
                  type="text"
                  placeholder="e.g. RALH-0001"
                  value={productCodeInput}
                  onChange={handleProductCodeChange}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={loading || processing}
                  aria-describedby="pos-code-help pos-code-feedback"
                />
                <button
                  type="submit"
                  disabled={loading || processing || !productCodeInput.trim()}
                  aria-label="Add product by code"
                >Add</button>
              </div>
              <p id="pos-code-help" className="pos2-code-entry-help">
                Type a complete code to add automatically, or press Enter. F2 focuses this field.
              </p>
              {productCodeFeedback && (
                <p
                  id="pos-code-feedback"
                  className={`pos2-code-entry-feedback is-${productCodeFeedback.kind}`}
                  role={productCodeFeedback.kind === "error" ? "alert" : "status"}
                >{productCodeFeedback.text}</p>
              )}
            </form>

            <div className="pos2-order-list">
              {cart.length === 0 ? (
                <div className="pos2-cart-empty">
                  <span className="pos2-cart-empty-icon" aria-hidden="true">🛒</span>
                  <h3>Your cart is empty</h3>
                  <p>Select products from the catalog to get started.</p>
                </div>
              ) : (
                cart.map((item) => {
                  const latest = products.find((p) => String(p.id) === String(item.id));
                  const stock = stockOf(latest || item);
                  return (
                    <div className="pos2-cart-row" key={item.id}>
                      <ProductImage product={item} className="pos2-cart-thumb" />
                      <div className="pos2-cart-detail">
                        <div className="pos2-cart-row-top">
                          <div><strong title={item.name}>{item.name}</strong><small>{money(item.price)} each</small></div>
                          <button type="button" className="pos2-remove" onClick={() => setCart((prev) => prev.filter((p) => String(p.id) !== String(item.id)))} disabled={processing} aria-label={`Remove ${item.name}`}>×</button>
                        </div>
                        <div className="pos2-cart-row-bottom">
                          <div className="pos2-qty">
                            <button type="button" aria-label={`Decrease ${item.name} quantity`} onClick={() => updateQty(item.id, -1)} disabled={processing}>−</button>
                            <span>{item.quantity}</span>
                            <button type="button" aria-label={`Increase ${item.name} quantity`} onClick={() => updateQty(item.id, 1)} disabled={processing || Number(item.quantity) >= stock}>+</button>
                          </div>
                          <strong>{money(Number(item.price) * Number(item.quantity))}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pos2-payment-panel">
              <div className="pos2-totals">
                <div><span>Subtotal <small>({itemsCount} items)</small></span><strong>{money(subtotal)}</strong></div>
                <label className="pos2-discount-row"><span>Discount <small>(₱)</small></span><input type="number" min="0" max={subtotal} step="0.01" value={payment.discount} onChange={(e) => setPayment((p) => ({ ...p, discount: e.target.value }))} placeholder="0.00" disabled={processing || !cart.length} aria-label="Discount amount" /></label>
                {discountInvalid && <p className="pos2-field-error">Enter a discount between ₱0 and the subtotal.</p>}
                <div className="pos2-grand-total"><span>Total to pay</span><strong>{money(total)}</strong></div>
              </div>

              <div className="pos2-payment-section">
                <div className="pos2-input-heading"><h3>Payment method</h3><span>Choose one</span></div>
                <div className="pos2-methods">
                  {PAYMENT_METHODS.map((method) => <button key={method.value} type="button" className={`pos2-method ${payment.paymentMethod === method.value ? "selected" : ""}`} onClick={() => { setPayment((p) => ({ ...p, paymentMethod: method.value, customerId: method.value === "credit" ? p.customerId : "", amountTendered: method.value === "credit" ? "" : p.amountTendered })); setError(""); }} disabled={processing}><span aria-hidden="true">{method.icon}</span>{method.name}</button>)}
                </div>

                {isCredit ? (
                  <label className="pos2-field"><span>Customer <em>*</em></span><select className="form-control" value={payment.customerId} onChange={(e) => setPayment((p) => ({ ...p, customerId: e.target.value }))} disabled={processing}><option value="">Select credit customer</option>{customers.filter((c) => !c.status || c.status === "active").map((c) => <option key={c.id} value={c.id}>{c.name}{c.customer_code ? ` — ${c.customer_code}` : ""}</option>)}</select></label>
                ) : (
                  <div className="pos2-field">
                    <span>Amount received <em>*</em></span>
                    <div className="pos2-tender-input"><span>₱</span><input type="number" min="0" step="0.01" placeholder="0.00" value={payment.amountTendered} onChange={(e) => setPayment((p) => ({ ...p, amountTendered: e.target.value }))} disabled={processing} /></div>
                    <div className="pos2-quick-amounts">
                      <button type="button" onClick={() => setPayment((p) => ({ ...p, amountTendered: String(total) }))} disabled={processing || !cart.length}>Exact</button>
                      {[100, 200, 500, 1000, 2000, 5000].filter((n) => n >= total).slice(0, 3).map((n) => <button type="button" key={n} onClick={() => setPayment((p) => ({ ...p, amountTendered: String(n) }))} disabled={processing || !cart.length}>₱{n.toLocaleString("en-PH")}</button>)}
                    </div>
                    <div className={`pos2-change ${payment.amountTendered !== "" && tendered < total ? "insufficient" : ""}`}><span>{payment.amountTendered !== "" && tendered < total ? "Amount still due" : "Change"}</span><strong>{money(payment.amountTendered !== "" && tendered < total ? total - tendered : change)}</strong></div>
                  </div>
                )}

                <label className="pos2-field"><span>Order note <small>(optional)</small></span><textarea className="form-control" rows="2" value={payment.note} onChange={(e) => setPayment((p) => ({ ...p, note: e.target.value }))} placeholder="Add a note for this sale…" disabled={processing} /></label>
              </div>
            </div>
            <div className="pos2-checkout-wrap">
              <button type="button" className="pos2-checkout" disabled={!canCheckout || loading} onClick={completeSale}>{processing ? "Processing sale…" : <>Complete sale <span>{money(total)} <span aria-hidden="true">→</span></span></>}</button>
              <p>{cart.length === 0 ? "Add products to enable checkout" : isCredit && !payment.customerId ? "Select a customer to complete this credit sale" : !isCredit && !validPayment ? "Enter the amount received to continue" : "Review the order before completing the sale"}</p>
            </div>
          </aside>
        </div>
      </div>
      {receipt && <Receipt sale={receipt} onClose={() => { setReceipt(null); setSuccess(""); }} />}
    </>
  );
}
