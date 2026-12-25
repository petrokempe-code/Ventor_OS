import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardServer } from "../src/dashboard/server.js";

async function withServer(options, run) {
  const server = createDashboardServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("dashboard health reports database as not configured without credentials", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, databaseConfigured: false });
  });
});

test("overview exposes the seven registered agents and explicit empty database state", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/overview`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.databaseConfigured, false);
    assert.deepEqual(data.counts, {
      businesses: null,
      projects: null,
      tasks: null,
      pendingApprovals: null
    });
    assert.equal(data.agents.length, 7);
    assert.ok(data.agents.some((agent) => agent.id === "finance"));
  });
});

test("overview reads persisted portfolio counts using a database pool", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return { rows: [{
        businesses: 2,
        projects: 5,
        tasks: 12,
        pending_approvals: 3
      }] };
    }
  };

  await withServer({ pool }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/overview`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.databaseConfigured, true);
    assert.deepEqual(data.counts, {
      businesses: 2,
      projects: 5,
      tasks: 12,
      pendingApprovals: 3
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0], /approval_requests/);
  });
});

test("database query failures return a generic service error without leaking details", async () => {
  const pool = {
    async query() {
      throw new Error("sensitive database hostname and password must not be exposed");
    }
  };

  await withServer({ pool }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/overview`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error, "Dashboard data is temporarily unavailable.");
    assert.equal(JSON.stringify(body).includes("password"), false);
  });
});

test("dashboard serves its HTML and rejects unsupported methods and paths", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const page = await fetch(baseUrl);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(await page.text(), /VENTURE OS/);

    const stylesheet = await fetch(`${baseUrl}/styles.css`);
    assert.equal(stylesheet.status, 200);
    assert.ok(stylesheet.headers.get("content-type").includes("text/css"));
    assert.match(await stylesheet.text(), /--accent/);

    const script = await fetch(`${baseUrl}/dashboard.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type"), /javascript/);
    assert.match(await script.text(), /refreshDashboard/);

    const method = await fetch(`${baseUrl}/api/health`, { method: "POST" });
    assert.equal(method.status, 405);

    const missing = await fetch(`${baseUrl}/not-found`);
    assert.equal(missing.status, 404);
  });
});
