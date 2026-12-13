# Faza 0. Pomiar bazowy algorytmu Fitte v2.11

## Cel i warunki badania

Celem badania było wyznaczenie punktu odniesienia dla kolejnych zmian w doborze zestawów. Przed korektą dopasowania ubrań wykonano pomiar wersji `fitte-v2.11-critical-weather-guardrails` z rewizji `adad3e31110af8a74940e74c701af45e4431cd74`. Początkowo drzewo robocze było czyste. Środowisko wykonawcze to Node.js v22.19.0. Skrypt korzysta wyłącznie z lokalnych modułów i biblioteki standardowej Node.js.

Z pliku [captureV28.js](../server/scripts/captureV28.js) przejęto 12 syntetycznych ubrań, jeden profil o stałych wagach, siedem scenariuszy i sposób nadawania ziaren. Znormalizowane dane pogodowe wraz z pozostałymi wejściami zapisano w [scenarios-v1.json](../server/scripts/scenarios-v1.json) pod nazwą `fitte-scenarios-v1`. Kolejność ubrań jest stała. Nie pobierano danych użytkowników ani aktualnej pogody. Nie wywoływano modeli językowych ani bazy danych. Nie przeprowadzano uczenia ani podziału danych na zbiór treningowy i testowy.

## Protokół

1. Na początku każdego scenariusza zerowano historię. Wykonano po 100 kolejnych wyborów. Każdy wybór wpływał na maksymalnie trzy następne poprzez historię identyfikatorów ubrań.
2. Funkcja `generateBestOutfits` zwracała do trzech kandydatów po zastosowaniu reguł pogodowych, kryterium jakości i ograniczeń powtórzeń. Funkcja `selectCandidateFromPool` wyznaczała indeks od zera jako resztę z dzielenia pierwszych 32 bitów skrótu SHA-256 ziarna (big-endian) przez liczebność puli. Ziarno miało postać `<id-scenariusza>-run-<numer od 1 do 100>`.
3. Brak wyniku, pusty zestaw, obcy lub powtórzony identyfikator w zestawie oraz wartość metryki spoza zbioru skończonych liczb rzeczywistych powodują przerwanie pomiaru. Sygnaturę tworzą uporządkowane leksykograficznie identyfikatory połączone znakiem +.
4. Za poważne niedopasowanie przyjęto wynik pogodowy ≤ −60 pkt, zgodnie z historycznym skryptem [compareV27V28.js](../server/scripts/compareV27V28.js). Strata punktowa oznacza różnicę między wynikiem pierwszego kandydata z końcowej puli a wynikiem wybranego zestawu. Każdą różnicę zaokrąglono do dwóch miejsc dziesiętnych przed obliczeniem średniej.

Przykład z pomiaru. Dla ziarna `work-mild-run-1` wybrano kandydata o indeksie 2 z trzech dostępnych. Zestaw obejmował sweter, spodnie i buty na obcasie. Uzyskał 333 pkt przy 347 pkt pierwszego kandydata, zatem strata wyniosła 14 pkt.

## Wyniki

| Scenariusz (100 wyborów) | Różne zestawy | Śr. wynik pogodowy | Śr. strata punktowa | Powtórzenia w oknie 3 | Bezpośrednie powtórzenia |
|---|---:|---:|---:|---:|---:|
| Praca, łagodna pogoda | 4 | 0 | 0,36 | 0 | 0 |
| Randka, łagodna pogoda | 7 | 0 | 1,32 | 0 | 0 |
| Strój codzienny, upał | 4 | 15 | 0 | 0 | 0 |
| Strój codzienny, intensywny deszcz | 5 | 2,70 | 2,52 | 0 | 0 |
| Praca, chłód | 3 | 22,88 | 5,40 | 58 | 9 |
| Strój codzienny, śnieg | 4 | 30,02 | 0,70 | 50 | 21 |
| Strój codzienny, silny wiatr | 4 | 25,25 | 0,09 | 1 | 0 |
| Łącznie (700 wyborów) | 21 globalnie | 13,6929 | 1,4843 | 109 | 30 |

Uzyskano 700 poprawnych strukturalnie wyników. We wszystkich przypadkach wynik pogodowy był wyższy niż −60 pkt. W 109 z 700 wyborów (15,57%) sygnatura wystąpiła wśród maksymalnie trzech poprzednich wyborów w tym samym scenariuszu. Pierwszy wybór wliczono do mianownika jako brak powtórzenia. Spośród 693 przejść między kolejnymi wyborami 30 (4,33%) zachowało ten sam zestaw.

## Kontekst historyczny i ograniczenia

Z zapisanych przebiegów [v2.7](v2.7-results-100-runs.json) i [v2.8](v2.8-results-100-runs.json) ponownie zliczono sygnatury i powtórzenia. Wszystkie 700 ziaren w każdej wersji było zgodnych w kolejności z pomiarem v2.11.

| Wersja | Poważne niedopasowania | Suma liczebności różnych zestawów w scenariuszach | Różne zestawy globalnie | Powtórzenia w oknie 3 | Bezpośrednie powtórzenia |
|---|---:|---:|---:|---:|---:|
| v2.7 | 85 | 35 | 19 | 58 | 9 |
| v2.8 | 0 | 32 | 21 | 61 | 9 |
| v2.11 | 0 | 31 | 21 | 109 | 30 |

Ten sam zestaw może wystąpić w kilku scenariuszach. Stąd suma 31 i liczebność globalna 21 dla v2.11. Względem v2.8 liczba powtórzeń w oknie wzrosła o 48. W v2.11 chłód i śnieg odpowiadały łącznie za 108 ze 109 powtórzeń. Warto zbadać wpływ liczby dostępnych ubrań zimowych na różnorodność.

Porównanie ma charakter opisowy. Wcześniejszych wersji silnika nie uruchamiano ponownie. Zgodność ziaren nie gwarantuje identyczności pul ani historii. Wynik pogodowy jest wewnętrzną miarą algorytmu. Jeden profil, mała garderoba i zależność kolejnych wyborów ograniczają możliwość uogólnienia. Nie mierzono satysfakcji użytkowników, trafności odpowiedzi modeli językowych, kosztu ani opóźnień.

## Odtworzenie pomiaru

W katalogu głównym projektu należy wykonać poniższe polecenia w środowisku Node.js v22.19.0. Skrypt [captureV211.js](../server/scripts/captureV211.js) wypisuje raport na standardowe wyjście. Porównanie nie nadpisuje [zapisanego raportu](v2.11-results-100-runs.json).

```sh
node server/scripts/captureV211.js | cmp - docs/v2.11-results-100-runs.json
shasum -a 256 docs/v2.11-results-100-runs.json
```

Dwa niezależne uruchomienia procesu przed korektą dały pliki identyczne bajt po bajcie. Raport zawiera wersję Node.js oraz skróty plików wejściowych i kodu. Zmiana tych metadanych również wpływa na porównanie. SHA-256 raportu wynosi `80c3e99e8ce8ae32a3a0465379b16317ad11a56921627bd5e479bb78124bb734`.

## Korekta dopasowania ubrań i weryfikacja

Po utrwaleniu wyników odtworzono błąd w funkcji `findMatchingClothes` w [clothingMatchService.js](../server/services/clothingMatchService.js). Dla tekstu „Biała koszula, czarne spodnie, czarne buty” bez znacznika `UBRANIA:` oraz trzech rekordów o różnych wartościach `id` zwrócono wyłącznie koszulę. Brak pola `_id` w obu porównywanych obiektach powodował spełnienie warunku `undefined === undefined`.

W ścieżce awaryjnej wprowadzono zbiór wykorzystanych identyfikatorów. Pierwszeństwo ma tekstowa wartość `id` po usunięciu skrajnych spacji, a w razie jej braku lub pustej wartości stosuje się `_id`. Rekordy bez obu identyfikatorów są pomijane. Zachowano pierwsze wystąpienie identyfikatora, pierwotną kolejność i limit trzech wyników. Po korekcie przykład zwraca wszystkie trzy ubrania. Różne identyfikatory mogą odpowiadać tej samej nazwie.

Wyniki [testów regresji](../server/tests/clothingMatchService.test.js) przed zmianą wynosiły 0/4, po zmianie 4/4. Sprawdzono wiele rekordów Prisma, brak identyfikatorów, jednakowe nazwy oraz deduplikację między polami przed ograniczeniem liczby wyników. Polecenia z katalogu głównego projektu są następujące.

```sh
node --test server/tests/clothingMatchService.test.js
(cd server && DATABASE_URL=mongodb://127.0.0.1:1/fitte_isolated node --test tests/*.test.js)
```

W pierwszym przebiegu całego zestawu zaliczono 122/125 testów. Trzy testy izolacji użytkowników nie mogły uruchomić lokalnego serwera HTTP w ograniczonym środowisku. Po umożliwieniu nasłuchiwania lokalnego zaliczono 125/125 testów, w tym cztery nowe, bez pominięć. Nie uruchamiano odrębnych testów integracyjnych z bazą ani testów przeglądarkowych.

Po korekcie ponowiono pomiar 700 wyborów. Porównanie poleceniem `cmp` wykazało identyczność bajtową z raportem bazowym. Pomiar obejmuje ranking Fitte, a dopasowanie tekstu sprawdzają osobne testy. Nie zmieniano rankingu ani ścieżki ze znacznikiem `UBRANIA:`. Pozostaje ryzyko niejednoznaczności nazw i błędnego przypisania koloru w tekście swobodnym. Testy syntetyczne nie określają częstości tych zjawisk w odpowiedziach dostawców.
