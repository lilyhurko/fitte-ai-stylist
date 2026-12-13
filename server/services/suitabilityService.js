const {
  calculateOutfitScore,
  createQualityPool,
  excludeRecentOutfitsWhenAlternativeExists,
  isNonOutfitItem,
  shouldAddOuterwear,
} = require("../outfitEngine");
const { WEATHER_GUARDRAIL_CONFIG } = require("../config/algorithm");
const {
  normalizeWeatherInput,
  scoreOutfitWeatherFit,
} = require("./weatherScoringService");

const VERSION = "fitte-v2.12-outfit-suitability";
const messages = {
  EMPTY: "Dodaj ubrania do garderoby, aby utworzyć zestaw.",
  NO_BASE: "Zestaw wymaga sukienki albo góry i dołu.",
  NO_MATCH: "Nie udało się potwierdzić składu zestawu w garderobie.",
  NO_RESPONSE: "Propozycja jest chwilowo niedostępna. Spróbuj ponownie.",
  NO_FORECAST: "Brak danych pogodowych. Nie można ocenić zestawu.",
  SHOES: "Brakuje obuwia.",
  OUTERWEAR: "Brakuje okrycia odpowiedniego na tę pogodę.",
  WEATHER: "Nie znaleziono zestawu odpowiedniego na tę pogodę.",
  CRITICAL: "Elementy zestawu nie spełniają wymagań pogodowych.",
  PROTECTION:
    "Nie potwierdzono odpowiedniej ochrony okrycia przed zimnem lub deszczem.",
};
function outcome(status, ...reasons) {
  return {
    status,
    reasons,
    message: reasons.map((code) => messages[code]).join(" "),
  };
}
const critical = new Set([
  "shorts-in-cold-weather",
  "light-dress-in-cold-weather",
  "open-shoes-in-rain",
  "open-shoes-in-snow",
  "open-shoes-in-cold",
  "high-heels-in-light-rain",
  "high-heels-in-moderate-rain",
  "high-heels-in-heavy-rain",
]);
const shoe = (i) => i.category === "Obuwie" || i.category === "Buty";
const coat = (i) => i.category === "Okrycia wierzchnie";
function requirements(input) {
  const w = normalizeWeatherInput(input);
  const has = (condition) => w.conditions.includes(condition);
  const frost =
    has("Snow") ||
    [
      w.temperatureC,
      w.apparentTemperatureC,
      w.temperatureMinC,
      w.apparentTemperatureMinC,
    ].some((t) => Number.isFinite(t) && t <= 0);
  const rain = has("Rain") && Math.max(w.rainMm, w.precipitationMm) >= 5;
  const wind = has("Windy") && w.windSpeedKmh >= 50;
  return {
    frost,
    rain,
    layer: frost || rain || wind,
    unknown: input == null || input.forecastUnavailable === true,
  };
}
function missing(items, rule) {
  const reasons = [];
  if (!items.some(shoe)) reasons.push("SHOES");
  if (rule.layer && !items.some(coat)) reasons.push("OUTERWEAR");
  return reasons;
}
function risk(score, reasons, outer, rule) {
  if (reasons.some((r) => critical.has(r.code))) return "CRITICAL";
  if (
    !Number.isFinite(score) ||
    score < WEATHER_GUARDRAIL_CONFIG.acceptableAlternativeThreshold
  )
    return "WEATHER";
  if (
    outer &&
    ((rule.frost && !(outer.warmthLevel >= 4)) ||
      (rule.rain &&
        !["WATERPROOF", "WATER_REPELLENT"].includes(outer.waterResistance)))
  )
    return "PROTECTION";
  return null;
}
function assessOutfit(items, weather) {
  const has = (category) => items.some((i) => i.category === category);
  if (!has("Sukienki") && !(has("Góra") && has("Dół")))
    return outcome("UNAVAILABLE", "NO_BASE");
  const rule = requirements(weather);
  if (rule.unknown) return outcome("UNAVAILABLE", "NO_FORECAST");
  const { score, itemResults } = scoreOutfitWeatherFit(items, weather);
  const problem = risk(
    score,
    itemResults.flatMap((r) => r.reasons),
    items.find(coat),
    rule,
  );
  if (problem) return outcome("UNSUITABLE", problem);
  const gaps = missing(items, rule);
  return gaps.length ? outcome("PARTIAL", ...gaps) : outcome("SUITABLE");
}

// Zachowujemy kolejność generowania v2.11. Odrzucenie po wyborze trzech
// najlepszych mogłoby ukryć poprawny, niżej oceniony zestaw.
function reliableOutfits(
  clothes,
  user,
  event,
  occasion,
  weather,
  history = [],
) {
  const wearable = clothes.filter((c) => !isNonOutfitItem(c));
  const by = (category) => wearable.filter((c) => c.category === category);
  const tops = by("Góra"),
    bottoms = by("Dół"),
    dresses = by("Sukienki");
  const stop = (suitability) => ({ suitability, pool: [], preview: [] });
  if (!dresses.length && (!tops.length || !bottoms.length))
    return stop(outcome("UNAVAILABLE", wearable.length ? "NO_BASE" : "EMPTY"));
  const rule = requirements(weather);
  if (rule.unknown) return stop(outcome("UNAVAILABLE", "NO_FORECAST"));
  const shoes = wearable.filter(shoe);
  const coats =
    rule.layer || shouldAddOuterwear(weather) ? wearable.filter(coat) : [];
  const complete = [],
    partial = [],
    risks = new Set();
  function score(outfit, outer) {
    const result = calculateOutfitScore(
      outfit,
      user,
      event,
      occasion,
      weather,
      history,
    );
    const { weatherScore, weatherReasons } = result.details;
    const problem = risk(weatherScore, weatherReasons, outer, rule);
    if (problem) {
      risks.add(problem);
      return;
    }
    const target = shoes.length && (!rule.layer || outer) ? complete : partial;
    target.push({ outfit, ...result });
  }
  function add(base) {
    for (const pair of shoes.length ? shoes : [null]) {
      const outfit = pair ? [...base, pair] : base;
      score(outfit, null);
      for (const outer of coats) score([...outfit, outer], outer);
    }
  }
  for (const top of tops) for (const bottom of bottoms) add([top, bottom]);
  for (const dress of dresses) add([dress]);
  if (!complete.length && !partial.length)
    return stop(outcome("UNSUITABLE", ...Array.from(risks).sort()));
  const quality = createQualityPool(complete.length ? complete : partial);
  const pool = excludeRecentOutfitsWhenAlternativeExists(
    quality,
    history,
  ).slice(0, 3);
  if (!complete.length) {
    const preview = pool[0].outfit;
    return { ...stop(outcome("PARTIAL", ...missing(preview, rule))), preview };
  }
  return { suitability: outcome("SUITABLE"), pool, preview: [] };
}
module.exports = {
  VERSION,
  assessOutfit,
  reliableOutfits,
  outcome,
  requirements,
  missing,
};
