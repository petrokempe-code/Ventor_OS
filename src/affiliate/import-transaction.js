/**
 * Runs one affiliate import batch on a dedicated PostgreSQL connection.
 * The callback must use the supplied client exclusively for all batch writes.
 * This helper is infrastructure only; no import route invokes it yet.
 */
export async function runAffiliateImportTransaction(pool, work) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("pool.connect must be a function");
  }
  if (typeof work !== "function") {
    throw new TypeError("work must be a function");
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const result = await work(client);

    await client.query("COMMIT");
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        if (error && (typeof error === "object" || typeof error === "function")) {
          Object.defineProperty(error, "rollbackError", {
            configurable: true,
            enumerable: false,
            value: rollbackError
          });
        }
      }
    }
    throw error;
  } finally {
    client.release();
  }
}
