import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { listAgents } from "../agents/registry.js";

const publicAssets = new Map([
  ["/styles.css", { url: new URL("../../public/styles.css", import.meta.url), type: "text/css; charset=utf-8" }],
  ["/dashboard.js", { url: new URL("../../public/dashboard.js", import.meta.url), type: "text/javascript; charset=utf-8" }]
]);
const dashboardHtmlUrl = new URL("../../public/index.html", import.meta.url);

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(payload));
}

function sendHtml(response, html) {
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
  });
  response.end(html);
}

export function createDashboardServer({ pool = null } = {}) {
  return createServer(async (request, response) => {
    if (request.method !== "GET") {
      response.setHeader("allow", "GET");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;

    if (pathname === "/api/health") {
      sendJson(response, 200, { ok: true, databaseConfigured: Boolean(pool) });
      return;
    }

    if (pathname === "/api/overview") {
      if (!pool) {
        sendJson(response, 200, {
          databaseConfigured: false,
          counts: {
            businesses: null,
            projects: null,
            tasks: null,
            pendingApprovals: null
          },
          agents: listAgents()
        });
        return;
      }

      try {
        const result = await pool.query(`
          SELECT
            (SELECT COUNT(*)::int FROM businesses) AS businesses,
            (SELECT COUNT(*)::int FROM projects) AS projects,
            (SELECT COUNT(*)::int FROM tasks) AS tasks,
            (SELECT COUNT(*)::int FROM approval_requests WHERE status = 'pending') AS pending_approvals
        `);
        const row = result.rows[0] ?? {};
        sendJson(response, 200, {
          databaseConfigured: true,
          counts: {
            businesses: Number(row.businesses ?? 0),
            projects: Number(row.projects ?? 0),
            tasks: Number(row.tasks ?? 0),
            pendingApprovals: Number(row.pending_approvals ?? 0)
          },
          agents: listAgents()
        });
      } catch {
        sendJson(response, 503, {
          error: "Dashboard data is temporarily unavailable.",
          databaseConfigured: true
        });
      }
      return;
    }

    const asset = publicAssets.get(pathname);
    if (asset) {
      try {
        const body = await readFile(asset.url);
        response.writeHead(200, {
          "content-type": asset.type,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        });
        response.end(body);
      } catch {
        sendJson(response, 500, { error: "Dashboard asset could not be loaded." });
      }
      return;
    }

    if (pathname === "/" || pathname === "/index.html") {
      try {
        const html = await readFile(dashboardHtmlUrl, "utf8");
        sendHtml(response, html);
      } catch {
        sendJson(response, 500, { error: "Dashboard UI could not be loaded." });
      }
      return;
    }

    sendJson(response, 404, { error: "Not found." });
  });
}
