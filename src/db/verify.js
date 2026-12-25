const READ_ONLY_IDENTITY_QUERY = `
  SELECT
    current_database() AS database,
    current_user AS role,
    current_schema() AS schema,
    current_setting('server_version') AS server_version
`;

export async function verifyDatabase(pool) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }

  try {
    const result = await pool.query(READ_ONLY_IDENTITY_QUERY);
    const row = result.rows?.[0];
    if (!row) throw new Error("Database identity query returned no row.");

    return Object.freeze({
      database: row.database,
      role: row.role,
      schema: row.schema,
      serverVersion: row.server_version
    });
  } catch {
    throw new Error("Database verification failed.");
  }
}
