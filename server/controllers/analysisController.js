const { prisma } = require("../config/prisma");
const { analyzeSchema } = require("../validators/analysisValidators");
const { getLiveWeatherContext } = require("../services/weatherService");
const { askGemini, askGroqCloud } = require("../services/aiService");
const { askFitteEngine } = require("../services/recommendationService");
const { generateContextString } = require("../services/clothingMatchService");
const { writeLog } = require("../services/logger");
const { isNonOutfitItem } = require("../outfitEngine");

const {
  buildSnapshot,
  participantView,
} = require("../services/comparisonService");
const { GROQ_MODEL } = require("../config/aiClients");

const shuffle = (items) => {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));

    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }

  return result;
};

const analyze = async (req, res, next) => {
  const validation = analyzeSchema.safeParse(req.body);
  if (!validation.success)
    return res.status(400).json({ error: validation.error.issues[0].message });

  try {
    const { query, latitude, longitude } = validation.data;
    const userId = req.user.userId;
    const weatherContext = await getLiveWeatherContext(latitude, longitude);
    const occasionMatch = query.match(/Okazja:\s*([^.]+)/);
    const selectedOccasion = occasionMatch?.[1]?.trim() || "Casual";
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);

    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setUTCDate(startOfTomorrow.getUTCDate() + 1);
    const [user, allClothes, currentEvent] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.cloth.findMany({ where: { userId } }),
      prisma.event.findFirst({
        where: {
          userId,
          occasion: selectedOccasion,
          date: {
            gte: startOfToday,
            lt: startOfTomorrow,
          },
        },
        orderBy: { date: "asc" },
      }),
    ]);
    const clothes = allClothes.filter((cloth) => !isNonOutfitItem(cloth));

    let context = generateContextString(clothes, user);
    if (currentEvent) {
      context += `\nAKTYWNE WYDARZENIE Z KALENDARZA: ${currentEvent.title} (Okazja: ${currentEvent.occasion}, Formalność: ${currentEvent.formality})\n`;
    }
    writeLog("info", "ai_analysis_started", { requestId: req.requestId });

    const metrics = {
      gemini: { model: "gemini-2.5-flash", estimatedCostUsd: null },
      groq: { model: GROQ_MODEL, estimatedCostUsd: null },
      fitte: { estimatedCostUsd: null },
    };
    const geminiStart = Date.now();
    const geminiResponse = await askGemini(
      query,
      context,
      weatherContext,
      req.requestId,
      metrics.gemini,
    );
    const geminiTime = Date.now() - geminiStart;
    writeLog(
      geminiResponse === "Model Gemini jest chwilowo niedostępny."
        ? "warn"
        : "info",
      "ai_provider_completed",
      {
        requestId: req.requestId,
        provider: "gemini",
        model: "gemini-2.5-flash",
        status:
          geminiResponse === "Model Gemini jest chwilowo niedostępny."
            ? "fallback"
            : "success",
        durationMs: geminiTime,
      },
    );
    const groqStart = Date.now();
    const groqResponse = await askGroqCloud(
      query,
      context,
      weatherContext,
      req.requestId,
      metrics.groq,
    );
    const groqTime = Date.now() - groqStart;
    writeLog(
      groqResponse === "Model Groq jest chwilowo niedostępny."
        ? "warn"
        : "info",
      "ai_provider_completed",
      {
        requestId: req.requestId,
        provider: "groq",
        status:
          groqResponse === "Model Groq jest chwilowo niedostępny."
            ? "fallback"
            : "success",
        durationMs: groqTime,
      },
    );
    const fitteStart = Date.now();
    const fitteResult = await askFitteEngine(
      query,
      clothes,
      user,
      currentEvent,
      selectedOccasion,
      weatherContext,
      req.requestId,
      metrics.fitte,
    );
    const fitteTime = Date.now() - fitteStart;
    writeLog(
      fitteResult.recommendationAvailability ? "info" : "warn",
      "fitte_engine_completed",
      {
        requestId: req.requestId,
        provider: "fitte-engine",
        status: fitteResult.recommendationAvailability
          ? fitteResult.recommendationAvailability.status
          : "fallback",
        algorithmVersion: fitteResult.algorithmVersion,
        durationMs: fitteTime,
      },
    );
    metrics.gemini.durationMs = geminiTime;
    metrics.groq.durationMs = groqTime;
    metrics.fitte.durationMs = fitteTime;
    metrics.fitte.model = fitteResult.algorithmVersion;
    const comparisonSnapshot = buildSnapshot(
      {
        gemini: geminiResponse,
        groq: groqResponse,
        fitte: fitteResult.explanation,
      },
      clothes,
      fitteResult.fitteItems,
      metrics,
    );
    const record = await prisma.$transaction(async (tx) => {
      const analysis = await tx.analysis.create({
        data: {
          query,
          userId,
          geminiResponse,
          groqResponse,
          fitteResponse: fitteResult.explanation,
          comparisonOrder: shuffle(["gemini", "groq", "fitte"]),
          comparisonSnapshot,
        },
      });
      if (fitteResult.recommendation) {
        await tx.outfitRecommendation.create({
          data: {
            ...fitteResult.recommendation,
            analysisId: analysis.id,
          },
        });
      }
      return analysis;
    });
    res.json(
      participantView(record, new Map(clothes.map((item) => [item.id, item]))),
    );
  } catch (error) {
    error.publicMessage = "Błąd serwera podczas analizy AI.";
    next(error);
  }
};
module.exports = { analyze };
