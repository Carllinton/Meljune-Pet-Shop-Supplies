// Central, transaction-safe product code generator.
// Run `node scripts/renumberProductCodes.js` once before creating products.
const SEQUENCE_NAME = "products";

function formatProductCode(number) {
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error("Invalid product code sequence number");
  }
  return `RALH-${String(number).padStart(4, "0")}`;
}

function missingSequenceError() {
  const error = new Error(
    "Product code sequence is not set up. Run: node scripts/renumberProductCodes.js"
  );
  error.code = "PRODUCT_CODE_SETUP_REQUIRED";
  return error;
}

// Must be called BETWEEN beginTransaction() and commit() using the SAME connection.
// SELECT ... FOR UPDATE locks one sequence row; concurrent requests wait their turn.
async function generateProductCode(connection) {
  let rows;
  try {
    [rows] = await connection.query(
      "SELECT last_number FROM product_code_sequences WHERE sequence_name = ? FOR UPDATE",
      [SEQUENCE_NAME]
    );
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") throw missingSequenceError();
    throw error;
  }

  if (rows.length !== 1) throw missingSequenceError();

  const nextNumber = Number(rows[0].last_number) + 1;
  const productCode = formatProductCode(nextNumber);

  await connection.query(
    "UPDATE product_code_sequences SET last_number = ? WHERE sequence_name = ?",
    [nextNumber, SEQUENCE_NAME]
  );

  return productCode;
}

// Preview is informational; the final number is reserved when the product saves.
async function previewNextProductCode(db) {
  let rows;
  try {
    [rows] = await db.query(
      "SELECT last_number FROM product_code_sequences WHERE sequence_name = ?",
      [SEQUENCE_NAME]
    );
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") throw missingSequenceError();
    throw error;
  }

  if (rows.length !== 1) throw missingSequenceError();
  return formatProductCode(Number(rows[0].last_number) + 1);
}

module.exports = { generateProductCode, previewNextProductCode, formatProductCode };
