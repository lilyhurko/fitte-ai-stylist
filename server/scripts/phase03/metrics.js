const assert = require("node:assert/strict");
const data = require("./dataset");
const {
  WEATHER_GUARDRAIL_CONFIG,
  RECENT_RECOMMENDATION_LIMIT,
} = require("../../config/algorithm");
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const signature = (r) => [...r.ids].sort().join("+");
function measures({ runs, size, clothes = data.wardrobes[size] }) {
  const valid = runs.filter(Boolean);
  const attempts = runs.length,
    success = valid.length;
  const counts = new Map(),
    used = new Set(),
    jaccard = [],
    keys = [];
  let recent = 0,
    consecutive = 0;
  for (const [i, row] of valid.entries()) {
    const key = signature(row);
    counts.set(key, (counts.get(key) || 0) + 1);
    row.ids.forEach((id) => used.add(id));
    if (keys.slice(-RECENT_RECOMMENDATION_LIMIT).includes(key)) recent++;
    if (i) {
      if (keys.at(-1) === key) consecutive++;
      const prev = valid[i - 1].ids;
      jaccard.push(
        prev.filter((id) => row.ids.includes(id)).length /
          new Set([...prev, ...row.ids]).size,
      );
    }
    keys.push(key);
  }
  const shares = [...counts.values()].map((n) => n / success);
  const severe = valid.filter(
    (r) => r.weather <= WEATHER_GUARDRAIL_CONFIG.severeMismatchThreshold,
  ).length;
  return {
    attempts,
    success,
    empty: attempts - success,
    rate: success / attempts,
    severe,
    severeRate: success ? severe / success : null,
    weather: mean(valid.map((r) => r.weather)),
    loss: mean(valid.map((r) => Number((r.best - r.score).toFixed(2)))),
    unique: counts.size,
    consecutive,
    consecutiveRate: success > 1 ? consecutive / (success - 1) : null,
    recent,
    recentRate: success ? recent / success : null,
    coverage: used.size / clothes.length,
    entropy: success ? shares.reduce((a, p) => a - p * Math.log2(p), 0) : null,
    jaccard: mean(jaccard),
    dominant: success ? Math.max(...shares) : null,
    pool: mean(valid.map((r) => r.pool)),
  };
}
function aggregate(cells) {
  const rows = cells.map(measures);
  assert.ok(rows.length);
  const totals = [
    "attempts",
    "success",
    "empty",
    "severe",
    "consecutive",
    "recent",
  ];
  const result = { cells: rows.length };
  for (const k of Object.keys(rows[0])) {
    const vals = rows.map((r) => r[k]).filter((x) => x != null);
    result[k] = totals.includes(k)
      ? vals.reduce((s, x) => s + x, 0)
      : mean(vals);
  }
  return result;
}
function percentile(ms, p) {
  const sorted = [...ms].sort((a, b) => a - b);
  return sorted[Math.ceil(p * sorted.length) - 1];
}
module.exports = { mean, measures, aggregate, signature, percentile };
