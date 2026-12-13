const { prisma } = require("../config/prisma");
const { objectIdSchema } = require("../validators/commonValidators");
const {
  analysisFeedbackSchema,
  recommendationFeedbackSchema,
} = require("../validators/analysisValidators");
const {
  adjustPreferenceWeight,
  decayPreferenceWeights,
} = require("../services/preferenceLearningService");
const {
  normalizeStyleNames,
  normalizeColorName,
} = require("../services/attributeNormalizationService");

const parseWeights = (value) => {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);

      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
};

const { validOrder } = require("../services/comparisonService");
const { setTimeout: delay } = require("node:timers/promises");

function rejectVote(statusCode = 409) {
  throw Object.assign(new Error("Feedback rejected"), {
    statusCode,
    publicMessage:
      statusCode === 404
        ? "Nie znaleziono propozycji."
        : "Nie można zmienić lub zapisać tej oceny.",
  });
}

async function applyPreferences(tx, userId, clothes, feedback) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { styleWeights: true, colorWeights: true },
  });
  if (!user) rejectVote(404);
  const styleWeights = decayPreferenceWeights(parseWeights(user.styleWeights));

  const colorWeights = decayPreferenceWeights(parseWeights(user.colorWeights));

  const stylesToUpdate = new Set();
  const colorsToUpdate = new Set();

  clothes.forEach((item) => {
    normalizeStyleNames(item.style).forEach((style) => {
      stylesToUpdate.add(style);
    });

    const normalizedColor = normalizeColorName(item.color);

    if (normalizedColor) {
      colorsToUpdate.add(normalizedColor);
    }
  });

  stylesToUpdate.forEach((style) => {
    styleWeights[style] = adjustPreferenceWeight(styleWeights[style], feedback);
  });

  colorsToUpdate.forEach((color) => {
    colorWeights[color] = adjustPreferenceWeight(colorWeights[color], feedback);
  });

  await tx.user.update({
    where: { id: userId },
    data: { styleWeights, colorWeights },
  });
}

async function recordVote(tx, userId, id, body, direct) {
  const { feedback, proposalId } = body;
  let recommendation;
  if (direct) {
    recommendation = await tx.outfitRecommendation.findFirst({
      where: { id, userId },
    });
    if (!recommendation) rejectVote(404);
    if (
      !recommendation.analysisId ||
      (body.analysisId && body.analysisId !== recommendation.analysisId)
    )
      rejectVote();
    id = recommendation.analysisId;
  }
  const analysis = await tx.analysis.findFirst({ where: { id, userId } });
  if (!analysis) rejectVote(404);
  const snapshot = analysis.comparisonSnapshot;
  let source = direct ? "fitte" : body.modelType;
  if (proposalId) {
    if (!validOrder(analysis.comparisonOrder)) rejectVote();
    source = analysis.comparisonOrder[Number(proposalId.at(-1)) - 1];
  } else if (snapshot && !direct) rejectVote();
  if (
    snapshot &&
    (snapshot.version !== 1 || !snapshot.proposals[source]?.response)
  )
    rejectVote();

  const score = feedback === "LIKE" ? 1 : 0;
  const field = source + "Score";
  const status = score ? "LIKED" : "DISLIKED";
  if (source === "fitte") {
    const linked = await tx.outfitRecommendation.findMany({
      where: { analysisId: id, userId },
      take: 2,
    });
    if (linked.length !== 1 || (direct && linked[0].id !== recommendation.id))
      rejectVote();
    recommendation = linked[0];
    if (snapshot) {
      const items = snapshot.proposals.fitte.items;
      if (
        !items.length ||
        items.length !== recommendation.clothIds.length ||
        items.some((item, index) => item.id !== recommendation.clothIds[index])
      )
        rejectVote();
    }
  }
  if (analysis[field] != null) {
    if (
      analysis[field] !== score ||
      (recommendation && recommendation.status !== status)
    )
      rejectVote();
    return;
  }
  if (recommendation) {
    const claim = await tx.outfitRecommendation.updateMany({
      where: {
        id: recommendation.id,
        userId,
        analysisId: id,
        status: "PENDING",
      },
      data: { status },
    });
    if (claim.count !== 1) rejectVote();
  }
  const saved = await tx.analysis.updateMany({
    where: {
      id,
      userId,
      OR: [{ [field]: null }, { [field]: { isSet: false } }],
    },
    data: { [field]: score },
  });
  if (saved.count !== 1) rejectVote();
  if (recommendation) {
    const clothes =
      snapshot?.proposals.fitte.items ??
      (await tx.cloth.findMany({
        where: { id: { in: recommendation.clothIds }, userId },
      }));
    if (!clothes.length) rejectVote();
    await applyPreferences(tx, userId, clothes, feedback);
  }
}

function handler(schema, direct) {
  return async (req, res, next) => {
    const id = objectIdSchema.safeParse(req.params.id);
    const body = schema.safeParse(req.body);
    if (!id.success || !body.success)
      return res.status(400).json({ error: "Nieprawidłowa ocena." });
    for (let attempt = 0; ; attempt++) {
      try {
        await prisma.$transaction((tx) =>
          recordVote(tx, req.user.userId, id.data, body.data, direct),
        );
        return res.json({ success: true });
      } catch (error) {
        if (error.code === "P2034" && attempt < 4) {
          await delay(15 * 2 ** attempt);
          continue;
        }
        error.publicMessage ||= "Nie udało się zapisać oceny.";
        return next(error);
      }
    }
  };
}
const saveAnalysisFeedback = handler(analysisFeedbackSchema, false);
const saveRecommendationFeedback = handler(recommendationFeedbackSchema, true);
module.exports = { saveAnalysisFeedback, saveRecommendationFeedback };
