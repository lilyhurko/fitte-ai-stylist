import React, { useState } from "react";
import { ArrowLeft, ArrowRight, RotateCcw, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import "./StyleQuiz.css";

const STYLE_PROFILES = {
  Minimalizm: {
    title: "spokojny Minimalizm",
    description:
      "Stawiasz na prostotę, jakość i rzeczy, które zawsze ze sobą współgrają.",
  },
  Classic: {
    title: "ponadczasowy Classic",
    description:
      "Lubisz elegancję, dopracowane proporcje i styl, który nie poddaje się trendom.",
  },
  Chic: {
    title: "wyrazisty Chic",
    description:
      "Cenisz dopracowane detale, pewność siebie i odrobinę efektu wow.",
  },
  Romantic: {
    title: "subtelny Romantic",
    description:
      "Najlepiej czujesz się w miękkich formach, delikatnych detalach i kobiecych akcentach.",
  },
  Boho: {
    title: "swobodne Boho",
    description:
      "Przyciągają Cię naturalne materiały, faktury i styl z artystycznym luzem.",
  },
  Casual: {
    title: "komfortowy Casual",
    description:
      "Wybierasz wygodę, prostotę i ubrania gotowe na prawdziwe, aktywne dni.",
  },
  Streetwear: {
    title: "miejski Streetwear",
    description:
      "Lubisz wyraziste proporcje, sneakersy i swobodę budowania własnych zasad.",
  },
  Modern: {
    title: "nowoczesny Modern",
    description:
      "Pociągają Cię odważne formy, czyste linie i współczesne rozwiązania.",
  },
};

const questions = [
  {
    category: "Paleta",
    question: "W jakich barwach Twoja dusza czuje się najpewniej?",
    options: [
      {
        label: "Quiet Luxury",
        sub: "Beże, śmietanka, szarości",
        styles: ["Minimalizm", "Classic"],
        colors: ["#F7F3EE", "#E8DDD0", "#C9B8A4"],
      },
      {
        label: "Deep Earth",
        sub: "Czekolada, terakota, oliwka",
        styles: ["Boho", "Casual"],
        colors: ["#3D2B1F", "#C17F5A", "#4B5320"],
      },
      {
        label: "Midnight Elegance",
        sub: "Czerń, granat, grafit",
        styles: ["Classic", "Chic"],
        colors: ["#1A1A1A", "#172B44", "#4A4A4A"],
      },
      {
        label: "Soft Muse",
        sub: "Pudrowy róż, szałwia, błękit",
        styles: ["Romantic", "Chic"],
        colors: ["#FADADD", "#B2AC88", "#DCECF6"],
      },
    ],
  },
  {
    category: "Sylwetka",
    question: "Która linia kroju najlepiej oddaje Twój charakter?",
    options: [
      {
        label: "Architektoniczna",
        sub: "Ostre cięcia, oversize, forma",
        styles: ["Modern", "Minimalizm"],
      },
      {
        label: "Sensualna",
        sub: "Podkreślona talia, lejące tkaniny",
        styles: ["Chic", "Romantic"],
      },
      {
        label: "Swobodna",
        sub: "Miękkie linie, komfort, warstwy",
        styles: ["Casual", "Boho"],
      },
      {
        label: "Posągowa",
        sub: "Dopasowanie, symetria, rygor",
        styles: ["Classic", "Chic"],
      },
    ],
  },
  {
    category: "Materiały",
    question: "Dotyk której tkaniny sprawia Ci największą przyjemność?",
    options: [
      {
        label: "Szlachetny jedwab",
        sub: "Chłód, połysk, delikatność",
        styles: ["Chic", "Romantic"],
      },
      {
        label: "Surowy len",
        sub: "Tekstura, natura, oddech",
        styles: ["Boho", "Casual"],
      },
      {
        label: "Gęsta wełna",
        sub: "Ciepło, struktura, jakość",
        styles: ["Minimalizm", "Classic"],
      },
      {
        label: "Techniczny nylon",
        sub: "Nowoczesność, funkcja, połysk",
        styles: ["Modern", "Streetwear"],
      },
    ],
  },
  {
    category: "Codzienność",
    question: "Co najczęściej ma Ci zapewnić stylizacja?",
    options: [
      {
        label: "Pewność siebie",
        sub: "Chcę czuć się pewnie w każdej sytuacji",
        styles: ["Classic", "Chic"],
      },
      {
        label: "Lekkość",
        sub: "Bez wysiłku, ale z charakterem",
        styles: ["Casual", "Minimalizm"],
      },
      {
        label: "Wyrażenie siebie",
        sub: "Nie boję się mocnych akcentów",
        styles: ["Streetwear", "Modern"],
      },
      {
        label: "Nastrój i detal",
        sub: "Liczy się emocja oraz klimat",
        styles: ["Romantic", "Boho"],
      },
    ],
  },
  {
    category: "Inspiracja",
    question: "Gdzie Twoje oczy najczęściej szukają piękna?",
    options: [
      {
        label: "Modernizm",
        sub: "Mniej znaczy więcej",
        styles: ["Minimalizm", "Modern"],
      },
      {
        label: "Vintage Vogue",
        sub: "Klasyka lat 90.",
        styles: ["Classic", "Chic"],
      },
      {
        label: "Etniczne echo",
        sub: "Wzory, rzemiosło, historia",
        styles: ["Boho", "Romantic"],
      },
      {
        label: "Miejska energia",
        sub: "Muzyka, sneakersy, ulica",
        styles: ["Streetwear", "Casual"],
      },
    ],
  },
  {
    category: "Okazja",
    question: "Na wieczorne wyjście najchętniej wybierasz...",
    options: [
      {
        label: "Marynarkę i dobre buty",
        sub: "Klasyka, która robi wrażenie",
        styles: ["Classic", "Minimalizm"],
      },
      {
        label: "Satynę albo mocny detal",
        sub: "Chcę błyszczeć po swojemu",
        styles: ["Chic", "Romantic"],
      },
      {
        label: "Coś miękkiego i nieoczywistego",
        sub: "Warstwy, faktury, swoboda",
        styles: ["Boho", "Casual"],
      },
      {
        label: "Sneakersy i sylwetkę z charakterem",
        sub: "Komfort, ale bez nudy",
        styles: ["Streetwear", "Modern"],
      },
    ],
  },
  {
    category: "Detale",
    question: "Najlepszym dopełnieniem Twojego wizerunku jest...",
    options: [
      { label: "Zegarek z historią", styles: ["Classic", "Minimalizm"] },
      { label: "Wyrazista biżuteria", styles: ["Chic", "Romantic"] },
      {
        label: "Apaszka lub ręcznie robiony dodatek",
        styles: ["Boho", "Romantic"],
      },
      {
        label: "Designerskie okulary albo czapka",
        styles: ["Modern", "Streetwear"],
      },
    ],
  },
  {
    category: "Komfort",
    question: "Jaką relację masz z trendami?",
    options: [
      {
        label: "Wybieram tylko to, co zostanie ze mną na lata",
        styles: ["Classic", "Minimalizm"],
      },
      {
        label: "Biorę z nich to, co pasuje do mojego nastroju",
        styles: ["Romantic", "Chic"],
      },
      {
        label: "Mieszam je po swojemu i lubię eksperymenty",
        styles: ["Modern", "Streetwear"],
      },
      {
        label: "Najważniejsze jest, żebym czuła się sobą",
        styles: ["Casual", "Boho"],
      },
    ],
  },
  {
    category: "Weekend",
    question: "Idealny wolny dzień wygląda dla Ciebie tak...",
    options: [
      {
        label: "Galeria, kawa i spacer po mieście",
        styles: ["Minimalizm", "Classic"],
      },
      {
        label: "Kwiaty, książka i spokojne spotkanie",
        styles: ["Romantic", "Boho"],
      },
      {
        label: "Koncert albo odkrywanie nowych miejsc",
        styles: ["Streetwear", "Modern"],
      },
      {
        label: "Bez planu — wygodnie i blisko ludzi",
        styles: ["Casual", "Chic"],
      },
    ],
  },
  {
    category: "Twój podpis",
    question: "Gdyby Twój styl miał jedno hasło, brzmiałoby...",
    options: [
      { label: "Mniej, ale lepiej", styles: ["Minimalizm", "Classic"] },
      { label: "Subtelnie, ale z emocją", styles: ["Romantic", "Chic"] },
      { label: "Naturalnie i bez zasad", styles: ["Boho", "Casual"] },
      { label: "Odważnie i po swojemu", styles: ["Modern", "Streetwear"] },
    ],
  },
];

const getQuizResult = (answers) => {
  const scores = {};
  const colors = [];

  answers.forEach((answer) => {
    answer.styles.forEach((style, index) => {
      scores[style] = (scores[style] || 0) + (index === 0 ? 2 : 1);
    });
    colors.push(...(answer.colors || []));
  });

  const styleTags = Object.keys(scores)
    .sort(
      (first, second) =>
        scores[second] - scores[first] || first.localeCompare(second, "pl"),
    )
    .slice(0, 3);

  return {
    primaryStyle: styleTags[0] || "Minimalizm",
    styleTags: styleTags.length ? styleTags : ["Minimalizm"],
    favoriteColors: [...new Set(colors)].slice(0, 5),
  };
};

const StyleQuiz = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const navigate = useNavigate();
  const currentQuestion = questions[currentStep];
  const progress = result
    ? 100
    : Math.round(((currentStep + 1) / questions.length) * 100);

  const handleOptionClick = (option) => {
    const nextAnswers = [...answers, option];
    if (currentStep === questions.length - 1) {
      setAnswers(nextAnswers);
      setResult(getQuizResult(nextAnswers));
      return;
    }
    setAnswers(nextAnswers);
    setCurrentStep((step) => step + 1);
  };

  const handlePrevious = () => {
    if (currentStep === 0) return;
    setAnswers((currentAnswers) => currentAnswers.slice(0, -1));
    setCurrentStep((step) => step - 1);
  };

  const handleRestart = () => {
    setAnswers([]);
    setCurrentStep(0);
    setResult(null);
  };

  if (result) {
    const profile = STYLE_PROFILES[result.primaryStyle];
    return (
      <div className="quiz-page bg-fitte-cream">
        <header className="quiz-header">
          <Link
            to="/"
            className="quiz-logo font-playfair italic"
            aria-label="Fitte — strona główna"
          >
            Fitte
          </Link>
        </header>
        <main className="quiz-container">
          <section
            className="quiz-result"
            aria-labelledby="quiz-result-heading"
          >
            <span className="category-label">TWÓJ WYNIK</span>
            <Sparkles
              className="quiz-result-icon"
              aria-hidden="true"
              size={32}
            />
            <h2
              id="quiz-result-heading"
              className="quiz-question font-playfair"
            >
              Twój styl to <span className="italic">{profile.title}</span>
            </h2>
            <p className="quiz-result-description">{profile.description}</p>
            <div className="quiz-result-section">
              <p>Twoje style przewodnie</p>
              <div className="quiz-style-tags">
                {result.styleTags.map((style) => (
                  <span key={style}>{style}</span>
                ))}
              </div>
            </div>
            {result.favoriteColors.length > 0 && (
              <div className="quiz-result-section">
                <p>Twoja paleta</p>
                <div className="quiz-result-colors" aria-label="Wybrane kolory">
                  {result.favoriteColors.map((color) => (
                    <span
                      key={color}
                      style={{ backgroundColor: color }}
                      title={color}
                    />
                  ))}
                </div>
              </div>
            )}
            <div className="quiz-result-actions">
              <button
                type="button"
                className="quiz-secondary-button"
                onClick={handleRestart}
              >
                <RotateCcw size={16} aria-hidden="true" /> Wypełnij ponownie
              </button>
              <button
                type="button"
                className="quiz-primary-button"
                onClick={() =>
                  navigate("/register", { state: { quizResult: result } })
                }
              >
                Załóż konto z tym stylem{" "}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="quiz-page bg-fitte-cream">
      <header className="quiz-header">
        <Link
          to="/"
          className="quiz-logo font-playfair italic"
          aria-label="Fitte — strona główna"
        >
          Fitte
        </Link>
        <div
          className="quiz-progress-container"
          aria-label={`Postęp quizu: ${progress}%`}
        >
          <div className="quiz-progress-bar" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="progress-text">{progress}%</span>
        </div>
      </header>
      <main className="quiz-container">
        <section className="quiz-content" aria-labelledby="quiz-question">
          <header className="question-header">
            <span className="category-label">{currentQuestion.category}</span>
            <h2 id="quiz-question" className="quiz-question font-playfair">
              {currentQuestion.question}
            </h2>
          </header>
          <div className="options-layout">
            {currentQuestion.options.map((option) => (
              <button
                type="button"
                key={option.label}
                onClick={() => handleOptionClick(option)}
                className="luxury-option"
              >
                <div className="option-info">
                  <span className="option-label font-playfair">
                    {option.label}
                  </span>
                  {option.sub && (
                    <span className="option-sub">{option.sub}</span>
                  )}
                </div>
                {option.colors && (
                  <div className="option-colors" aria-hidden="true">
                    {option.colors.map((color) => (
                      <span
                        key={color}
                        className="color-dot"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                )}
                <ArrowRight
                  className="hover-arrow"
                  aria-hidden="true"
                  size={20}
                />
              </button>
            ))}
          </div>
          <div className="quiz-navigation">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentStep === 0}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Wróć
            </button>
            <span>
              Krok {currentStep + 1} z {questions.length}
            </span>
          </div>
        </section>
      </main>
    </div>
  );
};

export default StyleQuiz;
