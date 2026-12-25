import { randomUUID } from "node:crypto";

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${label} is required.`);
  }
}

async function inTransaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally {
    client.release();
  }
}

export function createPortfolioRepository({ pool }) {
  if (!pool || typeof pool.connect !== "function" || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }

  return Object.freeze({
    async createBusiness({ id = randomUUID(), name, slug, description = "", createdBy }) {
      requireText(name, "name");
      requireText(slug, "slug");
      requireText(createdBy, "createdBy");

      return inTransaction(pool, async (client) => {
        const inserted = await client.query(
          `INSERT INTO businesses (id, name, slug, description)
           VALUES ($1::uuid, $2, $3, $4)
           RETURNING id, name, slug, description, status, created_at, updated_at`,
          [id, name.trim(), slug.trim(), description]
        );
        await client.query(
          `INSERT INTO audit_events (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, 'business.created', 'business', $2, $3::jsonb)`,
          [createdBy, id, JSON.stringify({ name, slug })]
        );
        return inserted.rows[0];
      });
    },

    async createProject({ id = randomUUID(), businessId, name, description = "", createdBy }) {
      requireText(businessId, "businessId");
      requireText(name, "name");
      requireText(createdBy, "createdBy");

      return inTransaction(pool, async (client) => {
        const inserted = await client.query(
          `INSERT INTO projects (id, business_id, name, description)
           VALUES ($1::uuid, $2::uuid, $3, $4)
           RETURNING id, business_id, name, description, status, created_at, updated_at`,
          [id, businessId, name.trim(), description]
        );
        await client.query(
          `INSERT INTO audit_events (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, 'project.created', 'project', $2, $3::jsonb)`,
          [createdBy, id, JSON.stringify({ businessId, name })]
        );
        return inserted.rows[0];
      });
    },

    async listBusinesses({ limit = 50 } = {}) {
      const boundedLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
      const result = await pool.query(
        `SELECT id, name, slug, description, status, created_at, updated_at
         FROM businesses ORDER BY created_at DESC LIMIT $1`,
        [boundedLimit]
      );
      return result.rows;
    },

    async listProjects({ businessId, limit = 50 } = {}) {
      requireText(businessId, "businessId");
      const boundedLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
      const result = await pool.query(
        `SELECT id, business_id, name, description, status, created_at, updated_at
         FROM projects WHERE business_id = $1::uuid ORDER BY created_at DESC LIMIT $2`,
        [businessId, boundedLimit]
      );
      return result.rows;
    }
  });
}
