const form = document.getElementById("savings-calculator");
const error = document.getElementById("calculator-error");
const results = document.getElementById("calculator-results");
const euro = (value) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(value);
const read = (name) => Number(form.elements.namedItem(name).value);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  error.textContent = "";
  const annualConsumption = read("annualConsumption");
  const currentUnitPrice = read("currentUnitPrice");
  const currentBasePrice = read("currentBasePrice");
  const newUnitPrice = read("newUnitPrice");
  const newBasePrice = read("newBasePrice");
  const oneTimeCosts = read("oneTimeCosts");

  const values = [annualConsumption, currentUnitPrice, currentBasePrice, newUnitPrice, newBasePrice, oneTimeCosts];
  if (values.some((value) => !Number.isFinite(value) || value < 0) || annualConsumption <= 0 ||
      annualConsumption > 1000000 || values.slice(1, 5).some((value) => value > 10000) || oneTimeCosts > 100000) {
    error.textContent = "Bitte prüfe deine Eingaben. Verbrauch und Preise müssen gültige, nicht negative Zahlen sein.";
    results.hidden = true;
    return;
  }

  const currentAnnualCost = annualConsumption * currentUnitPrice / 100 + currentBasePrice * 12;
  const newAnnualCost = annualConsumption * newUnitPrice / 100 + newBasePrice * 12 + oneTimeCosts;
  const difference = currentAnnualCost - newAnnualCost;
  document.getElementById("current-annual-cost").textContent = euro(currentAnnualCost);
  document.getElementById("new-annual-cost").textContent = euro(newAnnualCost);
  document.getElementById("annual-difference").textContent = euro(Math.abs(difference));
  document.getElementById("difference-label").textContent = difference > 0 ? "rechnerisch günstiger im ersten Jahr" : difference < 0 ? "rechnerisch teurer im ersten Jahr" : "gleiche rechnerische Kosten";
  document.getElementById("result-note").textContent = `Berechnet für ${annualConsumption.toLocaleString("de-DE")} kWh ${form.elements.namedItem("energyType").value} pro Jahr. Einmalige Kosten sind im neuen Tarif berücksichtigt. Boni und mögliche spätere Preisänderungen sind nicht enthalten.`;
  results.hidden = false;
});
