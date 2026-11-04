import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const formatPeso = (value) =>
    Number(value || 0).toLocaleString("en-PH", {
        style: "currency",
        currency: "PHP",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

function Receipt({ sale, onClose }) {
    const closeButton = useRef(null);

    useEffect(() => {
        const previousElement = document.activeElement;

        document.body.classList.add("receipt-open");
        closeButton.current?.focus();

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                onClose();
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.body.classList.remove("receipt-open");
            document.removeEventListener("keydown", handleKeyDown);
            previousElement?.focus();
        };
    }, [onClose]);

    const receiptDate = sale.created_at
        ? new Date(sale.created_at)
        : null;

    const formattedDate =
        receiptDate && !Number.isNaN(receiptDate.getTime())
            ? receiptDate.toLocaleString("en-PH", {
                  timeZone: "Asia/Manila",
              })
            : "—";

    return createPortal(
        <div className="receipt-overlay">
            <div
                className="receipt-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="receipt-title"
            >
                <div className="receipt-actions no-print">
                    <button
                        ref={closeButton}
                        type="button"
                        className="btn btn-ghost"
                        onClick={onClose}
                    >
                        Close
                    </button>

                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => window.print()}
                    >
                        Print Receipt
                    </button>
                </div>

                <article className="shop-receipt">
                    <header>
                        <h2 id="receipt-title">Meljune Store</h2>
                        <p>Pet Supplies</p>
                        <p>SALES RECEIPT</p>
                    </header>

                    <div className="receipt-meta">
                        <span>Receipt</span>
                        <strong>{sale.receipt_no}</strong>
                    </div>

                    <div className="receipt-meta">
                        <span>Date</span>
                        <span>{formattedDate}</span>
                    </div>

                    {sale.customer_name && (
                        <div className="receipt-meta">
                            <span>Customer</span>
                            <span>{sale.customer_name}</span>
                        </div>
                    )}

                    <table className="receipt-items">
                        <thead>
                            <tr>
                                <th>Item</th>
                                <th>Qty</th>
                                <th>Base Price</th>
                                <th>Amount</th>
                            </tr>
                        </thead>

                        <tbody>
                            {(sale.items || []).map((item, index) => (
                                <tr
                                    key={
                                        item.id ||
                                        `${item.product_id}-${index}`
                                    }
                                >
                                    <td>
                                        {item.product_name || item.name}
                                        <small>
                                            {item.product_code || ""}
                                        </small>
                                    </td>

                                    <td>{item.quantity}</td>

                                    <td>{formatPeso(item.unit_price)}</td>

                                    <td>
                                        {formatPeso(
                                            Number(item.quantity) *
                                                Number(item.unit_price)
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="receipt-meta">
                        <span>Subtotal</span>
                        <span>{formatPeso(sale.subtotal)}</span>
                    </div>

                    <div className="receipt-meta">
                        <span>Discount</span>
                        <span>{formatPeso(sale.discount)}</span>
                    </div>

                    <div className="receipt-meta">
                        <span>Payment</span>
                        <span>
                            {String(
                                sale.payment_method || ""
                            ).toUpperCase()}
                        </span>
                    </div>

                    {sale.payment_method !== "credit" && (
                        <>
                            <div className="receipt-meta">
                                <span>Amount Tendered</span>
                                <span>
                                    {formatPeso(sale.amount_tendered)}
                                </span>
                            </div>

                            <div className="receipt-meta">
                                <span>Change</span>
                                <span>
                                    {formatPeso(sale.change_given)}
                                </span>
                            </div>
                        </>
                    )}

                    <div className="receipt-meta receipt-total">
                        <strong>TOTAL</strong>
                        <strong>{formatPeso(sale.total)}</strong>
                    </div>

                    <footer>
                        <p>Thank you for shopping with us!</p>
                        <p>Please keep this receipt for your records.</p>
                    </footer>
                </article>
            </div>
        </div>,
        document.body
    );
}

export default Receipt;