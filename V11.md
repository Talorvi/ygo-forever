# TCG Explorer 1.1 • Desktop

TCG Explorer wyszukuje i odtwarza linie combo dla jedno- i dwukartowych otwarć w Yu-Gi-Oh! TCG. Pozwala wczytać własną talię YDK, porównać warianty i przećwiczyć reakcje na handtrapy.

## Pobieranie z GitHuba

1. [Pobierz projekt ZIP](https://github.com/Talorvi/ygo-forever/archive/refs/heads/main.zip) i rozpakuj cały folder.
2. **Bez instalacji** otwórz `studio.html` w Chrome, Chromium lub Edge. Wybierz „Próby” → „Gotowe próby Toon”. W folderze [Toon](Toon/) znajdziesz talię, lekcję i raporty.
3. **Z kolejką zadań** zainstaluj [Node.js 24](https://nodejs.org/) i uruchom `Start.cmd` na Windows lub `sh Start.sh` na Linuksie. Możesz też uruchomić `node desktop.js` w katalogu projektu. Gotowe pliki aplikacji są w repozytorium. Instalacja zależności npm jest potrzebna do ponownej kompilacji i testów.

## Uruchomienie pakietów przenośnych

Rozpakuj cały pakiet dla swojego systemu. Na Windows x64 otwórz `Start.cmd`. Na Linuksie x64 z glibc uruchom `./Start.sh` w terminalu. Gdy archiwizator pominie uprawnienia, wykonaj `chmod +x Start.sh node`. W obu pakietach dołączono Node.js 24.22.3. Aplikacja używa okna zainstalowanego Edge, Chrome lub Chromium. Jeżeli nie otworzy się automatycznie, wejdź w przeglądarce na http://127.0.0.1:43651. Połączenie i obliczenia są lokalne. Samo otwarcie studio.html pomija proces obsługujący kolejkę.

Zamknięcie okna interfejsu nie zatrzymuje obliczeń. Pozostaw działającą konsolę. Ponowne uruchomienie skryptu otwiera okno aktywnej aplikacji. Jeśli port 43651 jest zajęty przez inny program, można przed uruchomieniem ustawić zmienną środowiskową TCG_PORT na inny wolny port. Nie uruchamiaj dwóch instancji na tej samej bazie. Zmiana portu oznacza także inną pamięć przeglądarki.

Przy przejściu z wersji 1.0 wybierz w poprzedniej aplikacji „Kolejka” → „Zakończ proces”. Obie wersje korzystają z tego samego katalogu i schematu SQLite.

## Próby odporności w 1.1

1. Wybierz linię z niepustym polem. W „Próby” ustaw dwie różne karty rywala i kliknij „Sprawdź obie kolejności”. Moduł działa też na liniach wygenerowanych z importu YDK, jeśli zapisano decyzje silnika. Test przebiega lokalnie w osobnym wątku przeglądarki. Zamknięcie okna postępu przerywa obliczenia. Wynik ręcznej próby jest tymczasowy. Aby go zachować, pobierz CSV.
2. Pierwsze okna pochodzą z odtworzenia oryginalnej linii z obiema kartami w ręce rywala. Po aktywacji pierwszej silnik ponownie wyznacza okna drugiej oraz jej cele. Domyślnie karty muszą trafić do odrębnych łańcuchów. Opcjonalnie można dopuścić wspólny łańcuch. Ash i Belle nie są używane bezpośrednio przeciw własnej reakcji. Dla efektu wymagającego jednego celu można wybrać pierwszy lub ostatni na liście silnika.
3. Po zakłóceniu algorytm próbuje zachować wcześniejsze decyzje gracza, a potem sprawdza legalne alternatywy. Na każde okno przypada do 2, 6, 12 lub 24 przebiegów, z ograniczeniem do 220 decyzji. Wynik musi się powtórzyć w silniku. Pierwszeństwo mają przebiegi z obiema aktywacjami, następnie liczba zachowanych kart pola. Aktywacja może zostać zanegowana. Próba z jedną aktywacją obejmuje tylko odtworzony fragment. Obliczenia mogą zakończyć się po odzyskaniu pola. Liczniki dotyczą konkretnych okien i nie mierzą prawdopodobieństwa wygranej.
4. Kliknij okno, a potem nazwę karty rywala. Odtwarzacz przeskoczy do pierwszej swobodnej decyzji po reakcji. W dzienniku widać też ruchy wewnątrz łańcucha. Zgodność pola uwzględnia identyfikator karty, liczbę kopii, strefę potworów lub zaklęć i pułapek oraz stan odkrycia. Ignoruje kolumnę, pozycję bojową, materiały, wykorzystane efekty, rękę i cmentarz. Dodatkowe karty są dozwolone.
5. Oddzielny test rozpoczyna się od pierwotnego pola i sprawdza obie kolejności Raigeki oraz Harpie’s Feather Duster. Każda kolejność rozgrywa się w jednej turze przeciwnika z uwzględnieniem kosztów. Dla każdego zaklęcia sprawdzamy pas i do pięciu odpowiedzi z pierwszego okna, pojedynczą reakcję oraz domyślne koszty i cele. Efekt oceniamy względem pasa przy tych samych wcześniejszych decyzjach. Źródło liczy się po negacji lub wyłączeniu efektu bądź gdy na zagrożonej części pola pozostało więcej zgodnych kart. Każdy identyfikator karty liczy się raz. To wynik dla dwóch konkretnych zagrożeń. Jeżeli inny wariant chroni większą część pola, można rozwinąć go pod wynikiem.

### Gotowe próby Toon

W „Próby” wybierz „Gotowe próby Toon”. Zapisano 68 linii z jednej karty oraz 6 linii z dwóch wybranych par. Przeciwnik używa Droll & Lock Bird oraz D.D. Crow, do trzech początkowych okien na kolejność, osobne łańcuchy, pierwsze legalne okno drugiej karty, pierwszy cel i budżet 6. W 264 oknach potwierdzono 205 przebiegów z obiema aktywacjami. W 123 z nich odtworzono wszystkie karty pola. W 9 liniach żadna pierwsza karta nie otrzymała okna. Próby obrony zaklęć wykonano także dla tych linii.

Włącz filtr „Dwa źródła obrony w obu kolejnościach”. Linia Tri-Brigade Nervall + Toon Bookmark z Evil Box i Salamangreat Almiraj zachowała komplet pola po obu handtrapach w pięciu z sześciu okien. W osobnej próbie Almiraj chronił potwora przed Raigeki, a Toon Terror negował Harpie’s Feather Duster. Porównaj ją z linią Nervall + Terraforming z Accesscode Talker. Jej gotowe pole obroniło się dwoma kartami, lecz po obu handtrapach algorytm nie odzyskał pełnego pola w żadnym z sześciu okien.

Pliki pressure-summary.csv i pressure-results.csv zawierają zestawienie i przebiegi. Wklej wartość kolumny „Linia” w wyszukiwarce aplikacji na wbudowanej talii. Aby wygenerować oba pliki i pressure-samples.json ze źródeł, wykonaj `node pressure-example.js`. Potem `npm run build:desktop` umieści nowe przykłady w aplikacji.

## Kolejka zadań

1. Wybierz talię z biblioteki lub użyj „Importuj YDK” → „Otwórz w kolejce zadań”. Na start dostępne są przykładowe pliki toon.ydk i demo.ydk.
2. W „Kolejka” wybierz „Przeszukaj otwarcia”. Zalecane ustawienia początkowe to solo i pary, 12 przebiegów, metoda 0.8 oraz symulacja trzeciej tury. Do długich analiz służą budżety 48 i 96. Metoda łączona przyznaje pełny budżet każdemu algorytmowi. W analizie par uwzględniamy także próby solo do porównania.
3. Kliknij „Dodaj do kolejki”. Zadania wykonują się kolejno, każde z własną pulą wątków. Domyślna liczba wątków pozostawia w miarę możliwości dwa logiczne CPU wolne i nie przekracza 12. Limit ręczny to 24, dostępna równoległość oraz ostrożne oszacowanie na podstawie wolnego i całkowitego RAM. Przy 48 GB RAM limit zazwyczaj wyznaczy procesor. Program nie rezerwuje całej pamięci. Podczas gry lub innych obciążeń zmniejsz liczbę wątków.
4. „Wstrzymaj” zachowuje ukończone jednostki pracy, a „Wznów” zleca brakujące. Przy przerwaniu mogą zostać powtórzone jednostki w trakcie liczenia. „Otwórz linie” kopiuje gotowy wynik do lokalnej biblioteki przeglądarki, gdzie działają trening, analiza i przewodnik.
5. „Zakończ proces” lub Ctrl+C w konsoli zapisuje stan kolejki. Po ponownym uruchomieniu programu zadania przerwane w trakcie pracy wracają do kolejki. Ręcznie wstrzymane zadania czekają na „Wznów”. Uśpienie komputera zatrzymuje wykonywanie obliczeń. Aplikacja nie instaluje usługi ani autostartu.
6. Zwykła analiza w oknie „Importuj YDK” i zakładka „Test talii” nadal używają lokalnych wątków przeglądarki. Tylko zadania z zakładki „Kolejka” działają po zamknięciu interfejsu.

Baza SQLite `jobs-v1.sqlite` przechowuje konfiguracje, talie, wyniki otwarć i zweryfikowane sekwencje. Numer próby jest unikalny w zadaniu. Dane i licznik są zatwierdzane w tej samej transakcji. Przy sprawdzaniu optymalizatora krok kontrolny zawiera parę rąk. Domyślne katalogi to `%LOCALAPPDATA%\TCG-Explorer` lub `~/.local/share/TCG-Explorer` na Linuksie (z uwzględnieniem XDG_DATA_HOME). Możesz wskazać inny katalog przez TCG_HOME. Dokładna ścieżka znajduje się pod kolejką. Przed skopiowaniem katalogu zamknij proces. Usunięcie zadania usuwa jego wyniki z SQLite. Kopie zapisane w przeglądarce pozostają w bibliotece.

## Optymalizator proporcji

Celem jest częstsze uzyskanie określonej karty na polu lub odkrytego potwora o ID z Extra Decku. Wybierz „Kolejka” → „Optymalizuj proporcje”.

- Program generuje legalne według wbudowanych kontroli zamiany jednej kopii na inną kartę obecną w Main Decku. Liczba kart w talii, Extra Deck i Side Deck pozostają stałe. Sprawdzamy limity łącznie z Side Deckiem. Nie wprowadzamy nowych nazw kart ani nie przeszukujemy wszystkich wielokartowych proporcji.
- Z dostępnych zmian wybierana jest powtarzalna próbka o maksymalnej wielkości wskazanej w oknie. Jeśli liczba legalnych zmian jest mniejsza, badamy wszystkie. Każda lista i oryginał przechodzą test tych samych numerów prób. W rankingu decydują trafienia, potem mniejsza liczba ostrzeżeń i wreszcie kolejność zmian.
- Najlepszy zmieniony wariant porównujemy z oryginałem na nowych numerach rozdań, nawet jeśli w rankingu wygrywał oryginał. Budżet kontrolny może być wyższy. Wstępną przewagę pokazujemy tylko przy dodatniej dolnej granicy przybliżonego 95% przedziału dla różnicy, wystarczającej liczbie rozbieżnych par i braku ostrzeżeń w próbie kontrolnej oraz przy wybranym wariancie w rankingu.
- „Pokaż ranking” umożliwia przejrzenie rozdań, zapis CSV oraz pobranie wariantu B w formacie YDK. Nazwa „wariant kontrolny” oznacza zmienioną listę testowaną w drugiej fazie. Talia A pozostaje oryginalna. Wynik nie mierzy szans na wygraną ani wartości defensywnych kart w turze przeciwnika.

### Eksperyment Toon Tri-Brigade

Ziarno 2026, cel w postaci odkrytego potwora z Extra Decku. Sprawdzono 8 z 216 możliwych zmian i oryginał po 60 rąk przy budżecie 2. Najwięcej trafień dało zastąpienie jednej Tri-Brigade Kitt dodatkową kopią Animimicat. Wariant miał 53 trafienia, oryginał 51.

| Budżet w kontroli | Oryginał | Wariant B | Różnica B − A |
|---|---:|---:|---:|
| 2 | 147/200 | 161/200 | +7,0 pp. |
| 6 | 185/200 | 188/200 | +1,5 pp. |

Te same 200 par kontrolnych powtórzono przy większym budżecie. Wyniki rozeszły się już tylko w pięciu parach. Nie ma wystarczających podstaw, by rekomendować tę zamianę. Słaby wynik przy płytkim wyszukiwaniu może wynikać z kolejności eksploracji.

## Budowanie wersji desktopowej

W archiwum źródłowym po `npm ci --ignore-scripts` uruchom `npm run build:desktop`, następnie `npm run desktop`. Wymagany jest Node.js 24 z modułem node:sqlite. Komenda `node desktop.js --no-window` uruchamia sam proces. Testy to `npm test`, `npm run test:worker`, `npm run test:desktop` i opcjonalnie `python3 desktop-browser.py` z pakietem Playwright i Chromium. Eksperyment odtworzysz przez `node desktop-example.js` i `node desktop-check.js`.

Aby utworzyć obie paczki po kompilacji, w oddzielnym katalogu pobierz `npm pack node-win-x64@24.22.3 --ignore-scripts` oraz `npm pack node-linux-x64@24.22.3 --ignore-scripts`. Następnie w katalogu źródeł wykonaj `python3 desktop-pack.py KATALOG_Z_TGZ KATALOG_WYNIKOWY`. Skrypt weryfikuje skróty archiwów. Licencje Node.js i jego zależności zawarto w LICENSE-Node.txt. Kod źródłowy Node.js jest dostępny na https://github.com/nodejs/node/tree/v24.22.3.

## Test talii w 0.9

„Test talii” otwiera gotowe porównanie Toon Tri-Brigade oraz przewodnik po dziesięciu otwarciach. Wyniki wbudowanego przykładu można przywrócić po wykonaniu własnego testu.

### Własna talia

1. Wybierz „Importuj YDK”. Po wczytaniu pliku kliknij „Przejdź od razu do testu 5 kart”. Możesz też uruchomić zwykłą analizę otwarć i przejść do „Test talii” → „Nowy test 5 kart”.
2. Ustaw cel. Do wyboru jest odkryty potwór o ID z własnego Extra Decku, konkretna karta w pozycji odkrytej lub zakrytej albo pole z wybranej linii. Żeby przetestować pole, najpierw kliknij linię w lewym panelu. Porównanie całego pola wymaga jego kart w odpowiednich strefach i z takim samym zakryciem. Dozwolone są dodatkowe karty.
3. Opcjonalnie wybierz wariant B. Wczytaj drugą talię z pliku YDK lub biblioteki albo zastąp jedną lub dwie kopie karty z Main Decku innymi kartami już występującymi w Main Decku. Obie listy przechodzą kontrolę rozmiaru, dostępności TCG oraz limitów. Przy celach zależnych od konkretnej karty sprawdź, czy obie talie mają do niej dostęp.
4. Wybierz 10, 30, 100, 300 lub 1000 rozdań na listę i budżet do 24 przebiegów na rozdanie. Zacznij od 30 rozdań i 6 przebiegów. Nie zamykaj okna podczas obliczeń. „Przerwij” kończy test bez nadpisywania poprzedniego wyniku.
5. Otwórz „Rozdania A” lub „Rozdania B”. Przefiltruj ręce według wyniku lub karty i rozwiń wiersz, aby zobaczyć potwierdzone ruchy. „Różne wyniki A i B” pozwalają przejrzeć próby, w których tylko jedna lista osiągnęła cel. „Pobierz wyniki CSV” zapisuje wszystkie próby. Talia pozostaje w bibliotece, ale wyniki losowań są tymczasowe. W pamięci strony zachowujemy ostatni test dla każdej talii.
6. „Przewodnik” wybiera do dziesięciu różnych otwarć z już zarejestrowanych linii jedno- i dwukartowych. Priorytet mają rozwinięte pola z krótkich otwarć solo, pary z możliwą synergią i linie z wieloma opcjami w trzeciej turze. Odtwórz sekwencję albo uruchom ćwiczenie. Plik Markdown zawiera kolejne decyzje. Gdy importujesz wyłącznie do testu pięciu kart, najpierw użyj przycisku „Wyszukaj linie” w przewodniku.

### Co oznaczają wyniki

Każde rozdanie zawiera pięć fizycznych kopii wylosowanych bez zwracania. W obrębie testu kolejne próby korzystają z nowych przetasowań. Ziarno, indeks próby i zawartość obu talii determinują permutację oraz ziarno silnika. Przy tym samym rozmiarze list wspólne kopie przypisujemy do tych samych pozycji przed przetasowaniem. Przy różnych rozmiarach każda lista ma własną permutację z tego samego strumienia liczb. Aby powtórzyć test A/B, zachowaj obie listy, ich kolejność, ziarno, cel i budżet.

Ręka jest analizowana bezpośrednio w OCGCore, bez warunku trafienia na znany starter. Solver bierze pod uwagę także pośrednie pola w Main Phase 1. Dla każdej próby z sukcesem powtarza jedną ze znalezionych sekwencji od początku przy tym samym układzie talii i ziarnie. Wybiera możliwie krótką drogę spośród odnalezionych. Nie ocenia siły pola ani win rate. Rywal pasuje.

- Odsetek to liczba zweryfikowanych sukcesów podzielona przez wszystkie rozdania. Niepełne próby bez potwierdzenia są raportowane osobno. Granice 95% dla jednej listy wyznacza przedział Wilsona. Dla różnicy B − A liczymy przybliżony przedział z wariancji sparowanych różnic. Przy mniej niż 10 rozbieżnych wynikach wyświetlamy ostrzeżenie zamiast przedziału. Żaden przedział nie uwzględnia ograniczeń przeszukiwania.
- „Bez rozwinięcia” oznacza brak znalezionej aktywacji lub przywołania w sekwencjach zapisanych w tej próbie. Nie świadczy automatycznie o bezużytecznej ręce. Pułapki i karty reaktywne mogą być przydatne w turze przeciwnika.
- „Karty do sprawdzenia” pokazują częstość sukcesów z daną kartą w ręce oraz bez niej. Przy co najmniej 15 obserwacjach w obu grupach i spadku o 10 punktów procentowych sygnalizujemy możliwy problem. Jeśli w co najmniej trzech potwierdzonych próbach gracz wybrał też kartę z Main Decku, pojawia się sugestia możliwego garnetu. Wykrywane są jawne wybory kart w obsługiwanych decyzjach. Wybór może oznaczać również koszt, wysłanie na cmentarz lub inny efekt.
- Porównanie wielu kopii z jedną wymaga po 10 obserwacji, aby oznaczyć spadek o co najmniej 10 punktów procentowych. W statystykach kart pomijamy niepełne próby bez potwierdzenia. Sygnały są heurystyczne, zależą od celu i pozostałych kart. Zanim zmienisz liczbę kopii, sprawdź wariant B i powtórz serię z innym ziarnem.

### Przykład Toon Tri-Brigade

Wariant A korzysta z 46-kartowego Main Decku. W B jedną kopię Typhoon zastępuje trzecia kopia Fire Formation - Tenki. Przy 300 próbach na wariant, ziarnie 2026 i 6 przebiegach celem był dowolny odkryty potwór o ID z Extra Decku. A spełnił cel 277 razy, B 275 razy. W 274 parach udało się obu, w 22 żadnej, w 3 tylko A, w 1 tylko B. Różnica jest zbyt słabo udokumentowana, aby na tej podstawie wybrać lepsze proporcje. Dla innego celu wynik może się zmienić.

## Pierwsze kroki

Po otwarciu widzisz pole z końca przykładowego combo. Wybierz „Powtórz” albo przechodź między etapami strzałkami. Kliknięcie karty pokazuje jej angielski opis. Strefy GY, OUT i EXTRA otwierają listy kart.

1. Kliknij „Importuj YDK” lub przeciągnij plik z dysku. Możesz też wybrać wbudowany test Utopii. Użyj prostego formatu YDK z identyfikatorami kart i sekcjami #main, #extra i !side.
2. Ustaw zakres otwarć i budżet. Przy pierwszym kontakcie z dużą talią wybierz solo i 2 przebiegi. Opcjonalny filtr pozostawia pole zawierające wskazany identyfikator. Nie zmienia strategii przeszukiwania. Zamknięcie dialogu w czasie obliczeń przerywa bieżący proces.
3. Po analizie otwórz wyniki. Wyszukiwanie obejmuje opisy ruchów i nazwy na polu. Gwiazdka oznacza ulubioną linię. „Zarządzaj” pokazuje zawartość talii, eksport YDK, listę wszystkich sprawdzonych otwarć z ostrzeżeniami i import własnych grafik. Nazwy plików powinny odpowiadać numerom kart, np. 87209160.png.
4. „Drzewo” grupuje sekwencje dla tego samego otwarcia według opisów czynności. To drzewo wybranych wyników. Jednakowy opis nie dowodzi identyczności wewnętrznych stanów silnika.
5. „Trening” pyta o zapisaną sekwencję. Opcje pochodzą z listy obsługiwanych decyzji silnika. Inne zagrania mogą być prawidłowe strategicznie. Na planszy widzisz początek etapu, a decyzje pod pytaniem przedstawiają dalsze czynności w tym etapie.
6. „Quiz Toon” przełącza na przykładową talię. Quiz wybiera sytuacje, w których jedna próba zakończyła się brakiem wyniku, a inne osiągnęły cel. Dokładne warunki znajdują się w „Raport 0.5” oraz V05.md. Raport jest osobnym widokiem ze stałymi danymi.

## Strategia w wersji 0.8

Wybierz „Nowe” i wyszukaj „Faceless Mage + Tri-Brigade Fraktall”. Kliknij linię z czterema etapami. W zakładce „Strategia” zobaczysz trzy opcje w następnej turze. Wybierz „Test 8 handtrapów”, aby porównać dwie drogi różniące się kartą wykluczoną za koszt efektu Fraktalla. Obie osiągają 5/8 punktów. Możesz przejść do szczegółów, klikając nazwę handtrapu, lub odtworzyć wariant. Dołączony plik ranking08.csv zawiera te wyniki.

### Jak czytać wyniki

- Tura 3 to pierwsza własna Main Phase po przekazaniu tury przeciwnikowi i jego pasie. Symulacja korzysta z silnika. Efekty opcjonalne są zwykle pomijane, przy wymaganych wyborach program przyjmuje pierwszą obsługiwaną opcję. Wynik wymaga zgodności dwóch odtworzeń. Pokażemy komunikat, gdy odtworzenie się nie uda. Każde ID karty liczy się tylko raz, jeśli silnik oferuje przywołanie lub aktywację. Ustawianie jest pokazane osobno. Liczba możliwości nie oznacza liczby akcji, które można wykonać łącznie.
- Przy imporcie możesz obliczyć zasoby z góry lub na żądanie. Domyślnie liczymy je na żądanie. Kliknij dwukrotnie „Sortuj”, aby wyświetlić najpierw linie z największą liczbą znanych opcji w turze 3.
- Ranking obejmuje oryginał i do dwóch dodatkowych dróg z identycznym układem kart końcowych. Szybki test używa Ash Blossom, Infinite Impermanence i Effect Veiler. Pełny dodaje Droll, Nibiru, Ghost Belle, D.D. Crow oraz Fuwalos. Dla każdej drogi przeciwnik niezależnie testuje każdą kartę.
- Punkt przysługuje za brak okna lub za uzyskanie pełnego pola po każdej zbadanej reakcji danego handtrapu. Niepełny test nie daje punktu. W szczegółach widać liczbę udanych prób. Remisy rozstrzygamy kolejno według mniejszej liczby niepełnych testów, mniejszej maksymalnej liczby dobrań rywala, większej liczby opcji w niezakłóconej turze 3 oraz mniejszej liczby etapów. Przy identycznych kryteriach linie dzielą miejsce. Wynik nie wyraża prawdopodobieństwa zwycięstwa. Dobrania po Fuwalos mogą mieć duży wpływ także wtedy, gdy pole uda się utrzymać.
- Test trzeciej tury i testy przerwań są oddzielnymi eksperymentami. Po aktywacji handtrapu badamy osiągnięcie celu w pierwszej turze. W trzeciej turze zakładamy pasy po zakończeniu oryginalnej sekwencji.

### Wyszukiwanie i porównanie

Wersja 0.8 pamięta przeanalizowane sekwencje decyzji w obrębie jednego otwarcia. Przy identycznym prefiksie weryfikuje zapis pola i pomija powtórną ocenę wyniku. OCGCore wciąż odtwarza ścieżkę od początku. Zbieżność widocznego stanu, stref i opcji inną drogą wpływa wyłącznie na kolejność eksploracji. Algorytm rozkłada próby na różne rozgałęzienia i przechowuje kolejkę obiecujących alternatyw.

Na 337 otwarciach Toon Tri-Brigade, przy szerokości 4 i limicie 12 przebiegów na otwarcie, dało to 2935 kombinacji otwarcia i pola, w porównaniu z 2857 w wersji 0.7. W 0.8 wystąpiły 324 układy nieobecne w wynikach 0.7, a 246 wystąpiło tylko w 0.7. Porównanie dotyczy także pól pośrednich. Biblioteka zachowuje wcześniejsze 807 linii. Dodaliśmy po jednej linii dla 322 nowych, niepustych układów, których brakowało w bibliotece. Wszystkie 1129 linii przeszło kontrolne odtworzenie do trzeciej tury.

Przy imporcie domyślna jest metoda 0.8. „0.8 + 0.7” uruchamia obie metody z osobnymi budżetami i łączy wyniki przed wyborem maksymalnie trzech różnych pól. Ta opcja może wymagać około dwukrotnie więcej obliczeń. Analogiczne łączenie dotyczy porównania z próbami solo.

## Analiza otwarć i obrony pola

Kliknij „Suma”, wpisz „Nervall + Foolish Burial”, wybierz wynik z trzema etapami i przejdź do zakładki „Analiza”. W tym przykładzie Foolish Burial wysyła Kitt, która wysyła Fraktalla. Po Normal Summon Nervall wyklucza oba potwory, aby przywołać Ancient Warriors Oath - Double Dragon Lords. Ash Blossom zagrana na Foolish Burial albo na Kitt uniemożliwiła solverowi znalezienie tego pola w przewidzianym limicie.

- Na ekranie importu można ustawić od jednego do ośmiu wątków w granicach liczby zgłoszonej przez przeglądarkę. Domyślnie wybieramy do czterech. Każdy ładuje własny silnik i bazę. Wybierz mniej przy niskiej dostępnej pamięci. Dla małych zadań dodatkowe wątki mogą powodować narzut. Widok wyników zachowuje kolejność otwarć niezależnie od kolejności ich ukończenia.
- Tryb par w tle sprawdza solo z tym samym budżetem. Porównanie korzysta ze wszystkich pól odnalezionych dla kart składowych przed filtrowaniem, w tym z pól pośrednich. Wbudowany Toon korzysta z 12 przebiegów solo na metodę i dodatkowych wyników z biblioteki.
- Porównujemy identyfikatory, liczbę kopii, podział na potwory i S/T oraz zakrycie. Pomijamy m.in. materiały, wykorzystanie efektów, koszty, kolumny i kolejność. Przy tej samej karcie w dwóch strefach zakrycie przypisywane jest najpierw strefie potworów.
- „Synergia” wymaga niepustego pola, braku obu identyfikatorów w końcowej ręce, braku ostrzeżeń solo i braku pokrycia pola przez dowolną sumę dwóch znalezionych pól solo. To wskazówka do sprawdzenia. Karta mogła np. zostać odrzucona jako dowolny koszt. „Suma” pokazuje pola mieszczące się w sumie dwóch wyników solo, których nie pokrywa żaden pojedynczy wynik. W Toon wykryto 151 kandydatur z 63 par oraz 279 linii w kategorii „Suma”. Różne linie jednej pary mogą należeć do różnych kategorii.
- Zakładka „Analiza” wyświetla wskazówki na podstawie angielskich opisów kart. „Sprawdź obronę pola” osobno symuluje Raigeki i Harpie’s Feather Duster po przekazaniu tury. Silnik porównuje pas i do 12 reakcji, wybiera uproszczone koszty i cele oraz powtarza symulacje odpowiedzi. Wynik może zależeć od pominiętych efektów i wyborów przy przejściu tury. Oznaczenie negacji pochodzi z komunikatu silnika dotyczącego pierwszego ogniwa.
- „Test handtrapu” działa na wbudowanych i nowo importowanych liniach. Przeciwnik używa jednej z ośmiu kart, każdorazowo w jednym oknie. Pozostałe karty jego talii to zwykłe potwory. Test dotyczy pełnego widocznego układu kart na polu, z dopuszczeniem dodatkowych kart. Nie sprawdza dostępności konkretnych efektów po przerwaniu. Cel może być osiągnięty nawet po zanegowaniu efektu potwora.
- Dla wybranej linii wyszukujemy dodatkowe drogi do tego samego pola, maksymalnie 24 przebiegi. Porównujemy oryginał oraz do dwóch wariantów preferując mniej etapów. Testujemy do 16 okien, w każdym do czterech przebiegów na cel i kontrolne odtworzenie. Brak okna, błąd symulacji i brak pola w limicie są osobnymi wynikami. Im więcej dostępnych celów, tym więcej prób. Nie porównuj odsetków jako szans na wygraną.
- Wyniki tych testów są tymczasowe. „Odtwórz wariant” dodaje znalezioną linię do bieżącej biblioteki. Własne analizy z 0.6 wymagają ponownego przeliczenia dla nowych funkcji. „Quiz Toon” oraz „Raport 0.5” zachowują wcześniejsze, węższe cele.

## Zakres i ograniczenia

- Biblioteka zawiera 1129 sekwencji. Zapisano układ stref oraz wybrane decyzje z ponownej symulacji w silniku. Gracz zaczyna, przeciwnik standardowo pasuje. Etapy odpowiadają powrotom do swobodnej decyzji w Main Phase 1. Nie pokazujemy efektów klatka po klatce, materiałów Xyz ani wszystkich stanów wewnętrznych.
- Pracę rozdzielamy pomiędzy niezależne moduły Web Worker. Lista par uwzględnia podwójne kopie dostępne w Main. Analiza jest ograniczona liczbą przebiegów, szerokością 4 oraz głębokością 128 decyzji. Zapisuje do trzech różnych układów pola dla otwarcia. Ręka minimalna ma 1 lub 2 karty, kolejność i ziarno są ustalone. Brak wyniku przy tym budżecie nie wyklucza combo. Nie wszystkie decyzje silnika są obsługiwane. Wysoka ocena zasobów nie gwarantuje silnej pozycji.
- Kontrole TCG wykorzystują przypiętą bazę Project Ignis, listę 2026.10 oraz korekty z tcg.js. Brak gwarancji zgodności ze wszystkimi rulingami i obecną listą turniejową.
- Własne wyniki korzystają z IndexedDB, ulubione z localStorage. Dostępność i trwałość pamięci przy otwieraniu lokalnego HTML zależą od przeglądarki, trybu oraz ścieżki pliku. Zachowaj źródłowe YDK. Obrazy wczytane z dysku działają do zamknięcia strony. Wbudowane kafelki są schematyczne. Nie dołączono oficjalnych ilustracji.
- Trening decyzji, drzewo i odtwarzacz obsługują nowe talie. Gotowy quiz handtrapów oraz raport 0.5 dotyczą Toon Tri-Brigade. Nowy test losowych rąk obsługuje importowane talie. Wcześniejsze etapy opisano w V02.md–V09.md.

## Odtworzenie aplikacji ze źródeł

Rozpakuj ZIP. Dane i oficjalne skrypty są już w katalogu data. W katalogu głównym uruchom w Node.js 24 poniższe polecenia. Pierwsze pobiera pakiety z npm.

    npm ci --ignore-scripts
    npm test
    npm run studio
    npm run test:worker

Wynikiem jest studio.html. Przy samej zmianie interfejsu po pierwszej kompilacji można uruchomić node studio-build.js --ui. Test pracownika uruchamia ten sam moduł WASM w Node.js. Dołączone dane eksperymentalne pozwalają zbudować raporty bez ponawiania poprzednich eksperymentów.

Moduł ocgcore-wasm 0.1.7 pochodzi z npm. Odpowiadające źródła i oryginalne skrypty budowania są w third-party/ocgcore-wasm, wraz z podmodułami cpp/ygo i cpp/ygo/lua/src. Ich kompilacja od podstaw wymaga narzędzi Emscripten i pnpm jak w oryginalnym projekcie. Rewizje, licencje i informacje o zmianach znajdują się w NOTICE.txt, COPYING i setup.js. Kod aplikacji udostępniono na licencji AGPLv3. Dane i materiały innych autorów pozostają objęte własnymi warunkami.

## Dodatkowe testy i dane

Pliki sample09.json oraz studio-seed.json są dołączone do archiwum. Polecenie `node sample09.js` odtwarza serię 600 rozdań oraz variant09.ydk. Po kompilacji polecenie `node export09.js` zapisuje hands09.csv, cards09.csv oraz guide09.md. CSV używają średnika i kodowania UTF-8. Polecenia `node build05.js` oraz `node studio-build.js` wystarczają do kompilacji z gotowych danych. Pełne `npm run studio` powtarza także symulację trzeciej tury dla 1129 linii.

Po kompilacji polecenie `node study08.js` odtwarza lines08.csv i ranking08.csv. Pierwszy plik zawiera wszystkie linie wraz z opcjami w trzeciej turze. Drugi zawiera próby ośmiu handtrapów dla dwóch dróg. CSV używają UTF-8 i separatora średnikowego. Archiwum 0.7 w plikach synergy07.csv i nervall07.csv dotyczy wcześniejszego zestawu wyników. Surowe wyszukiwanie 0.8 można ponowić poleceniem `node discover.js toon.ydk 12 4 discovery08.json.gz`. Archiwum zawiera już wyniki obu metod.

Opcjonalny test integracyjny `python3 studio-browser.py` wymaga Playwright dla Pythona, Chromium pod /usr/bin/chromium oraz co najmniej dwóch dostępnych wątków. Przeglądarka korzysta z przechwyconego żądania do test.invalid w trybie offline. Nie weryfikuje ograniczeń lokalnego protokołu file://.
