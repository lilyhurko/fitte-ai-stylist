const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { series } = require("./run");
const { percentile } = require("./metrics");
const data = require("./dataset");
const { generateBestOutfits } = require("../../outfitEngine");
const hash = (rows) =>
  createHash("sha256").update(JSON.stringify(rows)).digest("hex");
if (process.argv[2] === "child") {
  const [, , , size, weather] = process.argv;
  const clothes = data.wardrobes[size],
    user = data.profiles.mixed,
    context = data.weather[weather];
  for (let i = 0; i < 10; i++)
    generateBestOutfits(clothes, user, null, "Casual", context, []);
  const { times, runs } = series({
    clothes,
    user,
    occasion: "Casual",
    event: null,
    weather: context,
    prefix: data.seed + "-casual-" + weather,
    timed: true,
  });
  const peakKiB = process.resourceUsage().maxRSS;
  console.log(
    JSON.stringify({
      size,
      weather,
      peakKiB,
      ms: times,
      p50: percentile(times, 0.5),
      p95: percentile(times, 0.95),
      p99: percentile(times, 0.99),
      rankingSha256: hash(runs),
    }),
  );
} else if (require.main === module) {
  const measurements = [];
  for (const size of ["16", "40", "100"])
    for (const weather of ["mild", "snow"]) {
      const row = JSON.parse(
        execFileSync(process.execPath, [__filename, "child", size, weather]),
      );
      measurements.push(row);
      console.log(size, weather, row.p50, row.p95, row.p99, row.peakKiB / 1024);
    }
  writeFileSync(
    join(process.argv[2], "performance.json"),
    JSON.stringify(
      {
        platform: process.platform,
        arch: process.arch,
        os: os.release(),
        cpu: os.cpus()[0].model,
        logical: os.cpus().length,
        memory: os.totalmem(),
        node: process.version,
        measurements,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}
module.exports = { hash };
