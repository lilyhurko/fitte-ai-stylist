const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assessOutfit,
  reliableOutfits,
  requirements,
  VERSION,
} = require("../services/suitabilityService");
const { createWeatherContext } = require("../services/weatherService");
const { scoreOutfitWeatherFit } = require("../services/weatherScoringService");
const {
  buildSnapshot,
  participantView,
} = require("../services/comparisonService");
const { generateBestOutfits } = require("../outfitEngine");
const { wardrobes, weather } = require("../scripts/phase03/dataset");
const select = (items, w = weather.mild) =>
  reliableOutfits(items, {}, null, "Casual", w);
const pick = (...ids) => ids.map((i) => wardrobes[16][i]);
const warm = pick(2, 7, 10);
const outer = wardrobes[16][15];

test("wersja 2.12 zachowuje kolejność i punktację przy poprawnych kandydatach", () => {
  assert.match(VERSION, /v2\.12/);
  const items = wardrobes[16];
  const r = select(items);
  assert.equal(r.suitability.status, "SUITABLE");
  assert.deepEqual(
    r.pool,
    generateBestOutfits(items, {}, null, "Casual", weather.mild),
  );
});
test("sukienka zastępuje górę i dół, a pojedynczy pełny zestaw wystarcza", () => {
  for (const items of [pick(11, 9), pick(1, 6, 9)]) {
    assert.equal(select(items).pool.length, 1);
    assert.equal(select(items).suitability.status, "SUITABLE");
  }
});
test("brak podstawy, pusta szafa i sama bielizna nie dają wyniku", () => {
  for (const items of [
    [],
    pick(6, 9),
    pick(1, 9),
    [{ category: "Bielizna" }],
  ]) {
    assert.equal(select(items).suitability.status, "UNAVAILABLE");
    assert.deepEqual(select(items).pool, []);
  }
});
test("brak obuwia i okrycia daje opis braków bez aktywnego kandydata", () => {
  const r = select(warm.slice(0, 2), weather.snow);
  assert.deepEqual(r.suitability.reasons, ["SHOES", "OUTERWEAR"]);
  assert.equal(r.suitability.status, "PARTIAL");
  assert.equal(r.preview.length, 2);
  assert.equal(r.pool.length, 0);
  assert.deepEqual(select(pick(11)).suitability.reasons, ["SHOES"]);
});
test("progi wymagania okrycia wykorzystują temperaturę odczuwalną, opad i wiatr", () => {
  for (const [key, low, high] of [
    ["apparentTemperatureC", 0.1, 0],
    ["rainMm", 4.99, 5],
    ["windSpeedKmh", 49.99, 50],
  ]) {
    assert.equal(
      requirements(createWeatherContext({ [key]: low })).layer,
      false,
    );
    assert.equal(
      requirements(createWeatherContext({ [key]: high })).layer,
      true,
    );
  }
  assert.equal(requirements("Snow").layer, true);
  assert.equal(requirements(weather.wind).layer, false);
});
test("okrycie o poziomie 4 spełnia wymóg ciepła, lekkie nie zastępuje zimowego", () => {
  for (const n of [3, 4]) {
    const r = select([...warm, { ...outer, warmthLevel: n }], weather.snow);
    assert.equal(r.suitability.status, n === 4 ? "SUITABLE" : "PARTIAL");
  }
  const weak = { ...outer, waterResistance: "NONE" };
  assert.equal(
    select([...warm, weak], weather.rain).suitability.status,
    "PARTIAL",
  );
  assert.equal(
    select([...warm, weak, outer], weather.rain).pool[0].outfit.at(-1),
    outer,
  );
});
test("próg −20 jest włączny, wynik niższy bez alternatywy nie przechodzi", () => {
  const cold = { conditions: ["Cold"], temperatureC: 8 };
  const items = [
    { category: "Sukienki", name: "Sukienka", warmthLevel: 2 },
    { category: "Obuwie" },
  ];
  assert.equal(scoreOutfitWeatherFit(items, cold).score, -20);
  assert.equal(assessOutfit(items, cold).status, "SUITABLE");
  items[1].warmthLevel = 3;
  assert.equal(scoreOutfitWeatherFit(items, cold).score, -25);
  assert.equal(assessOutfit(items, cold).status, "UNSUITABLE");
});
test("letnia garderoba nie uruchamia starego mechanizmu awaryjnego", () => {
  for (const w of [weather.cold, weather.snow, weather.rain, weather.wind]) {
    const r = select(wardrobes.summer, w);
    assert.equal(r.suitability.status, "UNSUITABLE");
    assert.equal(r.preview.length + r.pool.length, 0);
  }
});
test("krytyczne obuwie odpada nawet przy dodatniej sumie i dostępnej alternatywie poza pierwszą trójką", () => {
  const bad = Array.from({ length: 5 }, (_, i) => ({
    ...warm[2],
    id: "bad" + i,
    name: "Sandały",
    style: "Casual",
  }));
  const base = [...warm.slice(0, 2), outer];
  assert.ok(scoreOutfitWeatherFit([...base, bad[0]], weather.snow).score > 0);
  assert.equal(
    select([...base, ...bad], weather.snow).suitability.status,
    "UNSUITABLE",
  );
  const r = select([...base, ...bad, warm[2]], weather.snow);
  assert.equal(r.pool.length, 1);
  assert.ok(r.pool[0].outfit.includes(warm[2]));
});
test("brak prognozy nie oznacza pogody łagodnej", () => {
  for (const w of [
    null,
    { forecastUnavailable: true },
    createWeatherContext({}),
  ]) {
    assert.deepEqual(select(warm, w).suitability.reasons, ["NO_FORECAST"]);
  }
});
test("nieodpowiednie odpowiedzi modeli są ukryte, a migawka zachowuje stan również po zmianie szafy", () => {
  const items = pick(2, 7, 8, 15);
  const raw = "Opis.\nUBRANIA: " + items.map((i) => i.name).join("|");
  const snapshot = buildSnapshot(
    { groq: raw, gemini: raw, fitte: "" },
    items,
    [],
    {},
    { weather: weather.snow, fitte: select(items, weather.snow).suitability },
  );
  const view = participantView(
    {
      comparisonSnapshot: snapshot,
      comparisonOrder: ["fitte", "groq", "gemini"],
    },
    new Map(),
  );
  for (const p of view.anonymousComparisons) {
    assert.equal(p.suitability.status, "UNSUITABLE");
    assert.equal(p.response, "");
    assert.deepEqual(p.items, []);
  }
  assert.equal(snapshot.proposals.groq.items.length, 4);
});
