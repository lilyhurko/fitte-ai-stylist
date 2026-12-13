const test = require("node:test");
const assert = require("node:assert/strict");
const { measures, percentile } = require("../scripts/phase03/metrics");
const { update } = require("../scripts/phase03/probes");
const data = require("../scripts/phase03/dataset");
const { series } = require("../scripts/phase03/run");

test("miary dla znanej sekwencji A B A A", () => {
  const a = { ids: ["a", "b"], weather: -60, best: 12, score: 10, pool: 2 };
  const b = { ...a, ids: ["c", "b"], weather: 0 };
  const m = measures({
    clothes: [1, 2, 3, 4],
    runs: [a, b, { ...a, ids: ["b", "a"] }, a],
  });
  assert.equal(m.unique, 2);
  assert.equal(m.consecutiveRate, 1 / 3);
  assert.equal(m.recentRate, 0.5);
  assert.equal(m.severe, 3);
  assert.equal(m.loss, 2);
  assert.equal(m.coverage, 0.75);
  assert.equal(m.dominant, 0.75);
  assert.ok(Math.abs(m.entropy - 0.8112781) < 1e-6);
  assert.ok(Math.abs(m.jaccard - 5 / 9) < 1e-8);
  assert.equal(percentile([5, 2, 4, 1], 0.5), 2);
});
test("brak zestawu nie jest sukcesem ani obserwacją wyniku pogodowego", () => {
  const m = measures({ size: "noBase", runs: [null, null] });
  assert.equal(m.rate, 0);
  assert.equal(m.weather, null);
  assert.equal(m.jaccard, null);
  assert.equal(m.entropy, null);
});
test("każdy głos obejmuje styl i kolor raz, brak głosu nie wygasza wag", () => {
  const user = structuredClone(data.profiles.coldStart);
  const top = { style: "Classic", color: "biały" };
  update(user, [top, top], "LIKE");
  update(user, [top], null);
  assert.deepEqual(user, {
    styleWeights: { Classic: 1.1 },
    colorWeights: { biały: 1.1 },
  });
  update(user, [top], "DISLIKE");
  assert.equal(user.styleWeights.Classic, 0.995);
});
test("garderoby są zagnieżdżone, a wybory powtarzalne", () => {
  const [s, m, l] = [16, 40, 100].map((n) => data.wardrobes[n]);
  assert.deepEqual(s, m.slice(0, 16));
  assert.deepEqual(m, l.slice(0, 40));
  assert.equal(new Set(l.map((i) => i.id)).size, 100);
  const args = {
    clothes: s,
    user: data.profiles.coldStart,
    occasion: "Praca",
    event: null,
    weather: data.weather.mild,
    prefix: "test",
  };
  assert.deepEqual(series(args), series(args));
});
