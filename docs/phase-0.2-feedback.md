# Faza 0.2. Integralność ocen i odtwarzalność porównania rekomendacji

## Cel i zakres

W projekcie Fitte uczestnik ocenia trzy propozycje pochodzące z systemów Gemini, Groq i Fitte. Jednostką obserwacji jest ocena jednej propozycji w ramach jednej analizy przypisanej do użytkownika. Celem zmian było ograniczenie ryzyka wielokrotnego zaliczenia głosu, błędnego przypisania zestawu do analizy oraz rozpoznania źródła odpowiedzi na podstawie konstrukcji interfejsu.

Punktem wyjścia była rewizja `adad3e3` z zachowanymi lokalnymi zmianami fazy 0.1. Zachowano wersję `fitte-v2.11-critical-weather-guardrails`, funkcje punktacji, reguły pogodowe, mechanizm wyboru kandydata i wzory aktualizacji preferencji. [Pomiar bazowy](baseline-v2.11.md) dotyczy wyboru zestawu, a poniższe testy dotyczą zapisu, prezentacji i oceny tego wyboru.

## 1. Spójność zapisu

W poprzedniej implementacji rekomendacja powstawała przed analizą, a powiązanie zapisywano w osobnym kroku. Przerwanie operacji mogło pozostawić rekord bez analizy. Ponadto odczyt stanu oceny i wag wyprzedzał transakcję. Brak kontroli liczby zmienionych rekordów stwarzał ryzyko zmiany wag mimo nieprzyjęcia oceny.

Obecnie [usługa rekomendacji](../server/services/recommendationService.js) przygotowuje dane do zapisu. [Kontroler analizy](../server/controllers/analysisController.js) tworzy analizę i, jeśli powstał zestaw Fitte, rekomendację z identyfikatorem tej analizy w jednej transakcji Prisma. Zapytania do dostawców i obliczenia wykonuje przed transakcją. Nie powtarza wywołań modeli podczas ponawiania głosowania.

### Procedura obsługi oceny

1. Serwer waliduje identyfikator z adresu i dane żądania. Dla nowego porównania klient przesyła do `POST /api/analyze/:id/feedback` wyłącznie numer propozycji i wartość głosu, na przykład `{"proposalId":"proposal-2","feedback":"LIKE"}`. Przypisanie pozycji do źródła wynika z zapisanej permutacji. Wskazanie nazwy modelu jest dopuszczalne wyłącznie dla dawnych analiz obsługiwanych przez starszy kontrakt.
2. [Kontroler ocen](../server/controllers/feedbackController.js) odczytuje dane w transakcji z ograniczeniem do zalogowanego użytkownika. Dla bezpośredniej ścieżki rekomendacji ustala identyfikator analizy z rekordu. Odrzuca niezgodną wartość podaną przez klienta. Dla Fitte wymaga dokładnie jednej powiązanej rekomendacji użytkownika. W nowych rekordach dodatkowo porównuje uporządkowane identyfikatory zestawu z utrwalonym stanem.
3. Identyczny ponowiony głos zwraca HTTP 200 bez zapisu. Próba zmiany oceny, niespójne powiązanie lub niedostępna propozycja skutkuje HTTP 409. Brak własnego rekordu skutkuje HTTP 404. Błędne dane wejściowe skutkują HTTP 400.
4. Dla Fitte serwer warunkowo zmienia stan `PENDING` na `LIKED` albo `DISLIKED`. Dla każdego źródła zapisuje wynik 1 lub 0 wyłącznie w polu pustym albo nieobecnym w dokumencie MongoDB. Każda operacja warunkowa musi zmienić dokładnie jeden rekord. Niespełnienie warunku powoduje wycofanie całej transakcji.
5. Dopiero po tych kontrolach serwer odczytuje aktualne wagi i stosuje istniejące funkcje zaniku oraz korekty dla unikatowych stylów i kolorów Fitte. Konflikt zapisu oznaczony przez Prisma kodem `P2034` powoduje maksymalnie cztery ponowienia całej transakcji po 15, 30, 60 i 120 ms.

W teście sześć równoległych pozytywnych ocen jednej propozycji przesunęło wagę stylu Classic z wartości neutralnej 1 do 1,1. Dla dwóch różnych pozytywnie ocenionych rekomendacji tego użytkownika oczekiwana wartość po drugim głosie wynosiła 1 + (1,1 − 1) × 0,95 + 0,1 = 1,195. W teście uzyskano 1,195 dla stylu Classic i koloru białego. Kolejność zatwierdzenia konkurencyjnych, sprzecznych ocen może być różna. Test wymaga jednego przyjętego głosu i zgodności zapisanego stanu z tym głosem.

## 2. Stan zestawu w chwili rekomendacji

W [schemacie Prisma](../server/prisma/schema.prisma) dodano opcjonalne pole `Analysis.comparisonSnapshot Json?`. Wersja 1 zawiera opis prezentowany uczestnikowi, uporządkowane pozycje i metryki według źródła. [Usługa porównań](../server/services/comparisonService.js) sprawdza identyfikatory względem dostępnej garderoby użytkownika i usuwa powtórzenia w obrębie propozycji. Dla każdej pozycji zachowuje identyfikator, nazwę, kategorię, styl i kolor. Nie kopiuje zdjęcia, adresu obrazu, identyfikatora właściciela ani całego obiektu ubrania. Dla nowych analiz nie zapisuje dodatkowej kopii pełnego tekstu kontekstu garderoby w polu `contextUsed`.

| Źródło historii | Zachowanie |
|---|---|
| `snapshot-v1` | Opis, skład i atrybuty zestawu pochodzą z chwili porównania. Późniejszy głos korzysta z utrwalonych atrybutów. |
| `legacy-reconstructed` | Starsze odpowiedzi są rekonstruowane z dostępnej garderoby i zachowanych identyfikatorów. Interfejs wyświetla ostrzeżenie. |

Usunięcie ubrania nadal aktualizuje kalendarz i usuwa bieżący rekord. Nie usuwa identyfikatora z historycznego zestawu. Miniatura jest pobierana z aktualnej garderoby, a po utracie zdjęcia interfejs pokazuje zapisaną nazwę. Nie zapewnia to odtworzenia dawnych pikseli obrazu. Usunięcie konta nadal obejmuje analizy i rekomendacje. Nazwy i treści odpowiedzi mogą zawierać dane osobowe, co należy uwzględnić przy ustalaniu okresu retencji.

### Wymagania techniczne

Operacje wielodokumentowe wymagają środowiska MongoDB obsługującego transakcje. Testowano zestaw replik z jednym węzłem. Samodzielny proces bez konfiguracji zestawu replik nie wystarcza. Przed wykorzystaniem zmienionego kodu należy wygenerować klienta Prisma zgodnego ze schematem. Opcjonalność pola pozwala czytać dokumenty bez uzupełniania wcześniejszych obserwacji. Nie wykonano migracji, synchronizacji schematu ani zapisu na produkcji. Przy ewentualnym wycofaniu zmian należy zachować nowe dane i zgodność wersji interfejsu oraz API. Dawny klient oczekuje jawnego identyfikatora modelu, a dawny serwer może ponownie rekonstruować zestawy.

## 3. Porównanie z ukrytym źródłem

Zachowano losowanie kolejności trzech źródeł i utrwalanie permutacji. W odpowiedzi analizy oraz historii klient otrzymuje propozycje A, B i C z jednolitym układem. Nazwy dostawców, wewnętrzne identyfikatory rekomendacji, czasy, koszty, kolejność źródeł i oryginalne pola modeli nie są przekazywane w tym widoku. Usunięto wyróżnik pojedynczego kandydata Fitte. Niedostępne odpowiedzi mają wyłączone przyciski i wspólny komunikat. Interfejs zgłasza niepowodzenie zapisu głosu.

Oddzielono tekst prezentowany od treści źródłowej. Normalizacja usuwa techniczne znaczniki ubrań, końcowy zapis czasu i wybrane znaki formatowania. Rozpoznane nazwy modeli zastępuje określeniem „system”. Nie generuje na nowo uzasadnień ani nie wyrównuje liczby ubrań. Pola `geminiResponse`, `groqResponse` i `fitteResponse` przechowują odpowiedzi tekstowe bez dopisanego czasu, a przy braku odpowiedzi mogą zawierać komunikat zastępczy. Metryki obejmują źródło, identyfikator modelu lub wersję algorytmu, czas w milisekundach i szacowany koszt w USD, o ile dostępne są dane o tokenach. Koszt Fitte obejmuje wywołanie modelu objaśniającego. Wartość `null` oznacza brak pomiaru kosztu. Starsze czasy mogą pozostać częścią tekstu źródłowego.

Eksport konta ma format 2. Dla nowego porównania z co najmniej jedną dostępną, jeszcze nieocenioną propozycją eksport stosuje ten sam widok uczestnika i pomija powiązany techniczny rekord rekomendacji. Po ocenie wszystkich dostępnych propozycji pełne rekordy są ponownie dostępne w eksporcie. Eksport dawnych rekordów zachowuje dotychczasowe dane. Ukrycie źródła w interfejsie nie oznacza anonimizacji uczestnika ani gwarancji nierozpoznawalności stylu językowego.

## 4. Weryfikacja

Środowisko testowe obejmowało Node.js 22.19.0, Prisma Client 5.22.0, MongoDB 6.0.24 i Chromium. [Testy z bazą](../server/tests/replica/comparison.test.js) tworzą nowy katalog tymczasowy, uruchamiają własny proces `mongod` na interfejsie lokalnym i konfigurują zestaw replik za pomocą klienta Prisma. Po zakończeniu zatrzymują proces i usuwają własne dane tymczasowe. Użyto kont syntetycznych oraz trybu `E2E_MODE` z lokalnymi odpowiedziami AI i pogody. Zapisy, transakcje, żądania HTTP i odczyty MongoDB były rzeczywiste.

| Zakres ostatniego przebiegu | Wynik |
|---|---:|
| Testy serwera z fazy 0.1, w tym dostosowany test izolacji użytkowników | 125/125 |
| Nowe testy jednostkowe widoku i historii | 3/3 |
| Nowe testy HTTP z rzeczywistym zestawem replik | 7/7 |
| Test interfejsu w Chromium z lokalnym serwerem i bazą | 1/1 |
| **Razem** | **136/136** |

Sprawdzono duplikaty, sprzeczne głosy dla trzech źródeł, równoczesne aktualizacje różnych rekomendacji, kontrolę własności, błędne powiązanie, zmianę nazwy, usunięcie przez API, eksport, starsze rekordy, wycofanie po braku ubrań i niedostępność propozycji. Chromium wyświetliło trzy karty po dwa przyciski. Głos na pierwszą kartę zawierał wyłącznie `proposalId` i `feedback`. Weryfikacja schematu Prisma, ESLint klienta, kompilacja Vite i kontrola różnic Git zakończyły się powodzeniem.

Początkowo ograniczenia środowiska uniemożliwiały nasłuchiwanie lokalne, a lokalny program mongosh miał niespełnioną zależność systemową. Ostateczny przebieg korzystał z uprawnienia do nasłuchiwania lokalnego i inicjalizacji przez Prisma, bez zależności od mongosh.

### Odtworzenie

Poniższe polecenia należy wykonać w katalogu głównym z zainstalowanymi zależnościami projektu, dostępnym `mongod` i przeglądarką Chromium dla Playwright. Zmienna `FITTE_TEST_CLIENT_DIST` włącza dodatkowy test przeglądarkowy. Adres z portem 1 oddziela pozostałe testy jednostkowe od konfiguracji roboczej. Testy z repliką ustawiają własny adres lokalny.

```sh
export DATABASE_URL=mongodb://127.0.0.1:1/fitte_isolated
(cd server && node_modules/.bin/prisma validate && node_modules/.bin/prisma generate)
export FITTE_TEST_CLIENT_DIST="$(mktemp -d)"
(cd client && node_modules/.bin/eslint . && node_modules/.bin/vite build --outDir "$FITTE_TEST_CLIENT_DIST")
(cd server && node --test tests/*.test.js tests/replica/comparison.test.js)
node server/scripts/captureV211.js | cmp - docs/v2.11-results-100-runs.json
```

Przed zmianami i po ich wprowadzeniu porównanie wyniku 700 wyborów z [zapisanym raportem](v2.11-results-100-runs.json) wykazało zgodność bajtową. SHA-256 raportu wynosi `80c3e99e8ce8ae32a3a0465379b16317ad11a56921627bd5e479bb78124bb734`. Raportów historycznych nie nadpisano.

## 5. Interpretacja i ograniczenia

W analizie wyników badania należy odróżniać brak oceny od oceny negatywnej, raportować niedostępność osobno dla każdego źródła, uwzględniać pozycję propozycji oraz rozdzielać obserwacje utrwalone od odtworzonych. Trzy oceny tego samego uczestnika dla jednego zapytania są powiązane. W badaniu porównawczym warto rejestrować odsetek poprawnego rozpoznania źródła oraz kontrolować wpływ kolejności i zmieniających się preferencji.

Testy potwierdzają zachowanie dla sprawdzonych przebiegów. Nie obejmują awarii wielowęzłowych, utraty łączności podczas zatwierdzania, długotrwałego obciążenia, rozliczeń rzeczywistych dostawców ani pełnego zestawu pozostałych testów integracyjnych i przeglądarkowych. Odtwarzalność zapisanego wyboru nie gwarantuje prawidłowego dopasowania niejednoznacznych nazw przez algorytm tekstowy. Stały pomiar v2.11 nie bada sekwencji usunięć ubrań ani głosowania. Zachowanie identyfikatorów i wykorzystanie utrwalonych atrybutów może zmienić dane wejściowe kolejnych rekomendacji po edycji garderoby, mimo zachowania tych samych wzorów punktacji.
