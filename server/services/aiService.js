const { genAI, groq, GROQ_MODEL } = require("../config/aiClients");
const { writeLog } = require("./logger");
const { resilientOperation } = require("./resilienceService");
const {
  estimateGeminiCostUsd,
  estimateGroqCostUsd,
} = require("./aiCostService");

const WEATHER_LABELS = {
  Clear: "bez opadów",
  Rain: "deszcz",
  Snow: "śnieg",
  Hot: "upał",
  Cold: "chłód",
  Windy: "silny wiatr",
};

const describeWeather = (weatherInput = "Clear") => {
  if (typeof weatherInput === "string") {
    const legacyDescriptions = {
      Clear: "Bez opadów, spokojne warunki",
      Rain: "Deszcz i mokra nawierzchnia",
      Snow: "Opady śniegu i zimowe warunki",
      Hot: "Wysoka temperatura",
      Cold: "Niska temperatura",
      Windy: "Silny wiatr",
    };

    return legacyDescriptions[weatherInput] || legacyDescriptions.Clear;
  }

  if (!weatherInput || typeof weatherInput !== "object") {
    return "Brak dokładnych danych pogodowych";
  }

  const conditions = Array.isArray(weatherInput.conditions)
    ? weatherInput.conditions
    : ["Clear"];

  const conditionDescription = conditions
    .map((condition) => WEATHER_LABELS[condition] || condition)
    .join(", ");

  const measurements = [];

  if (Number.isFinite(weatherInput.temperatureC)) {
    measurements.push(`temperatura ${weatherInput.temperatureC}°C`);
  }

  if (Number.isFinite(weatherInput.apparentTemperatureC)) {
    measurements.push(`odczuwalna ${weatherInput.apparentTemperatureC}°C`);
  }

  if (Number.isFinite(weatherInput.precipitationMm)) {
    measurements.push(`opady ${weatherInput.precipitationMm} mm`);
  }

  if (Number.isFinite(weatherInput.snowfallCm)) {
    measurements.push(`śnieg ${weatherInput.snowfallCm} cm`);
  }

  if (Number.isFinite(weatherInput.windSpeedKmh)) {
    measurements.push(`wiatr ${weatherInput.windSpeedKmh} km/h`);
  }

  return [`Warunki: ${conditionDescription}`, measurements.join(", ")]
    .filter(Boolean)
    .join(". ");
};

const getBasePrompt = (query, context, weatherInput = "Clear") => {
  const opisPogody = describeWeather(weatherInput);
  return `
Jesteś profesjonalnym osobistym stylistą mody. 

AKTUALNE WARUNKI POGODOWE:
-> Stan pogody: ${opisPogody} (Weź to bezwzględnie pod uwagę przy doborze warstw ubrań!)

INFORMACJE O UŻYTKOWNIKU I SZAFIE:
${context}

ZASADY ODPOWIEDZI (KRYTYCZNE):
1. Odpowiedz DOKŁADNIE dwoma krótkimi, naturalnymi zdaniami po polsku. Pierwsze ma opisać zestaw i jego dopasowanie do okazji, drugie ma wyjaśnić dopasowanie do pogody, warstw i obuwia.
2. Nie zwracaj samej listy elementów, nie używaj formatu "ubranie + ubranie + buty" i nie powtarzaj nazw bez uzasadnienia.
3. Dopasuj ubiór adekwatnie do aktualnej pogody. Przy chłodzie i deszczu nie proponuj satynowej sukienki na ramiączkach, lekkiego kimona, szortów, sandałów ani szpilek, jeśli w szafie jest bezpieczniejsza alternatywa.
4. Wybierz kompletny zestaw ubrań składający się z:
   - GÓRY i DOŁU (lub Sukienki)
   - ORAZ PASUJĄCEGO OBUWIA (butów) z listy ubrań w szafie.
5. Wybieraj ubrania i obuwie WYŁĄCZNIE z listy powyżej. Nie zmyślaj ubrań ani butów, których użytkownik nie ma w szafie.
6. Nie pisz uprzejmościowych wstępów ani podsumowań.
7. Na samym końcu odpowiedzi, w NOWEJ linii, podaj znacznik w dokładnie takim formacie:
UBRANIA: [dokładna nazwa 1]|[dokładna nazwa 2]|[dokładna nazwa 3]
Użyj DOKŁADNIE takich nazw ubrań, jakie widnieją na liście w sekcji "Ubrania w szafie" powyżej (bez odmiany przez przypadki, bez cudzysłowów). Wypisz tylko te ubrania, które faktycznie polecasz w tej odpowiedzi. Ta linia jest wyłącznie do przetworzenia maszynowego.
8. Nigdy nie proponuj bielizny ani stroju kąpielowego jako elementu stylizacji na wyjście — to nie są ubrania wierzchnie, niezależnie od okazji.

PYTANIE UŻYTKOWNIKA: ${query}
`;
};

async function askGemini(query, context, weatherInput, requestId, metric = {}) {
  if (process.env.E2E_MODE === "true") {
    return [
      "Testowa propozycja Gemini.",
      "UBRANIA: Koszula testowa E2E|Spodnie testowe E2E|Buty testowe E2E",
    ].join("\n");
  }
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const prompt = getBasePrompt(query, context, weatherInput);
    const result = await resilientOperation(
      "gemini",
      () =>
        model.generateContent(prompt, {
          timeout: 30000,
        }),
      {
        retries: 1,
      },
    );
    const usage = result.response.usageMetadata;
    const promptTokens = usage?.promptTokenCount ?? null;
    const outputTokens = usage?.candidatesTokenCount ?? null;
    const thoughtsTokens = usage?.thoughtsTokenCount ?? null;

    const usageLog = {
      requestId,
      provider: "gemini",
      model: "gemini-2.5-flash",
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens: usage?.totalTokenCount ?? null,
      estimatedCostUsd: estimateGeminiCostUsd({
        promptTokens,
        outputTokens,
        thoughtsTokens,
      }),
      costType: "estimate",
    };
    writeLog("info", "ai_token_usage", usageLog);
    metric.model = usageLog.model;
    metric.estimatedCostUsd =
      promptTokens == null || outputTokens == null
        ? null
        : usageLog.estimatedCostUsd;
    return result.response.text();
  } catch (error) {
    writeLog("warn", "gemini_fallback", {
      provider: "gemini",
      requestId,
      errorName: error.name,
      errorMessage: error.message,
      statusCode:
        error.status ?? error.statusCode ?? error.response?.status ?? null,
      errorCode: error.code ?? error.error?.code ?? null,
    });

    return "Model Gemini jest chwilowo niedostępny.";
  }
}

async function askGroqCloud(
  query,
  context,
  weatherInput,
  requestId,
  metric = {},
) {
  if (process.env.E2E_MODE === "true") {
    return [
      "Testowa propozycja GPT-OSS.",
      "UBRANIA: Koszula testowa E2E|Spodnie testowe E2E|Buty testowe E2E",
    ].join("\n");
  }
  try {
    const prompt = getBasePrompt(query, context, weatherInput);
    const chatCompletion = await resilientOperation(
      "groq",
      () =>
        groq.chat.completions.create({
          model: GROQ_MODEL,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          reasoning_effort: "low",
          max_completion_tokens: 512,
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
      operation: "comparison_response",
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
    metric.model = usageLog.model;
    metric.estimatedCostUsd =
      promptTokens == null || outputTokens == null
        ? null
        : usageLog.estimatedCostUsd;

    const content = chatCompletion.choices?.[0]?.message?.content?.trim();

    if (!content) {
      writeLog("warn", "groq_empty_response", {
        provider: "groq",
        requestId,
        model: chatCompletion.model || GROQ_MODEL,
        finishReason: chatCompletion.choices?.[0]?.finish_reason || null,
      });

      return "";
    }

    return chatCompletion.choices[0].message.content;
  } catch (error) {
    writeLog("warn", "groq_fallback", {
      provider: "groq",
      requestId,
      errorName: error.name,
      errorMessage: error.message,
      statusCode:
        error.status ?? error.statusCode ?? error.response?.status ?? null,
      errorCode: error.code ?? error.error?.code ?? null,
    });

    return "Model Groq jest chwilowo niedostępny.";
  }
}

module.exports = {
  askGemini,
  askGroqCloud,
  describeWeather,
};
