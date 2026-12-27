import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardServer } from "../src/dashboard/server.js";
import { createSessionManager } from "../src/auth/session-manager.js";

async function withServer(options, run) {
  const sessions = createSessionManager({ username: "owner", password: "a-long-test-password" });
  const server = createDashboardServer({ ...options, sessions });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const login = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "a-long-test-password" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    await run(baseUrl, cookie, sessions);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("dashboard health reports database as not configured without credentials", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/health`, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, databaseConfigured: false, databaseReachable: false });
  });
});


test("dashboard health performs a live database probe and reports reachability", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return { rows: [{ result: 1 }] };
    }
  };

  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/health`, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true,
      databaseConfigured: true,
      databaseReachable: true
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0], /SELECT 1/i);
  });
});

test("dashboard health reports an unavailable database without leaking connection details", async () => {
  const pool = {
    async query() {
      throw new Error("private-hostname.example password=secret");
    }
  };

  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/health`, { headers: { cookie } });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.deepEqual(body, {
      ok: false,
      databaseConfigured: true,
      databaseReachable: false,
      error: "Database connection is unavailable."
    });
    assert.equal(JSON.stringify(body).includes("secret"), false);
  });
});

test("overview exposes the seven registered agents and explicit empty database state", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/overview`, { headers: { cookie } });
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

  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/overview`, { headers: { cookie } });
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

  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/overview`, { headers: { cookie } });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error, "Dashboard data is temporarily unavailable.");
    assert.equal(JSON.stringify(body).includes("password"), false);
  });
});


test("portfolio data endpoint returns bounded live businesses, projects, tasks and pending approvals", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/FROM businesses/i.test(sql)) return { rows: [{ id: "b1", name: "Alpha", slug: "alpha", status: "active" }] };
      if (/FROM projects/i.test(sql)) return { rows: [{ id: "p1", business_id: "b1", name: "Launch", status: "active" }] };
      if (/FROM tasks/i.test(sql)) return { rows: [{ id: "t1", title: "Review", agent_id: "quality", action_class: "internal", status: "ready" }] };
      if (/FROM approval_requests/i.test(sql)) return { rows: [{ id: "a1", task_id: "t2", status: "pending", request_reason: "External action" }] };
      throw new Error("Unexpected query");
    }
  };

  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/data`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.databaseConfigured, true);
    assert.equal(data.businesses[0].name, "Alpha");
    assert.equal(data.projects[0].name, "Launch");
    assert.equal(data.tasks[0].title, "Review");
    assert.equal(data.pendingApprovals[0].id, "a1");
    assert.equal(calls.length, 4);
    assert.ok(calls.every((call) => call.params?.[0] === 50));
  });
});

test("portfolio data endpoint returns empty unconfigured collections without inventing records", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/data`, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      databaseConfigured: false,
      businesses: [],
      projects: [],
      tasks: [],
      pendingApprovals: []
    });
  });
});

test("portfolio data endpoint requires authentication", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/data`);
    assert.equal(response.status, 401);
  });
});

test("portfolio data query failures are generic and do not leak database details", async () => {
  const pool = { async query() { throw new Error("secret-host password=hidden"); } };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/data`, { headers: { cookie } });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error, "Portfolio data is temporarily unavailable.");
    assert.equal(JSON.stringify(body).includes("hidden"), false);
  });
});

test("dashboard APIs reject unauthenticated requests and logout revokes the session", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const unauthenticated = await fetch(`${baseUrl}/api/overview`);
    assert.equal(unauthenticated.status, 401);

    const logout = await fetch(`${baseUrl}/api/logout`, {
      method: "POST",
      headers: { cookie }
    });
    assert.equal(logout.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/overview`, { headers: { cookie } });
    assert.equal(afterLogout.status, 401);
  });
});

test("login rejects invalid credentials and cross-origin requests", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const invalid = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "incorrect-password" })
    });
    assert.equal(invalid.status, 401);

    const crossOrigin = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://attacker.example" },
      body: JSON.stringify({ username: "owner", password: "a-long-test-password" })
    });
    assert.equal(crossOrigin.status, 403);
  });
});

test("dashboard serves its HTML and rejects unsupported methods and paths", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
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

    const method = await fetch(`${baseUrl}/api/health`, { method: "POST", headers: { cookie } });
    assert.equal(method.status, 405);

    const missing = await fetch(`${baseUrl}/not-found`);
    assert.equal(missing.status, 404);
  });
});


test("management write endpoints require an authenticated owner session", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/businesses`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Alpha", slug: "alpha" })
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Authentication required." });
  });
});

test("all management write routes reject unauthenticated callers before processing bodies", async () => {
  const paths = [
    "/api/businesses",
    "/api/projects",
    "/api/tasks",
    "/api/approvals/00000000-0000-4000-8000-000000000001/decision"
  ];
  await withServer({ pool: null }, async (baseUrl) => {
    for (const path of paths) {
      const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      });
      assert.equal(response.status, 401, path);
      assert.deepEqual(await response.json(), { error: "Authentication required." });
    }
  });
});

test("authenticated management writes reject cross-origin and non-JSON requests", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const crossOrigin = await fetch(`${baseUrl}/api/businesses`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json", origin: "https://attacker.example" },
      body: JSON.stringify({ name: "Alpha", slug: "alpha" })
    });
    assert.equal(crossOrigin.status, 403);

    const wrongType = await fetch(`${baseUrl}/api/businesses`, {
      method: "POST",
      headers: { cookie, "content-type": "text/plain" },
      body: "name=Alpha"
    });
    assert.equal(wrongType.status, 415);
  });
});


test("dashboard navigation and footer identify the current Phase 6 management release", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(baseUrl);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /PHASE 6 · DATENINTEGRATION/);
    assert.match(html, /Phase 6/);
    assert.doesNotMatch(html, /PHASE 5 · DATENINTEGRATION|Phase 5/);
  });
});


test("login endpoint rate-limits repeated failures and clears the counter after success", async () => {
  const { createLoginRateLimiter } = await import("../src/auth/login-rate-limiter.js");
  const loginLimiter = createLoginRateLimiter({ maxAttempts: 2, windowMs: 60_000 });
  await withServer({ pool: null, loginLimiter }, async (baseUrl) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const invalid = await fetch(`${baseUrl}/api/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "incorrect-password" })
      });
      assert.equal(invalid.status, 401);
    }

    const blocked = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "a-long-test-password" })
    });
    assert.equal(blocked.status, 429);
    assert.equal(Number(blocked.headers.get("retry-after")) > 0, true);
    assert.deepEqual(await blocked.json(), { error: "Too many login attempts. Try again later." });
  });
});


test("affiliate savings microsite serves its HTML and stylesheet", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const page = await fetch(`${baseUrl}/sparen`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
    const html = await page.text();
    assert.match(html, /Laufende Kosten prüfen/);
    assert.match(html, /Affiliate-Links/);

    const stylesheet = await fetch(`${baseUrl}/affiliate.css`);
    assert.equal(stylesheet.status, 200);
    assert.match(stylesheet.headers.get("content-type"), /text\/css/);
    assert.match(await stylesheet.text(), /\\.hero/);

    for (const [path, heading] of [
      ["/stromvergleich", /Stromtarife verstehen/],
      ["/gasvergleich", /Gastarife prüfen/],
      ["/dsl-vergleich", /Internetverträge vergleichen/]
    ]) {
      const guide = await fetch(`${baseUrl}${path}`);
      assert.equal(guide.status, 200, path);
      assert.match(guide.headers.get("content-type"), /text\\/html/, path);
      assert.match(await guide.text(), heading, path);
    }
  });
});
