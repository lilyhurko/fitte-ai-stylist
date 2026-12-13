const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { gzipSync } = require("node:zlib");
const { writeFileSync } = require("node:fs");
const data = require("./dataset");
const { join } = require("node:path");
async function matrix(out) {
  const blocks = [];
  for (const size of ["100", "40", "16", "summer", "noShoes", "noBase"]) {
    const profiles = ["16", "40", "100"].includes(size)
      ? Object.keys(data.profiles)
      : ["mixed"];
    const results = await Promise.all(
      profiles.map(async (profile) => {
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [join(__dirname, "run.js"), size, profile],
          { maxBuffer: 2000000 },
        );
        console.log(size, profile);
        return JSON.parse(stdout);
      }),
    );
    blocks.push(...results.flat());
  }
  writeFileSync(join(out, "matrix.json.gz"), gzipSync(JSON.stringify(blocks)), {
    flag: "wx",
  });
}
matrix(process.argv[2]);
