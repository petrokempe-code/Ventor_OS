import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { listAgents } from "../agents/registry.js";
import { createPortfolioRepository } from "../repositories/portfolio-repository.js";
import { createTaskRepository } from "../repositories/task-repository.js";
import { createApprovalService } from "../services/approval-service.js";
import { createLoginRateLimiter } from "../auth/login-rate-limiter.js";
import { validateAffiliateImportRows } from "../affiliate/validate-import.js";
import { createHash, randomUUID } from "node:crypto";
import { createAffiliateImportPreviewToken, verifyAffiliateImportPreviewToken } from "../affiliate/import-preview-token.js";
import { importAffiliateBatch } from "../affiliate/import-batch.js";

const publicAssets = new Map([
  ["/styles.css", { url: new URL("../../public/styles.css", import.meta.url), type: "text/css; charset=utf-8" }],
  ["/dashboard.js", { url: new URL("../../public/dashboard.js", import.meta.url), type: "text/javascript; charset=utf-8" }],
  ["/affiliate-admin.js", { url: new URL("../../public/affiliate/admin.js", import.meta.url), type: "text/javascript; charset=utf-8" }],
  ["/savings-calculator.js", { url: new URL("../../public/affiliate/savings-calculator.js", import.meta.url), type: "text/javascript; charset=utf-8" }],
  ["/affiliate-offers.js", { url: new URL("../../public/affiliate/offers.js", import.meta.url), type: "text/javascript; charset=utf-8" }]
]);
const dashboardHtmlUrl = new URL("../../public/index.html", import.meta.url);
const affiliateAdminHtmlUrl = new URL("../../public/affiliate/admin.html", import.meta.url);
const affiliateAssets = new Map([
  ["/sparen", { url: new URL("../../public/affiliate/index.html", import.meta.url), type: "text/html; charset=utf-8" }],
  ["/stromvergleich", { url: new URL("../../public/affiliate/strom.html", import.meta.url), type: "text/html; charset=utf-8" }],
  ["/gasvergleich", { url: new URL("../../public/affiliate/gas.html", import.meta.url), type: "text/html; charset=utf-8" }],
  ["/dsl-vergleich", { url: new URL("../../public/affiliate/dsl.html", import.meta.url), type: "text/html; charset=utf-8" }],
  ["/kostenrechner", { url: new URL("../../public/affiliate/kostenrechner.html", import.meta.url), type: "text/html; charset=utf-8" }],
  ["/affiliate.css", { url: new URL("../../public/affiliate/styles.css", import.meta.url), type: "text/css; charset=utf-8" }]
]);

function isSafeHttpsUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...headers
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

async function readJsonBody(request, maxBytes = 4096) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk.toString("utf8");
    if (Buffer.byteLength(raw, "utf8") > maxBytes) {
      const error = new Error("Request body too large.");
      error.statusCode = 413;
      throw error;
    }
  }
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body.");
    return body;
  } catch {
    const error = new Error("Invalid JSON body.");
    error.statusCode = 400;
    throw error;
  }
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

export function createDashboardServer({ pool = null, sessions = null, loginLimiter = createLoginRateLimiter(), identityAuth = null, importSigningSecret = process.env.AFFILIATE_IMPORT_SIGNING_SECRET ?? null } = {}) {
  return createServer(async (request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    const cookieHeader = request.headers.cookie ?? "";
    if (pathname === "/api/identity/login" && request.method === "POST") {
      if (!identityAuth?.authentication || typeof identityAuth.authentication.authenticate !== "function" ||
          !identityAuth?.sessions || typeof identityAuth.sessions.authenticate !== "function" ||
          typeof identityAuth.sessions.clearCookie !== "function" ||
          !identityAuth?.loginLimiter ||
          typeof identityAuth.loginLimiter.check !== "function" ||
          typeof identityAuth.loginLimiter.recordFailure !== "function" ||
          typeof identityAuth.loginLimiter.reset !== "function") {
        sendJson(response, 503, { error: "Identity authentication is not configured." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }
      const limiter = identityAuth.loginLimiter;
      const rateLimitKey = typeof identityAuth.getRateLimitKey === "function"
        ? identityAuth.getRateLimitKey(request)
        : request.socket.remoteAddress ?? "unknown";
      let rateLimit;
      try {
        rateLimit = await limiter.check(rateLimitKey);
      } catch {
        sendJson(response, 503, { error: "Identity login protection is temporarily unavailable." });
        return;
      }
      if (!rateLimit.allowed) {
        sendJson(response, 429, { error: "Too many login attempts. Try again later." }, {
          "retry-after": String(rateLimit.retryAfterSeconds)
        });
        return;
      }
      let body;
      try {
        body = await readJsonBody(request);
      } catch (error) {
        sendJson(response, error.statusCode ?? 400, {
          error: error.statusCode === 413 ? "Request body too large." : "Invalid login request."
        });
        return;
      }
      try {
        const issued = await identityAuth.authentication.authenticate({
          email: body.email,
          password: body.password,
          rateLimitKey
        });
        if (!issued || typeof issued.cookie !== "string") {
          await limiter.recordFailure(rateLimitKey);
          sendJson(response, 401, { error: "Invalid email or password." });
          return;
        }
        await limiter.reset(rateLimitKey);
        sendJson(response, 200, { ok: true }, { "set-cookie": issued.cookie });
      } catch {
        sendJson(response, 503, { error: "Identity authentication is temporarily unavailable." });
      }
      return;
    }

    if (pathname === "/api/identity/session" && request.method === "GET") {
      if (!identityAuth?.sessions || typeof identityAuth.sessions.authenticate !== "function") {
        sendJson(response, 503, { error: "Identity sessions are not configured." });
        return;
      }
      try {
        const actor = await identityAuth.sessions.authenticate(cookieHeader);
        sendJson(response, 200, { authenticated: Boolean(actor) });
      } catch {
        sendJson(response, 503, { error: "Identity session status is temporarily unavailable." });
      }
      return;
    }

    if (pathname === "/api/identity/logout" && request.method === "POST") {
      if (!identityAuth?.sessions || typeof identityAuth.sessions.revoke !== "function" ||
          typeof identityAuth.sessions.clearCookie !== "function") {
        sendJson(response, 503, { error: "Identity sessions are not configured." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      try {
        await identityAuth.sessions.revoke(cookieHeader);
        sendJson(response, 200, { ok: true }, { "set-cookie": identityAuth.sessions.clearCookie() });
      } catch {
        sendJson(response, 503, { error: "Identity logout is temporarily unavailable." });
      }
      return;
    }


    if (pathname === "/api/login" && request.method === "POST") {
      if (!sessions) {
        sendJson(response, 503, { error: "Authentication is not configured." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }
      const clientKey = request.socket.remoteAddress ?? "unknown";
      const rateLimit = loginLimiter.check(clientKey);
      if (!rateLimit.allowed) {
        sendJson(response, 429, { error: "Too many login attempts. Try again later." }, {
          "retry-after": String(rateLimit.retryAfterSeconds)
        });
        return;
      }
      try {
        const body = await readJsonBody(request);
        const token = sessions.authenticate(body.username, body.password);
        if (!token) {
          loginLimiter.recordFailure(clientKey);
          sendJson(response, 401, { error: "Invalid username or password." });
          return;
        }
        loginLimiter.reset(clientKey);
        sendJson(response, 200, { ok: true }, { "set-cookie": sessions.serializeCookie(token) });
      } catch (error) {
        sendJson(response, error.statusCode ?? 400, { error: error.statusCode === 413 ? "Request body too large." : "Invalid login request." });
      }
      return;
    }

    if (pathname === "/api/logout" && request.method === "POST") {
      if (!sessions) {
        sendJson(response, 503, { error: "Authentication is not configured." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      sessions.revoke(cookieHeader);
      sendJson(response, 200, { ok: true }, { "set-cookie": sessions.clearCookie() });
      return;
    }

    if (pathname === "/api/affiliate/import/preview" && request.method === "POST") {
      if (!sessions?.isAuthenticated(cookieHeader)) {
        sendJson(response, 401, { error: "Authentication required." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }
      if (!pool) {
        sendJson(response, 503, { error: "Import preview requires a configured database." });
        return;
      }
      try {
        const body = await readJsonBody(request, 262144);
        if (typeof body.programId !== "string" || !Array.isArray(body.rows) || body.rows.length > 500) {
          sendJson(response, 400, { error: "A programme ID and at most 500 normalized rows are required." });
          return;
        }
        const program = await pool.query("SELECT id FROM affiliate_programs WHERE id = $1 LIMIT 1", [body.programId]);
        if (!program.rows.length) {
          sendJson(response, 400, { error: "Selected affiliate programme was not found." });
          return;
        }
        const preview = validateAffiliateImportRows(body.rows, { expectedProgramId: body.programId, maxRows: 500 });
        const offerIds = [...new Set(preview.rows.filter((row) => row.normalized?.offerId).map((row) => row.normalized.offerId))];
        for (const offerId of offerIds) {
          const offer = await pool.query(
            "SELECT id FROM affiliate_offers WHERE id = $1 AND program_id = $2 LIMIT 1",
            [offerId, body.programId]
          );
          if (!offer.rows.length) {
            for (const row of preview.rows) {
              if (row.normalized?.offerId === offerId) {
                row.status = "rejected";
                row.errors = ["offerId does not belong to the selected programme"];
                delete row.normalized;
              }
            }
          }
        }
        const externalRefs = [...new Set(preview.rows
          .filter((row) => row.status === "valid" && row.normalized)
          .map((row) => row.normalized.externalConversionRef))];
        if (externalRefs.length) {
          const existing = await pool.query(
            `SELECT external_conversion_ref, status, commission_amount, commission_currency, offer_id, occurred_at
             FROM affiliate_conversions
             WHERE program_id = $1 AND external_conversion_ref = ANY($2::text[])`,
            [body.programId, externalRefs]
          );
          const existingByRef = new Map(existing.rows.map((row) => [row.external_conversion_ref, row]));
          for (const row of preview.rows) {
            if (row.status !== "valid" || !row.normalized) continue;
            const current = existingByRef.get(row.normalized.externalConversionRef);
            if (!current) continue;
            const sameAmount = Number(current.commission_amount).toFixed(2) === row.normalized.amount;
            const sameCurrency = String(current.commission_currency).trim() === row.normalized.currency;
            const sameOffer = (current.offer_id ?? null) === (row.normalized.offerId ?? null);
            const currentOccurredAt = current.occurred_at == null ? null : new Date(current.occurred_at).toISOString();
            const sameOccurredAt = currentOccurredAt === row.normalized.occurredAt;
            if (current.status === row.normalized.status && sameAmount && sameCurrency && sameOffer && sameOccurredAt) {
              row.status = "duplicate";
              row.errors = ["conversion already exists with identical values"];
            } else {
              row.status = "quarantined";
              row.errors = ["conversion reference already exists with different values; manual review required"];
            }
          }
        }
        preview.counts = { total: preview.rows.length, valid: 0, duplicate: 0, quarantined: 0, rejected: 0 };
        for (const row of preview.rows) preview.counts[row.status] += 1;
        const actorId = sessions.getAuthenticatedActor(cookieHeader);
        const previewId = randomUUID();
        const sourceChecksum = createHash("sha256").update(JSON.stringify(preview.rows)).digest("hex");
        const signedPreview = { previewId, actorId, programId: body.programId, rows: preview.rows, sourceChecksum };
        const previewToken = typeof importSigningSecret === "string" && Buffer.byteLength(importSigningSecret, "utf8") >= 32
          ? createAffiliateImportPreviewToken({ secret: importSigningSecret, preview: signedPreview, ttlSeconds: 300 })
          : null;
        sendJson(response, 200, {
          ...preview, writePerformed: false, previewId, previewToken,
          commitAvailable: Boolean(previewToken), expiresInSeconds: previewToken ? 300 : null
        });
      } catch (error) {
        sendJson(response, error.statusCode ?? 400, {
          error: error.statusCode === 413 ? "Import preview payload exceeds 256 KB." : "Import preview could not be validated."
        });
      }
      return;
    }


    if (pathname === "/api/affiliate/import/commit" && request.method === "POST") {
      if (!sessions?.isAuthenticated(cookieHeader)) {
        sendJson(response, 401, { error: "Authentication required." });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }
      if (!pool) {
        sendJson(response, 503, { error: "Import commit requires a configured database." });
        return;
      }
      if (typeof importSigningSecret !== "string" || Buffer.byteLength(importSigningSecret, "utf8") < 32) {
        sendJson(response, 503, { error: "Import approval is not configured." });
        return;
      }
      try {
        const body = await readJsonBody(request, 262144);
        if (body.confirm !== true || typeof body.previewToken !== "string") {
          sendJson(response, 400, { error: "Explicit confirmation and a valid preview token are required." });
          return;
        }
        const actorId = sessions.getAuthenticatedActor(cookieHeader);
        const preview = verifyAffiliateImportPreviewToken({ secret: importSigningSecret, token: body.previewToken, actorId });
        const result = await importAffiliateBatch({
          pool, programId: preview.programId, rows: preview.rows, actorId,
          previewId: preview.previewId,
          adapterKey: "admin-normalized-json", adapterVersion: "1.0.0",
          sourceChecksum: preview.sourceChecksum, sourceLabel: "admin-normalized-json"
        });
        sendJson(response, 200, result);
      } catch (error) {
        if (error?.code === "23505" && error?.constraint === "affiliate_import_batches_preview_id_key") {
          sendJson(response, 409, { error: "Diese Freigabe wurde bereits verwendet." });
          return;
        }
        sendJson(response, 400, { error: "Import konnte nicht freigegeben werden. Vorschau erneut prüfen." });
      }
      return;
    }
    if (pathname === "/api/affiliate/overview" && request.method === "GET") {
      if (!sessions?.isAuthenticated(cookieHeader)) {
        sendJson(response, 401, { error: "Authentication required." });
        return;
      }
      if (!pool) {
        sendJson(response, 200, {
          databaseConfigured: false,
          programs: [],
          offers: [],
          metrics: { clicks: 0, pendingConversions: 0, approvedConversions: 0, rejectedConversions: 0, approvedCommissionByCurrency: [], conversionRatePercent: 0 }
        });
        return;
      }
      try {
        const [programs, offers, metrics, commissions] = await Promise.all([
          pool.query("SELECT id, name, category, country_code, status, commission_model, commission_amount, commission_currency, terms_checked_at, approved_at, created_at FROM affiliate_programs ORDER BY created_at DESC LIMIT 100"),
          pool.query("SELECT o.id, o.program_id, p.name AS program_name, o.slug, o.title, o.vertical, o.destination_url, o.published, o.enabled, o.last_verified_at FROM affiliate_offers o JOIN affiliate_programs p ON p.id = o.program_id ORDER BY o.created_at DESC LIMIT 100"),
          pool.query(`
            SELECT
              (SELECT COUNT(*)::int FROM affiliate_click_events) AS clicks,
              (SELECT COUNT(*)::int FROM affiliate_conversions WHERE status = 'pending') AS pending_conversions,
              (SELECT COUNT(*)::int FROM affiliate_conversions WHERE status = 'approved') AS approved_conversions,
              (SELECT COUNT(*)::int FROM affiliate_conversions WHERE status IN ('rejected', 'cancelled')) AS rejected_conversions
          `),
          pool.query(`
            SELECT commission_currency AS currency, COALESCE(SUM(commission_amount), 0)::numeric(12,2) AS amount
            FROM affiliate_conversions
            WHERE status = 'approved'
            GROUP BY commission_currency
            ORDER BY commission_currency
          `)
        ]);
        const row = metrics.rows[0] ?? {};
        sendJson(response, 200, {
          databaseConfigured: true,
          programs: programs.rows,
          offers: offers.rows,
          metrics: {
            clicks: Number(row.clicks ?? 0),
            pendingConversions: Number(row.pending_conversions ?? 0),
            approvedConversions: Number(row.approved_conversions ?? 0),
            rejectedConversions: Number(row.rejected_conversions ?? 0),
            conversionRatePercent: Number(row.clicks ?? 0) > 0
              ? Number(((Number(row.approved_conversions ?? 0) / Number(row.clicks)) * 100).toFixed(2))
              : 0,
            approvedCommissionByCurrency: commissions.rows.map((entry) => ({
              currency: entry.currency,
              amount: Number(entry.amount ?? 0)
            }))
          }
        });
      } catch {
        sendJson(response, 503, { error: "Affiliate reporting data is temporarily unavailable." });
      }
      return;
    }

    if (pathname === "/api/affiliate/offers/public" && request.method === "GET") {
      if (!pool) {
        sendJson(response, 200, { offers: [] });
        return;
      }
      try {
        const result = await pool.query(
          `SELECT o.slug, o.title, o.vertical, o.disclosure_text
           FROM affiliate_offers o
           JOIN affiliate_programs p ON p.id = o.program_id
           WHERE o.enabled = true AND o.published = true AND p.status = 'approved'
           ORDER BY o.vertical, o.title
           LIMIT 50`
        );
        sendJson(response, 200, { offers: result.rows }, {
          "cache-control": "public, max-age=60, stale-while-revalidate=120"
        });
      } catch {
        sendJson(response, 503, { error: "Affiliate offers are temporarily unavailable." });
      }
      return;
    }

    if (pathname === "/api/session" && request.method === "GET") {
      sendJson(response, 200, { authenticated: Boolean(sessions?.isAuthenticated(cookieHeader)) });
      return;
    }

    const isManagementWrite = request.method === "POST" && (
      pathname === "/api/businesses" ||
      pathname === "/api/projects" ||
      pathname === "/api/tasks" ||
      pathname === "/api/affiliate/programs" ||
      pathname === "/api/affiliate/offers" ||
      /^\/api\/approvals\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/decision$/i.test(pathname)
    );
    if (isManagementWrite && !sessions?.isAuthenticated(cookieHeader)) {
      sendJson(response, 401, { error: "Authentication required." });
      return;
    }

    if (isManagementWrite) {
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Request origin is not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }
      if (!pool) {
        sendJson(response, 503, { error: "Management database is not configured." });
        return;
      }
      const actor = sessions.getAuthenticatedActor(cookieHeader);
      try {
        const body = await readJsonBody(request);
        if (pathname === "/api/affiliate/programs") {
          const categories = ["energy", "broadband", "mobile", "cashback", "other"];
          const models = ["lead", "sale", "click", "fixed", "variable"];
          if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 160 ||
              !categories.includes(body.category) ||
              (body.applicationUrl !== undefined && body.applicationUrl !== null && !isSafeHttpsUrl(body.applicationUrl)) ||
              (body.termsUrl !== undefined && body.termsUrl !== null && !isSafeHttpsUrl(body.termsUrl)) ||
              (body.commissionModel !== undefined && body.commissionModel !== null && !models.includes(body.commissionModel)) ||
              (body.commissionAmount !== undefined && body.commissionAmount !== null &&
                (typeof body.commissionAmount !== "number" || !Number.isFinite(body.commissionAmount) || body.commissionAmount < 0)) ||
              (body.commissionCurrency !== undefined && body.commissionCurrency !== null &&
                (typeof body.commissionCurrency !== "string" || !/^[A-Z]{3}$/.test(body.commissionCurrency)))) {
            sendJson(response, 400, { error: "Affiliate programme fields are invalid." });
            return;
          }
          const result = await pool.query(
            `INSERT INTO affiliate_programs
              (name, category, country_code, application_url, terms_url, commission_model, commission_amount, commission_currency, commission_notes)
             VALUES ($1, $2, 'DE', $3, $4, $5, $6, $7, $8)
             RETURNING id, name, category, country_code, status, commission_model, commission_amount, commission_currency, created_at`,
            [body.name.trim(), body.category, body.applicationUrl ?? null, body.termsUrl ?? null,
              body.commissionModel ?? null, body.commissionAmount ?? null, body.commissionCurrency ?? null,
              typeof body.commissionNotes === "string" ? body.commissionNotes.slice(0, 1000) : ""]
          );
          sendJson(response, 201, { program: result.rows[0] });
          return;
        }

        if (pathname === "/api/affiliate/offers") {
          const verticals = ["strom", "gas", "dsl", "mobilfunk", "cashback", "other"];
          if (typeof body.programId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.programId) ||
              typeof body.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug) ||
              typeof body.title !== "string" || !body.title.trim() || body.title.length > 180 ||
              !verticals.includes(body.vertical) ||
              (body.destinationUrl !== undefined && body.destinationUrl !== null && !isSafeHttpsUrl(body.destinationUrl))) {
            sendJson(response, 400, { error: "Affiliate offer fields are invalid." });
            return;
          }
          const result = await pool.query(
            `INSERT INTO affiliate_offers (program_id, slug, title, vertical, destination_url, disclosure_text)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, program_id, slug, title, vertical, destination_url, published, enabled, created_at`,
            [body.programId, body.slug, body.title.trim(), body.vertical, body.destinationUrl ?? null,
              typeof body.disclosureText === "string" ? body.disclosureText.slice(0, 500) : "Werbelink: Bei einem qualifizierten Abschluss können wir eine Provision erhalten."]
          );
          sendJson(response, 201, { offer: result.rows[0] });
          return;
        }

        if (pathname === "/api/businesses") {
          if (typeof body.name !== "string" || !body.name.trim() ||
              typeof body.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug) ||
              (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 2000))) {
            sendJson(response, 400, { error: "Business name, slug or description is invalid." });
            return;
          }
          const portfolio = createPortfolioRepository({ pool });
          const business = await portfolio.createBusiness({
            name: body.name.trim(), slug: body.slug, description: body.description ?? "", createdBy: actor
          });
          sendJson(response, 201, { business });
          return;
        }

        if (pathname === "/api/projects") {
          if (typeof body.businessId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.businessId) ||
              typeof body.name !== "string" || !body.name.trim() ||
              (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 2000))) {
            sendJson(response, 400, { error: "Project businessId, name or description is invalid." });
            return;
          }
          const portfolio = createPortfolioRepository({ pool });
          const project = await portfolio.createProject({
            businessId: body.businessId, name: body.name.trim(), description: body.description ?? "", createdBy: actor
          });
          sendJson(response, 201, { project });
          return;
        }

        if (pathname === "/api/tasks") {
          if (typeof body.title !== "string" || !body.title.trim() ||
              typeof body.agentId !== "string" ||
              !["internal", "external", "financial", "production", "destructive"].includes(body.actionClass) ||
              (body.projectId !== undefined && body.projectId !== null &&
                (typeof body.projectId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.projectId)))) {
            sendJson(response, 400, { error: "Task title, agentId, actionClass or projectId is invalid." });
            return;
          }
          const tasks = createTaskRepository({ pool });
          const task = await tasks.createTask({
            title: body.title.trim(), agentId: body.agentId, actionClass: body.actionClass,
            projectId: body.projectId ?? null, createdBy: actor
          });
          const approval = task.approval ?? null;
          sendJson(response, 201, { task, approval, executionStarted: false });
          return;
        }

        const decisionMatch = pathname.match(/^\/api\/approvals\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/decision$/i);
        if (decisionMatch) {
          if (!["approved", "rejected"].includes(body.decision) ||
              (body.reason !== undefined && (typeof body.reason !== "string" || body.reason.length > 1000))) {
            sendJson(response, 400, { error: "Approval decision or reason is invalid." });
            return;
          }
          const approvals = createApprovalService({ pool });
          const approval = await approvals.decideApproval({
            approvalId: decisionMatch[1], decision: body.decision, decidedBy: actor, reason: body.reason ?? ""
          });
          sendJson(response, 200, { approval, executionStarted: false });
          return;
        }
      } catch (error) {
        if (error?.statusCode === 413) {
          sendJson(response, 413, { error: "Request body too large." });
          return;
        }
        if (error instanceof SyntaxError || error?.message === "Invalid JSON body.") {
          sendJson(response, 400, { error: "Invalid JSON body." });
          return;
        }
        if (error instanceof TypeError || error?.message?.startsWith("Unknown agentId:")) {
          sendJson(response, 400, { error: "Management request is invalid." });
          return;
        }
        if (error?.code === "23505") {
          sendJson(response, 409, { error: "A record with the same unique value already exists." });
          return;
        }
        if (error?.message?.includes("Only a pending approval")) {
          sendJson(response, 409, { error: "Approval is no longer pending." });
          return;
        }
        sendJson(response, 503, { error: "Management operation could not be completed." });
        return;
      }
    }

    if (request.method !== "GET") {
      response.setHeader("allow", "GET, POST");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    const outboundMatch = pathname.match(/^\/go\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
    if (outboundMatch) {
      if (!pool) {
        sendJson(response, 503, { error: "Affiliate offers are temporarily unavailable." });
        return;
      }
      try {
        const requestedChannel = new URL(request.url ?? "/", "http://localhost").searchParams.get("channel");
        const sourceChannel = ["website", "organic_social", "newsletter", "other"].includes(requestedChannel)
          ? requestedChannel : "website";
        const requestedPath = new URL(request.url ?? "/", "http://localhost").searchParams.get("from") ?? "/";
        const pagePath = typeof requestedPath === "string" &&
          requestedPath.startsWith("/") && !requestedPath.startsWith("//") &&
          requestedPath.length <= 200 && !/[\\r\\n]/.test(requestedPath)
          ? requestedPath.split("?")[0].split("#")[0] || "/" : "/";
        const result = await pool.query(
          `SELECT o.id, o.destination_url
           FROM affiliate_offers o
           JOIN affiliate_programs p ON p.id = o.program_id
           WHERE o.slug = $1 AND o.enabled = true AND o.published = true
             AND p.status = 'approved'
           LIMIT 1`,
          [outboundMatch[1]]
        );
        const offer = result.rows[0];
        if (!offer || !isSafeHttpsUrl(offer.destination_url)) {
          sendJson(response, 404, { error: "Affiliate offer not found." });
          return;
        }
        await pool.query(
          "INSERT INTO affiliate_click_events (offer_id, page_path, source_channel) VALUES ($1, $2, $3)",
          [offer.id, pagePath, sourceChannel]
        );
        response.writeHead(302, {
          location: offer.destination_url,
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
          "x-content-type-options": "nosniff"
        });
        response.end();
      } catch {
        sendJson(response, 503, { error: "Affiliate redirect is temporarily unavailable." });
      }
      return;
    }

    const affiliateAsset = affiliateAssets.get(pathname);
    if (affiliateAsset) {
      try {
        const body = await readFile(affiliateAsset.url);
        if (affiliateAsset.type.startsWith("text/html")) {
          sendHtml(response, body.toString("utf8"));
        } else {
          response.writeHead(200, {
            "content-type": affiliateAsset.type,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          });
          response.end(body);
        }
      } catch {
        sendJson(response, 500, { error: "Affiliate page asset could not be loaded." });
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

    if (pathname === "/affiliate-admin") {
      try {
        const html = await readFile(affiliateAdminHtmlUrl, "utf8");
        sendHtml(response, html);
      } catch {
        sendJson(response, 500, { error: "Affiliate admin UI could not be loaded." });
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

    if (pathname === "/api/health" || pathname === "/api/overview" || pathname === "/api/data") {
      if (!sessions?.isAuthenticated(cookieHeader)) {
        sendJson(response, 401, { error: "Authentication required." });
        return;
      }

      if (pathname === "/api/health") {
        if (!pool) {
          sendJson(response, 200, {
            ok: true,
            databaseConfigured: false,
            databaseReachable: false
          });
          return;
        }

        try {
          await pool.query("SELECT 1");
          sendJson(response, 200, {
            ok: true,
            databaseConfigured: true,
            databaseReachable: true
          });
        } catch {
          sendJson(response, 503, {
            ok: false,
            databaseConfigured: true,
            databaseReachable: false,
            error: "Database connection is unavailable."
          });
        }
        return;
      }

      if (pathname === "/api/data") {
        if (!pool) {
          sendJson(response, 200, {
            databaseConfigured: false,
            businesses: [],
            projects: [],
            tasks: [],
            pendingApprovals: []
          });
          return;
        }

        try {
          const limit = 50;
          const [businesses, projects, tasks, pendingApprovals] = await Promise.all([
            pool.query(
              "SELECT id, name, slug, description, status, created_at, updated_at FROM businesses ORDER BY created_at DESC LIMIT $1",
              [limit]
            ),
            pool.query(
              "SELECT p.id, p.business_id, b.name AS business_name, p.name, p.description, p.status, p.created_at, p.updated_at FROM projects p JOIN businesses b ON b.id = p.business_id ORDER BY p.created_at DESC LIMIT $1",
              [limit]
            ),
            pool.query(
              "SELECT id, project_id, title, agent_id, action_class, status, created_by, created_at, updated_at FROM tasks ORDER BY created_at DESC LIMIT $1",
              [limit]
            ),
            pool.query(
              "SELECT ar.id, ar.task_id, t.title AS task_title, ar.requested_by, ar.request_reason, ar.status, ar.requested_at FROM approval_requests ar JOIN tasks t ON t.id = ar.task_id WHERE ar.status = 'pending' ORDER BY ar.requested_at DESC LIMIT $1",
              [limit]
            )
          ]);
          sendJson(response, 200, {
            databaseConfigured: true,
            businesses: businesses.rows,
            projects: projects.rows,
            tasks: tasks.rows,
            pendingApprovals: pendingApprovals.rows
          });
        } catch {
          sendJson(response, 503, { error: "Portfolio data is temporarily unavailable." });
        }
        return;
      }

      if (!pool) {
        sendJson(response, 200, {
          databaseConfigured: false,
          counts: { businesses: null, projects: null, tasks: null, pendingApprovals: null },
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

    sendJson(response, 404, { error: "Not found." });
  });
}
