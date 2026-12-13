import React, { useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useWardrobe } from "../../context/WardrobeContext";
import {
  ArrowRight,
  Shirt,
  Loader2,
  Sparkles,
  CircleAlert,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import "./Assistant.css";
import { API_BASE_URL } from "../../config";

const Assistant = () => {
  const { logout } = useAuth();
  const { clothes } = useWardrobe();
  const navigate = useNavigate();

  const wardrobeReadiness = useMemo(() => {
    const hasTop = clothes.some((item) => item.category === "Góra");

    const hasBottom = clothes.some((item) => item.category === "Dół");
    const hasDress = clothes.some((item) => item.category === "Sukienki");
    const hasShoes = clothes.some((item) =>
      ["Obuwie", "Buty"].includes(item.category),
    );
    const missingParts = [];
    if (!hasDress && !(hasTop && hasBottom))
      missingParts.push(
        hasTop
          ? "dół lub sukienkę"
          : hasBottom
            ? "górę lub sukienkę"
            : "sukienkę albo górę i dół",
      );
    if (!hasShoes) missingParts.push("obuwie");
    return {
      isEmpty: clothes.length === 0,
      isComplete: missingParts.length === 0,
      missingParts,
    };
  }, [clothes]);
  const [selectedOccasion, setSelectedOccasion] = useState("Randka");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [generationError, setGenerationError] = useState("");

  const [voteError, setVoteError] = useState("");
  const [comparisonFeedback, setComparisonFeedback] = useState({});

  const occasions = ["Randka", "Praca", "Casual", "Impreza", "Sport", "Podróż"];

  const handleGenerate = async () => {
    if (loading || (!prompt && !selectedOccasion)) return;

    if (wardrobeReadiness.isEmpty) {
      setGenerationError(
        "Dodaj przynajmniej jedno ubranie do garderoby, zanim poprosisz o propozycję.",
      );
      return;
    }

    setLoading(true);
    setGenerationError("");

    const fullQuery = `Okazja: ${selectedOccasion}. Szczegóły: ${prompt}`;

    const getCoordinates = () => {
      return new Promise((resolve) => {
        if (!navigator.geolocation) {
          resolve({ latitude: 51.2465, longitude: 22.5684 });
          return;
        }

        navigator.geolocation.getCurrentPosition(
          (position) => {
            resolve({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            });
          },
          () => {
            resolve({ latitude: 51.2465, longitude: 22.5684 });
          },
          { enableHighAccuracy: false, timeout: 2000, maximumAge: 60000 },
        );
      });
    };

    try {
      const coords = await getCoordinates();

      const response = await fetch(`${API_BASE_URL}/analyze`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: fullQuery,
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        console.warn("Sesja wygasła. Wylogowywanie...");
        logout();
        return;
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setGenerationError(
          data.error ||
            "Nie udało się wygenerować propozycji. Spróbuj ponownie za chwilę.",
        );
        return;
      }

      setVoteError("");
      setResults(data);
      setComparisonFeedback({});
    } catch (error) {
      console.error("Błąd asystenta podczas wysyłania żądania:", error);
      setGenerationError(
        "Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleComparisonFeedback = async (comparison, feedbackType) => {
    if (!results?.id || comparisonFeedback[results.id + comparison.id]) return;
    const analysisId = results.id;
    setVoteError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/analyze/${analysisId}/feedback`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            proposalId: comparison.id,
            feedback: feedbackType,
          }),
        },
      );
      if (response.status === 401 || response.status === 403) return logout();
      if (!response.ok) {
        setVoteError(
          response.status === 409
            ? "Ocena jest już zapisana lub niedostępna. Sprawdź historię."
            : "Nie zapisano oceny. Spróbuj ponownie.",
        );
        return;
      }
      setComparisonFeedback((previous) => ({
        ...previous,
        [analysisId + comparison.id]: feedbackType,
      }));
    } catch {
      setVoteError("Nie udało się potwierdzić zapisu oceny. Spróbuj ponownie.");
    }
  };
  return (
    <main className="assistant-container page-shell">
      <header className="page-header">
        <h2 className="page-title">
          Co dziś <span className="italic">założyć?</span>
        </h2>
        <p className="page-subtitle">Dostosuję propozycje do Twojego stylu.</p>
      </header>
      {!wardrobeReadiness.isComplete && (
        <section className="wardrobe-assistant-hint" role="status">
          <div className="wardrobe-assistant-hint-icon">
            <Shirt size={20} aria-hidden="true" />
          </div>

          <div>
            <p className="wardrobe-assistant-hint-title">
              {wardrobeReadiness.isEmpty
                ? "Twoja garderoba jest jeszcze pusta"
                : "Zestaw nie jest jeszcze kompletny"}
            </p>

            <p className="wardrobe-assistant-hint-text">
              {wardrobeReadiness.isEmpty
                ? "Dodaj pierwsze ubranie, aby Fitte mogło przygotować stylizację z Twojej prawdziwej szafy."
                : `Dodaj do szafy: ${wardrobeReadiness.missingParts.join(
                    ", ",
                  )}.`}
            </p>
          </div>

          <button
            type="button"
            className="wardrobe-assistant-hint-action"
            onClick={() => navigate("/wardrobe")}
          >
            Przejdź do szafy
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>
      )}

      <section className="input-card bg-white rounded-[24px] md:rounded-[40px] p-5 md:p-10 border border-fitte-sand shadow-sm">
        <div className="mb-5">
          <span className="text-[10px] font-bold tracking-widest text-fitte-brown-dark block mb-3">
            WYBIERZ OKAZJĘ
          </span>
          <div className="flex flex-wrap gap-2">
            {occasions.map((occ) => (
              <button
                key={occ}
                onClick={() => setSelectedOccasion(occ)}
                className={`px-3.5 md:px-6 py-2 rounded-full border text-xs transition-all touch-manipulation ${
                  selectedOccasion === occ
                    ? "bg-fitte-brown-dark text-white border-fitte-brown-dark font-medium"
                    : "bg-transparent border-fitte-sand text-fitte-brown-dark hover:border-fitte-brown-dark"
                }`}
              >
                {occ}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full h-28 md:h-32 bg-fitte-cream/50 rounded-2xl p-4 border border-fitte-sand focus:outline-none focus:border-fitte-brown-light resize-none text-sm leading-relaxed"
            placeholder="Opisz szczegóły (np. idę na kolację, chcę czuć się swobodnie)..."
          />

          <div className="flex flex-col-reverse md:flex-row md:justify-between md:items-center gap-4 mt-5">
            <span className="text-xs">Kolejność propozycji jest losowa.</span>
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="generate-btn w-full md:w-auto bg-fitte-brown-dark text-white px-8 py-3.5 rounded-full hover:opacity-90 active:scale-95 transition-all font-bold flex items-center justify-center gap-2.5 text-sm shadow-sm touch-manipulation"
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  Tworzę propozycje…
                </>
              ) : (
                <>
                  <Sparkles size={18} /> Generuj propozycje
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {loading && (
        <section className="generation-status" role="status" aria-live="polite">
          <Loader2 className="animate-spin" size={20} aria-hidden="true" />
          <div>
            <p className="font-semibold">Tworzę Twoje propozycje…</p>
            <p>
              Analizuję szafę, okazję i pogodę. Zwykle zajmuje to kilkanaście
              sekund.
            </p>
            {results && <p>Poprzednia rekomendacja pozostaje widoczna.</p>}
          </div>
        </section>
      )}

      {generationError && (
        <section className="generation-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div>
            <p>{generationError}</p>
            <button type="button" onClick={handleGenerate}>
              <RefreshCw size={14} aria-hidden="true" /> Spróbuj ponownie
            </button>
          </div>
        </section>
      )}

      {results && (
        <section className="mt-8 md:mt-16 animate-fade-in">
          {voteError && <p role="alert">{voteError}</p>}
          <div className="results-intro">
            <p className="results-eyebrow">PORÓWNANIE</p>
            <h3 className="font-playfair text-xl md:text-2xl">
              Która propozycja najlepiej pasuje do Ciebie?
            </h3>
            <p className="results-description">
              Oceń każdą stylizację niezależnie. Źródła propozycji są celowo
              ukryte, aby ocena dotyczyła wyłącznie jakości zestawu.
            </p>
          </div>

          <div className="results-grid">
            {results.anonymousComparisons?.map((comparison) => {
              const feedback = comparisonFeedback[results.id + comparison.id];
              const isUnavailable = !comparison.response?.trim();
              return (
                <article
                  key={comparison.id}
                  className="ai-result-card anonymous-result-card"
                >
                  <div className="ai-text-content">
                    <div className="anonymous-result-label">
                      <Sparkles size={14} aria-hidden="true" />
                      {comparison.label}
                    </div>

                    {isUnavailable ? (
                      <p
                        role="status"
                        className="text-sm leading-relaxed text-fitte-brown-dark bg-fitte-cream rounded-xl p-3 mb-4"
                      >
                        {comparison.suitability?.status === "PARTIAL" && (
                          <strong>Zestaw niepełny. </strong>
                        )}
                        {comparison.suitability?.message ||
                          "Ta propozycja jest chwilowo niedostępna. Spróbuj ponownie."}
                      </p>
                    ) : (
                      <p className="text-sm text-gray-700 leading-relaxed mb-4">
                        {comparison.response}
                      </p>
                    )}
                    {(!isUnavailable ||
                      comparison.suitability?.status === "PARTIAL") && (
                      <>
                        {comparison.items?.length > 0 ? (
                          <div className="comparison-items">
                            {comparison.items.map((cloth) =>
                              cloth.imageUrl ? (
                                <img
                                  key={cloth.id}
                                  src={cloth.imageUrl}
                                  alt={cloth.name}
                                  className="w-14 h-18 object-contain bg-white rounded-xl p-1 shadow-sm flex-shrink-0"
                                  title={cloth.name}
                                />
                              ) : (
                                <span
                                  key={cloth.id}
                                  className="text-xs break-words"
                                >
                                  {cloth.name}
                                </span>
                              ),
                            )}
                          </div>
                        ) : (
                          <div className="comparison-no-items">
                            Model zwrócił opis, ale nie wskazał nazw ubrań w
                            wymaganym formacie.
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="comparison-feedback">
                    <span className="comparison-feedback-question">
                      {isUnavailable
                        ? "Ocena niedostępna"
                        : "Czy założyłabyś tę stylizację?"}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleComparisonFeedback(comparison, "LIKE")
                        }
                        disabled={isUnavailable || Boolean(feedback)}
                        aria-label={`Polub ${comparison.label}`}
                        className={`comparison-feedback-button ${
                          feedback === "LIKE"
                            ? "comparison-feedback-button-like"
                            : ""
                        }`}
                      >
                        <ThumbsUp size={16} aria-hidden="true" />
                        Tak
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleComparisonFeedback(comparison, "DISLIKE")
                        }
                        disabled={isUnavailable || Boolean(feedback)}
                        aria-label={`Odrzuć ${comparison.label}`}
                        className={`comparison-feedback-button ${
                          feedback === "DISLIKE"
                            ? "comparison-feedback-button-dislike"
                            : ""
                        }`}
                      >
                        <ThumbsDown size={16} aria-hidden="true" />
                        Nie
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
};

export default Assistant;
