const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { join } = require("node:path");
const { readFileSync, writeFileSync } = require("node:fs");
const { gzipSync, gunzipSync } = require("node:zlib");
const { createHash } = require("node:crypto");
const { generateBestOutfits } = require("../../outfitEngine");
const {
  reliableOutfits,
  assessOutfit,
  missing,
  requirements,
  VERSION,
} = require("../../services/suitabilityService");
const {
  selectCandidateFromPool,
} = require("../../services/recommendationSelectionService");
const { measures, mean, signature } = require("../phase03/metrics");
const data = require("../phase03/dataset");
const original = require("../scenarios-v1.json");
const base = require("../../../docs/v2.11-results-100-runs.json");
const manifest = require("../../../docs/phase-0.3/manifest.json");
const sha = (b) => createHash("sha256").update(b).digest("hex");
function frozen() {
  for (const [name, digest] of Object.entries(manifest.sourceHashes))
    assert.equal(
      sha(readFileSync(join(__dirname, "../phase03", name))),
      digest,
      name,
    );
  for (const [name, digest] of Object.entries(manifest.outputHashes))
    assert.equal(
      sha(readFileSync(join(__dirname, "../../../docs/phase-0.3", name))),
      digest,
      name,
    );
  return JSON.parse(
    gunzipSync(
      readFileSync(join(__dirname, "../../../docs/phase-0.3/matrix.json.gz")),
    ),
  );
}
function input({ size, profile, occasion, weather, prefix }) {
  const [label, event] = data.occasions[occasion];
  return {
    clothes: data.wardrobes[size],
    user: data.profiles[profile],
    label,
    event,
    weather: data.weather[weather],
    prefix,
  };
}
function run(
  { clothes, user, label, event, weather, prefix },
  legacy = false,
  times,
) {
  const history = [],
    runs = [];
  for (let n = 1; n <= 100; n++) {
    const seed = prefix + "-run-" + n;
    const args = [clothes, user, event, label, weather, history];
    const start = times ? process.hrtime.bigint() : 0;
    const { pool, suitability, preview } = legacy
      ? { pool: generateBestOutfits(...args) }
      : reliableOutfits(...args);
    const { candidate, selectionIndex } = selectCandidateFromPool(pool, seed);
    if (times) times.push(Number(process.hrtime.bigint() - start) / 1e6);
    if (!candidate) {
      runs.push(
        legacy ? null : { ...suitability, preview: preview.map((i) => i.id) },
      );
      continue;
    }
    if (!legacy)
      assert.equal(assessOutfit(candidate.outfit, weather).status, "SUITABLE");
    const ids = candidate.outfit.map((i) => i.id);
    runs.push({
      ids,
      score: candidate.totalScore,
      best: pool[0].totalScore,
      weather: candidate.details.weatherScore,
      index: selectionIndex,
      pool: pool.length,
    });
    history.unshift({ clothIds: ids });
    history.splice(3);
  }
  return runs;
}
function extras() {
  const inputs = original.scenarios.map((s) => ({
    prefix: s.id,
    user: original.userProfile,
    clothes: original.clothes,
    label: s.occasion,
    event: s.event,
    weather: s.weather,
  }));
  const small = data.wardrobes[16],
    pick = (...ns) => ns.map((n) => small[n]);
  const cases = {
    empty: [[], "mild"],
    dress: [pick(11, 9), "mild"],
    single: [pick(1, 6, 9), "mild"],
    noCoat: [pick(2, 7, 10), "snow"],
    openShoes: [pick(2, 7, 8, 15), "snow"],
    alternative: [pick(2, 7, 8, 10, 15), "snow"],
    weakCoat: [[...pick(2, 7, 10), { ...small[15], warmthLevel: 1 }], "snow"],
  };
  for (const [name, [clothes, w]] of Object.entries(cases))
    inputs.push({
      prefix: "stress-" + name,
      clothes,
      user: data.profiles.mixed,
      label: "Casual",
      event: null,
      weather: data.weather[w],
    });
  return inputs;
}
function measure(runs, { clothes, weather }) {
  const rows = runs.map((r) => (r?.ids ? r : null));
  const result = measures({ runs: rows, clothes });
  const byId = new Map(clothes.map((c) => [c.id, c]));
  const delivered = rows.filter(Boolean);
  const outfits = delivered.map((r) => r.ids.map((id) => byId.get(id)));
  const complete = outfits.filter(
    (items) => !missing(items, requirements(weather)).length,
  ).length;
  return {
    ...result,
    coverage: clothes.length ? result.coverage : null,
    complete,
    eligible: outfits.filter(
      (items) => assessOutfit(items, weather).status === "SUITABLE",
    ).length,
    partial: runs.filter((r) => r?.status === "PARTIAL").length,
    unsuitable: runs.filter((r) => r?.status === "UNSUITABLE").length,
    unavailable: runs.filter((r) => !r || r.status === "UNAVAILABLE").length,
  };
}
function summary(rows) {
  const counts = [
    "attempts",
    "success",
    "severe",
    "complete",
    "eligible",
    "partial",
    "unsuitable",
    "unavailable",
    "recent",
    "consecutive",
  ];
  const metrics = [
    "unique",
    "entropy",
    "loss",
    "jaccard",
    "recentRate",
    "consecutiveRate",
    "pool",
    "weather",
  ];
  return {
    ...Object.fromEntries(
      counts.map((k) => [k, rows.reduce((s, r) => s + r[k], 0)]),
    ),
    ...Object.fromEntries(
      metrics.map((k) => [
        k,
        mean(rows.filter((r) => r.success).map((r) => r[k])),
      ]),
    ),
  };
}
async function evaluate(out) {
  const matrix = frozen();
  const cells = [];
  for (const size of ["100", "40", "16", "noBase", "noShoes", "summer"]) {
    const profiles = [
      ...new Set(matrix.filter((c) => c.size === size).map((c) => c.profile)),
    ];
    const parts = await Promise.all(
      profiles.map(async (profile) => {
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [__filename, "worker", size, profile],
          { maxBuffer: 2000000 },
        );
        console.log(size, profile);
        return JSON.parse(stdout);
      }),
    );
    cells.push(...parts.flat());
  }
  const pairs = [];
  for (const c of cells) {
    const before = matrix.find(
      (b) =>
        b.prefix === c.prefix && b.profile === c.profile && b.size === c.size,
    );
    const x = input(c);
    const id = [c.size, c.profile, c.occasion, c.weather].join("/");
    pairs.push({
      id,
      group: c.size,
      before: measure(before.runs, x),
      after: measure(c.runs, x),
    });
  }
  assert.equal(new Set(pairs.map((p) => p.id)).size, 504);
  const additional = extras().map((x) => {
    const before = run(x, true),
      after = run(x);
    const ref = base.results.find((r) => r.scenario === x.prefix);
    if (ref)
      before.forEach((r, i) => {
        assert.equal(signature(r), ref.runs[i].signature);
        assert.equal(r.score, ref.runs[i].score);
      });
    pairs.push({
      id: x.prefix,
      group: ref ? "original" : "extra",
      before: measure(before, x),
      after: measure(after, x),
    });
    return { input: x, before, after };
  });
  const groups = {};
  for (const group of [
    "matrix",
    "balanced",
    "16",
    "40",
    "100",
    "noShoes",
    "noBase",
    "summer",
    "original",
    "extra",
  ]) {
    const chosen = pairs.filter((p) =>
      group === "matrix"
        ? !["original", "extra"].includes(p.group)
        : group === "balanced"
          ? ["16", "40", "100"].includes(p.group)
          : p.group === group,
    );
    groups[group] = {
      before: summary(chosen.map((p) => p.before)),
      after: summary(chosen.map((p) => p.after)),
    };
  }
  const raw = gzipSync(JSON.stringify({ cells, additional }));
  const hashes = Object.fromEntries(
    [__filename, require.resolve("../../services/suitabilityService")].map(
      (f) => [require("node:path").basename(f), sha(readFileSync(f))],
    ),
  );
  writeFileSync(join(out, "runs.json.gz"), raw, { flag: "wx" });
  writeFileSync(
    join(out, "comparison.json"),
    JSON.stringify(
      {
        node: process.version,
        baseline: manifest.algorithm,
        version: VERSION,
        hashes,
        rawSha256: sha(raw),
        baselineSha256: manifest.outputHashes["matrix.json.gz"],
        groups,
        pairs,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}
module.exports = { run, input, extras, frozen };
if (require.main === module) {
  const [, , mode, size, profile] = process.argv;
  if (mode === "worker") {
    const cells = frozen().filter(
      (c) => c.size === size && c.profile === profile,
    );
    for (const c of cells) c.runs = run(input(c));
    process.stdout.write(JSON.stringify(cells));
  } else evaluate(mode);
}
