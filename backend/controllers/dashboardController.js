const db = require("../config/database");

const getDashboard = async (req, res) => {
    try {

        // =========================================
        // PRODUCT STATISTICS
        // =========================================

        const [[productStats]] = await db.query(`
            SELECT
                COUNT(*) AS total_products,
                COALESCE(SUM(quantity), 0) AS total_stock,
                COUNT(DISTINCT category_id) AS total_categories,

                COALESCE(
                    SUM(
                        CASE
                            WHEN quantity = 0 THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS out_of_stock,

                COALESCE(
                    SUM(
                        CASE
                            WHEN quantity > 0
                            AND quantity <= low_stock_threshold
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS low_stock,

                COALESCE(
                    SUM(
                        CASE
                            WHEN expiration_date IS NOT NULL
                            AND expiration_date < CURDATE()
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS expired,

                COALESCE(
                    SUM(
                        CASE
                            WHEN expiration_date IS NOT NULL
                            AND expiration_date BETWEEN
                                CURDATE()
                                AND DATE_ADD(
                                    CURDATE(),
                                    INTERVAL 30 DAY
                                )
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS expiring_soon,

                COALESCE(
                    SUM(quantity * price),
                    0
                ) AS total_value

            FROM products
            WHERE status = 'active'
        `);


        // =========================================
        // CATEGORY STATISTICS
        // =========================================

        const [categories] = await db.query(`
            SELECT
                c.name,
                c.color,
                COUNT(p.id) AS product_count,
                COALESCE(SUM(p.quantity), 0) AS total_qty

            FROM categories c

            LEFT JOIN products p
                ON p.category_id = c.id
                AND p.status = 'active'

            GROUP BY
                c.id,
                c.name,
                c.color

            ORDER BY product_count DESC

        `);


        // =========================================
        // LOW STOCK PRODUCTS
        // =========================================

        const [lowStock] = await db.query(`
            SELECT
                p.name,
                p.quantity,
                p.low_stock_threshold,
                c.name AS category,
                p.id

            FROM products p

            JOIN categories c
                ON c.id = p.category_id

            WHERE p.status = 'active'
              AND p.quantity <= p.low_stock_threshold

            ORDER BY p.quantity ASC

            LIMIT 8
        `);


        // =========================================
        // RECENT STOCK TRANSACTIONS
        // =========================================

        const [recentTransactions] = await db.query(`
            SELECT
                st.*,
                p.name AS product_name,
                a.full_name AS admin_name

            FROM stock_transactions st

            JOIN products p
                ON p.id = st.product_id

            JOIN admins a
                ON a.id = st.admin_id

            ORDER BY st.created_at DESC

            LIMIT 8
        `);


        // =========================================
        // MONTHLY STOCK MOVEMENT
        // =========================================

        const [monthly] = await db.query(`
            WITH RECURSIVE months AS (
                SELECT CAST(DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01') AS DATE) AS month_start
                UNION ALL
                SELECT DATE_ADD(month_start, INTERVAL 1 MONTH) FROM months
                WHERE month_start < CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)
            )
            SELECT DATE_FORMAT(m.month_start, '%b %Y') AS month,
                COALESCE(SUM(CASE WHEN st.transaction_type = 'stock_in' THEN st.quantity ELSE 0 END), 0) AS stock_in,
                COALESCE(SUM(CASE WHEN st.transaction_type = 'stock_out' THEN st.quantity ELSE 0 END), 0) AS stock_out
            FROM months m LEFT JOIN stock_transactions st
              ON st.created_at >= m.month_start
             AND st.created_at < DATE_ADD(m.month_start, INTERVAL 1 MONTH)
            GROUP BY m.month_start ORDER BY m.month_start
        `);


        // =========================================
        // CUSTOMER STATISTICS
        // =========================================

        const [[customerStats]] = await db.query(`
            SELECT
                COUNT(*) AS total_customers

            FROM customers

            WHERE status = 'active'
        `);


        // =========================================
        // SALES SUMMARY
        // =========================================

        const [[salesSummary]] = await db.query(`
            SELECT

                COUNT(*) AS total_sales,

                COALESCE(
                    SUM(total),
                    0
                ) AS total_revenue,

                COALESCE(
                    AVG(total),
                    0
                ) AS average_sale

            FROM sales
        `);


        // =========================================
        // TODAY'S SALES
        // =========================================

        const [[todaySales]] = await db.query(`
            SELECT

                COUNT(*) AS sales_count,

                COALESCE(
                    SUM(total),
                    0
                ) AS revenue

            FROM sales

            WHERE DATE(created_at) = CURDATE()
        `);


        // =========================================
        // YEARLY SALES
        // =========================================

        const [yearlySales] = await db.query(`
            SELECT

                YEAR(created_at) AS period,

                COUNT(*) AS sales_count,

                COALESCE(
                    SUM(total),
                    0
                ) AS revenue

            FROM sales

            GROUP BY
                YEAR(created_at)

            ORDER BY
                YEAR(created_at)
        `);


        // =========================================
        // MONTHLY SALES
        // =========================================

        const [monthlySales] = await db.query(`
            SELECT

                DATE_FORMAT(
                    MIN(created_at),
                    '%Y-%m'
                ) AS period_key,

                DATE_FORMAT(
                    MIN(created_at),
                    '%b %Y'
                ) AS period,

                COUNT(*) AS sales_count,

                COALESCE(
                    SUM(total),
                    0
                ) AS revenue

            FROM sales

            GROUP BY
                YEAR(created_at),
                MONTH(created_at)

            ORDER BY
                YEAR(created_at),
                MONTH(created_at)
        `);


        // =========================================
        // WEEKLY SALES
        // =========================================

        const [weeklySales] = await db.query(`
            SELECT

                YEAR(MIN(created_at)) AS year,

                WEEK(
                    MIN(created_at),
                    1
                ) AS week,

                CONCAT(
                    'Week ',
                    WEEK(MIN(created_at), 1),
                    ' ',
                    YEAR(MIN(created_at))
                ) AS period,

                COUNT(*) AS sales_count,

                COALESCE(
                    SUM(total),
                    0
                ) AS revenue

            FROM sales

            GROUP BY
                YEAR(created_at),
                WEEK(created_at, 1)

            ORDER BY
                YEAR(created_at),
                WEEK(created_at, 1)
        `);


        // =========================================
        // DAILY SALES
        // =========================================

        const [dailySales] = await db.query(`
            SELECT

                DATE_FORMAT(MIN(created_at), '%Y-%m-%d') AS period_key,

                DATE_FORMAT(
                    MIN(created_at),
                    '%b %d, %Y'
                ) AS period,

                COUNT(*) AS sales_count,

                COALESCE(
                    SUM(total),
                    0
                ) AS revenue

            FROM sales

            GROUP BY
                DATE(created_at)

            ORDER BY
                DATE(created_at)
        `);


        // =========================================
        // TOP SELLING PRODUCTS
        // =========================================
        // sale_items does NOT have a subtotal column.
        // Revenue is calculated using quantity * unit_price.

        const [topProducts] = await db.query(`
            SELECT
                p.id,
                p.name,

                SUM(
                    si.quantity
                ) AS quantity_sold,

                COALESCE(
                    SUM(
                        si.quantity * si.unit_price
                    ),
                    0
                ) AS revenue

            FROM sale_items si

            INNER JOIN products p
                ON p.id = si.product_id

            GROUP BY
                p.id,
                p.name

            ORDER BY
                quantity_sold DESC,
                revenue DESC

            LIMIT 5
        `);


        // =========================================
        // SUPPLIER STATISTICS
        // =========================================

        const [[supplierStats]] = await db.query(`
            SELECT
                COUNT(*) AS total_suppliers

            FROM suppliers
        `);


        // Additional dashboard summaries; all figures come from existing tables.
        const [[creditStats]] = await db.query(`
            SELECT COALESCE(SUM(GREATEST(balance, 0)), 0) AS outstanding,
                   COALESCE(SUM(balance > 0), 0) AS customers_with_balance
            FROM (
                SELECT customer_id, SUM(CASE WHEN transaction_type = 'credit'
                    THEN amount ELSE -amount END) AS balance
                FROM credit_transactions GROUP BY customer_id
            ) balances
        `);
        const [paymentMethods] = await db.query(`
            SELECT payment_method, COUNT(*) AS sales_count,
                   COALESCE(SUM(total), 0) AS total
            FROM sales GROUP BY payment_method ORDER BY total DESC
        `);
        const [recentSales] = await db.query(`
            SELECT s.id, s.receipt_no, s.total, s.payment_method,
                   s.created_at, a.full_name AS cashier
            FROM sales s LEFT JOIN admins a ON a.id = s.admin_id
            ORDER BY s.created_at DESC, s.id DESC LIMIT 8
        `);
        const [expiryProducts] = await db.query(`
            SELECT id, name, quantity,
                   DATE_FORMAT(expiration_date, '%Y-%m-%d') AS expiration_date,
                   DATEDIFF(expiration_date, CURDATE()) AS days_remaining
            FROM products WHERE status = 'active' AND quantity > 0
              AND expiration_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
            ORDER BY expiration_date, id LIMIT 8
        `);

        // =========================================
        // RESPONSE
        // =========================================

        res.json({
            success: true,

            data: {

                // PRODUCT DATA
                products: productStats,
                credit: creditStats,
                payment_methods: paymentMethods,
                recent_sales: recentSales,
                expiry_products: expiryProducts,

                // CATEGORY DATA
                categories: categories,

                // LOW STOCK
                low_stock: lowStock,

                // RECENT INVENTORY TRANSACTIONS
                recent_transactions:
                    recentTransactions,

                // STOCK MOVEMENT
                monthly: monthly,

                // CUSTOMERS
                customers: customerStats,

                // =====================================
                // SALES ANALYTICS
                // =====================================

                sales: {

                    // Overall sales
                    total_sales:
                        salesSummary.total_sales,

                    total_revenue:
                        salesSummary.total_revenue,

                    average_sale:
                        salesSummary.average_sale,

                    // Today's sales
                    today_sales:
                        todaySales.sales_count,

                    today_revenue:
                        todaySales.revenue,

                    // Sales by period
                    yearly:
                        yearlySales,

                    monthly:
                        monthlySales,

                    weekly:
                        weeklySales,

                    daily:
                        dailySales,

                    // Top selling products
                    top_products:
                        topProducts
                },

                // SUPPLIERS
                suppliers: supplierStats
            }
        });

    } catch (error) {

        console.error(
            "Error fetching dashboard data:",
            error
        );

        console.error(
            "Message:",
            error.message
        );

        console.error(
            "Code:",
            error.code
        );

        console.error(
            "SQL State:",
            error.sqlState
        );

        console.error(
            "SQL Message:",
            error.sqlMessage
        );

        res.status(500).json({
            success: false,
            message:
                "Failed to fetch dashboard data"
        });
    }
};


module.exports = {
    getDashboard
};