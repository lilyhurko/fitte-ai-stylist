const { prisma } = require("../config/prisma");
const { groq, GROQ_MODEL } = require("../config/aiClients");
const { reliableOutfits, outcome, VERSION } = require("./suitabilityService");
const { writeLog } = require("./logger");
const { describeWeather } = require("./aiService");
const { resilientOperation } = require("./resilienceService");
const { estimateGroqCostUsd } = require("./aiCostService");
const {
  FITTE_EXPLANATION_PROMPT_VERSION,
  FITTE_EXPLANATION_CONFIG,
  RECENT_RECOMMENDATION_LIMIT,
  REPETITION_PENALTIES,
  QUALITY_POOL_MAX_SCORE_GAP,
} = require("../config/algorithm");
const {
  createSelectionSeed,
  selectCandidateFromPool,
} = require("./recommendationSelectionService");
const {
  getRecommendationAvailability,
} = require("./recommendationAvailabilityService");

async function askFitteEngine(
  query,
  clothes,
  user,
  currentEvent,
  selectedOccasion,
  weatherContext,
  requestId,
  metric = {},
) {
  try {
    const recommendationHistory = await prisma.outfitRecommendation.findMany({
      where: {
        userId: user.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: RECENT_RECOMMENDATION_LIMIT,
      select: {
        id: true,
        clothIds: true,
        createdAt: true,
      },
    });
    const {
      pool: topRecommendations,
      suitability,
      preview,
    } = reliableOutfits(
      clothes,
      user,
      currentEvent,
      selectedOccasion,
      weatherContext,
      recommendationHistory,
    );
    const recommendationAvailability = getRecommendationAvailability(
      topRecommendations.length,
    );

    if (topRecommendations.length === 0) {
      return {
        explanation: suitability.message,
        suitability,
        recommendation: null,
        fitteItems: preview,
        algorithmVersion: VERSION,
        recommendationAvailability,
      };
    }

    const selectionSeed = createSelectionSeed();

    const { candidate: bestSet, selectionIndex } = selectCandidateFromPool(
      topRecommendations,
      selectionSeed,
    );
    const itemsDescription = bestSet.outfit
      .map((i) => `${i.name} (Styl: ${i.style}, Kolor: ${i.color})`)
      .join(" oraz ");

    const aktywnaOkazja = currentEvent ? currentEvent.title : selectedOccasion;
    const weatherDescription = describeWeather(weatherContext);

    const explanationPrompt = `
      Jesteś warstwą wyjaśniającą systemu rekomendacji Fitte AI.
      Algorytm wybrał dla użytkownika zestaw ubrań: ${itemsDescription}.
      Zapytanie użytkownika: "${query}"
      Okazja: ${aktywnaOkazja}.
      Pogoda: ${weatherDescription}.

      Napisz DOKŁADNIE dwa krótkie, konkretne zdania po polsku. Pierwsze ma uzasadniać zestaw względem okazji, drugie ma odnieść się do pogody, warstw i obuwia.
      Nie zwracaj listy elementów ani tekstu w formacie "ubranie + ubranie + buty". Nie twórz faktów, których nie ma w danych.
      Nie wspominaj o innych wydarzeniach z kalendarza, jeśli nie są bezpośrednio związane z zapytaniem: "${query}".
      Odpowiedz wyłącznie czystym uzasadnieniem bez powitań, po polsku.
    `;

    let explanation =
      "Zestaw został najlepiej oceniony pod kątem okazji, pogody i Twoich preferencji.";
    let explanationModel = null;
    if (process.env.E2E_MODE !== "true") {
      try {
        const chatCompletion = await resilientOperation(
          "groq",
          () =>
            groq.chat.completions.create({
              model: GROQ_MODEL,
              messages: [{ role: "user", content: explanationPrompt }],
              temperature: FITTE_EXPLANATION_CONFIG.temperature,
              reasoning_effort: FITTE_EXPLANATION_CONFIG.reasoningEffort,
              max_completion_tokens:
                FITTE_EXPLANATION_CONFIG.maxCompletionTokens,
            }),
          {
            retries: 0,
          },
        );
        const usage = chatCompletion.usage;
        const promptTokens = usage?.prompt_tokens ?? null;
        const outputTokens = usage?.completion_tokens ?? null;
        const cachedInputTokens =
          usage?.prompt_tokens_details?.cached_tokens ?? null;

        const usageLog = {
          requestId,
          provider: "groq",
          operation: "fitte_explanation",
          model: chatCompletion.model || GROQ_MODEL,
          promptTokens,
          outputTokens,
          cachedInputTokens,
          totalTokens: usage?.total_tokens ?? null,
          estimatedCostUsd: estimateGroqCostUsd({
            promptTokens,
            outputTokens,
            cachedInputTokens,
          }),
          costType: "estimate",
        };
        writeLog("info", "ai_token_usage", usageLog);
        metric.explanationModel = usageLog.model;
        metric.estimatedCostUsd =
          promptTokens == null || outputTokens == null
            ? null
            : usageLog.estimatedCostUsd;

        const generatedExplanation =
          chatCompletion.choices[0]?.message?.content;

        if (generatedExplanation) {
          explanation = generatedExplanation;
          explanationModel = GROQ_MODEL;
        }
      } catch (explanationError) {
        writeLog("warn", "groq_explanation_fallback", {
          provider: "groq",
          requestId,
          model: GROQ_MODEL,
          errorName: explanationError.name,
        });
      }
    }
    const recommendation = {
      userId: user.id,
      clothIds: bestSet.outfit.map((i) => i.id),
      score: bestSet.totalScore,
      scoreDetails: bestSet.details,
      explanation,

      algorithmVersion: VERSION,
      explanationModel,
      promptVersion: FITTE_EXPLANATION_PROMPT_VERSION,
      selectionSeed,

      contextSnapshot: {
        suitability,
        recommendationAvailability,
        selectedCandidateIndex: selectionIndex,
        qualityPool: topRecommendations.map((candidate, index) => ({
          index,
          clothIds: candidate.outfit.map((item) => item.id),
          totalScore: candidate.totalScore,
        })),
        recentRecommendations: recommendationHistory.map((recommendation) => ({
          id: recommendation.id,
          clothIds: recommendation.clothIds,
          createdAt: recommendation.createdAt.toISOString(),
        })),
        selectedOccasion,
        appliedOccasion: bestSet.details.appliedOccasion || null,
        weatherContext,
        event: currentEvent
          ? {
              id: currentEvent.id,
              title: currentEvent.title,
              occasion: currentEvent.occasion,
              formality: currentEvent.formality,
              date: currentEvent.date
                ? new Date(currentEvent.date).toISOString()
                : null,
            }
          : null,
      },

      generationConfig: {
        explanation: FITTE_EXPLANATION_CONFIG,
        recommendation: {
          recentRecommendationLimit: RECENT_RECOMMENDATION_LIMIT,
          repetitionPenalties: REPETITION_PENALTIES,
          qualityPoolMaxScoreGap: QUALITY_POOL_MAX_SCORE_GAP,
          qualityPoolSize: topRecommendations.length,
          selectionStrategy: "sha256-seeded-index",
        },
      },
    };

    return {
      explanation,
      recommendation,
      suitability,
      fitteItems: bestSet.outfit,
      algorithmVersion: VERSION,
      recommendationAvailability,
    };
  } catch (error) {
    writeLog("warn", "fitte_engine_fallback", {
      provider: "fitte-engine",
      requestId,
      errorName: error.name,
    });

    return {
      explanation: "Nie udało się przygotować rekomendacji Fitte.",
      recommendation: null,
      fitteItems: [],
      algorithmVersion: VERSION,
      suitability: outcome("UNAVAILABLE", "NO_RESPONSE"),
      recommendationAvailability: null,
    };
  }
}

module.exports = {
  askFitteEngine,
};
