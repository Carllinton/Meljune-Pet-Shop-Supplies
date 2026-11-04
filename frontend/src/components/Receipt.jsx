import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const PAYMENT_LABELS = {
    cash: "Cash",
    gcash: "GCash",
    maya: "Maya",
    credit: "Credit",
};

const formatPeso = (value) =>
    Number(value || 0).toLocaleString("en-PH", {
        style: "currency",
        currency: "PHP",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

/**
 * Shared receipt preview for POS checkout and Transaction History.
 * Uses a portal so the modal is not clipped by the application layout.
 * All styles, including receipt-only printing, live in assets/main.css.
 */
export default function Receipt({ sale, onClose }) {
    const closeButtonRef = useRef(null);
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);

    // Keep event listeners stable even if the parent passes a new callback.
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        const previousFocus = document.activeElement;
        const previousHtmlOverflow = document.documentElement.style.overflow;

        document.body.classList.add("receipt-open");
        document.documentElement.style.overflow = "hidden";
        closeButtonRef.current?.focus();

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                event.preventDefault();
                onCloseRef.current?.();
                return;
            }

            if (event.key !== "Tab" || !dialogRef.current) return;

            const focusable = Array.from(
                dialogRef.current.querySelectorAll(
                    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                )
            ).filter((element) => element.getClientRects().length > 0);

            if (!focusable.length) {
                event.preventDefault();
                dialogRef.current.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const activeInside = dialogRef.current.contains(document.activeElement);

            if (event.shiftKey && (document.activeElement === first || !activeInside)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !activeInside)) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.classList.remove("receipt-open");
            document.documentElement.style.overflow = previousHtmlOverflow;
            document.removeEventListener("keydown", handleKeyDown);
            previousFocus?.focus?.();
        };
    }, []);

    const items = Array.isArray(sale.items) ? sale.items : [];
    const method = String(sale.payment_method || "").toLowerCase();
    const showTendered = method !== "credit";
    const totalItems = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

    const close = () => onCloseRef.current?.();

    return createPortal(
        <div
            className="receipt-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <section
                ref={dialogRef}
                className="receipt-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="receipt-modal-heading"
                aria-describedby="receipt-modal-description"
                tabIndex={-1}
            >
                <header className="receipt-modal-header no-print">
                    <div className="receipt-modal-heading">
                        <span className="receipt-modal-icon" aria-hidden="true">🧾</span>
                        <div>
                            <span className="receipt-modal-eyebrow">SALES RECEIPT</span>
                            <h2 id="receipt-modal-heading">Receipt preview</h2>
                            <p id="receipt-modal-description">
                                Review the transaction, then print a copy for the customer.
                            </p>
                        </div>
                    </div>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        className="receipt-modal-close"
                        aria-label="Close receipt preview"
                        onClick={close}
                    >
                        <span aria-hidden="true">×</span>
                    </button>
                </header>

                <div className="receipt-preview-area">
                    <article className="shop-receipt" aria-label={`Sales receipt ${sale.receipt_no || ""}`}>
                        <header className="receipt-shop-heading">
                            <span className="receipt-shop-logo" aria-hidden="true">🐾</span>
                            <h3>Meljune Store</h3>
                            <p>Pet Shop Supplies</p>
                            <span>SALES RECEIPT</span>
                        </header>

                        <div className="receipt-identifier">
                            <span>Receipt no.</span>
                            <strong>{sale.receipt_no || `#${sale.sale_id || sale.id || "—"}`}</strong>
                        </div>

                        <div className="receipt-meta">
                            <span>Date &amp; time</span>
                            <strong>{formatDate(sale.created_at)}</strong>
                        </div>
                        <div className="receipt-meta">
                            <span>Customer</span>
                            <strong>{sale.customer_name || "Walk-in Customer"}</strong>
                        </div>
                        <div className="receipt-meta">
                            <span>Payment method</span>
                            <strong>{PAYMENT_LABELS[method] || sale.payment_method || "—"}</strong>
                        </div>

                        <div className="receipt-section-label">
                            <span>Purchased items</span>
                            <span>{totalItems} {totalItems === 1 ? "item" : "items"}</span>
                        </div>

                        <table className="receipt-items">
                            <thead>
                                <tr>
                                    <th scope="col">Product</th>
                                    <th scope="col">Qty</th>
                                    <th scope="col">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((item, index) => (
                                    <tr key={item.id ?? `${item.product_id || "item"}-${index}`}>
                                        <td>
                                            <strong>{item.product_name || item.name || "Product"}</strong>
                                            <small>
                                                {item.product_code ? `${item.product_code} · ` : ""}
                                                {formatPeso(item.unit_price)} each
                                            </small>
                                        </td>
                                        <td>{Number(item.quantity) || 0}</td>
                                        <td>{formatPeso(Number(item.quantity || 0) * Number(item.unit_price || 0))}</td>
                                    </tr>
                                ))}
                                {!items.length && (
                                    <tr>
                                        <td colSpan={3} className="receipt-empty-items">No item details available.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>

                        <div className="receipt-totals">
                            <div className="receipt-meta">
                                <span>Subtotal</span>
                                <strong>{formatPeso(sale.subtotal)}</strong>
                            </div>
                            <div className="receipt-meta">
                                <span>Discount</span>
                                <strong>{Number(sale.discount || 0) > 0 ? "−" : ""}{formatPeso(sale.discount)}</strong>
                            </div>
                            <div className="receipt-total">
                                <strong>Total</strong>
                                <strong>{formatPeso(sale.total)}</strong>
                            </div>
                            {showTendered && (
                                <>
                                    <div className="receipt-meta">
                                        <span>Amount tendered</span>
                                        <strong>{formatPeso(sale.amount_tendered)}</strong>
                                    </div>
                                    <div className="receipt-meta">
                                        <span>Change</span>
                                        <strong>{formatPeso(sale.change_given)}</strong>
                                    </div>
                                </>
                            )}
                            {!showTendered && (
                                <p className="receipt-credit-note">Charged to customer credit account.</p>
                            )}
                        </div>

                        <footer className="receipt-shop-footer">
                            <strong>Thank you for shopping with us!</strong>
                            <span>Please keep this receipt for your records.</span>
                        </footer>
                    </article>
                </div>

                <footer className="receipt-modal-footer receipt-actions no-print">
                    <span className="receipt-modal-hint">Prints only this receipt — not the entire page.</span>
                    <div className="receipt-modal-buttons">
                        <button type="button" className="btn btn-ghost" onClick={close}>
                            Close
                        </button>
                        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                            Print receipt
                        </button>
                    </div>
                </footer>
            </section>
        </div>,
        document.body
    );
}
