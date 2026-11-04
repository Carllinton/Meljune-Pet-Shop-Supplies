/**
 * ONE-TIME MIGRATION for Meljune POS.
 *
 * Run with the existing backend stopped:
 *   cd backend
 *   node scripts/renumberProductCodes.js
 *
 * Reassigns existing products by increasing products.id:
 * RALH-0001, RALH-0002, ...
 * Then initializes the transactional counter used by the product API.
 *
 * Product IDs, inventory, sale_items, and stock_transactions are not modified.
 * A CSV containing the previous codes is written BEFORE any product updates.
 */
const fs = require("fs");
const path = require("path");
const db = require("../config/database");
const { formatProductCode } = require("../utils/generateProductCode");

const LOCK_NAME = "meljune_product_code_setup";
const COUNTER_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS product_code_sequences (
    sequence_name VARCHAR(32) NOT NULL PRIMARY KEY,
    last_number INT UNSIGNED NOT NULL DEFAULT 0
  ) ENGINE=InnoDB
`;

function csvValue(value) {
  const valueString = value === null || value === undefined ? "" : String(value);
  return `"${valueString.replace(/"/g, '""')}"`;
}

function formatBackupDate(date) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function migrate() {
  let connection;
  let locked = false;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();

    const [[{ acquired }]] = await connection.query(
      "SELECT GET_LOCK(?, 15) AS acquired",
      [LOCK_NAME]
    );
    if (Number(acquired) !== 1) {
      throw new Error("Could not acquire product code migration lock. Try again when no other migration is running.");
    }
    locked = true;

    // Only run the one-time migration on InnoDB tables (needed for rollback).
    const [engines] = await connection.query(`
      SELECT ENGINE AS engine
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'
    `);
    if (engines.length !== 1 || String(engines[0].engine).toUpperCase() !== "INNODB") {
      throw new Error("The products table must use InnoDB for a safe, reversible migration.");
    }

    // The actual product code is stored on products; this table holds the
    // last USED number, including numbers of subsequently deleted products.
    // CREATE TABLE is deliberately outside the product-update transaction.
    await connection.query(COUNTER_TABLE_SQL);

    const [initialized] = await connection.query(
      "SELECT last_number FROM product_code_sequences WHERE sequence_name = 'products'"
    );
    if (initialized.length) {
      console.log("Product code sequence already set up. No changes made.");
      return;
    }

    const [foreignKeys] = await connection.query(`
      SELECT TABLE_NAME AS referencing_table, COLUMN_NAME AS referencing_column
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE REFERENCED_TABLE_SCHEMA = DATABASE()
        AND REFERENCED_TABLE_NAME = 'products'
        AND REFERENCED_COLUMN_NAME = 'product_code'
    `);
    if (foreignKeys.length) {
      const names = foreignKeys.map((f) => `${f.referencing_table}.${f.referencing_column}`);
      throw new Error(`The product_code field is referenced by foreign keys (${names.join(", ")}). Migration cancelled for safety.`);
    }

    const [columns] = await connection.query(`
      SELECT CHARACTER_MAXIMUM_LENGTH AS max_length
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'products'
        AND COLUMN_NAME = 'product_code'
    `);
    if (columns.length !== 1 || !columns[0].max_length) {
      throw new Error("Cannot identify products.product_code string column length.");
    }

    const maxLength = Number(columns[0].max_length);
    const [products] = await connection.query(
      "SELECT id, product_code FROM products ORDER BY id ASC"
    );
    const plan = products.map((item, index) => ({
      id: item.id,
      old_code: item.product_code,
      new_code: formatProductCode(index + 1)
    }));

    if (plan.length > 99999999) {
      throw new Error("Too many products for the temporary 9-character migration codes.");
    }
    if (plan.some((item) => item.new_code.length > maxLength)) {
      throw new Error(
        `products.product_code allows only ${maxLength} characters, but the new code needs more. ` +
        "Widen the column to VARCHAR(20) first, then rerun the script."
      );
    }

    // Two passes prevent duplicate-key collisions even if existing codes are
    // already in RALH format but belong to different products.
    // Temporary codes are always 9 characters long.
    const currentCodes = new Set(plan.map((item) => item.old_code));
    const prefixes = ["Z", "Y", "X", "Q", "W", "V", "K", "J", "T", "U"];
    const prefix = prefixes.find((candidate) => plan.every((_, index) =>
      !currentCodes.has(`${candidate}${String(index + 1).padStart(8, "0")}`)
    ));
    if (!prefix) {
      throw new Error("Could not find a collision-free temporary product code prefix.");
    }

    const backupDirectory = path.join(__dirname, "../backups");
    fs.mkdirSync(backupDirectory, { recursive: true });
    const backupPath = path.join(
      backupDirectory,
      `product-codes-before-${formatBackupDate(new Date())}.csv`
    );
    const contents = [
      "product_id,old_product_code,new_product_code",
      ...plan.map((item) => [item.id, item.old_code, item.new_code].map(csvValue).join(","))
    ].join("\r\n") + "\r\n";
    fs.writeFileSync(backupPath, contents, { encoding: "utf8", flag: "wx", mode: 0o600 });
    console.log(`Saved original product codes: ${backupPath}`);

    await connection.beginTransaction();
    transactionStarted = true;

    // Lock and re-check records within the transaction so the backup matches
    // exactly what we are about to modify.
    const [lockedRows] = await connection.query(
      "SELECT id, product_code FROM products ORDER BY id ASC FOR UPDATE"
    );
    const unchanged = lockedRows.length === plan.length && lockedRows.every((row, index) =>
      String(row.id) === String(plan[index].id) &&
      row.product_code === plan[index].old_code
    );
    if (!unchanged) {
      throw new Error("Products changed while preparing the migration. No product codes were updated. Stop the backend and try again.");
    }

    for (let index = 0; index < plan.length; index += 1) {
      const temporaryCode = `${prefix}${String(index + 1).padStart(8, "0")}`;
      await connection.query(
        "UPDATE products SET product_code = ? WHERE id = ?",
        [temporaryCode, plan[index].id]
      );
    }

    for (const item of plan) {
      await connection.query(
        "UPDATE products SET product_code = ? WHERE id = ?",
        [item.new_code, item.id]
      );
    }

    await connection.query(
      "INSERT INTO product_code_sequences (sequence_name, last_number) VALUES ('products', ?)",
      [plan.length]
    );
    await connection.commit();
    transactionStarted = false;

    console.log(`Success: ${plan.length} existing product(s) renumbered.`);
    console.log("Next product code:", formatProductCode(plan.length + 1));
    console.log("Product IDs, stock, and sales records were not changed.");
  } catch (error) {
    if (transactionStarted && connection) {
      try { await connection.rollback(); } catch (rollbackError) {
        console.error("Rollback failed:", rollbackError.message);
      }
    }
    console.error("Migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    if (connection) {
      if (locked) {
        try { await connection.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]); }
        catch (error) { console.error("Failed to release migration lock:", error.message); }
      }
      connection.release();
    }
    await db.end();
  }
}

if (require.main === module) migrate();
module.exports = { migrate };
