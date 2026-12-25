const $ = (id) => document.getElementById(id);

function showLogin(visible) {
  $("login-screen").hidden = !visible;
  $("dashboard-shell").hidden = visible;
}

function renderAgents(agents) {
  const root = $("agent-list");
  root.replaceChildren();
  for (const agent of agents) {
    const card = document.createElement("article");
    card.className = "agent-card";
    const top = document.createElement("div");
    top.className = "agent-top";
    const name = document.createElement("div");
    name.className = "agent-name";
    name.textContent = agent.name;
    const dot = document.createElement("span");
    dot.className = "agent-dot";
    dot.setAttribute("aria-label", "Registriert");
    top.append(name, dot);
    const id = document.createElement("div");
    id.className = "agent-id";
    id.textContent = agent.id;
    const description = document.createElement("p");
    description.textContent = agent.responsibility;
    card.append(top, id, description);
    root.append(card);
  }
}


function renderRecords(rootId, items, emptyMessage, titleFor, detailFor) {
  const root = $(rootId);
  root.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = emptyMessage;
    root.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement("article");
    row.className = "record-row";
    const title = document.createElement("strong");
    title.textContent = titleFor(item);
    const detail = document.createElement("span");
    detail.textContent = detailFor(item);
    row.append(title, detail);
    root.append(row);
  }
}

function setCount(id, value) {
  $(id).textContent = value === null || value === undefined ? "—" : String(value);
}

async function refreshDashboard() {
  const button = $("refresh-button");
  button.disabled = true;
  button.textContent = "Wird geladen …";
  try {
    const [healthResponse, overviewResponse, dataResponse] = await Promise.all([
      fetch("/api/health", { headers: { accept: "application/json" } }),
      fetch("/api/overview", { headers: { accept: "application/json" } }),
      fetch("/api/data", { headers: { accept: "application/json" } })
    ]);
    if (healthResponse.status === 401 || overviewResponse.status === 401) {
      showLogin(true);
      return;
    }
    const health = await healthResponse.json();
    if (!healthResponse.ok && health.databaseConfigured) {
      $("connection-state").textContent = "API ERREICHBAR";
      $("connection-state").style.color = "var(--green)";
      $("database-state").textContent = "Nicht erreichbar";
      $("database-state").className = "status-muted";
      $("database-notice").textContent = "DATABASE_URL ist gesetzt, aber PostgreSQL antwortet nicht. Zugangsdaten, Netzwerk und Neon-Status prüfen.";
      $("agent-list").textContent = "Portfolio-Datenbank derzeit nicht erreichbar.";
      return;
    }
    if (!overviewResponse.ok || !dataResponse.ok) {
      throw new Error("Dashboard API unavailable");
    }
    const [overview, portfolio] = await Promise.all([overviewResponse.json(), dataResponse.json()]);
    $("connection-state").textContent = "API ERREICHBAR";
    $("connection-state").style.color = "var(--green)";
    const databaseReachable = health.databaseReachable === true;
    $("database-state").textContent = databaseReachable
      ? "Verbunden"
      : health.databaseConfigured ? "Nicht erreichbar" : "Nicht konfiguriert";
    $("database-state").className = databaseReachable ? "status-good" : "status-muted";
    $("database-notice").textContent = databaseReachable
      ? "Neon/PostgreSQL antwortet auf den Verbindungstest. Kennzahlen werden live geladen."
      : health.databaseConfigured
        ? "DATABASE_URL ist gesetzt, aber PostgreSQL antwortet nicht. Zugangsdaten, Netzwerk und Neon-Status prüfen."
        : "Neon ist noch nicht konfiguriert. Kennzahlen bleiben leer, bis DATABASE_URL sicher gesetzt ist.";
    setCount("business-count", overview.counts.businesses);
    setCount("project-count", overview.counts.projects);
    setCount("task-count", overview.counts.tasks);
    setCount("approval-count", overview.counts.pendingApprovals);

    renderAgents(overview.agents);
    renderRecords("business-list", portfolio.businesses, "Noch keine Unternehmen angelegt.", (item) => item.name, (item) => `${item.slug} · ${item.status}`);
    renderRecords("project-list", portfolio.projects, "Noch keine Projekte angelegt.", (item) => item.name, (item) => `${item.business_name} · ${item.status}`);
    renderRecords("task-list", portfolio.tasks, "Noch keine Aufgaben angelegt.", (item) => item.title, (item) => `${item.agent_id} · ${item.status} · ${item.action_class}`);
    renderRecords("approval-list", portfolio.pendingApprovals, "Keine offenen Freigaben.", (item) => item.task_title, (item) => `${item.request_reason || "Keine Begründung"} · angefragt von ${item.requested_by}`);
    $("last-updated").textContent = `Aktualisiert: ${new Date().toLocaleTimeString("de-DE")}`;
  } catch {
    $("connection-state").textContent = "API NICHT ERREICHBAR";
    $("connection-state").style.color = "var(--orange)";
    $("database-state").textContent = "Unbekannt";
    $("database-state").className = "status-muted";
    $("database-notice").textContent = "Die Dashboard-API ist derzeit nicht erreichbar. Bitte Serverstatus prüfen.";
    $("agent-list").textContent = "Daten konnten nicht geladen werden.";
  } finally {
    button.disabled = false;
    button.textContent = "↻ Aktualisieren";
  }
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("login-submit");
  const error = $("login-error");
  submit.disabled = true;
  submit.textContent = "Anmeldung läuft …";
  error.textContent = "";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        username: $("login-username").value,
        password: $("login-password").value
      })
    });
    if (!response.ok) {
      error.textContent = response.status === 401
        ? "Benutzername oder Passwort ist nicht korrekt."
        : "Anmeldung derzeit nicht möglich. Bitte Konfiguration prüfen.";
      return;
    }
    $("login-password").value = "";
    showLogin(false);
    await refreshDashboard();
  } catch {
    error.textContent = "Server nicht erreichbar. Bitte später erneut versuchen.";
  } finally {
    submit.disabled = false;
    submit.textContent = "Anmelden";
  }
});

$("logout-button").addEventListener("click", async () => {
  try {
    await fetch("/api/logout", { method: "POST" });
  } finally {
    showLogin(true);
    $("login-password").value = "";
  }
});

$("refresh-button").addEventListener("click", refreshDashboard);

async function initializeDashboard() {
  try {
    const response = await fetch("/api/session", { headers: { accept: "application/json" } });
    const session = await response.json();
    showLogin(!session.authenticated);
    if (session.authenticated) await refreshDashboard();
  } catch {
    showLogin(true);
    $("login-error").textContent = "Dashboard-Server ist nicht erreichbar.";
  }
}

initializeDashboard();
