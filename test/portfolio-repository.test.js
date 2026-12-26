import test from "node:test";
import assert from "node:assert/strict";
import { createPortfolioRepository } from "../src/repositories/portfolio-repository.js";

function fakePool() {
  const calls = [];
  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes("INSERT INTO businesses")) return { rows: [{ id: values[0], name: values[1], slug: values[2] }] };
      if (sql.includes("INSERT INTO projects")) return { rows: [{ id: values[0], business_id: values[1], name: values[2] }] };
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: "RELEASE", values: [] }); }
  };
  return {
    calls,
    async connect() { return client; },
    async query(sql, values = []) { calls.push({ sql, values }); return { rows: [] }; }
  };
}

test("business creation and audit event are committed together", async () => {
  const pool = fakePool();
  const repository = createPortfolioRepository({ pool });
  const business = await repository.createBusiness({
    id: "00000000-0000-4000-8000-000000000011",
    name: "Portfolio Product",
    slug: "portfolio-product",
    createdBy: "owner"
  });
  assert.equal(business.slug, "portfolio-product");
  assert.ok(pool.calls.some((call) => call.sql.includes("business.created")));
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("project creation records its parent business and audit event", async () => {
  const pool = fakePool();
  const repository = createPortfolioRepository({ pool });
  const project = await repository.createProject({
    businessId: "00000000-0000-4000-8000-000000000011",
    name: "Launch",
    createdBy: "owner"
  });
  assert.equal(project.business_id, "00000000-0000-4000-8000-000000000011");
  assert.ok(pool.calls.some((call) => call.sql.includes("project.created")));
});

test("portfolio writes require an actor identity", async () => {
  const pool = fakePool();
  const repository = createPortfolioRepository({ pool });
  await assert.rejects(
    repository.createBusiness({ name: "x", slug: "x" }),
    /createdBy is required/
  );
  assert.equal(pool.calls.length, 0);
});
