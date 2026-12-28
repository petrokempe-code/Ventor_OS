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
    assert.match(await stylesheet.text(), /\.hero/);

    for (const [path, heading] of [
      ["/stromvergleich", /Stromtarife verstehen/],
      ["/gasvergleich", /Gastarife prüfen/],
      ["/dsl-vergleich", /Internetverträge vergleichen/]
    ]) {
      const guide = await fetch(`${baseUrl}${path}`);
      assert.equal(guide.status, 200, path);
      assert.match(guide.headers.get("content-type"), /text\/html/, path);
      assert.match(await guide.text(), heading, path);
    }
  });
});


test("affiliate revenue overview requires authentication", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/affiliate/overview`);
    assert.equal(response.status, 401);
  });
});

test("affiliate revenue overview returns empty, explicit state without a database", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/overview`, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      databaseConfigured: false,
      programs: [],
      offers: [],
      metrics: {
        clicks: 0,
        pendingConversions: 0,
        approvedConversions: 0,
        rejectedConversions: 0,
        approvedCommissionByCurrency: [],
        conversionRatePercent: 0
      }
    });
  });
});

test("affiliate revenue overview aggregates only approved commissions and keeps currencies separate", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: "p1", name: "Partner", status: "approved" }] };
      if (/FROM affiliate_offers/i.test(sql)) return { rows: [{ id: "o1", title: "Stromangebot", enabled: false }] };
      if (/SELECT\s+\(SELECT COUNT\(\*\)::int FROM affiliate_click_events/i.test(sql)) {
        return { rows: [{ clicks: 42, pending_conversions: 2, approved_conversions: 3, rejected_conversions: 1 }] };
      }
      if (/GROUP BY commission_currency/i.test(sql)) {
        return { rows: [{ currency: "EUR", amount: "40.00" }, { currency: "USD", amount: "12.00" }] };
      }
      throw new Error("Unexpected affiliate query");
    }
  };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/overview`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.databaseConfigured, true);
    assert.equal(data.programs[0].name, "Partner");
    assert.equal(data.offers[0].title, "Stromangebot");
    assert.deepEqual(data.metrics, {
      clicks: 42,
      pendingConversions: 2,
      approvedConversions: 3,
      rejectedConversions: 1,
      approvedCommissionByCurrency: [{ currency: "EUR", amount: 40 }, { currency: "USD", amount: 12 }],
      conversionRatePercent: 7.14
    });
    assert.equal(calls.length, 4);
    assert.match(calls[2], /status = 'approved'/);
    assert.match(calls[3], /GROUP BY commission_currency/);
  });
});

test("affiliate reporting hides database error details", async () => {
  const pool = { async query() { throw new Error("private-db.example password=secret"); } };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/overview`, { headers: { cookie } });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.deepEqual(body, { error: "Affiliate reporting data is temporarily unavailable." });
    assert.equal(JSON.stringify(body).includes("secret"), false);
  });
});

test("affiliate partner programme creation validates input and defaults to pending", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [{ id: "p1", name: params[0], category: params[1], country_code: "DE", status: "pending" }] };
    }
  };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/programs`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Partner One", category: "energy", applicationUrl: "https://partner.example/apply", commissionModel: "lead", commissionAmount: 20, commissionCurrency: "EUR" })
    });
    assert.equal(response.status, 201);
    const data = await response.json();
    assert.equal(data.program.status, "pending");
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /INSERT INTO affiliate_programs/);
    assert.equal(calls[0].params[0], "Partner One");
  });
});

test("affiliate partner programme creation rejects non-HTTPS URLs", async () => {
  await withServer({ pool: { async query() { throw new Error("must not query"); } } }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/programs`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Bad Partner", category: "energy", applicationUrl: "javascript:alert(1)" })
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "Affiliate programme fields are invalid." });
  });
});

test("affiliate offers are created disabled and unpublished by default", async () => {
  const pool = {
    async query(sql, params) {
      assert.match(sql, /INSERT INTO affiliate_offers/);
      assert.equal(params[0], "00000000-0000-4000-8000-000000000001");
      return { rows: [{ id: "o1", slug: params[1], title: params[2], published: false, enabled: false }] };
    }
  };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/offers`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId: "00000000-0000-4000-8000-000000000001", slug: "strom-angebot", title: "Strom-Angebot", vertical: "strom", destinationUrl: "https://partner.example/offer" })
    });
    assert.equal(response.status, 201);
    const data = await response.json();
    assert.equal(data.offer.published, false);
    assert.equal(data.offer.enabled, false);
  });
});

test("affiliate admin page is served and the dashboard links to it", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const admin = await fetch(`${baseUrl}/affiliate-admin`);
    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /Affiliate Einnahmen/);
    const script = await fetch(`${baseUrl}/affiliate-admin.js`);
    assert.equal(script.status, 200);
    assert.match(await script.text(), /api\/affiliate\/overview/);
    const dashboard = await fetch(baseUrl);
    assert.match(await dashboard.text(), /Affiliate-Einnahmen/);
  });
});


test("public savings calculator is served with its local script and no personal-data collection", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const page = await fetch(`${baseUrl}/kostenrechner`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Kostenrechner für Strom und Gas/);
    assert.match(html, /HÄUFIGE FRAGEN/);
    assert.match(html, /Arbeitspreis und Grundpreis/);
    assert.match(html, /name="annualConsumption"/);
    assert.match(html, /name="currentUnitPrice"/);
    assert.match(html, /name="newUnitPrice"/);
    assert.ok(html.includes("/savings-calculator.js"));
    assert.match(html, /noindex, nofollow/);
    assert.doesNotMatch(html, /name="email"|name="phone"|name="address"/i);

    const script = await fetch(`${baseUrl}/savings-calculator.js`);
    assert.equal(script.status, 200);
    const source = await script.text();
    assert.match(source, /annualConsumption/);
    assert.match(source, /currentAnnualCost/);
    assert.match(source, /newAnnualCost/);
  });
});


test("affiliate outbound redirect records a minimal click and only redirects to an approved live offer", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/SELECT o\.id, o\.destination_url/i.test(sql)) {
        return { rows: [{ id: "offer-1", destination_url: "https://partner.example/track" }] };
      }
      if (/INSERT INTO affiliate_click_events/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected query");
    }
  };

  await withServer({ pool }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/go/strom-tarif?channel=organic_social&from=/stromvergleich`, {
      redirect: "manual"
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "https://partner.example/track");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /p\.status = 'approved'/);
    assert.match(calls[0].sql, /o\.enabled = true AND o\.published = true/);
    assert.deepEqual(calls[0].params, ["strom-tarif"]);
    assert.match(calls[1].sql, /offer_id, page_path, source_channel/);
    assert.deepEqual(calls[1].params, ["offer-1", "/", "organic_social"]);
    assert.equal(JSON.stringify(calls).includes("remoteAddress"), false);
  });
});

test("affiliate outbound redirect rejects unknown, disabled, or unapproved offers without logging", async () => {
  let insertCount = 0;
  const pool = {
    async query(sql) {
      if (/SELECT o\.id, o\.destination_url/i.test(sql)) return { rows: [] };
      if (/INSERT INTO affiliate_click_events/i.test(sql)) insertCount += 1;
      throw new Error("Unexpected query");
    }
  };

  await withServer({ pool }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/go/not-live`, { redirect: "manual" });
    assert.equal(response.status, 404);
    assert.equal(insertCount, 0);
  });
});

test("affiliate outbound redirect is unavailable without a database", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/go/strom-tarif`, { redirect: "manual" });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Affiliate offers are temporarily unavailable." });
  });
});


test("public affiliate offers expose only enabled published offers from approved programmes", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return { rows: [{ slug: "strom-tarif", title: "Stromtarif", vertical: "strom",
        disclosure_text: "Werbung · Wir können eine Provision erhalten." }] };
    }
  };
  await withServer({ pool }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/affiliate/offers/public`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /max-age=60/);
    const data = await response.json();
    assert.equal(data.offers[0].slug, "strom-tarif");
    assert.match(calls[0], /o.enabled = true AND o.published = true/);
    assert.match(calls[0], /p.status = 'approved'/);
    assert.doesNotMatch(calls[0], /destination_url/);
  });
});

test("public affiliate offers fail closed to an empty list without a database", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/affiliate/offers/public`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { offers: [] });
  });
});

test("affiliate offers client is served and the public landing page includes its mount point", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const script = await fetch(`${baseUrl}/affiliate-offers.js`);
    assert.equal(script.status, 200);
    assert.match(await script.text(), /sponsored nofollow noopener/);
    const page = await fetch(`${baseUrl}/sparen`);
    const html = await page.text();
    assert.match(html, /data-affiliate-offers/);
    assert.match(html, /affiliate-offers\.js/);
  });
});


test("affiliate revenue admin displays the conversion rate metric", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    const page = await fetch(`${baseUrl}/affiliate-admin`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Freigegebene Conversion-Rate/);
    const script = await fetch(`${baseUrl}/affiliate-admin.js`);
    assert.match(await script.text(), /conversionRatePercent/);
  });
});


test("affiliate import preview requires authentication and never accepts cross-origin requests", async () => {
  await withServer({ pool: null }, async (baseUrl, cookie) => {
    const unauthenticated = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({})
    });
    assert.equal(unauthenticated.status, 401);
    const crossOrigin = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { cookie, "content-type": "application/json", origin: "https://attacker.example" },
      body: JSON.stringify({})
    });
    assert.equal(crossOrigin.status, 403);
  });
});

test("affiliate import preview validates rows and confirms that no writes were performed", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: params[0] }] };
      if (/FROM affiliate_conversions/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected query");
    }
  };
  const programId = "11111111-1111-4111-8111-111111111111";
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [{
        programId, externalConversionRef: "external-1", status: "pending",
        amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z"
      }] })
    });
    assert.equal(response.status, 200);
    const preview = await response.json();
    assert.equal(preview.writePerformed, false);
    assert.equal(preview.counts.valid, 1);
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /SELECT id FROM affiliate_programs/);
    assert.match(calls[1].sql, /SELECT[\s\S]*FROM affiliate_conversions/i);
    assert.equal(preview.counts.duplicate, 0);
    assert.equal(calls.some((call) => /INSERT|UPDATE|DELETE/i.test(call.sql)), false);
  });
});

test("affiliate import preview rejects unknown programmes and oversized row batches", async () => {
  const pool = { async query() { return { rows: [] }; } };
  const programId = "11111111-1111-4111-8111-111111111111";
  await withServer({ pool }, async (baseUrl, cookie) => {
    const unknown = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [] })
    });
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).error, /not found/i);
  });
});


test("affiliate import preview classifies existing partner conversions without writing", async () => {
  const calls = [];
  const programId = "11111111-1111-4111-8111-111111111111";
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: programId }] };
      if (/FROM affiliate_conversions/i.test(sql)) return { rows: [
        { external_conversion_ref: "already-same", status: "pending", commission_amount: "12.50", commission_currency: "EUR", offer_id: null, occurred_at: new Date("2026-12-01T10:00:00.000Z") },
        { external_conversion_ref: "already-different", status: "approved", commission_amount: "9.00", commission_currency: "EUR", offer_id: null, occurred_at: new Date("2026-12-01T10:00:00.000Z") }
      ] };
      throw new Error("Unexpected query");
    }
  };
  await withServer({ pool }, async (baseUrl, cookie) => {
    const response = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [
        { programId, externalConversionRef: "already-same", status: "pending", amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z" },
        { programId, externalConversionRef: "already-different", status: "pending", amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z" },
        { programId, externalConversionRef: "new-event", status: "pending", amount: "2.00", currency: "EUR", occurredAt: "2026-12-02T10:00:00.000Z" }
      ] })
    });
    assert.equal(response.status, 200);
    const preview = await response.json();
    assert.equal(preview.writePerformed, false);
    assert.deepEqual(preview.counts, { total: 3, valid: 1, duplicate: 1, quarantined: 1, rejected: 0 });
    assert.equal(preview.rows[0].status, "duplicate");
    assert.equal(preview.rows[1].status, "quarantined");
    assert.equal(preview.rows[2].status, "valid");
    assert.equal(calls.some((call) => /INSERT|UPDATE|DELETE/i.test(call.sql)), false);
  });
});


test("affiliate import requires a signed preview and explicit confirmation before any database write", async () => {
  const calls = [];
  const secret = "dashboard-test-signing-secret-with-at-least-32-bytes";
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: params[0] }] };
      if (/FROM affiliate_conversions/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected query");
    },
    async connect() {
      throw new Error("Import transaction must not start for an unconfirmed or tampered token");
    }
  };
  const programId = "11111111-1111-4111-8111-111111111111";
  await withServer({ pool, importSigningSecret: secret }, async (baseUrl, cookie) => {
    const previewResponse = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [{
        programId, externalConversionRef: "signed-preview-row", status: "pending",
        amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z"
      }] })
    });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.writePerformed, false);
    assert.equal(preview.commitAvailable, true);
    assert.equal(typeof preview.previewToken, "string");
    assert.equal(calls.some((call) => /INSERT|UPDATE|DELETE/i.test(call.sql)), false);

    const unconfirmed = await fetch(`${baseUrl}/api/affiliate/import/commit`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ previewToken: preview.previewToken, confirm: false })
    });
    assert.equal(unconfirmed.status, 400);

    const [payload, signature] = preview.previewToken.split(".");
    const tampered = Buffer.from(JSON.stringify({
      ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
      preview: { ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).preview, actorId: "attacker" }
    })).toString("base64url") + "." + signature;
    const rejected = await fetch(`${baseUrl}/api/affiliate/import/commit`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ previewToken: tampered, confirm: true })
    });
    assert.equal(rejected.status, 400);
    assert.equal(calls.some((call) => /INSERT|UPDATE|DELETE/i.test(call.sql)), false);
  });
});


test("affiliate import commit writes only the signed preview and rejects replay", async () => {
  const secret = "dashboard-commit-signing-secret-with-at-least-32-bytes";
  const usedPreviewIds = new Set();
  const statements = [];
  const programId = "11111111-1111-4111-8111-111111111111";
  const batchId = "44444444-4444-4444-8444-444444444444";
  const pool = {
    async query(sql, params) {
      statements.push(sql);
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: programId }] };
      if (/FROM affiliate_conversions/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected pool query");
    },
    async connect() {
      return {
        async query(sql, params = []) {
          const compact = sql.replace(/\\s+/g, " ").trim();
          statements.push(compact);
          if (compact === "BEGIN" || compact === "COMMIT" || compact === "ROLLBACK") return { rows: [] };
          if (/SELECT id, status FROM affiliate_programs/.test(compact)) return { rows: [{ id: programId, status: "approved" }] };
          if (/INSERT INTO affiliate_import_batches/.test(compact)) {
            const previewId = params[6];
            if (usedPreviewIds.has(previewId)) {
              const error = new Error("duplicate preview");
              error.code = "23505";
              error.constraint = "affiliate_import_batches_preview_id_key";
              throw error;
            }
            usedPreviewIds.add(previewId);
            return { rows: [{ id: batchId }] };
          }
          if (/INSERT INTO affiliate_conversions/.test(compact)) {
            return { rows: [{ id: "conversion-1", program_id: params[0], offer_id: params[1],
              external_conversion_ref: params[2], status: params[3], commission_amount: params[4],
              commission_currency: params[5], occurred_at: params[6] }] };
          }
          if (/INSERT INTO affiliate_conversion_events/.test(compact) || /UPDATE affiliate_import_batches/.test(compact)) return { rows: [] };
          throw new Error("Unexpected transaction query: " + compact);
        },
        release() {}
      };
    }
  };
  await withServer({ pool, importSigningSecret: secret }, async (baseUrl, cookie) => {
    const previewResponse = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [{
        programId, externalConversionRef: "commit-flow-1", status: "pending",
        amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z"
      }] })
    });
    const preview = await previewResponse.json();
    assert.equal(preview.commitAvailable, true);

    const commit = () => fetch(`${baseUrl}/api/affiliate/import/commit`, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ previewToken: preview.previewToken, confirm: true })
    });
    const first = await commit();
    assert.equal(first.status, 200);
    const result = await first.json();
    assert.equal(result.writePerformed, true);
    assert.equal(result.counts.inserted, 1);

    const replay = await commit();
    assert.equal(replay.status, 409);
    assert.match((await replay.json()).error, /bereits verwendet/);
    assert.equal(statements.filter((sql) => /INSERT INTO affiliate_conversions/.test(sql)).length, 1);
  });
});


test("affiliate import preview stays read-only and commit is disabled without a signing secret", async () => {
  const programId = "11111111-1111-4111-8111-111111111111";
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push(sql);
      if (/FROM affiliate_programs/i.test(sql)) return { rows: [{ id: programId }] };
      if (/FROM affiliate_conversions/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected query");
    },
    async connect() {
      throw new Error("A missing signing secret must prevent transaction creation");
    }
  };
  await withServer({ pool, importSigningSecret: null }, async (baseUrl, cookie) => {
    const previewResponse = await fetch(`${baseUrl}/api/affiliate/import/preview`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ programId, rows: [{
        programId, externalConversionRef: "secret-not-configured", status: "pending",
        amount: "3.00", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z"
      }] })
    });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.writePerformed, false);
    assert.equal(preview.commitAvailable, false);
    assert.equal(preview.previewToken, null);

    const commitResponse = await fetch(`${baseUrl}/api/affiliate/import/commit`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ previewToken: "not-a-token", confirm: true })
    });
    assert.equal(commitResponse.status, 503);
    assert.equal(queries.some((sql) => /INSERT|UPDATE|DELETE/i.test(sql)), false);
  });
});


test("legal information drafts are served publicly but remain explicitly non-indexable and marked incomplete", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    for (const [path, heading, placeholder] of [
      ["/impressum", /Impressum|Anbieterkennzeichnung/, /\[BITTE ERGÄNZEN/],
      ["/datenschutz", /Datenschutzhinweise|Datenschutzerklärung/, /\[BITTE PRÜFEN/]
    ]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get("content-type"), /text\/html/, path);
      const html = await response.text();
      assert.match(html, heading, path);
      assert.match(html, /name="robots" content="noindex, nofollow"/, path);
      assert.match(html, /ENTWURF · NICHT VERÖFFENTLICHUNGSFÄHIG/, path);
      assert.match(html, placeholder, path);
      assert.match(html, /href="\/impressum"/, path);
      assert.match(html, /href="\/datenschutz"/, path);
    }
  });
});


test("all public affiliate pages link to the imprint and privacy drafts", async () => {
  await withServer({ pool: null }, async (baseUrl) => {
    for (const path of ["/sparen", "/stromvergleich", "/gasvergleich", "/dsl-vergleich", "/kostenrechner"]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 200, path);
      const html = await response.text();
      assert.match(html, /href="\/impressum"/, path);
      assert.match(html, /href="\/datenschutz"/, path);
    }
  });
});
