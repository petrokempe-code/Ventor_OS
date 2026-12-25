const $ = (id) => document.getElementById(id);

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

function setCount(id, value) {
  $(id).textContent = value === null || value === undefined ? "—" : String(value);
}

async function refreshDashboard() {
  const button = $("refresh-button");
  button.disabled = true;
  button.textContent = "Wird geladen …";
  try {
    const [healthResponse, overviewResponse] = await Promise.all([
      fetch("/api/health", { headers: { accept: "application/json" } }),
      fetch("/api/overview", { headers: { accept: "application/json" } })
    ]);
    if (!healthResponse.ok || !overviewResponse.ok) {
      throw new Error("Dashboard API unavailable");
    }
    const health = await healthResponse.json();
    const overview = await overviewResponse.json();
    $("connection-state").textContent = "API ERREICHBAR";
    $("connection-state").style.color = "var(--green)";
    $("database-state").textContent = health.databaseConfigured ? "Konfiguriert" : "Nicht verbunden";
    $("database-state").className = health.databaseConfigured ? "status-good" : "status-muted";
    $("database-notice").textContent = health.databaseConfigured
      ? "Datenbankverbindung ist konfiguriert. Kennzahlen werden aus PostgreSQL geladen."
      : "Neon ist noch nicht verbunden. Kennzahlen bleiben leer, bis DATABASE_URL sicher konfiguriert ist.";
    setCount("business-count", overview.counts.businesses);
    setCount("project-count", overview.counts.projects);
    setCount("task-count", overview.counts.tasks);
    setCount("approval-count", overview.counts.pendingApprovals);
    renderAgents(overview.agents);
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

$("refresh-button").addEventListener("click", refreshDashboard);
refreshDashboard();
