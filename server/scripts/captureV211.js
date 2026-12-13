const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { generateBestOutfits } = require("../outfitEngine");
const {
  selectCandidateFromPool,
} = require("../services/recommendationSelectionService");
const config = require("../config/algorithm");
const fixture = require("./scenarios-v1.json");

assert.equal(
  config.FITTE_ALGORITHM_VERSION,
  "fitte-v2.11-critical-weather-guardrails",
);
assert.equal(fixture.version, "fitte-scenarios-v1");
const runsPerScenario = 100;
const windowSize = config.RECENT_RECOMMENDATION_LIMIT;
const severe = config.WEATHER_GUARDRAIL_CONFIG.severeMismatchThreshold;
const ids = new Set(fixture.clothes.map((item) => item.id));
assert.equal(ids.size, fixture.clothes.length);

function summarize(runs) {
  const count = (predicate) => runs.filter(predicate).length;
  const mean = (key) =>
    Number(
      (runs.reduce((sum, run) => sum + run[key], 0) / runs.length).toFixed(4),
    );
  return {
    successfulRuns: runs.length,
    uniqueOutfits: new Set(runs.map((run) => run.signature)).size,
    severeWeatherSelections: count((run) => run.weatherScore <= severe),
    averageWeatherScore: mean("weatherScore"),
    averageQualityLoss: mean("qualityLoss"),
    recentRepeats: count((run) => run.recentRepeat),
    consecutiveRepeats: count((run) => run.consecutiveRepeat),
  };
}

function evaluate(scenario) {
  const history = [];
  const runs = [];
  for (let run = 1; run <= runsPerScenario; run++) {
    const pool = generateBestOutfits(
      fixture.clothes,
      fixture.userProfile,
      scenario.event,
      scenario.occasion,
      scenario.weather,
      history,
    );
    const selectionSeed = `${scenario.id}-run-${run}`;
    const { candidate, selectionIndex } = selectCandidateFromPool(
      pool,
      selectionSeed,
    );
    assert.ok(candidate, `Brak rekomendacji dla ${selectionSeed}`);
    const itemIds = candidate.outfit.map((item) => item.id);
    assert.ok(itemIds.length && itemIds.every((id) => ids.has(id)));
    assert.equal(new Set(itemIds).size, itemIds.length);
    const signature = [...itemIds].sort().join("+");
    const weatherScore = candidate.details.weatherScore;
    const qualityLoss = Number(
      (pool[0].totalScore - candidate.totalScore).toFixed(2),
    );
    assert.ok(Number.isFinite(weatherScore) && Number.isFinite(qualityLoss));
    runs.push({
      run,
      selectionSeed,
      selectionIndex,
      poolSize: pool.length,
      signature,
      score: candidate.totalScore,
      bestAvailableScore: pool[0].totalScore,
      qualityLoss,
      weatherScore,
      recentRepeat: runs
        .slice(-windowSize)
        .some((r) => r.signature === signature),
      consecutiveRepeat: runs.at(-1)?.signature === signature,
    });
    history.unshift({ clothIds: itemIds });
    history.splice(windowSize);
  }
  return { scenario: scenario.id, summary: summarize(runs), runs };
}

const results = fixture.scenarios.map(evaluate);
const sources = [
  "./captureV211.js",
  "./scenarios-v1.json",
  "../config/algorithm.js",
  "../outfitEngine.js",
  "../services/recommendationSelectionService.js",
  "../services/attributeNormalizationService.js",
  "../services/preferenceLearningService.js",
  "../services/weatherScoringService.js",
];
const sha256 = Object.fromEntries(
  sources.map((file) => [
    file,
    createHash("sha256")
      .update(readFileSync(require.resolve(file)))
      .digest("hex"),
  ]),
);
console.log(
  JSON.stringify(
    {
      algorithmVersion: config.FITTE_ALGORITHM_VERSION,
      scenarioVersion: fixture.version,
      runsPerScenario,
      windowSize,
      severe,
      node: process.version,
      sha256,
      summary: summarize(results.flatMap((result) => result.runs)),
      results,
    },
    null,
    2,
  ),
);
