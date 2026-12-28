const $ = (id) => document.getElementById(id);
const money = (rows) => rows.length ? rows.map((row) => new Intl.NumberFormat("de-DE", { style: "currency", currency: row.currency }).format(Number(row.amount || 0))).join(" · ") : "0,00 €";
const safeText = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
let latest = { programs: [], offers: [] };
let pendingImportToken = null;

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options, headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) throw new Error("Bitte zuerst im VENTURE OS Command Center anmelden und danach diese Seite erneut öffnen.");
  if (!response.ok) throw new Error(body.error || "Die Anfrage konnte nicht abgeschlossen werden.");
  return body;
}

function renderPrograms(programs) {
  $("program-list").innerHTML = programs.length ? programs.map((p) => `<article class="record-item"><div><strong>${safeText(p.name)}</strong><small>${safeText(p.category)} · ${safeText(p.country_code)} · ${safeText(p.commission_model || "Provision offen")}</small></div><span class="count-pill">${safeText(p.status)}</span></article>`).join("") : '<p class="empty-state">Noch keine Partnerprogramme erfasst.</p>';
  $("o-program").innerHTML = '<option value="">Programm auswählen</option>' + programs.map((p) => `<option value="${safeText(p.id)}">${safeText(p.name)} (${safeText(p.status)})</option>`).join("");
  $("i-program").innerHTML = '<option value="">Programm auswählen</option>' + programs.map((p) => `<option value="${safeText(p.id)}">${safeText(p.name)} (${safeText(p.status)})</option>`).join("");
}

function renderOffers(offers) {
  $("offer-list").innerHTML = offers.length ? offers.map((o) => `<article class="record-item"><div><strong>${safeText(o.title)}</strong><small>${safeText(o.program_name)} · ${safeText(o.vertical)} · ${safeText(o.slug)}</small></div><span class="count-pill">${o.enabled ? "Aktiv" : o.published ? "Veröffentlicht" : "Inaktiv"}</span></article>`).join("") : '<p class="empty-state">Noch keine Angebote angelegt.</p>';
}

async function refresh() {
  $("notice").textContent = "Partner- und Provisionsdaten werden geladen …";
  try {
    const data = await api("/api/affiliate/overview");
    latest = data;
    const m = data.metrics;
    $("clicks").textContent = m.clicks.toLocaleString("de-DE");
    $("pending").textContent = m.pendingConversions.toLocaleString("de-DE");
    $("approved").textContent = m.approvedConversions.toLocaleString("de-DE");
    $("conversion-rate").textContent = `${Number(m.conversionRatePercent || 0).toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`;
    $("commission").textContent = money(m.approvedCommissionByCurrency);
    renderPrograms(data.programs);
    renderOffers(data.offers);
    $("updated").textContent = "Aktualisiert: " + new Date().toLocaleString("de-DE");
    $("notice").textContent = data.databaseConfigured ? "Live-Daten aus der Datenbank. Bestätigte Provisionen sind von offenen und abgelehnten Conversions getrennt." : "Datenbank nicht verbunden. Es werden keine Beispielumsätze angezeigt.";
  } catch (error) {
    $("notice").textContent = error.message;
  }
}

$("reload").addEventListener("click", refresh);
$("program-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const amount = $("p-amount").value;
  const payload = {
    name: $("p-name").value.trim(),
    category: $("p-category").value,
    applicationUrl: $("p-application").value.trim() || null,
    termsUrl: $("p-terms").value.trim() || null,
    commissionModel: $("p-model").value || null,
    commissionAmount: amount === "" ? null : Number(amount),
    commissionCurrency: $("p-currency").value,
    commissionNotes: $("p-notes").value.trim()
  };
  try {
    await api("/api/affiliate/programs", { method: "POST", body: JSON.stringify(payload) });
    $("program-message").textContent = "Partnerprogramm gespeichert (Status: pending).";
    event.target.reset();
    await refresh();
  } catch (error) { $("program-message").textContent = error.message; }
});
$("offer-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    programId: $("o-program").value,
    title: $("o-title").value.trim(),
    slug: $("o-slug").value.trim(),
    vertical: $("o-vertical").value,
    destinationUrl: $("o-url").value.trim() || null
  };
  try {
    await api("/api/affiliate/offers", { method: "POST", body: JSON.stringify(payload) });
    $("offer-message").textContent = "Angebot gespeichert und bleibt inaktiv, bis es geprüft und freigegeben wird.";
    event.target.reset();
    await refresh();
  } catch (error) { $("offer-message").textContent = error.message; }
});
refresh();


$("import-preview-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("import-message").textContent = "Vorschau wird geprüft …";
  $("import-result").textContent = "";
  pendingImportToken = null;
  $("import-commit").hidden = true;
  try {
    const rows = JSON.parse($("i-rows").value);
    if (!Array.isArray(rows)) throw new Error("Das JSON muss ein Array von Conversion-Zeilen sein.");
    const preview = await api("/api/affiliate/import/preview", {
      method: "POST",
      body: JSON.stringify({ programId: $("i-program").value, rows })
    });
    pendingImportToken = preview.previewToken || null;
    const { previewToken, ...displayPreview } = preview;
    $("import-result").textContent = JSON.stringify(displayPreview, null, 2);
    $("import-commit").hidden = !preview.commitAvailable;
    $("import-message").textContent = preview.commitAvailable
      ? "Vorschau abgeschlossen. Noch keine Daten gespeichert. Die Freigabe ist 5 Minuten gültig."
      : "Vorschau abgeschlossen. Keine Importfreigabe konfiguriert; es wurden keine Daten gespeichert.";
  } catch (error) {
    $("import-message").textContent = error instanceof SyntaxError
      ? "Ungültiges JSON. Bitte Syntax prüfen."
      : error.message;
  }
});


$("import-commit").addEventListener("click", async () => {
  if (!pendingImportToken) {
    $("import-message").textContent = "Keine gültige Vorschau-Freigabe vorhanden. Bitte erneut prüfen.";
    return;
  }
  const confirmed = window.confirm("Import verbindlich ausführen? Die geprüften Conversion-Daten werden jetzt in die Datenbank übernommen. Diese Aktion kann nicht durch erneutes Klicken rückgängig gemacht werden.");
  if (!confirmed) return;
  $("import-commit").disabled = true;
  $("import-message").textContent = "Import wird verbindlich ausgeführt …";
  try {
    const result = await api("/api/affiliate/import/commit", {
      method: "POST",
      body: JSON.stringify({ previewToken: pendingImportToken, confirm: true })
    });
    pendingImportToken = null;
    $("import-commit").hidden = true;
    $("import-result").textContent = JSON.stringify(result, null, 2);
    $("import-message").textContent = "Import abgeschlossen. Batch-ID: " + result.batchId;
    await refresh();
  } catch (error) {
    $("import-message").textContent = error.message;
  } finally {
    $("import-commit").disabled = false;
  }
});
