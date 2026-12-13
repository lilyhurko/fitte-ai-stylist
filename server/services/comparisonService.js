const {
  resolveMatchedItems,
  findMatchingClothes,
} = require("./clothingMatchService");
const sources = ["gemini", "groq", "fitte"];

function validOrder(order) {
  return (
    Array.isArray(order) &&
    order.length === sources.length &&
    sources.every((s) => order.includes(s))
  );
}

function visibleText(raw) {
  return (raw || "")
    .replace(/\(Czas:\s*\d+\s*ms\)\s*$/i, "")
    .replace(/UBRANIA:[^\n]*/gi, "")
    .replace(
      /\b(?:Google\s+)?(?:Gemini(?:\s+[\d.]+(?:-flash)?)?|Groq(?: Cloud)?|(?:openai\/)?GPT[- ]OSS(?:[- ]120b)?|Fitte(?: Engine| AI)?)\b/gi,
      "system",
    )
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSnapshot(raw, clothes, selected, metrics) {
  const wardrobe = new Map(clothes.map((c) => [c.id, c]));
  const proposals = {};
  for (const source of sources) {
    const text = raw[source];
    const available =
      source === "fitte"
        ? selected.length > 0
        : !/^Model (Gemini|Groq) jest chwilowo niedostępny\./.test(text);
    const response = available ? visibleText(text) : "";
    const matches = !response
      ? []
      : source === "fitte"
        ? selected
        : resolveMatchedItems(text, clothes).items;
    const items = [...new Set(matches.map((item) => item.id))].map((id) => {
      const item = wardrobe.get(id);
      if (!id || !item) throw new Error("Nieprawidłowy element zestawu");
      const { name, category, style, color } = item;
      return { id, name, category, style, color };
    });
    proposals[source] = { response, items };
  }
  return { version: 1, proposals, metrics };
}

function participantView(record, wardrobe) {
  const snapshot = record.comparisonSnapshot;
  if (
    snapshot &&
    (snapshot.version !== 1 || !validOrder(record.comparisonOrder))
  )
    throw new Error("Nieobsługiwana wersja porównania");
  const order = validOrder(record.comparisonOrder)
    ? record.comparisonOrder
    : sources;
  const recommendation = record.recommendations?.[0];
  const anonymousComparisons = order.map((source, index) => {
    let proposal = snapshot?.proposals[source];
    if (!snapshot) {
      const text = record[source + "Response"] || "";
      const clothes = [...wardrobe.values()];
      let items;
      if (source === "fitte") {
        const ids = recommendation?.clothIds;
        items = ids?.length
          ? (Array.isArray(ids) ? ids : JSON.parse(ids))
              .map((id) => wardrobe.get(id))
              .filter(Boolean)
          : findMatchingClothes(text, clothes);
      } else items = resolveMatchedItems(text, clothes).items;
      proposal = { response: visibleText(text), items };
    }
    const score = record[source + "Score"];
    const status = source === "fitte" ? recommendation?.status : null;
    return {
      id: "proposal-" + (index + 1),
      label: "Propozycja " + String.fromCharCode(65 + index),
      response: proposal.response,
      items: proposal.items.map(({ id, name, category, color, style }) => ({
        id,
        name,
        category,
        color,
        style,
        imageUrl: wardrobe.get(id)?.imageUrl ?? null,
      })),
      feedback:
        score === 1 || status === "LIKED"
          ? "LIKE"
          : score === 0 || status === "DISLIKED"
            ? "DISLIKE"
            : "PENDING",
    };
  });
  return {
    id: record.id,
    query: record.query,
    createdAt: record.createdAt,
    provenance: snapshot ? "snapshot-v1" : "legacy-reconstructed",
    anonymousComparisons,
  };
}

module.exports = { validOrder, buildSnapshot, participantView };
