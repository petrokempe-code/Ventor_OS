export async function verifyDatabaseConnection(pool) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }

  const result = await pool.query("SELECT 1 AS venture_os_connection_check");
  if (result?.rows?.[0]?.venture_os_connection_check !== 1) {
    throw new Error("Database connectivity probe returned an unexpected result.");
  }

  return Object.freeze({ reachable: true });
}
