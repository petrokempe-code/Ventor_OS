const container = document.querySelector("[data-affiliate-offers]");
if (container) {
  fetch("/api/affiliate/offers/public", { headers: { accept: "application/json" } })
    .then((response) => {
      if (!response.ok) throw new Error("Offers unavailable");
      return response.json();
    })
    .then(({ offers }) => {
      if (!Array.isArray(offers) || offers.length === 0) return;
      const section = document.createElement("section");
      section.className = "live-offers";
      const heading = document.createElement("div");
      heading.className = "section-heading";
      const eyebrow = document.createElement("p");
      eyebrow.className = "eyebrow";
      eyebrow.textContent = "GEPRÜFTE PARTNERANGEBOTE";
      const title = document.createElement("h2");
      title.textContent = "Aktuelle Angebote";
      const intro = document.createElement("p");
      intro.textContent = "Kommerzielle Links sind als Werbung gekennzeichnet. Konditionen bitte beim Anbieter prüfen.";
      heading.append(eyebrow, title, intro);
      const grid = document.createElement("div");
      grid.className = "offer-grid";
      for (const offer of offers.slice(0, 50)) {
        if (typeof offer.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(offer.slug) ||
            typeof offer.title !== "string") continue;
        const card = document.createElement("article");
        card.className = "offer-card live-offer-card";
        const label = document.createElement("p");
        label.className = "card-label";
        label.textContent = String(offer.vertical ?? "Angebot").toUpperCase();
        const name = document.createElement("h3");
        name.textContent = offer.title;
        const disclosure = document.createElement("p");
        disclosure.className = "commercial-disclosure";
        disclosure.textContent = typeof offer.disclosure_text === "string" && offer.disclosure_text.trim()
          ? offer.disclosure_text : "Werbung · Bei einem qualifizierten Abschluss können wir eine Provision erhalten.";
        const link = document.createElement("a");
        link.className = "status live-offer-link";
        link.href = `/go/${offer.slug}?from=%2Fsparen`;
        link.rel = "sponsored nofollow noopener";
        link.textContent = "Zum Anbieter (Werbung) →";
        card.append(label, name, disclosure, link);
        grid.append(card);
      }
      if (grid.childElementCount) {
        section.append(heading, grid);
        container.replaceWith(section);
      }
    })
    .catch(() => {
      // Fail closed: no offers are shown when the public offer feed is unavailable.
    });
}
