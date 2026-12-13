const assert = require("node:assert/strict");
const { generateBestOutfits } = require("../../outfitEngine");
const {
  selectCandidateFromPool,
} = require("../../services/recommendationSelectionService");
const {
  RECENT_RECOMMENDATION_LIMIT,
  FITTE_ALGORITHM_VERSION,
} = require("../../config/algorithm");
const data = require("./dataset");
assert.equal(
  FITTE_ALGORITHM_VERSION,
  "fitte-v2.11-critical-weather-guardrails",
);
function series({
  clothes,
  user,
  occasion,
  event,
  weather,
  prefix,
  after,
  trace,
  timed = false,
}) {
  const runs = [],
    history = [],
    times = [];
  const valid = new Set(clothes.map((c) => c.id));
  assert.equal(valid.size, clothes.length);
  for (let n = 1; n <= 100; n++) {
    const seed = prefix + "-run-" + n;
    const args = [clothes, user, event, occasion, weather, history];
    const start = timed ? process.hrtime.bigint() : 0;
    const pool = generateBestOutfits(...args);
    const { candidate, selectionIndex } = selectCandidateFromPool(pool, seed);
    if (timed) times.push(Number(process.hrtime.bigint() - start) / 1e6);
    if (!candidate) {
      runs.push(null);
      continue;
    }
    const ids = candidate.outfit.map((c) => c.id);
    assert.ok(
      ids.length &&
        ids.every((id) => valid.has(id)) &&
        new Set(ids).size === ids.length,
    );
    const row = {
      ids,
      score: candidate.totalScore,
      best: pool[0].totalScore,
      weather: candidate.details.weatherScore,
      index: selectionIndex,
      pool: pool.length,
    };
    assert.ok([row.score, row.best, row.weather].every(Number.isFinite));
    if (trace) row.trace = trace(args, pool, seed);
    history.unshift({ clothIds: ids });
    history.splice(RECENT_RECOMMENDATION_LIMIT);
    if (after) row.learning = after(user, candidate.outfit, n);
    runs.push(row);
  }
  return { runs, times };
}
function grid(size, profile, only) {
  const cells = [];
  for (const [occasion, [label, event]] of Object.entries(data.occasions)) {
    for (const [weather, context] of Object.entries(data.weather)) {
      if (only && only !== occasion + "-" + weather) continue;
      const prefix = data.seed + "-" + occasion + "-" + weather;
      const { runs } = series({
        clothes: data.wardrobes[size],
        user: data.profiles[profile],
        occasion: label,
        event,
        weather: context,
        prefix,
      });
      cells.push({ size, profile, occasion, weather, prefix, runs });
    }
  }
  assert.ok(cells.length);
  return cells;
}
module.exports = { series, grid };
if (require.main === module)
  process.stdout.write(JSON.stringify(grid(...process.argv.slice(2))));
