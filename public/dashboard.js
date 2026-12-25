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

function populateSelect(id, items, placeholder, labelFor) {
  const select = $(id);
  const previous = select.value;
  select.replaceChildren();
  const first = document.createElement("option");
  first.value = "";
  first.textContent = placeholder;
  select.append(first);
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = labelFor(item);
    select.append(option);
  }
  if (items.some((item) => item.id === previous)) select.value = previous;
}

function renderApprovals(items) {
  const root = $("approval-list");
  root.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Keine offenen Freigaben.";
    root.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement("article");
    row.className = "record-row";
    const title = document.createElement("strong");
    title.textContent = item.task_title;
    const detail = document.createElement("span");
    detail.textContent = `${item.request_reason || "Keine Begründung"} · ${item.requested_by}`;
    const actions = document.createElement("div");
    actions.className = "approval-actions";
    for (const decision of ["approved", "rejected"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = decision === "approved" ? "secondary-button" : "secondary-button danger-button";
      button.textContent = decision === "approved" ? "Freigeben" : "Ablehnen";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const response = await fetch(`/api/approvals/${encodeURIComponent(item.id)}/decision`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ decision })
          });
          if (!response.ok) throw new Error("Freigabe konnte nicht gespeichert werden.");
          await refreshDashboard();
        } catch (error) {
          detail.textContent = error.message;
          button.disabled = false;
        }
      });
      actions.append(button);
    }
    row.append(title, detail, actions);
    root.append(row);
  }
}

async function submitManagementForm(path, payload, messageId, successText) {
  const message = $(messageId);
  message.textContent = "Wird gespeichert …";
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Speichern fehlgeschlagen.");
    message.textContent = successText;
    await refreshDashboard();
    return true;
  } catch (error) {
    message.textContent = error.message;
    return false;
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
    renderApprovals(portfolio.pendingApprovals);
    populateSelect("project-business", portfolio.businesses, "Unternehmen auswählen", (item) => item.name);
    populateSelect("task-project", portfolio.projects, "Ohne Projekt", (item) => item.name);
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

$("business-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const ok = await submitManagementForm("/api/businesses", {
    name: $("business-name").value,
    slug: $("business-slug").value,
    description: $("business-description").value
  }, "business-message", "Unternehmen angelegt.");
  if (ok) event.currentTarget.reset();
});

$("project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const ok = await submitManagementForm("/api/projects", {
    businessId: $("project-business").value,
    name: $("project-name").value,
    description: $("project-description").value
  }, "project-message", "Projekt angelegt.");
  if (ok) event.currentTarget.reset();
});

$("task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const projectId = $("task-project").value;
  const ok = await submitManagementForm("/api/tasks", {
    title: $("task-title").value,
    agentId: $("task-agent").value,
    actionClass: $("task-class").value,
    ...(projectId ? { projectId } : {})
  }, "task-message", "Aufgabe geplant. Geschützte Aktionen warten auf Freigabe.");
  if (ok) event.currentTarget.reset();
});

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
