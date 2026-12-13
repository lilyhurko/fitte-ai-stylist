const assert = require("node:assert/strict");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { gzipSync } = require("node:zlib");
const data = require("./dataset");
const { series } = require("./run");
const engine = require("../../outfitEngine");
const base = require("../scenarios-v1.json");
const {
  selectCandidateFromPool,
} = require("../../services/recommendationSelectionService");
const {
  normalizeStyleNames,
  normalizeColorName,
} = require("../../services/attributeNormalizationService");
const {
  adjustPreferenceWeight,
  decayPreferenceWeights,
} = require("../../services/preferenceLearningService");
const key = (c) => engine.createOutfitKey(c.outfit.map((i) => i.id));

// Diagnostyka ograniczona do bazowej garderoby z obuwiem i bez okryć.
function trace([clothes, ...args], pool, seed) {
  const by = (category) => clothes.filter((c) => c.category === category);
  const bases = by("Góra")
    .flatMap((g) => by("Dół").map((d) => [g, d]))
    .concat(by("Sukienki").map((d) => [d]));
  const raw = bases.flatMap((b) =>
    by("Obuwie").map((shoe) => {
      const outfit = [...b, shoe];
      return { outfit, ...engine.calculateOutfitScore(outfit, ...args) };
    }),
  );
  const history = args.at(-1);
  const recent = new Set(
    history.map((h) => engine.createOutfitKey(h.clothIds)),
  );
  const safe = engine.applyWeatherGuardrail(raw);
  const quality = engine.createQualityPool(safe);
  const rotated = engine.excludeRecentOutfitsWhenAlternativeExists(
    quality,
    history,
  );
  assert.deepEqual(rotated.slice(0, 3).map(key), pool.map(key));
  const fresh = (c) => !recent.has(key(c));
  const wouldRepeat = (group) =>
    !fresh(selectCandidateFromPool(group, seed).candidate);
  return {
    raw: raw.length,
    safe: safe.length,
    quality: quality.length,
    rotated: rotated.length,
    freshSafe: safe.filter(fresh).length,
    freshQuality: quality.filter(fresh).length,
    gaps: [0, 10, 20, 40].map((gap) => {
      const q = engine.createQualityPool(safe, gap);
      return [q.length, q.some(fresh)];
    }),
    beforeGuard: engine.createQualityPool(raw).some(fresh),
    beforeRotation: wouldRepeat(quality.slice(0, 3)),
    withoutCap: wouldRepeat(rotated),
    keys: pool.map(key),
  };
}

function winter() {
  const cells = [];
  for (const scenario of base.scenarios.filter((s) =>
    ["work-cold", "casual-snow"].includes(s.id),
  )) {
    for (const count of [0, 1, 2, 3]) {
      const clothes = structuredClone(base.clothes);
      for (const id of ["white-shirt", "white-sneakers", "blue-jeans"].slice(
        0,
        count,
      )) {
        Object.assign(
          clothes.find((c) => c.id === id),
          { warmthLevel: 5, seasons: ["WINTER"] },
        );
      }
      const options = {
        clothes,
        user: base.userProfile,
        occasion: scenario.occasion,
        event: scenario.event,
        weather: scenario.weather,
        prefix: scenario.id,
      };
      const { runs } = series({ ...options, trace });
      cells.push({ scenario: scenario.id, count, clothes, runs });
      if (!count) {
        // Oddzielny przebieg z pustą historią w każdym kroku.
        let history;
        const reset = series({
          ...options,
          trace: (args) => {
            history = args.at(-1);
            return null;
          },
          after: () => {
            history.length = 0;
            return null;
          },
        });
        cells.push({
          scenario: scenario.id,
          count: "reset",
          clothes,
          runs: reset.runs,
        });
      }
    }
  }
  return cells;
}

function update(user, items, feedback) {
  if (!feedback) return;
  const styles = new Set(items.flatMap((i) => normalizeStyleNames(i.style)));
  const colors = new Set(
    items.map((i) => normalizeColorName(i.color)).filter(Boolean),
  );
  for (const [field, keys] of [
    ["styleWeights", styles],
    ["colorWeights", colors],
  ]) {
    const weights = decayPreferenceWeights(user[field]);
    for (const k of keys)
      weights[k] = adjustPreferenceWeight(weights[k], feedback);
    user[field] = weights;
  }
}
function adaptive() {
  const cells = [];
  for (const size of ["16", "40"])
    for (const profile of ["coldStart", "mixed"]) {
      for (const policy of [
        "none",
        "positive",
        "negative",
        "mixed",
        "switch",
      ]) {
        const clothes = data.wardrobes[size];
        const user = structuredClone(data.profiles[profile]);
        const prefix = data.seed + "-work-mild";
        const { runs } = series({
          clothes,
          user,
          occasion: "Praca",
          event: null,
          weather: data.weather.mild,
          prefix,
          after: (u, items, n) => {
            const target = items.some((i) => i.style === "Minimalizm");
            const like = {
              positive: true,
              negative: false,
              mixed: n % 2 === 1,
              switch: n <= 50 ? target : !target,
            }[policy];
            const feedback =
              policy === "none" ? null : like ? "LIKE" : "DISLIKE";
            update(u, items, feedback);
            return { target, feedback, ...structuredClone(u) };
          },
        });
        cells.push({ size, profile, policy, prefix, runs });
      }
    }
  return cells;
}
module.exports = { update, winter, adaptive };
if (require.main === module) {
  const out = process.argv[2];
  for (const [file, fn] of [
    ["winter", winter],
    ["adaptive", adaptive],
  ]) {
    const cells = fn();
    writeFileSync(
      join(out, file + ".json.gz"),
      gzipSync(JSON.stringify(cells)),
      { flag: "wx" },
    );
    console.log(file, cells.length);
  }
}
