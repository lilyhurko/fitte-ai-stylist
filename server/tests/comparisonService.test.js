const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildSnapshot,
  participantView,
  validOrder,
} = require("../services/comparisonService");
const shirt = {
  id: "a",
  name: "Koszula",
  category: "Góra",
  style: "Classic",
  color: "biały",
  userId: "secret",
  imageUrl: "photo",
};

test("ten sam opis jest prezentowany jednakowo mimo znaczników, czasu i formatowania", () => {
  const raw = {
    gemini: "**Opis.**\nUBRANIA: Koszula",
    groq: "Opis.\nUBRANIA: Koszula (Czas: 234ms)",
    fitte: "Opis. (Czas: 399ms)",
  };
  const snapshot = buildSnapshot(raw, [shirt], [shirt], { model: "secret" });
  assert.doesNotMatch(JSON.stringify(snapshot.proposals), /secret|photo/);
  const view = participantView(
    {
      comparisonSnapshot: snapshot,
      comparisonOrder: ["groq", "fitte", "gemini"],
    },
    new Map(),
  );
  for (const [i, p] of view.anonymousComparisons.entries()) {
    assert.equal(p.id, "proposal-" + (i + 1));
    assert.equal(p.response, "Opis.");
    assert.equal(p.items[0].name, "Koszula");
    assert.equal(p.items[0].imageUrl, null);
  }
  assert.equal(raw.fitte, "Opis. (Czas: 399ms)");
});
test("odrzuca obce identyfikatory i niejednoznaczną kolejność", () => {
  assert.throws(
    () => buildSnapshot({ fitte: "Opis" }, [shirt], [{ id: "b" }], {}),
    /Nieprawidłowy/,
  );
  assert.equal(validOrder(["gemini", "groq", "fitte", "fitte"]), false);
  assert.equal(validOrder(["gemini", "groq", "groq"]), false);
});
test("stara historia odtwarza dostępne identyfikatory bez zastępowania usuniętego ubrania", () => {
  const view = participantView(
    {
      fitteResponse: "Biała koszula",
      recommendations: [{ clothIds: ["old"] }],
      groqResponse: "Opis\nUBRANIA: Koszula",
    },
    new Map([["a", shirt]]),
  );
  assert.equal(view.provenance, "legacy-reconstructed");
  assert.equal(view.anonymousComparisons[1].items[0].id, "a");
  assert.deepEqual(view.anonymousComparisons[2].items, []);
});
