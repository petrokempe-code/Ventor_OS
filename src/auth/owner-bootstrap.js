import { hashPassword } from "./password-credentials.js";

const EMAIL_PATTERN = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

export function validateOwnerBootstrapInput(email, password) {
  if (typeof email !== "string") throw new TypeError("OWNER_EMAIL must be a string.");
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length < 3 || normalizedEmail.length > 320 || !EMAIL_PATTERN.test(normalizedEmail)) {
    throw new TypeError("OWNER_EMAIL must be a valid email address.");
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 1024) {
    throw new TypeError("OWNER_PASSWORD must contain between 12 and 1024 characters.");
  }
  return Object.freeze({ email: normalizedEmail, password });
}

export async function bootstrapInitialOwner({ client, email, password } = {}) {
  if (!client || typeof client.query !== "function") {
    throw new TypeError("A PostgreSQL client with query() is required.");
  }
  const input = validateOwnerBootstrapInput(email, password);
  const passwordHash = await hashPassword(input.password);

  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(731942, 2)");
    const existing = await client.query("SELECT id FROM users LIMIT 1");
    if ((existing.rowCount ?? existing.rows?.length ?? 0) > 0) {
      const error = new Error("Owner bootstrap is disabled because at least one user already exists.");
      error.code = "OWNER_ALREADY_EXISTS";
      throw error;
    }

    const inserted = await client.query(
      "INSERT INTO users (email, password_hash, status) VALUES ($1, $2, 'active') RETURNING id",
      [input.email, passwordHash]
    );
    const userId = inserted.rows?.[0]?.id;
    if (typeof userId !== "string" || !userId) {
      throw new Error("Owner bootstrap did not receive a created user ID.");
    }

    await client.query(
      "INSERT INTO user_roles (user_id, role, granted_by) VALUES ($1, 'owner', NULL)",
      [userId]
    );
    await client.query("COMMIT");
    return Object.freeze({ userId, email: input.email });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
