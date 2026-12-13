# Faza 0.3. Kontrolowana ocena algorytmu rekomendacji Fitte v2.11

## Cel badania

Zbadano, jak zmieniają się dostępność, różnorodność i koszt obliczeniowy wyboru zestawu przy zmianach garderoby, profilu i warunków pogodowych. Osobno sprawdzono przyczyny koncentracji powtórzeń w dwóch scenariuszach zimowych [pomiaru bazowego](baseline-v2.11.md) oraz reakcję wag na uporządkowany w czasie strumień ocen. Badanie dotyczy lokalnej funkcji wyboru zestawu. Nie wywoływano dostawców modeli językowych ani usług pogodowych.

Punktem odniesienia był czysty stan gałęzi `research/phase-0.3` na rewizji `4ffff6cd7f13380fea408cfc5754a5afae03c5a4` (znacznik `research-v2.11-phase-0.2`). Przed rozpoczęciem eksperymentu odtworzono wszystkie 700 wyborów. Plik wynikowy był identyczny bajtowo z [raportem bazowym](v2.11-results-100-runs.json).

## Pytania i hipotezy badawcze

Badanie ma charakter opisowy i eksploracyjny. Hipotez nie rejestrowano przed analizą.

1. Czy większa garderoba zwiększa liczbę różnych wyników i odsetek wykorzystanych ubrań? H1 zakłada wzrost obu miar.
2. Na którym etapie zimą znikają nowe alternatywy? H2 przypisuje brak nowych zestawów wyłącznie filtrowi pogodowemu.
3. Czy odwrócenie preferencji prowadzi zarówno do zmiany wag, jak i do rzadszego wyboru wcześniej preferowanego stylu? H3 przewiduje oba skutki.
4. Czy wzrost liczby kombinacji wiąże się ze wzrostem czasu obliczeń i szczytowej pamięci procesu? H4 przewiduje wzrost obu kosztów.

## Charakterystyka danych

[Generator](../server/scripts/phase03/dataset.js) tworzy [dane syntetyczne](phase-0.3/dataset.json) w wersji `phase03-v1`. Ziarno główne to `fitte-031`. Styl i kolor wyznacza reszta z dzielenia pierwszych 32 bitów SHA-256 (big-endian) ciągu `fitte-031:gN-style` lub `fitte-031:gN-color` przez liczebność odpowiedniej listy. Pozostałe cechy wynikają z reguł konstrukcji. Identyfikatory oznaczają odrębne przedmioty, nawet gdy cechy są podobne.

| Liczba ubrań | Góra | Dół | Obuwie | Sukienki | Okrycia | Kombinacje przy łagodnej pogodzie | Kombinacje przy śniegu |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 16 | 5 | 3 | 3 | 4 | 1 | 57 | 114 |
| 40 | 14 | 8 | 4 | 13 | 1 | 500 | 1000 |
| 100 | 38 | 18 | 5 | 38 | 1 | 3610 | 7220 |

Garderoby są zagnieżdżone. Przyrost rozmiaru zachowuje wcześniejsze ubrania i ich kolejność. W obrębie każdej kategorii cyklicznie przypisano wariant letni, całoroczny i zimowy o poziomie ciepła 1, 3 i 5. Wyjątkiem jest jedno zimowe okrycie. Sezon zmienia się łącznie z materiałem i odpornością na wodę. Zbilansowanie oznacza obecność trzech wariantów, bez założenia jednakowych liczebności kategorii. Duży udział sukienek i jedno okrycie ograniczają liczbę kombinacji. Dla porównywanych garderób liczba bazowych zestawów wynosi (góry × doły + sukienki) × obuwie. Przy śniegu dochodzi wariant z okryciem dla każdego zestawu.

Zdefiniowano cztery profile o wadze stylu 1,5 i koloru 1,4. Są to minimalistyczny (Minimalizm, czarny), elegancki (Classic, granatowy), codzienny (Casual, biały) i sportowy (Sport, szary). Profil mieszany ma wagi Classic 1,3, Casual 1,2, Sport 0,8, Chic 1,1 i biały 1,2. Szósty profil rozpoczyna bez zapisanych wag. Brakująca waga wynosi 1. Profile mają osobne stany i historie, lecz współdzielą dane wejściowe w celu porównania parami. Nie są niezależną próbą osób.

Dla profilu mieszanego dodano trzy warunki brzegowe. Wariant letni zmienia we wszystkich 16 rekordach poziom ciepła na 1, sezon na lato, materiał na bawełnę i odporność na wodę na brak. Nazwy i kategorie pozostają stałe, także dla płaszcza i obuwia. Jest to celowo skrajna kombinacja metadanych. Wariant bez obuwia zawiera 13 ubrań. Wariant bez góry i sukienek obejmuje 13 pozycji z garderoby średniej i nie pozwala utworzyć bazy zestawu.

## Procedura eksperymentalna

W układzie głównym skrzyżowano trzy rozmiary, sześć profili, cztery okazje i sześć warunków pogodowych. Każda z 432 komórek obejmuje 100 prób. Dodatkowe 72 komórki dotyczą warunków brzegowych. We wszystkich komórkach historia początkowa jest pusta. Każdy skuteczny wybór zasila historię trzech ostatnich zestawów. Wagi w tej części pozostają stałe. Ziarno wyboru ma postać `fitte-031-<okazja>-<pogoda>-run-<1…100>`. Te same ziarna stosuje się między profilami i rozmiarami dla danej pary okazji i pogody. Zmiana okazji lub pogody zmienia też strumień ziaren.

Praca, randka i strój codzienny odpowiadają wartościom `Praca`, `Randka` i `Casual` bez wydarzenia. Silnik nie udostępnia osobnej kategorii formalnej. Czwarty warunek stanowi praca z wydarzeniem o formalności `Formal`. Wyniki dotyczą formalnego wydarzenia zawodowego. Warunki pogodowe pochodzą z [pierwotnej definicji](../server/scripts/scenarios-v1.json), z podniesieniem temperatury upału do 39°C i odczuwalnej do 43°C.

| Warunek | Temperatura / odczuwalna w °C | Dodatkowe cechy |
|---|---:|---|
| Łagodny | 18 / 18 | bez opadów |
| Upał | 39 / 43 | bez opadów |
| Chłód | 2 / −3 | wiatr 20 km/h |
| Intensywny deszcz | 12 / 9 | 18 mm, także chłód |
| Śnieg | −4 / −9 | 6 cm, także chłód i wiatr |
| Silny wiatr | 13 / 9 | 45 km/h, także chłód |

Każdy krok wywołuje oryginalne funkcje `generateBestOutfits` i `selectCandidateFromPool`. Nie zmieniano algorytmu, ograniczeń ani funkcji uczenia. Brak kandydata jest zapisany jako `null`. Pusty zwrócony zestaw, identyfikator spoza garderoby, duplikat w zestawie lub nieliczbowy wynik przerywa pomiar. Nie prowadzono treningu ani strojenia parametrów, więc nie wydzielano zbioru uczącego.

## Definicje metryk

Niech N oznacza liczbę prób, S liczbę zwróconych zestawów, a G wielkość garderoby. Sygnatura to uporządkowany zbiór identyfikatorów ubrań. Dla sygnatury i udział pᵢ jest równy jej liczbie wystąpień podzielonej przez S. Wskaźniki liczy się osobno w każdej komórce. W zestawieniach sumuje się liczebności zdarzeń i oblicza średnie arytmetyczne wskaźników po komórkach z określoną wartością. Nie łączy się przejść między komórkami.

| Miara | Definicja i interpretacja kierunku |
|---|---|
| Skuteczność | S/N, więcej oznacza większą dostępność. Nie wymaga obecności butów. |
| Poważne niedopasowanie | Liczba i udział w S wyników pogodowych ≤ −60 pkt. Mniej jest korzystniejsze. |
| Średni wynik pogodowy | Suma punktów pogodowych / S. Więcej oznacza lepszy wynik wewnętrzny. |
| Strata punktowa | Średnia z S różnic między pierwszym i wybranym wynikiem z końcowej puli, po zaokrągleniu różnic do 0,01 pkt. Mniej oznacza bliższy wybór względem lokalnego maksimum. |
| Różne zestawy U | Liczba różnych sygnatur w S. Więcej oznacza większą różnorodność. |
| Powtórzenie bezpośrednie | Liczba zgodnych sąsiednich sygnatur / (S−1). Mniej oznacza lepszą rotację. |
| Powtórzenie w oknie R₃ | Liczba wyborów obecnych wśród maksymalnie trzech poprzednich / S. Pierwszy wybór nie jest powtórzeniem. Mniej oznacza lepszą rotację. |
| Pokrycie | Liczba użytych identyfikatorów / G. Więcej oznacza szersze wykorzystanie garderoby. |
| Entropia Shannona H | −Σ pᵢ log₂ pᵢ w bitach. Więcej oznacza większe zróżnicowanie rozkładu. |
| Podobieństwo Jaccarda J | Średnia z S−1 ilorazów liczebności przecięcia i sumy zbiorów ubrań w kolejnych zestawach. Mniej oznacza większą zmianę składu. |
| Dominacja D | Największe pᵢ. Mniej oznacza mniejszą koncentrację na jednym zestawie. |
| Pula K | Suma liczebności końcowych pul przed wyborem / S. Więcej oznacza więcej opcji (maksymalnie 3), bez gwarancji trafności. |
| Czas p50, p95, p99 | Obserwacja o pozycji ⌈p × n⌉ w uporządkowanej próbie n czasów w ms. Mniej oznacza szybsze wykonanie. |
| Pamięć | Maksimum RSS procesu potomnego według Node.js, w KiB podzielonych przez 1024. Mniej oznacza mniejsze zapotrzebowanie na pamięć. |

Przy braku wyników U i pokrycie wynoszą zero. Miary wymagające niezerowego mianownika są wtedy nieokreślone. Przykładowo sekwencja A, B, A, A ma U = 2, R₃ = 2/4 i częstość powtórzeń bezpośrednich 1/3. Większa różnorodność sama w sobie nie dowodzi lepszego dopasowania.

## Wyniki rzeczywistych uruchomień

Macierz obejmowała 50 400 prób, z których 48 000 zakończyło się wyborem (95,24%). W 24 komórkach bez podstawy zestawu wszystkie 2400 prób zakończyło się brakiem kandydata. Nie wystąpił błąd wykonania ani błąd walidacji zwróconych identyfikatorów. Wśród 48 000 wyników stwierdzono 1600 poważnych niedopasowań (3,33%). Udział warunków skrajnych wynika z planu eksperymentu, więc wskaźnik łączny nie jest estymatorem częstości błędów wśród użytkowników.

### Układ główny

W każdej z 432 komórek uzyskano 100 wyników. Żaden z 43 200 wyborów nie osiągnął progu poważnego niedopasowania. Poniżej podano średnie z 144 komórek dla każdego rozmiaru. Kolumna „Pogoda” zawiera punkty wewnętrzne, a strata odnosi się do końcowej puli.

| G | Pogoda | Strata | U | Bezpośrednie | R₃ | Pokrycie | H | J | D | K |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 16 | 25,67 | 3,87 | 7,18 | 1,00% | 4,75% | 46,74% | 2,57 | 0,336 | 24,41% | 2,14 |
| 40 | 28,87 | 4,72 | 9,67 | 0% | 0% | 24,10% | 2,98 | 0,232 | 19,76% | 2,68 |
| 100 | 33,68 | 3,01 | 15,84 | 0% | 0% | 12,03% | 3,63 | 0,156 | 14,19% | 2,96 |

Przy wzroście G średnia liczba różnych wyników wzrosła ponad dwukrotnie. Odsetek wykorzystanych ubrań zmalał. Dla G = 16 oznacza to średnio około 7,48 użytego ubrania, dla G = 100 około 12,03. Wynik częściowo wspiera H1. Większa liczba wykorzystanych ubrań jest zgodna z mniejszym udziałem w rosnącej garderobie.

| Warunek | Liczba prób | Pogoda | Strata | U | Liczba powtórzeń w oknie 3 |
|---|---:|---:|---:|---:|---:|
| Praca | 10 800 | 30,80 | 4,16 | 10,81 | 344 |
| Randka | 10 800 | 30,45 | 3,74 | 12,42 | 0 |
| Codzienny | 10 800 | 27,36 | 2,98 | 10,39 | 6 |
| Formalny | 10 800 | 29,00 | 4,60 | 9,98 | 334 |
| Łagodny | 7200 | 0,00 | 3,48 | 10,42 | 0 |
| Upał | 7200 | 26,15 | 4,46 | 7,51 | 678 |
| Chłód | 7200 | 33,30 | 4,36 | 12,01 | 0 |
| Deszcz | 7200 | 43,78 | 3,40 | 12,03 | 6 |
| Śnieg | 7200 | 41,48 | 3,65 | 11,60 | 0 |
| Wiatr | 7200 | 31,70 | 3,88 | 11,82 | 0 |

Pierwsze cztery wiersze grupują te same obserwacje według okazji, pozostałe sześć według pogody. Nie należy sumować obu części. W łagodnych warunkach składnik pogodowy wynosił zero. Porównanie punktów między pogodami zależy od liczby aktywnych reguł i nie stanowi wspólnej skali komfortu.

| Profil (7200 prób każdy) | U | H | Powtórzenia w oknie 3 | Pokrycie |
|---|---:|---:|---:|---:|
| Minimalistyczny | 10,61 | 3,04 | 114 | 27,52% |
| Elegancki | 10,88 | 3,05 | 112 | 27,67% |
| Codzienny | 10,79 | 3,05 | 123 | 27,52% |
| Sportowy | 11,51 | 3,12 | 102 | 27,85% |
| Mieszany | 11,00 | 3,07 | 121 | 27,64% |
| Bez historii preferencji | 10,60 | 3,05 | 112 | 27,55% |

### Warunki brzegowe

| Warunek | Wybory / próby | Poważne niedopasowania / wybory | Pogoda | U | R₃ |
|---|---:|---:|---:|---:|---:|
| Wyłącznie letnie atrybuty | 2400/2400 | 1600/2400 | −52,50 | 8,29 | 0% |
| Bez obuwia | 2400/2400 | 0/2400 | 22,55 | 5,38 | 8,67% |
| Bez góry i sukienek | 0/2400 | nieokreślone | — | 0 | — |

W garderobie letniej odnotowano po 400 poważnych niedopasowań dla chłodu, deszczu, śniegu i wiatru. Wspólną cechą tych warunków była flaga `Cold`. [Filtr pogodowy](../server/outfitEngine.js) jest warunkowy. Gdy nie istnieje kandydat z wynikiem co najmniej −20 pkt, zachowuje wszystkie kombinacje. Jeżeli istnieją kandydaci spełniający próg i pozbawieni krytycznych przyczyn ryzyka, ogranicza wynik do nich. W pozostałym przypadku usuwa wyniki ≤ −60 pkt. Dostępność odpowiedzi nie gwarantuje zatem przydatności zestawu. Przy braku obuwia algorytm dopuszcza zestawy bez butów, co również ma znaczenie dla interpretacji 100% skuteczności.

## Analiza powtarzalności zimowej

### Odtworzenie mechanizmu

[Badanie diagnostyczne](../server/scripts/phase03/probes.js) objęło 10 serii po 100 wyborów. Dla bazowej garderoby 12 ubrań odtworzono `work-cold` i `casual-snow` ze starymi ziarnami, profilem i kontekstem. Zgodność sygnatur oraz punktacji z raportem v2.11 sprawdzono dla wszystkich 200 kroków. W każdym kroku z historią wyliczano równolegle 52 kombinacje (4 góry × 3 doły oraz 1 sukienka, każda baza z 4 parami butów). Po użyciu eksportowanych funkcji silnika sprawdzano zgodność kolejności końcowych kandydatów z faktyczną pulą. Użyto tych samych kar za identyczny zestaw i ponowne użycie elementu. Nie zmieniano ustawień działającego silnika.

| Etap dla danych bazowych | Praca i chłód | Strój codzienny i śnieg |
|---|---:|---:|
| Kandydaci po filtrze pogodowym z 52 | 9 | 5 |
| Kroki bez nowego zestawu bezpośrednio po filtrze | 0 | 0 |
| Średnia liczebność puli jakościowej | 1,83 | 1,51 |
| Kroki bez nowej alternatywy w puli jakościowej | 58 | 50 |
| Różne sygnatury w końcowych pulach w całej serii | 3 | 4 |
| Średnia końcowa pula K | 1,83 | 1,26 |
| Powtórzenia w oknie 3 na 100 wyborów | 58 | 50 |
| Powtórzenia w osobnej serii bez przekazywania historii | 99 | 99 |

„Nowy” oznacza nieobecny w trzech ostatnich wyborach. Oba scenariusze odpowiadają za 108 ze 109 powtórzeń pierwotnego doświadczenia. W każdym kroku po filtrze pogodowym istniała nowa alternatywa. W 108 krokach zabrakło jej dopiero po ograniczeniu różnicy punktowej do 20 pkt względem lidera. Mechanizm rotacji usuwa ostatnie zestawy tylko wtedy, gdy pozostaje alternatywa. W pracy i chłodzie trzy dostępne sygnatury mogły wypełnić całe okno. Przy śniegu cztery sygnatury w serii nie gwarantowały dostępności czwartej w danym kroku. H2 nie znajduje potwierdzenia.

### Diagnostyka progów i rotacji

Dla każdej rzeczywiście zaobserwowanej historii obliczono pomocniczo liczebność puli dla kilku maksymalnych różnic punktowych. Tabela pokazuje liczbę kroków bez świeżego kandydata, przy zachowaniu tego samego stanu początkowego każdego kroku.

| Scenariusz | 0 pkt | 10 pkt | 20 pkt (stosowane) | 40 pkt |
|---|---:|---:|---:|---:|
| Praca i chłód | 58 | 58 | 58 | 58 |
| Strój codzienny i śnieg | 71 | 50 | 50 | 0 |

Gdy pulę z progiem 20 pkt wyznaczono diagnostycznie na wszystkich kombinacjach przed filtrem pogodowym, brak świeżej alternatywy stwierdzono w 58 i 0 krokach. W śniegu znaczenie ma współdziałanie obu filtrów. Pojedynczy wybór przed wykluczeniem ostatnich zestawów dałby odpowiednio 58 i 59 powtórzeń. Wybór po wykluczeniu bez limitu trzech kandydatów dałby 58 i 50. To porównania jednokrokowe. Zmienione wybory nie zasilały następnych kroków, więc wynik 0 dla progu 40 nie pozwala obiecać braku powtórzeń po zmianie algorytmu.

Osobną pełną symulację przeprowadzono z pustą historią na wejściu w każdym kroku. W obu scenariuszach uzyskano jeden zestaw i 99 powtórzeń. Usunięcie historii jednocześnie wyłącza efekt kar oraz wykluczania, dlatego ta kontrola mierzy łączny wpływ obu mechanizmów.

### Liczba ciepłych ubrań

Zachowując 12 identyfikatorów i ich kolejność, kolejno przypisywano poziom ciepła 5 i sezon zimowy białej koszuli, białym sneakersom oraz jeansom. Zmiany były kumulacyjne. Liczba elementów o poziomie ciepła co najmniej 4 rosła od 2 do 5. Materiał, styl i nazwa pozostawały bez zmian. Jest to interwencja w metadane, bez twierdzenia o fizycznej izolacyjności ubrań.

| Ciepłe elementy | Po filtrze, chłód | Po filtrze, śnieg | U chłód / śnieg | Powtórzenia chłód / śnieg |
|---:|---:|---:|---:|---:|
| 2 | 9 | 5 | 3 / 4 | 58 / 50 |
| 3 | 14 | 8 | 4 / 5 | 0 / 0 |
| 4 | 16 | 12 | 4 / 4 | 0 / 0 |
| 5 | 20 | 14 | 4 / 4 | 0 / 0 |

Już zmiana jednej konkretnej koszuli wystarczyła w tych dwóch przebiegach. Nie ustalono ogólnego minimum trzech ciepłych ubrań. Koszula pasuje również do stylu i kolorów preferowanych w profilu bazowym. Nie oddzielono wpływu rodzaju ubrania od zwiększenia liczby ciepłych elementów. W nowych garderobach zbilansowanych 678 z 684 powtórzeń przypadło na upał, pozostałe 6 na deszcz. Wszystkie wystąpiły w garderobie 16-elementowej. Koncentracja zimowa zależy więc od warunków eksperymentu.

## Analiza mechanizmu adaptacyjnego

W 20 seriach po 100 kroków skrzyżowano garderoby 16 i 40, profil neutralny i mieszany oraz pięć polityk ocen. Dla każdej serii odtwarzano identyczny stan początkowy danej pary i ziarna `fitte-031-work-mild-run-N`. Najpierw następował wybór, potem ocena wpływająca dopiero na kolejny krok. Nie korzystano z przyszłych ocen. Wariant bez ocen odtwarzał wybory odpowiednich czterech komórek głównych.

Po głosie stosowano [istniejące funkcje](../server/services/preferenceLearningService.js) wygaszania wszystkich zapisanych wag w stronę 1 o 5% odchylenia, a następnie korektę o +0,1 albo −0,1 dla każdego unikatowego stylu i koloru zestawu. Obowiązują granice 0,5 i 1,5, zaokrąglenie do czterech miejsc oraz próg powrotu do neutralności 0,001. Brak oceny nie uruchamia wygaszania. Symulator odtwarza kolejność operacji kontrolera w pamięci, bez zapisu do bazy.

Wariant naprzemienny rozpoczyna się oceną dodatnią. W wariancie zmiany preferencji uczestnik syntetyczny do kroku 50 włącznie akceptuje zestawy zawierające Minimalizm i odrzuca pozostałe. Od kroku 51 odwraca regułę. Oceniany jest cały zestaw. Śledzono wagę Minimalizmu po głosie, średnią bezwzględną zmianę między kolejnymi stanami z uwzględnieniem stanu początkowego, rozstęp ostatnich 20 wag oraz liczbę innych sygnatur niż w odpowiadającej kontroli bez głosu. Poniżej podano średnie z czterech serii.

| Oceny | Waga po 50 | Waga po 100 | Śr. zmiana bezwzględna | Rozstęp końcowy | Zmienione wybory / 100 | U | H |
|---|---:|---:|---:|---:|---:|---:|---:|
| Brak | 1,000 | 1,000 | 0 | 0 | 0 | 9,00 | 2,880 |
| Dodatnie | 1,500 | 1,500 | 0,00675 | 0,00625 | 74,25 | 8,50 | 2,825 |
| Ujemne | 0,500 | 0,500 | 0,00725 | 0,01250 | 78,00 | 10,00 | 2,975 |
| Naprzemienne | 0,942 | 0,990 | 0,10000 | 0,13440 | 68,25 | 9,50 | 2,883 |
| Odwrócenie preferencji | 1,500 | 0,500 | 0,01763 | 0,01250 | 75,50 | 9,25 | 2,891 |

Po odwróceniu preferencji waga po raz pierwszy spadła poniżej 1 po 5, 6, 5 i 5 głosach. Minimalizm pojawiał się w 190 z 200 zestawów w pierwszej połowie i 188 z 200 w drugiej. W obu seriach z 40 ubraniami występował we wszystkich wyborach. W kontroli bez ocen obecność stylu w drugiej połowie wyniosła 194/200. H3 znajduje wyraźne potwierdzenie dla reakcji samej wagi. Zmiana ekspozycji była niewielka i nie wystąpiła w każdej serii. Jedną z możliwych przyczyn jest premia 40 pkt za styl pasujący do pracy, podczas gdy przesunięcie pojedynczej wagi stylu z 1,5 do 0,5 zmienia składnik preferencji o 12 pkt na wystąpienie. Głos zmienia również inne cechy współwystępujące w zestawie. Zmiana sygnatury nie dowodzi poprawy trafności.

## Analiza wydajności i skalowalności

Pomiar wykonano po zakończeniu równoległych obliczeń macierzy. Każdy warunek uruchomiono kolejno w osobnym procesie Node.js 22.19.0 na Apple M4, arm64, Darwin 25.6.0, 10 procesorów logicznych i 16 GiB RAM. Profil mieszany, strój codzienny. Po 10 rozgrzewkowych wywołaniach rankingu z pustą historią zmierzono 100 kolejnych wywołań rankingu i wyboru kandydata za pomocą `process.hrtime.bigint()`. Ziarno przygotowano przed pomiarem. Zapis pliku, walidacja i aktualizacja historii pozostawały poza przedziałem czasowym. Szczyt RSS obejmuje uruchomienie procesu, rozgrzewkę i gromadzenie wyników.

| G | Warunek | p50 [ms] | p95 [ms] | p99 [ms] | Szczyt RSS [MiB] |
|---:|---|---:|---:|---:|---:|
| 16 | Łagodny | 0,400 | 0,611 | 0,773 | 57,69 |
| 16 | Śnieg | 0,979 | 1,300 | 1,537 | 71,39 |
| 40 | Łagodny | 2,730 | 3,424 | 3,734 | 91,47 |
| 40 | Śnieg | 8,057 | 9,362 | 9,631 | 127,88 |
| 100 | Łagodny | 20,076 | 22,477 | 25,648 | 123,13 |
| 100 | Śnieg | 57,471 | 64,102 | 64,839 | 186,34 |

H4 jest zgodna z obserwacjami w obu warunkach. Przy G = 100 mediana dla śniegu była około 2,86 razy większa niż przy pogodzie łagodnej. Zmieniały się zarówno liczba kombinacji, jak i koszt reguł pogodowych. Dla innych proporcji kategorii wyniki mogą się istotnie różnić. Pomiar nie obejmuje HTTP, bazy, LLM, współbieżności serwera ani pamięci całej grupy procesów. Przy n = 100 p99 jest drugą największą obserwacją. Dwa przebiegi na warunek nie umożliwiają rzetelnej oceny zmienności między uruchomieniami.

W tabeli zachowano pierwszy przebieg. W drugim pomiarze mediany w tej samej kolejności wyniosły 0,424, 0,952, 2,754, 7,761, 19,878 i 57,869 ms. Dla 100 ubrań i śniegu p99 wzrósł do 78,314 ms przy zbliżonej medianie. Oba surowe pomiary są dostępne oddzielnie. Nie wybierano szybszej serii jako reprezentatywnej.

## Weryfikacja odtwarzalności i testy

W części deterministycznej wykonano 50 400 prób macierzy, 1000 prób zimowych i 2000 prób adaptacyjnych. Łącznie 53 400 prób dało 51 000 zestawów. Jest to licznik wykonanych kroków, obejmujący również kontrole i odtworzenia istniejących scenariuszy. Nie stanowi liczebności niezależnej próby statystycznej. Powtórzeń weryfikacyjnych, rozgrzewki, pomiarów wydajności i historycznego benchmarku nie doliczano do tej liczby.

- Powtórzono wszystkie 3000 kroków zimowych i adaptacyjnych. Oba skompresowane pliki wynikowe były identyczne bajtowo.
- W każdym z dwóch pomiarów wydajności porównano skróty 6 serii po 100 wyborów z odpowiednimi komórkami macierzy. Zgodne były identyfikatory, punktacje, pozycje i liczebności pul. Nie powtarzano całej macierzy 504 komórek.
- Odtworzono podsumowania w osobnym katalogu z zachowanej macierzy, prób dodatkowych i drugiej serii czasów. Zgodność bajtową potwierdzono dla danych, CSV, podsumowania i manifestu. Niezależnie przeliczono w Pythonie liczby sukcesów, sygnatur, powtórzeń, niedopasowań, pokrycie, entropię i podobieństwo dla dostępnych wyników. Zweryfikowano skróty SHA-256 źródeł i plików deterministycznych.
- Zaliczone testy obejmują 132 testy serwera, 7 testów HTTP z tymczasowym zestawem replik MongoDB oraz jeden test Chromium. Wynik wyniósł 140/140, bez pominięć. Cztery [nowe testy](../server/tests/controlledEvaluation.test.js) sprawdzają znane wartości metryk, brak kandydata, aktualizację wag i powtarzalność. Zaliczone zostały również walidacja schematu Prisma, ESLint klienta i kompilacja Vite. Nie uruchamiano oddzielnego zestawu wymagającego skonfigurowanej zewnętrznej bazy integracyjnej.
- Zgodność bajtową 700 wyborów v2.11 sprawdzono ponownie po eksperymencie. SHA-256 wcześniejszego raportu wynosi `80c3e99e8ce8ae32a3a0465379b16317ad11a56921627bd5e479bb78124bb734`.

## Ograniczenia

W każdym rozmiarze zastosowano jedną konstrukcję garderoby, jedną kolejność przedmiotów i jeden strumień ziaren dla pary okazji i pogody. Warianty są powiązane przez zagnieżdżenie i historię. Częstości nie mają interpretacji populacyjnej. Różnice przy zmianie rozmiaru mogą wynikać z proporcji kategorii, dostępności poszczególnych stylów, remisów i kolejności danych. Warunki brzegowe zbadano tylko dla profilu mieszanego. Właściwości sezonowe, materiał i nazwy bywają skorelowane lub celowo niespójne. Automatyczny próg niedopasowania jest częścią ocenianego systemu, dlatego wymaga zewnętrznej walidacji. Symulowane oceny nie mierzą satysfakcji ani zachowania osób. Nie badano trafności interpretacji tekstu ani wyjaśnień modeli językowych.

## Wnioski do pracy magisterskiej

1. Liczba różnych stylizacji i wykorzystanie garderoby opisują różne zjawiska. Wraz z liczbą ubrań rosło U, a malało pokrycie procentowe.
2. Przy ubogiej garderobie ograniczenia pogodowe mogą pozostawić kandydatów o bardzo niskiej punktacji. Należy oddzielnie mierzyć dostępność wyniku, kompletność i zgodność z warunkami.
3. Dwa historyczne scenariusze zimowe pokazują współdziałanie dopasowania pogodowego, progu jakości oraz historii. Warto powtórzyć badanie z wieloma niezależnymi garderobami, losując kolejność i zmieniając osobno liczbę odpowiednich gór, dołów oraz butów. Następne badanie powinno uwzględnić także upał.
4. Odwrócenie wagi stylu nie gwarantuje zmiany składu zestawów. W badaniu z udziałem użytkowników warto mierzyć ekspozycję na cechy i ocenę propozycji po zmianie preferencji osobno.
5. Przy ocenie skalowalności należy kontrolować liczbę kombinacji i okryć. Sam rozmiar garderoby jest niewystarczający do prognozowania kosztu obliczeń.

## Instrukcja reprodukcji

Polecenia wykonuje się z katalogu głównego projektu w Node.js 22.19.0. Skrypty badawcze korzystają z lokalnych funkcji i biblioteki standardowej. Przyjmują ścieżkę nowego katalogu i odmawiają nadpisania własnych plików. Macierz uruchamia do sześciu procesów jednocześnie. W badanym środowisku jej wykonanie trwało ok. 4 min 11 s. Pomiar czasów należy uruchomić dopiero po zakończeniu pozostałych obliczeń.

```sh
set -eo pipefail
out=$(mktemp -d)
scripts=server/scripts/phase03
node server/scripts/captureV211.js | cmp - docs/v2.11-results-100-runs.json
node --test server/tests/controlledEvaluation.test.js
node "$scripts/matrix.js" "$out"
node "$scripts/probes.js" "$out"
node "$scripts/performance.js" "$out"
node "$scripts/summarize.js" "$out"
for f in matrix.json.gz winter.json.gz adaptive.json.gz dataset.json cells.csv summary.json manifest.json
do
  cmp "$out/$f" "docs/phase-0.3/$f"
done
echo "$out"
```

Dla samej kontroli podsumowania można zamiast wywołań macierzy i prób dodatkowych skopiować trzy pliki `.json.gz` do pustego katalogu i uruchomić dwa ostatnie skrypty. Powtórzenie pomiaru czasu wymaga nowego katalogu. Zmienność `performance.json` jest oczekiwana. Zmiany wersji Node.js, kompresji lub formatowania danych mogą zmieniać skróty plików nawet przy identycznych wyborach. Pełny test regresji z izolowanym MongoDB i Chromium opisano w [fazie 0.2](phase-0.2-feedback.md).

### Pliki wynikowe

- [Manifest](phase-0.3/manifest.json) zawiera wersje i skróty. Ścieżki źródeł są względne wobec [katalogu skryptów](../server/scripts/phase03/).
- [Dane wejściowe](phase-0.3/dataset.json), [504 wiersze CSV](phase-0.3/cells.csv) i [podsumowanie JSON](phase-0.3/summary.json) umożliwiają analizę bez ponownego generowania zestawów. Kolumna id ma kolejność garderoba/profil/okazja/pogoda. Udziały zapisano jako liczby od 0 do 1.
- [Macierz](phase-0.3/matrix.json.gz), [diagnostyka zimowa](phase-0.3/winter.json.gz) i [adaptacja](phase-0.3/adaptive.json.gz) zawierają tablice JSON skompresowane gzip. Numer próby to indeks w `runs` zwiększony o 1. Pole `index` oznacza pozycję w puli od zera. W zimie prefiksem ziarna jest identyfikator scenariusza. Pole `trace.gaps` zawiera pary liczebności i dostępności nowej alternatywy w kolejności 0, 10, 20, 40 pkt. Pole `learning` zawiera głos i stan wag po kroku.
- [Pierwszy pomiar wydajności](phase-0.3/performance.json) oraz [powtórzenie](phase-0.3/performance-repeat.json) zawierają surowe czasy, percentyle, szczyty RSS i skróty wyników wyboru.
