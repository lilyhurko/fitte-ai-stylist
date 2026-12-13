const fs = require("node:fs");
const { join } = require("node:path");
const { gunzipSync } = require("node:zlib");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const data = require("./dataset");
const { hash } = require("./performance");
const { mean, measures, aggregate, signature } = require("./metrics");
const baseline = require("../../../docs/v2.11-results-100-runs.json");
const config = require("../../config/algorithm");
const out = process.argv[2];
const load = (file) => fs.readFileSync(join(out, file));
const read = (file) => JSON.parse(gunzipSync(load(file + ".json.gz")));
const save = (file, value) =>
  fs.writeFileSync(join(out, file), JSON.stringify(value, null, 2) + "\n", {
    flag: "wx",
  });
const matrix = read("matrix"),
  winter = read("winter"),
  adaptive = read("adaptive");
const main = matrix.filter((c) => ["16", "40", "100"].includes(c.size));
const key = (c) => [c.size, c.profile, c.occasion, c.weather].join("/");
assert.equal(matrix.length, 504);
assert.equal(new Set(matrix.map(key)).size, 504);
assert.equal(main.length, 432);
for (const c of [...matrix, ...winter, ...adaptive]) {
  assert.equal(c.runs.length, 100);
  assert.ok(c.runs.every((r) => (c.size === "noBase" ? r === null : !!r)));
}
for (const p of JSON.parse(load("performance.json")).measurements) {
  const c = matrix.find(
    (c) => key(c) === [p.size, "mixed", "casual", p.weather].join("/"),
  );
  assert.equal(hash(c.runs), p.rankingSha256);
}
const groups = (cells, k) =>
  Object.fromEntries(
    [...new Set(cells.map((c) => c[k]))].map((v) => [
      v,
      aggregate(cells.filter((c) => c[k] === v)),
    ]),
  );
const detailed = matrix.map((c) => ({ id: key(c), ...measures(c) }));
const csv =
  [Object.keys(detailed[0]), ...detailed.map(Object.values)]
    .map((row) => row.join(","))
    .join("\n") + "\n";
fs.writeFileSync(join(out, "cells.csv"), csv, { flag: "wx" });
const winterSummary = winter.map((c) => {
  const { scenario, count, runs } = c;
  const stats = { scenario, count, ...measures(c) };
  if (count === "reset") return stats;
  if (count === 0) {
    const b = baseline.results.find((x) => x.scenario === scenario);
    for (const [i, r] of runs.entries()) {
      assert.equal(signature(r), b.runs[i].signature);
      assert.equal(r.score, b.runs[i].score);
    }
  }
  const t = runs.map((r) => r.trace);
  const n = (fn) => t.filter(fn).length;
  return {
    ...stats,
    raw: t[0].raw,
    safe: t[0].safe,
    meanQualityPool: mean(t.map((r) => r.quality)),
    noFreshSafe: n((r) => !r.freshSafe),
    noFreshBeforeGuard: n((r) => !r.beforeGuard),
    noFreshByGap: [0, 1, 2, 3].map((i) => n((r) => !r.gaps[i][1])),
    repeatsBeforeRotation: n((r) => r.beforeRotation),
    repeatsWithoutCap: n((r) => r.withoutCap),
    distinctCandidates: new Set(t.flatMap((r) => r.keys)).size,
  };
});
const learning = adaptive.map((c) => {
  const { size, profile, policy, runs } = c;
  const control = main.find(
    (x) => key(x) === [size, profile, "work", "mild"].join("/"),
  );
  const changed = runs.filter(
    (r, i) => signature(r) !== signature(control.runs[i]),
  ).length;
  if (policy === "none") assert.equal(changed, 0);
  const m = runs.map((r) => r.learning.styleWeights.Minimalizm ?? 1);
  const half = runs.slice(50);
  const lag = m.slice(50).findIndex((v) => v < 1);
  return {
    size,
    profile,
    policy,
    ...measures(c),
    changed,
    weight50: m[49],
    weight100: m[99],
    meanAbsStep: mean(m.map((x, i) => Math.abs(x - (m[i - 1] ?? 1)))),
    last20Range: Math.max(...m.slice(-20)) - Math.min(...m.slice(-20)),
    belowNeutralAfterSwitch: policy === "switch" && lag >= 0 ? lag + 1 : null,
    firstTarget: runs.slice(0, 50).filter((r) => r.learning.target).length,
    lastTarget: half.filter((r) => r.learning.target).length,
  };
});
save("dataset.json", data);
save("summary.json", {
  all: aggregate(matrix),
  main: aggregate(main),
  size: groups(matrix, "size"),
  profile: groups(main, "profile"),
  weather: groups(main, "weather"),
  occasion: groups(main, "occasion"),
  winter: winterSummary,
  learning,
});
const sources = [
  ...fs
    .readdirSync(__dirname)
    .filter((f) => f.endsWith(".js"))
    .sort(),
  ...Object.keys(baseline.sha256).map((p) => "../" + p),
  "../../controllers/feedbackController.js",
  "../../../docs/v2.11-results-100-runs.json",
  "../../tests/controlledEvaluation.test.js",
];
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const sourceHashes = Object.fromEntries(
  sources.map((p) => [p, sha(fs.readFileSync(join(__dirname, p)))]),
);
for (const [file, digest] of Object.entries(baseline.sha256))
  assert.equal(sourceHashes["../" + file], digest);
const outputHashes = Object.fromEntries(
  [
    "dataset.json",
    "matrix.json.gz",
    "winter.json.gz",
    "adaptive.json.gz",
    "cells.csv",
    "summary.json",
  ].map((file) => [file, sha(load(file))]),
);
save("manifest.json", {
  node: process.version,
  algorithm: config.FITTE_ALGORITHM_VERSION,
  version: data.version,
  seed: data.seed,
  sourceHashes,
  outputHashes,
});
