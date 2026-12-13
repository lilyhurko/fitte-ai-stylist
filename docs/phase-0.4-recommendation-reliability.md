# Faza 0.4. Wiarygodność rekomendacji przy ograniczonej garderobie

## Cel i problem badawczy

W fazie 0.3 dla garderoby letniej odnotowano 1600 poważnych niedopasowań pogodowych w 2400 wyborach. W v2.11 w przypadku braku alternatywy z oceną pogodową co najmniej −20 mechanizm awaryjny zachowywał również bardzo słabe warianty. Ranking pozwalał wtedy wybrać względnie najlepszy zestaw mimo jego niskiej przydatności. Badanie sprawdza, jak kwalifikacja kandydatów przed wyborem wpływa na liczbę błędów, dostępność oraz różnorodność wyników.

## Reguły i implementacja

Wersja `fitte-v2.12-outfit-suitability` wprowadza warstwę kwalifikacji w `server/services/suitabilityService.js`. Historyczny silnik, punktacja, wagi adaptacyjne i konfiguracja v2.11 pozostały bez zmian. Nowa ścieżka rozpatruje kombinacje przed ograniczeniem puli do trzech pozycji, aby zachować także niżej punktowaną poprawną alternatywę. Powiela w tym celu enumerację baz z v2.11. Obie implementacje wymagają kontroli zgodności przy dalszym rozwoju.

1. Po odrzuceniu elementów poza strojem wymagana jest baza złożona z góry i dołu lub z samej sukienki. Brak bazy, pusta garderoba lub niedostępna prognoza dają **UNAVAILABLE**. Serwis pogody oznacza też brak jednocześnie temperatury rzeczywistej i odczuwalnej. W porównaniu brak odpowiedzi lub rozpoznanych ubrań również oznacza niedostępność.
2. Do pełnego stroju wymagane jest obuwie (Obuwie lub Buty). Okrycie jest obowiązkowe przy śniegu, temperaturze rzeczywistej lub odczuwalnej do 0°C włącznie (także minimum), deszczu z wartością opadu lub deszczu ≥ 5 mm albo przy warunku Windy i prędkości ≥ 50 km/h. Przy śniegu lub mrozie wymagany jest poziom ciepła okrycia ≥ 4, przy takim deszczu odporność WATERPROOF lub WATER_REPELLENT. Sam wiatr wymaga obecności okrycia. W innych warunkach okrycie pozostaje opcjonalne zgodnie z mechanizmem doboru warstw. Dodatki są opcjonalne.
3. Odrzucane są wyniki pogodowe spoza zbioru liczb skończonych lub poniżej −20 oraz zestawy z krytycznymi sygnałami punktacji dotyczącymi krótkich spodni lub lekkiej sukienki na zimnie, odkrytego obuwia na zimnie, śniegu lub deszczu i wysokich obcasów w deszczu. Nadwyżka punktów innych ubrań nie kompensuje tych sygnałów. Próg −20 pochodzi z konfiguracji alternatyw v2.11. Wymogi ochrony wykorzystują granice z reguł pogodowych i poziom ciepła premiowany na zimnie. Ich użycie jako warunków koniecznych jest hipotezą projektową wymagającą walidacji.
4. **SUITABLE** ma pierwszeństwo, jeśli występuje choć jeden pełny wariant spełniający reguły. Zachowano maksymalną różnicę 20 punktów w puli jakości, wykluczanie ostatnich zestawów przy dostępnej alternatywie i dotychczasowy wybór z puli. **PARTIAL** oznacza, że pozostał jedynie podgląd bez obuwia lub wymaganego okrycia. Można pominąć zbyt słabe okrycie. Jeśli obuwie jest dostępne, rozpatrywane są warianty z obuwiem. Gdy wszystkie rozpatrywane warianty naruszają reguły pogodowe, wynikiem jest **UNSUITABLE**.

API przekazuje status, kody przyczyn i komunikat. Asystent prezentuje komunikat w regionie statusu i dopuszcza podgląd niepełnego zestawu. Kalendarz zwraca pełny zestaw albo komunikat. Wyłącznie pełna kwalifikująca się rekomendacja Fitte trafia do historii wyborów silnika. Migawka porównania zachowuje ocenę także dla pozostałych odpowiedzi. Gemini i Groq oceniane są na podstawie rozpoznanych elementów, bez uzupełniania treści przez silnik. Surowe odpowiedzi pozostają w analizie. W widoku anonimowym pozycje bez kwalifikacji mają pustą odpowiedź, co blokuje również zapis głosu na serwerze. Starsze migawki bez pola suitability zachowują dawną interpretację. Nie jest potrzebna migracja.

## Procedura i miary

Punktem odniesienia jest commit c9bc522. Wykorzystano 504 komórki z zamrożonej macierzy fazy 0.3 po 100 prób. Wyniki v2.11 odczytano z matrix.json.gz po kontroli skrótów. Dla v2.12 wykonano 50 400 prób. Część zrównoważona obejmuje trzy rozmiary (16, 40, 100), sześć profili, cztery okazje i sześć warunków pogodowych. Dla profilu mieszanego dodano trzy garderoby problemowe (letnią, bez obuwia, bez bazy). Osobno uruchomiono obie wersje dla siedmiu scenariuszy oryginalnych oraz siedmiu dodatkowych po 100 prób. Każda seria zaczyna się z pustą historią i wykorzystuje ziarna z prefiksem scenariusza oraz końcówką -run-1 do -run-100. Historia zawiera trzy ostatnie wydane zestawy. Nie symulowano głosów.

Dostępność oznacza udział wydanych propozycji we wszystkich próbach. Podgląd nie jest wydaniem. Kompletność mierzy obecność wymaganych kategorii wśród wydanych zestawów, niezależnie od parametrów ochronnych. Kwalifikacja obejmuje także parametry i ryzyko. Obie miary zastosowano retrospektywnie do v2.11. Poważne niedopasowanie oznacza wynik pogodowy ≤ −60 zgodnie z fazą 0.3. Wysoka dostępność i kompletność są pożądane przy małej liczbie błędów.

Tożsamość zestawu określa zbiór identyfikatorów. Liczba różnych zestawów i entropia Shannona w bitach rosną wraz z różnorodnością. Powtórzenie w oknie oznacza wystąpienie wśród trzech ostatnich wydań, z mianownikiem równym liczbie wydań. Powtórzenia bezpośrednie i podobieństwo Jaccarda dotyczą sąsiednich wydań w obrębie serii. Mniejsze wartości wskazują na mniejszą powtarzalność. Strata jakości to różnica między wynikiem lidera końcowej puli a wynikiem wyboru, zaokrąglona do dwóch miejsc. Mniejsza strata oznacza wybór bliższy liderowi własnej puli. Średnie opisujące wybory obejmują tylko serie z wydaniami, po 100 wydań każda.

## Wyniki macierzy

| Miara                                  |           v2.11 |           v2.12 |
| -------------------------------------- | --------------: | --------------: |
| Wydania / 50 400                       | 48 000 (95,24%) | 44 000 (87,30%) |
| Poważne niedopasowania / wydania       |    1600 (3,33%) |               0 |
| Kompletne / wydania                    | 31 231 (65,06%) |   44 000 (100%) |
| Spełniające wszystkie reguły / wydania |          28 721 |          44 000 |
| Różne zestawy na serię                 |           10,49 |           12,34 |
| Entropia                               |           3,007 |           3,131 |
| Powtórzenia w oknie                    |     892 (1,86%) |     684 (1,55%) |
| Powtórzenia bezpośrednie               |    219 / 47 520 |    143 / 43 560 |
| Jaccard                                |           0,248 |           0,286 |
| Średnia strata jakości                 |           3,848 |           3,368 |

W v2.12 odnotowano 2400 podglądów PARTIAL bez obuwia, 2400 UNAVAILABLE bez bazy i 1600 UNSUITABLE dla szafy letniej. W ostatniej grupie po 400 odmów przypada na zimno, deszcz, śnieg i wiatr. Pozostało 800 wydań w pogodzie łagodnej i upalnej. Wszystkie 1600 poważnych błędów wyeliminowano przez wstrzymanie propozycji. Koszt w całej macierzy wyniósł 7,94 punktu procentowego dostępności.

W tych samych 43 200 próbach z garderobami zrównoważonymi obie wersje zawsze wydawały zestaw. Kompletność wzrosła z 29 725 do 43 200. W obu wersjach wystąpiły 684 powtórzenia w oknie i 143 bezpośrednie. Średnia liczba różnych zestawów wzrosła z 10,90 do 12,44, lecz dla rozmiaru 16 spadła z 7,18 do 6,44. Dla 40 i 100 elementów zmieniła się odpowiednio z 9,67 do 9,88 oraz z 15,84 do 21,00. Wzrost podobieństwa Jaccarda z 0,242 do 0,286 wskazuje na częstsze współdzielenie elementów przez kolejne zestawy. Strata jakości zmalała z 3,87 do 3,35 przy zmienionym składzie puli.

## Próby uzupełniające

W oryginalnym benchmarku v2.11 odtworzono 700 sygnatur i ocen. W v2.12 uzyskano 400 pełnych wydań i 300 podglądów bez wymaganego okrycia podczas zimna, śniegu i intensywnego deszczu. Spadek liczby powtórzeń w oknie ze 109 do 1 wynika z wyłączenia serii szczególnie podatnych na powtórzenia. Nie dowodzi poprawy rotacji zimowej.

W siedmiu dodatkowych seriach liczba wydań spadła z 600 do 300. Sukienka z butami, pojedynczy pełny strój i przypadek z alternatywną parą obuwia dały po 100 pełnych wyników. Brak okrycia i słaba izolacja dały łącznie 200 podglądów. Odkryte obuwie na śniegu dało 100 odmów mimo braku przekroczeń progu −60. Pusta szafa dała 100 wyników niedostępnych. Przy dostępnej alternatywie liczba wyników spełniających nowe reguły wzrosła z 50 do 100, a liczba powtórzeń w oknie z 98 do 99.

## Opóźnienie

Apple M4, Node.js v22.19.0, profil mieszany, okazja codzienna. Kolejność procesów v2.11, v2.12, v2.12, v2.11. Każdy proces wykonał 10 rozgrzewek i 100 pomiarów rankingu z wyborem. Poniżej zakres dwóch pomiarów każdego percentyla w ms. Mniejsza wartość oznacza krótszy czas.

| Garderoba i pogoda  |     p50 v2.11 |     p50 v2.12 |     p95 v2.11 |     p95 v2.12 |
| ------------------- | ------------: | ------------: | ------------: | ------------: |
| 16, łagodna         |   0,371–0,374 |   0,371–0,373 |   0,528–0,591 |   0,540–0,546 |
| 40, śnieg           |   8,052–8,225 |   7,380–7,382 |  9,993–11,005 |   7,994–8,735 |
| 100, śnieg          | 57,857–58,280 | 53,956–54,184 | 66,473–67,612 | 57,854–58,321 |
| Letnia, śnieg       |   0,934–0,945 |   0,802–0,814 |   1,166–1,169 |   0,979–1,008 |
| Bez obuwia, łagodna |   0,119–0,121 |   0,103–0,104 |   0,167–0,173 |   0,157–0,160 |

Pomiar pomija sieć, bazę i generowanie tekstu. Odmowa zmienia zakres wykonywanej pracy. Dwa powtórzenia na jednym urządzeniu nie wystarczają do wnioskowania o przewadze wydajnościowej.

## Reprodukcja i testy

Z katalogu głównego po przygotowaniu zależności projektu należy użyć nowego katalogu wyjściowego.

```sh
node server/scripts/captureV211.js | cmp - docs/v2.11-results-100-runs.json
out=$(mktemp -d)
node server/scripts/phase04/evaluate.js "$out"
cmp "$out/comparison.json" docs/phase-0.4/comparison.json
node server/scripts/phase04/latency.js "$out"
```

W katalogu docs/phase-0.4 plik comparison.json zawiera skróty SHA-256, wersję, agregaty i pary scenariuszy. runs.json.gz zawiera wybory nowej wersji dla macierzy oraz obie wersje dla prób uzupełniających. Wiersz z ids oznacza wydanie. latency.json zawiera surowe czasy, percentyle i skróty wyników. Porównanie bajtowe wymaga zgodnego środowiska kompresji. Czasy są zmienne.

Potwierdzono zgodność bajtową benchmarku v2.11, skróty z manifestu fazy 0.3 i skrót archiwum nowej fazy. Ponownie odtworzono obie wersje wszystkich 14 serii uzupełniających. W 20 procesach pomiarowych sprawdzono zgodność skrótów wyborów z odpowiednimi seriami. Zaliczone testy obejmują 143 testy jednostkowe, 9 integracyjnych HTTP z izolowanym zestawem replik MongoDB i jeden test Chromium. Łącznie 153 z 153, bez pominięć. Użyto symulowanych usług zewnętrznych. W przeglądarce komunikaty sprawdzono z podstawionymi odpowiedziami, a zwykłe głosowanie przez API. Zakończono także walidację Prisma, ESLint klienta i kompilację Vite.

## Ograniczenia i wnioski do pracy magisterskiej

Próg kwalifikacji −20 z definicji wyklucza wyniki ≤ −60. Zerowa liczba poważnych błędów sprawdza spójność implementacji. Niezależna ocena adekwatności wymaga oznaczeń eksperckich. Brak metadanych ochronnych może prowadzić do nadmiernej liczby odmów. Okresy agregacji opadów w prognozie dziennej i bieżącej różnią się. Jakość dopasowania tekstu modeli do garderoby wpływa na kwalifikację w porównaniu anonimowym. Macierz mierzy wyłącznie silnik Fitte.

Próby w serii zależą od historii. Nie są niezależnymi obserwacjami użytkowników. Zmiany składu wydanych rekomendacji ograniczają porównywalność średnich. W pracy należy raportować jednocześnie odsetek wydań, błędy warunkowe i liczbę poprawnych wydań na wszystkie próby. Kolejny etap powinien ocenić fałszywe odmowy i przeoczone niedopasowania na niezależnie opisanych przypadkach, osobno dla małych szaf i niepełnych metadanych. Dane syntetyczne nie pozwalają ocenić satysfakcji ani komfortu cieplnego użytkowników.
