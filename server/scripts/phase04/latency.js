const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const { readFileSync, writeFileSync } = require("node:fs");
const { gunzipSync } = require("node:zlib");
const os = require("node:os");
const { run, input, frozen } = require("./evaluate");
const { generateBestOutfits } = require("../../outfitEngine");
const { reliableOutfits } = require("../../services/suitabilityService");
const { percentile } = require("../phase03/metrics");
const hash = (rows) =>
  require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(rows))
    .digest("hex");

const [, , out, size, weather, version] = process.argv;
const locate = (cells, size, weather) =>
  cells.find(
    (c) =>
      c.profile === "mixed" &&
      c.occasion === "casual" &&
      c.size === size &&
      c.weather === weather,
  );
if (out === "child") {
  const scenario = input(locate(frozen(), size, weather));
  const legacy = version === "before";
  const rank = legacy ? generateBestOutfits : reliableOutfits;
  for (let i = 0; i < 10; i++)
    rank(
      scenario.clothes,
      scenario.user,
      scenario.event,
      scenario.label,
      scenario.weather,
      [],
    );
  const ms = [];
  const rows = run(scenario, legacy, ms);
  console.log(
    JSON.stringify({
      size,
      weather,
      version,
      ms,
      p50: percentile(ms, 0.5),
      p95: percentile(ms, 0.95),
      p99: percentile(ms, 0.99),
      digest: hash(rows),
    }),
  );
} else {
  const before = frozen();
  const { cells: after } = JSON.parse(
    gunzipSync(readFileSync(join(out, "runs.json.gz"))),
  );
  const results = [];
  for (const [size, weather] of [
    ["16", "mild"],
    ["40", "snow"],
    ["100", "snow"],
    ["summer", "snow"],
    ["noShoes", "mild"],
  ]) {
    for (const version of ["before", "after", "after", "before"]) {
      const row = JSON.parse(
        execFileSync(process.execPath, [
          __filename,
          "child",
          size,
          weather,
          version,
        ]),
      );
      assert.equal(
        row.digest,
        hash(locate(version === "before" ? before : after, size, weather).runs),
      );
      results.push(row);
      console.log(size, weather, version, row.p50, row.p95);
    }
  }
  writeFileSync(
    join(out, "latency.json"),
    JSON.stringify(
      {
        node: process.version,
        cpu: os.cpus()[0].model,
        os: os.release(),
        results,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}
