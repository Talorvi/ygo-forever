# TCG Explorer 1.3.0 • Desktop

TCG Explorer wyszukuje i odtwarza linie combo dla jedno- i dwukartowych otwarć w Yu-Gi-Oh! TCG. Pozwala wczytać własną talię YDK, porównać warianty i przećwiczyć reakcje na handtrapy. Od wersji 1.2 układa też ranking linii i wskazuje, której nauczyć się najpierw.

## Nowości w wersji 1.3.0

W „Treningu z AI” możesz przeciągać karty z ręki na stół, a podczas walki wskazywać potwora lub LP rywala strzałką. Okna decyzji pokazują tekst efektów. Przełącznik łańcucha pozwala wybrać „Wszystkie”, „Auto” lub „Ignoruj”. Spacja pasuje przy opcjonalnej odpowiedzi, a Esc anuluje przeciąganie.

[Pobierz wydanie przenośne na Windows lub Linux](https://github.com/Talorvi/ygo-forever/releases/tag/v1.3.0) · [Podgląd walki](docs/ui-ux/atak.png)

Po wydaniu 1.3.0 doszedł [edytor talii](#edytor-talii): budowanie i poprawianie talii w aplikacji, z kontrolą TCG na bieżąco. Jest w źródłach i w `studio.html` z tego repozytorium; paczki 1.3.0 go nie mają.

## Pobieranie z GitHuba

1. [Pobierz projekt ZIP](https://github.com/Talorvi/ygo-forever/archive/refs/heads/main.zip) i rozpakuj cały folder.
2. **Bez instalacji** otwórz `studio.html` w Chrome, Chromium lub Edge. Wybierz „Nauka”, aby zobaczyć gotowy ranking linii Toon, albo „Próby” → „Gotowe próby Toon”. W folderze [Toon](Toon/) znajdziesz talię, lekcję, poradnik i raporty.
3. **Z kolejką zadań** zainstaluj [Node.js 24](https://nodejs.org/) i uruchom `Start.cmd` na Windows lub `sh Start.sh` na Linuksie. Możesz też uruchomić `node desktop.js` w katalogu projektu. Gotowe pliki aplikacji są w repozytorium. Instalacja zależności npm jest potrzebna do ponownej kompilacji i testów.

## Uruchomienie pakietów przenośnych

Rozpakuj cały pakiet dla swojego systemu. Na Windows x64 otwórz `Start.cmd`. Na Linuksie x64 z glibc uruchom `./Start.sh` w terminalu. Gdy archiwizator pominie uprawnienia, wykonaj `chmod +x Start.sh node`. W obu pakietach dołączono Node.js 24.22.3. Aplikacja używa okna zainstalowanego Edge, Chrome lub Chromium. Jeżeli nie otworzy się automatycznie, wejdź w przeglądarce na http://127.0.0.1:43651. Połączenie z aplikacją i obliczenia są lokalne. Jedyny ruch do internetu to opcjonalne pobieranie obrazków kart, uruchamiane przyciskiem (patrz „Obrazki kart”). Samo otwarcie studio.html pomija proces obsługujący kolejkę.

Zamknięcie okna interfejsu nie zatrzymuje obliczeń. Pozostaw działającą konsolę. Ponowne uruchomienie skryptu otwiera okno aktywnej aplikacji. Jeśli port 43651 jest zajęty przez inny program, można przed uruchomieniem ustawić zmienną środowiskową TCG_PORT na inny wolny port. Nie uruchamiaj dwóch instancji na tej samej bazie. Zmiana portu oznacza także inną pamięć przeglądarki.

Przy przejściu ze starszej wersji wybierz w poprzedniej aplikacji „Kolejka” → „Zakończ proces”. Wersje 1.x korzystają z tego samego katalogu i pliku `jobs-v1.sqlite`. Wersja 1.3.0 nie zmienia schematu bazy, a wcześniejsze zadania i wyniki pozostają dostępne. Aplikacja sprzed wersji 1.2 nie zna zadania „Ranking linii”. Niedokończone zadanie tego typu oznaczy jako błąd, a gotowego nie otworzy.

## Widok: plansza z obrazkami, tekst kart PSCT i endboardy

Interfejs jest ułożony wokół trzech rzeczy: planszy z kartami, panelu wybranej karty i panelu linii z endboardami. Zakładki dzielą się na dwie grupy. „LINIA” to praca z wybraną linią: Odtwarzacz, Drzewo, Trening, Strategia, Próby, Analiza, Quiz Toon. „TALIA” to widoki całej talii: Endboardy, Nauka, Test talii, Kolejka i Raport 0.5. Żadna wcześniejsza funkcja nie zniknęła. Przy wąskim oknie panele układają się jeden pod drugim.

### Obrazki kart

Karty na planszy, w ręce, w listach GY, OUT i EXTRA, na liście linii, w endboardach, w „Nauka”, w przewodniku i w panelu karty pokazują obrazek, jeśli jest dostępny. Gdy go brak albo plik się nie wczyta, zostaje schematyczny kafelek.

**Aplikacja i repozytorium nie zawierają ilustracji kart.** Obrazki nie trafiają do `studio.html` ani do paczek. Są dwa sposoby, żeby je zobaczyć.

1. **Pobranie w aplikacji z kolejką (Start.cmd, Start.sh, `node desktop.js`).** Kliknij „Pobierz obrazki talii” pod wyborem talii albo „Pobierz obrazek tej karty” w panelu karty. Proces Node pobiera pliki z YGOPRODeck (`images.ygoprodeck.com`) i zapisuje je w podfolderze `images` katalogu danych: `%LOCALAPPDATA%\TCG-Explorer\images`, `~/.local/share/TCG-Explorer/images` albo `TCG_HOME/images`. Interfejs wczytuje je potem wyłącznie z tego komputera, spod `http://127.0.0.1:43651/img/…`.
2. **Własne pliki.** W „Obrazki kart” albo „Zarządzaj” wybierz pliki PNG, JPG lub WebP nazwane numerem karty, np. 87209160.png. Działają do zamknięcia strony i mają pierwszeństwo przed pobranymi. Ten sposób działa także w samym `studio.html`.

To jedyna funkcja aplikacji, która łączy się z internetem. Zasady:

- Nic nie pobiera się samo. Pobieranie zaczyna wyłącznie kliknięcie jednego z dwóch przycisków. Otwarcie aplikacji, zmiana talii i przeglądanie kart nie wysyłają żadnych zapytań.
- Zakres pobierania talii to Main, Extra i Side Deck oraz karty rywala używane w testach: osiem handtrapów, Raigeki i Harpie’s Feather Duster. Dla talii Toon to 50 plików i około 1,3 MB.
- Do źródła trafia tylko numer karty w adresie pliku i nagłówek z nazwą aplikacji. Talia, linie i wyniki nie opuszczają komputera.
- Trzymamy się [zasad API YGOPRODeck](https://ygoprodeck.com/api-guide/): obrazki trzeba pobrać i przechowywać u siebie, hotlinkowanie jest zabronione, a limit to 20 zapytań na sekundę. Każdy plik pobieramy raz, po kolei, z przerwą 0,4 s między zapytaniami. Karty, których źródło nie ma, zapamiętujemy na 30 dni. Odpowiedź inna niż 200 lub 404 zatrzymuje pobieranie. Okno pokazuje postęp i przycisk „Przerwij”.
- Domyślnie pobieramy małe obrazki (około 30 KB). Pełne (150–200 KB) są opcją w oknie pobierania i służą tylko do podglądu w panelu karty. Wariantu przyciętego nie używamy, bo jest kilka razy cięższy od małego.
- Alternatywna grafika bez własnego pliku w źródle dostaje obrazek karty podstawowej.
- Aby usunąć pobrane pliki, zamknij aplikację i skasuj folder `images`.

Samo `studio.html` otwarte bez Node niczego nie pobiera. Przeglądarka nie może zapisać tych obrazków we własnej pamięci, bo serwer obrazków nie wysyła nagłówków CORS, a wyświetlanie ich wprost z cudzego serwera byłoby hotlinkowaniem. Zostają więc kafelki i własne pliki. Ilustracje i nazwy kart należą do ich właścicieli. Projekt jest nieoficjalny.

### Tekst kart z podziałem PSCT

Panel karty (i okno karty w pozostałych widokach) pokazuje angielski opis z wyróżnioną strukturą Problem-Solving Card Text. Każdy efekt jest osobnym blokiem, punkty ● i ①②③ są wcięte. Tło oznacza część efektu, podkreślenie i etykieta nad blokiem oznaczają kategorię. Jeden fragment może mieć kilka oznaczeń naraz, np. koszt z celem. W „Legenda PSCT” każdą pozycję można wyłączyć, a po najechaniu na fragment widać polskie wyjaśnienie.

| Oznaczenie | Wygląd | Co oznacza |
|---|---|---|
| Warunek | zielone tło, litera W | Część przed dwukropkiem: kiedy można aktywować efekt. |
| Koszt | czerwone tło, litera K | Część przed średnikiem: co robisz przy aktywacji. |
| Efekt | niebieskie tło, litera E | Reszta: co dzieje się przy rozpatrzeniu. |
| Spójnik kolejności | pogrubiona kursywa w ramce | „and”, „and if you do”, „also”, „then”, „also, after that”. |
| Hard once per turn ① | podwójne żółte podkreślenie | „You can only use this effect of … once per turn”, „You can only activate 1 … per turn”, także na Duel, Chain i Battle Phase. |
| Soft once per turn ◔ | kropkowane pomarańczowe | Samo „Once per turn:” i limity bez nazwy karty. |
| Ograniczenie / lock ⛔ | różowa linia nad i pod tekstem | „you cannot … for the rest of this turn”, „the turn you activate…”, „cannot … except …”. |
| Warunek przywołania ▲ | grube fioletowe | „Cannot be Normal Summoned/Set”, „Must (first) be … Summoned”, linia materiałów potwora z Extra Decku. |
| Efekt ciągły ∞ | cienkie przerywane szare | Zdanie bez dwukropka i średnika, które nie jest warunkiem przywołania ani ograniczeniem. |
| Cel ◎ | błękitne, pogrubiony tekst | Słowo „target” i wskazywany cel, także „that target”. |
| Quick Effect ⚡ | grube przerywane żółte | „(Quick Effect)”, „During either player's turn”. Pułapki i Quick-Play Spell dostają notkę o Spell Speed nad tekstem. |
| Trigger Effect ↯ | grube kropkowane zielone | „If …:” i „When …:” opisujące zdarzenie. |
| When… you can ⚠ | falowane pomarańczowe | Opcjonalny efekt „When …: You can”, czyli ryzyko missed timing. |

To nieoficjalna pomoc w czytaniu tekstu, nie orzeczenie rulingowe. Parser (`psct.js`) jest heurystyczny i działa na samym tekście oraz typie karty. Zdanie, którego nie umie sklasyfikować, zostawia bez koloru. Znane ograniczenia:

- Tekst sprzed PSCT (bez dwukropków i średników) nie dostaje podziału na warunek, koszt i efekt. Nad kartą pojawia się o tym informacja.
- „Trigger Effect” rozpoznajemy po początku warunku. „If you control…” traktujemy jako stan, nie zdarzenie. Warunek zaczynający się od fazy, np. „During your opponent's turn, if this card is destroyed:”, nie dostanie etykiety. Na pułapkach i przy pierwszej aktywacji zaklęcia etykiety nie stawiamy wcale.
- Zdanie zastępujące na zwykłym zaklęciu lub pułapce, np. „If … would be destroyed, you can banish this card instead”, zostaje bez koloru, tak samo „you can activate this card from your hand” i „Activate this card by…”.
- Na potworze każde nierozpoznane zdanie bez dwukropka liczy się jako efekt ciągły. Obejmuje to też zdania, które są raczej zasadą utrzymania, np. „You must pay 500 LP to declare an attack”.
- Ograniczenie musi mieć rozpoznawalny zwrot czasu lub „except”. Zdanie „neither player can target …, also they cannot be destroyed” oznaczamy w całości jako ograniczenie, choć druga część to ochrona.
- Spójnik „and” oznaczamy tylko przed rozpoznanym czasownikiem i w „and if you do”.

### Endboardy

- **W odtwarzaczu** nad planszą widać „Cel linii”, czyli pole końcowe wybranej linii, od pierwszego etapu. Karty, które już stoją na polu, mają obwódkę, pozostałe są przygaszone, a obok jest licznik „Na polu 2 z 5 kart celu”.
- **Endboardy tego otwarcia** to wszystkie różne pola końcowe znalezione dla wybranego startera lub pary, jako miniatury. Przy każdym jest liczba linii, najkrótsza droga (decyzje i etapy) oraz, jeśli talia ma ranking 1.2, wynik linii, odporność na handtrapy i miejsce. Kliknięcie endboardu zawęża listę linii do tych, które do niego prowadzą, i wczytuje najlepszą: najwyżej ocenioną w rankingu, a bez rankingu najkrótszą. Filtr wyłącza ponowne kliknięcie albo znacznik „Pole • … ✕” nad listą.
- **Zakładka „Endboardy”** grupuje identyczne pola z wielu otwarć. Pokazuje, ile linii i ile otwarć do nich prowadzi, z których otwarć najczęściej, najkrótszą drogę i wynik rankingu. Kolejność można zmienić na liczbę otwarć, liczbę kart lub wynik. „Pokaż linie” filtruje listę po lewej, „Odtwórz najlepszą” otwiera linię.
- **„Szukaj drogi do tego pola”** przy każdym endboardzie wskazuje to pole jako cel. Solver zwykle ocenia pole „tu i teraz” i gra dalej, na przykład zużywa mocnego potwora na materiał; tutaj metoda 1.3 szuka linii, która kończy na wskazanym polu (dodatkowe karty są dozwolone). W tym samym oknie cel można zmienić: usunąć kartę, dodać kartę z talii po nazwie (strefa: potwory, S/T, cmentarz, wygnane, ręka albo dowolna; odkryta lub zakryta) i ustawić „co najmniej N odkrytych potworów na polu”. Zakres to wszystkie otwarcia solo albo jedno wybrane, budżet od 16 do 768 rozgrywek na otwarcie. Wyniki są posortowane według zgodności: „cel osiągnięty” albo „Brakuje: …”, z liczbą decyzji; „Odtwórz” otwiera linię, „Zapisz linię w bibliotece” zapisuje ją jak linię własną z pochodzeniem „droga do wskazanego pola (cel)”. Każda linia jest odtwarzana kontrolnie w silniku. Wynik „brakuje” znaczy tylko, że w tym budżecie drogi nie znaleziono. Pomiar na `ars-magna.ydk` (cel: Mediclius the Extraordinary Power Patron odkryty i co najmniej 4 odkryte potwory): z 36 otwarć solo cel osiągnięto z 1 przy budżecie 24 (71 s) i z 2 przy budżecie 96 (ok. 5 min), w liniach po 95 i 167 decyzji; w 9 kolejnych Mediclius staje z 2–3 potworami.
- **Szukanie z par** w tym samym oknie: zakres „Pary ze wskazanymi kartami” (karty zaznaczane na liście Main Decku), „Pary • druga karta do najlepszych solo” (od 3 do 15 otwarć solo, które w poprzednim przebiegu były najbliżej celu, razy pozostałe karty; bez wyników solo najpierw liczone są otwarcia solo) albo „Wszystkie pary”, z liczbą otwarć i szacowanym czasem przed startem. Para dwóch kopii tej samej karty pojawia się tylko wtedy, gdy Main ma dwie kopie. Pary idą od najbardziej obiecujących (karty, które solo były najbliżej celu), na kilku wątkach, z paskiem postępu i ETA; otwarcia z osiągniętym celem widać na bieżąco, a przerwanie albo zamknięcie okna zachowuje dotychczasowe wyniki. „Linia-ziarno z biblioteki” wskazuje znaną linię (solvera albo własną) jako punkt wyjścia: w otwarciu z tą samą ręką solver zaczyna od niej, w parze z jej kartą prowadzi jej kroki, dopóki pasują. Wyniki mają filtr „Tylko otwarcia, z których cel jest osiągnięty” i podsumowanie („Cel osiągnięty z N z M par”, najczęściej potrzebne karty, najczęstsze braki). Ostatni cel, ustawienia i wyniki talii są pamiętane w przeglądarce i wracają po ponownym otwarciu okna. Pomiar na `ars-magna.ydk` dla tego samego celu Medicliusa (Node, kilka procesów): pary z 8 najlepszymi solo dają 0 z 257 przy budżecie 6 i 9 z 256 przy budżecie 24 (ok. 37 min pracy wątków, 4 min na 10 procesach; linie po 96–191 decyzji); pary z kartami Medius the Pure, Vidolium, Terminus i Ragged Records of Rites dają 0 z 137 przy budżecie 6 i 12 z 137 przy budżecie 24 (ok. 21 min pracy wątków; linie po 96–161 decyzji). Pozostałym parom prawie zawsze brakuje tylko liczby potworów (Mediclius stoi z 2–3). Z linią-ziarnem solvera dla Terminusa już budżet 6 osiąga cel z 3 z 35 par z Terminusem.
- **Warunki pola.** Część kart działa tylko przy określonym stanie pola. Licznik interakcji i wież sprawdza dziś trzy takie warunki: ile potworów wskazuje karta Link z efektami „based on the number of monsters it points to” (Mediclius the Extraordinary Power Patron: ● 2+ ochrona, ● 3 wygnanie wszystkiego; w strefie głównej jego strzałki ↙↓↘ nie wskazują żadnego potwora), ile potworów jest wzajemnie zlinkowanych (Firewall Dragon bez wzajemnego linku nic nie zwróci) i „if/while you control …” albo „N or more different Monster Types” u kart na polu (Artmage Diactorus, Dogmatika Fleurdelis). Efekt z niespełnionym warunkiem nie liczy się jako interakcja; w odtwarzaczu i na kaflach endboardów obok licznika widać znaczek „✓/✗ karta · wskazuje 2/3 potworów”. Strefy potworów są zapisywane w polu linii tylko przy takiej karcie Link, więc linie innych talii się nie zmieniają. Warunek „you control” w ręce (np. Tri-Brigade Mercourier) nie jest jeszcze sprawdzany. W „Szukaj drogi do tego pola” cel może zawierać warunek „karta wskazuje co najmniej N potworów” (z pola endboardu albo ustawiany w oknie); szukanie nagradza częściowe spełnienie, żeby nie zużywać ciał pod kartą na materiał. Pomiar na `ars-magna.ydk`: cel Mediclius + 4 potwory solo przy budżecie 96 osiągnięty z 4 z 36 otwarć (wcześniej 2), z par przy budżecie 24 z 15 ze 137 (wcześniej 12); cel „Mediclius wskazuje 3 potwory” z 4 z 36 solo i z 16 ze 137 par. **Wybór strefy.** Gdy w grze jest taka karta Link (stawiana albo już na polu), strefa potworów jest decyzją: pierwsza wolna strefa zostaje pierwszą opcją (zapisane linie odtwarzają się jak dotąd), a dalsze strefy pojawiają się tylko wtedy, gdy zmieniają układ wskazań; równoważne są scalane, więc zwykle są dwie opcje, np. „Strefa potworów 1 · wskazywana przez Mediclius … · Mediclius … wskaże 1 potwora” i „Strefa potworów 4 · niewskazywana przez Link”. Takie nazwy widać we „Własnym combo” i na liście stref w treningu. Solver gra strefę, w której karta wskazuje najwięcej potworów, i rozgałęzia się tylko na strefy równie dobre; linie talii bez takich kart się nie zmieniają. Pomiar po zmianie: cel „Mediclius wskazuje 3 potwory” solo z 5 z 36 otwarć, z par nadal z 16 ze 137, bez wzrostu czasu; domyślna strefa zwykle już jest najlepsza, a resztę ograniczają zasoby ręki i jedna Extra Monster Zone na gracza.

Identyczność pola liczymy jak w pozostałych analizach: ID kart, liczba kopii, strefa potworów lub S/T i zakrycie. Liczby dotyczą linii zapisanych w ograniczonym wyszukiwaniu (do pięciu pól na otwarcie: trzy z rankingu i do dwóch z najcięższym przywołaniem; wbudowane wyniki Toon zapisano z wcześniejszym limitem trzech pól), nie częstości w prawdziwej grze. We wbudowanej talii Toon jest 268 różnych pól w 1129 liniach. Najczęstsze to Evil Box, zakryty Toon Terror i Perfect Toon World: 130 linii ze 116 otwarć. Wyniki rankingu widać po otwarciu talii „Toon Tri-Brigade • ranking 1.2” z zakładki „Nauka”.

### Stół: statystyki nad kartami, podgląd stosów i odkryta ręka

**Statystyki nad kartami.** Każda odkryta karta na polu ma przy dolnej krawędzi strefy wąski pasek: ATK / DEF (dla Linka ATK i Link Rating) oraz poziom (★), rangę (R) albo Link Rating (L). W „Treningu z AI” i „Własnym combo” wartości pochodzą z bieżącego stanu silnika; wartość inna niż wydrukowana na karcie dostaje strzałkę ▲ albo ▼ i kolor, a podpowiedź i panel karty po kliknięciu podają oryginał („ATK 2000, oryginalnie 1900”). Dalsze znaczniki: `NEG` (efekty zanegowane), `C n` (liczniki), `M n` (materiały Xyz), `E n` (karty wyposażenia na potworze), `→M n` (strefa, którą wyposaża karta), `≠ATRYBUT` i `≠Typ` (zmieniony atrybut albo typ potwora). Pasek leży poziomo także przy karcie w obronie i przy kartach AI, a na wąskiej planszy pokazuje tylko wartość liczącą się w bieżącej pozycji (ATK w ataku, `/DEF` w obronie), chyba że druga jest zmieniona. Zakryte karty nie mają paska. Odtwarzacz linii pokazuje wartości z bazy kart bez wyróżnień, bo zapisany etap linii nie przechowuje bieżących statystyk. Silnik nie podaje bieżącego rodzaju karty (flaga TYPE nie działa w ocgcore-wasm 0.1.7), więc zmiana typu karty (np. utrata statusu Tuner) nie jest pokazywana.

**Podgląd stosów.** Kliknięcie EXTRA, GY albo OUT otwiera listę kart z miniaturami i nazwami; kliknięcie karty pokazuje pod listą jej panel z tekstem PSCT. Karty, które silnik pozwala w tej chwili przywołać albo użyć, mają ramkę i dopisek „✓ można teraz przywołać” (z bieżących legalnych opcji), a sam stos żółtą ramkę. W „Treningu z AI” Twój Extra Deck jest dla Ciebie jawny. Extra Deck AI jest niejawny: podgląd podaje liczbę kart i tylko te karty, które AI już ujawniło w tej grze (wyszły z Extra Decku odkryte na pole, na cmentarz albo do odkrytych wygnanych). Cmentarz i odkryte wygnane AI są jawne.

**Odkryta ręka.** Gdy efekt każe stronie grać z odkrytą ręką (na przykład Mind Scan przy karcie „Toon”), silnik oznacza jej karty jako jawne i widok pokazuje je dokładnie tak długo: ręka AI zamienia się z rewersów w odkryte karty z nagłówkiem „RĘKA AI · n · ODKRYTA”, także dla kart dobranych później, a po zejściu efektu znów widać same rewersy. Ten sam efekt pozwala oglądać zakryte karty AI na polu (kafelek w paski). Karta pokazana jednorazowo (komunikat silnika o pokazaniu karty) dostaje wpis w przebiegu „AI pokazuje kartę z ręki · …” i znacznik „WIDZIANA”, dopóki nie opuści ręki albo ręka nie zostanie przetasowana. Skróty przy deklaracji nazwy uwzględniają jawną rękę AI. Symetrycznie: gdy taki efekt ma AI, nad Twoją ręką pojawia się „Twoja ręka jest odkryta” i tylko wtedy AI bierze Twoje karty z ręki pod uwagę (w symulacjach odpowiedzi, przy wyborze celu i przy deklaracji nazwy). Nie ma tu reguły pod konkretną kartę; decyduje flaga jawności z silnika. Efekt zaczyna działać dopiero po rozpatrzeniu aktywacji karty, więc w oknie deklaracji nazwy z tego samego łańcucha ręka jest jeszcze zakryta.

## Własne combo: linia wprowadzona ręcznie

Solver nie zawsze sam znajdzie długie combo, które znasz, bo kilka wczesnych wyborów wygląda pojedynczo na stratę. Zakładka „Własne combo” (grupa TALIA) pozwala wprowadzić taką linię samodzielnie. Działa także w samym `studio.html`, bez Node.

1. Wybierz talię z biblioteki i otwórz „Własne combo”. Kliknij od 1 do 5 kart Main Decku jako rękę startową. Ręka składa się tylko z tych kart, bez dobierania do pięciu, na tej samej kolejności talii i tym samym ziarnie co otwarcia solvera, więc linię da się porównać z liniami znalezionymi automatycznie.
2. „Zacznij prowadzić linię”. Przy każdej decyzji silnika widzisz planszę i listę legalnych opcji z opisem efektu, strefy i ogniwa łańcucha (te same opisy co w przebiegu combo). Karty z żółtą ramką mają legalną opcję: kliknięcie karty pokazuje jej tekst i zawęża listę do opcji tej karty. Wybory z jedną możliwością (pasy, strefa, jedyny cel) silnik wykonuje sam i oznacza w przebiegu jako „auto”. Rywal pasuje.
3. „← Cofnij decyzję” zdejmuje ostatni twój wybór, „↩ Wróć tutaj” przy kroku w przebiegu wraca do stanu sprzed tej decyzji, „Od początku” zaczyna linię od nowa. Każdy powrót odtwarza w silniku cały wcześniejszy zapis od początku.
4. „Zakończ linię tutaj” jest dostępne w każdej swobodnej decyzji Main Phase 1 po co najmniej jednej akcji. Silnik odtwarza wtedy linię kontrolnie od początku i zapisuje ją w bibliotece talii w tym samym formacie co linie solvera, z pochodzeniem „wprowadzona ręcznie” (filtr „Własne” na liście linii). Linia działa w odtwarzaczu, treningu, drzewie, endboardach, analizie i teście handtrapów, strategii, próbach odporności i eksportach. „Zakończ turę (End Phase)” (w tej samej swobodnej decyzji) dopisuje do linii krok przejścia do End Phase: efekty End Phase wybierasz potem jak zwykłe kroki (pytanie o efekt, łańcuch, wybór karty, opcja, strefa i pozycja), a po ostatniej decyzji plansza pokazuje pole po End Phase. Taka linia zapisuje się w formacie linii „do końca tury” (pole `end`), z etapem „END PHASE” w odtwarzaczu i ostatnim etapem „WYNIK PO END PHASE”. „Zakończ linię tutaj” działa także w trakcie End Phase: pozostałe decyzje silnik dogrywa wtedy odmową (pas, „Nie”, pierwsza opcja wyboru obowiązkowego). Cofnięcie przed krok przejścia wraca do Main Phase 1.
5. „Szukaj wariantów wokół tej linii” (w nagłówku linii i na liście linii ręcznych) uruchamia metodę 1.3 z twoją linią jako pierwszą rozgrywką. Solver otwiera jej decyzje od końca i szuka lepszych zakończeń oraz krótszych dróg do tego samego pola. Linie z wyższą oceną pola (interakcje i wieże) albo krótsze przy tym samym polu trafiają do biblioteki jako osobne linie z odnośnikiem do linii źródłowej. Budżet od 16 do 384 rozgrywek, z paskiem postępu.
6. „Eksport JSON” zapisuje rękę, wybory i etykiety etapów, a przy linii do końca tury także pole `end`; eksport listy (JSON, wersja 2) dodaje przy takiej linii `end` i `endMove`, a jej polem kontrolnym jest pole po End Phase. Import pliku, listy i prowadzenie z tekstu (krok „End Phase: …” albo przycisk) zachowują End Phase; pliki bez `end` działają jak dotąd. „Wczytaj plik linii” przyjmuje taki plik (wklejony lub z dysku), odtwarza go w silniku na bieżącej talii i odrzuca zapis, który do niej nie pasuje.

Ograniczenia:

- Opisów combo zwykłym tekstem aplikacja nie czyta. Import przyjmuje tylko plik JSON z eksportu.
- Dostępne są te same decyzje co w liniach solvera: Main Phase 1 pierwszej tury i jej End Phase (bez Battle Phase i bez tury rywala), bez zakrywania potworów, z uproszczonym wyborem strefy i pozycji, do 512 decyzji w linii. Przy wyborze kilku kart lista opcji ma najwyżej 48 zestawów; gdy jest ich więcej (np. „wyślij 3 karty z 24”), pod listą jest pole „Inny zestaw zaznacz tutaj karta po karcie” gdy kandydatów jest najwyżej 29. Taki zestaw zapisuje się w picks jako liczba ujemna (minus maska bitowa indeksów kart), jak deklaracja nazwy; solver widzi nadal pierwsze 48 zestawów.
- Przykładowa talia Toon Tri-Brigade jest tylko do odczytu, więc linie ręczne trafiają do jej kopii „… • własne combo” razem z liniami solvera z tego samego otwarcia.
- Ranking w zakładce „Nauka” powstaje w kolejce. Zadanie „Ranking linii” dołącza automatycznie do 12 linii ręcznych wybranej talii; do istniejącego rankingu linia nie jest dopisywana. Dla rąk 3–5 kart ranking liczy szansę na całą rękę, a filtry „Solo” i „Pary” ich nie obejmują. Porównanie z polami solo dotyczy tylko par.
- „Szukaj wariantów” działa w przeglądarce (także w aplikacji z kolejką), nie jako zadanie kolejki. Ocena pola to szacunek z tekstu kart, a mały budżet sprawdza tylko decyzje najbliżej końca linii.

### Przykład: talia Memento i comba z poradnika

`memento.ydk` to talia Memento użytkownika (Lucky, https://cardcluster.com/deck/5N1yLj), bez zmian: 40 Main, 15 Extra, przechodzi zwykłą kontrolę importu (pula TCG, limity, lista 2026.10 TCG).

`memento-combos.json` to lista do importu we „Własnym combo” (wybierz talię Memento, „Wczytaj listę combo lub jedną linię”). Ma 10 linii z zakładek „Combos” poradnika „Introduction to Mementotlan” (Biggstarr, https://www.masterduelmeta.com/articles/guides/memento-biggstarr, Master Duel, aktualizacja 13.04.2025), poprowadzonych w silniku krok po kroku na tej talii: Angwitch, Tatsunoo, Goblin, Anti-Bystials (Dark Blade), Mulcharmy Purulia ×2, Mulcharmy Fuwalos, Mulcharmy Meowls ×2 i Droll. Źródło jest w pierwszej notatce każdej linii. Handtrapy rywala z nazw zakładek nie są grane (linie solo). Karty zakazane w TCG są pominięte: Tatsunoo bez Cross-Sheep i Apollousy, Angwitch kończy na Linkuriboh + S:P zamiast Apollousy. Brak linii, w których Cross-Sheep jest w środku combo (Angwitch „Extending”, Mace+Name, Sheep+Name, Droll z Bone Party), linii wymagającej Bystiala rywala i zakładki Engraver (odsyła do zewnętrznego arkusza). Wybór „wyślij 3 karty” Creation King ma na tej talii 33–37 kandydatów; „Własne combo” pozwala zaznaczyć dowolny zestaw z najwyżej 48 kart. Pola linii mają 1–3 interakcje; solver 1.3 z budżetem 12 na otwarciach solo tej talii dochodzi najwyżej do 2.

### Animacje ruchu kart

We „Własnym combo” i w „Treningu z AI” karta przelatuje po planszy ze strefy źródłowej do docelowej: przywołanie, wyszukanie, wysłanie na cmentarz, wygnanie, poświęcenie, odrzucenie, zakrycie karty. Miejsce lądowania dostaje krótki akcent w kolorze czynności, aktywowana karta podświetlenie, a obok pojawia się podpis tymi samymi słowami co w przebiegu. Ruchy pochodzą ze zdarzeń silnika, a plansza po animacji zawsze pokazuje stan z danych. Kliknięcie kolejnej opcji, „Krok” albo zmiana rozmiaru okna od razu kończy trwającą animację; „Odtwarzaj do następnego okna” czeka na koniec animacji kroku. Ukryte karty AI lecą jako rewers, bez nazwy.

Prędkość ustawia lista „ANIMACJE” pod planszą: wyłączone, szybko, normalnie, wolno. Wybór jest zapamiętany w przeglądarce. Przy systemowym ustawieniu ograniczenia ruchu domyślnie jest „wyłączone”.

Odtwarzacz linii używa tego samego planu ruchów (z notatek kroków): animuje się tylko krok o jeden etap naprzód („Dalej →”, „▶ Odtwórz”). Krok wstecz, skok o kilka etapów i przeciąganie suwaka zmieniają planszę od razu, bez kolejki zaległych animacji; dźwięk gra razem z taktem animacji.

Przywołanie Fusion, Synchro, Xyz, Link, Ritual i Contact Fusion: materiały zlatują ze swoich stref do strefy nowego potwora i tam znikają, potwór pojawia się z krótkim rozbłyskiem, a dopiero potem materiały trafiają na cmentarz albo do wygnania (Xyz: pod potwora); całość trwa około 700 ms. Przy własnym Link Summon w treningu materiały czekają przygaszone na swoich strefach, dopóki nie wybierzesz strefy. Czas myślenia AI nie obejmuje animacji.

Potwory Link mają strzałki na krawędziach karty; strzałka wskazująca zajętą strefę świeci. Działa to także w Extra Monster Zone obu stron (karta rywala jest obrócona), a Link Summon ma krótki rozbłysk strzałek.

Ograniczenia: pozostałe widoki nie mają animacji ruchu.

### Dźwięki

Zagrania na planszy mają krótkie, ciche dźwięki (40–180 ms, niskie i średnie tony, bez muzyki): położenie i przywołanie karty, pełniejszy dźwięk przywołania z Extra Decku, aktywacja, cmentarz, wygnanie, dobranie i karta do ręki, tasowanie, atak, obrażenia i wzrost LP, negacja, początek tury oraz nieco dłuższy akord wygranej albo przegranej. Grają w „Treningu z AI” i „Własnym combo” razem z animacją (także przy animacjach wyłączonych), w odtwarzaczu linii przy kroku naprzód oraz w „Treningu” i „Quizie Toon” przy poprawnej i błędnej odpowiedzi. Wiele zdarzeń naraz daje jeden dźwięk, a szybkie przewijanie najwyżej kilka na sekundę. Brzmienia powstają w przeglądarce (Web Audio API), bez plików audio, więc działają też offline. Przycisk głośnika w nagłówku wycisza je jednym kliknięciem, a strzałka obok otwiera suwak głośności (domyślnie 22%) i przełącznik cichego sygnału po zakończeniu zadania z kolejki, gdy karta jest w tle. Wybór jest zapamiętany w przeglądarce. Dźwięk zaczyna działać po pierwszym kliknięciu albo klawiszu na stronie (zasada przeglądarek); ustawienie ograniczenia ruchu go nie wyłącza.

### Deklaracja nazwy karty, typu i atrybutu

Gdy efekt każe zadeklarować nazwę karty (na przykład Mind Scan), „Własne combo” i „Trening z AI” zatrzymują się na tym pytaniu. Pole „Nazwa karty z całej bazy” szuka po fragmencie nazwy we wszystkich kartach bazy i pokazuje tylko te, które filtr silnika dopuszcza dla tego efektu (Mind Scan: bez potworów Normalnych i bez kart aktywowanych w tym samym łańcuchu). Strzałki w górę i w dół chodzą po liście, Enter deklaruje, Escape czyści listę. Nad polem są skróty do jawnych kart przeciwnika: odkrytych na polu, z cmentarza, z odkrytych wygnanych, a w treningu także kart AI aktywowanych wcześniej w tej grze. We „Własnym combo” pierwsza opcja to dotychczasowy wybór domyślny solvera. Wybrana nazwa jest w przebiegu jako „Zadeklaruj nazwę · …”. W zapisie linii (picks) ma postać liczby ujemnej, minus kod karty, więc eksport, import i odtwarzacz oddają tę samą nazwę, a starsze linie znaczą to samo co dotąd. AI deklaruje kartę, którą najczęściej widziało u przeciwnika (pole, cmentarz, aktywacje), a gdy nic nie widziało, kartę odpowiadającą z ręki z własnej talii; nie czyta ręki ani zakrytych kart. Solver przy pasującym przeciwniku zostaje przy wyborze domyślnym. Deklaracja typu potwora i atrybutu ma listę dostępnych wartości zamiast odpowiedzi domyślnej.

## Edytor talii

Zakładka „Edytor talii” (grupa TALIA) pozwala zbudować talię od zera albo poprawić talię z biblioteki bez wychodzenia z aplikacji. Działa tak samo w samym `studio.html` i w aplikacji z kolejką: baza kart i lista TCG są w stronie, nic nie jest pobierane z sieci.

Wejścia: zakładka „Edytor talii”, przycisk „Edytuj” obok wyboru talii, „Edytuj talię” i „Nowa talia” w oknie „Zarządzaj”, „Nowa talia w edytorze” w oknie „Importuj YDK” oraz „Edytuj kopię” pod każdym kaflem talii wbudowanej. Ekran startowy edytora pokazuje talie z biblioteki, talie wbudowane i szkice.

- **Wyszukiwarka (po lewej).** Cała baza kart aplikacji: nazwa (fragment, bez wielkości liter, kilka słów w dowolnej kolejności), tekst efektu, rodzaj karty z podtypami, atrybut, typ potwora, poziom / ranga / wartość Link, zakresy ATK i DEF, archetyp oraz sortowanie po nazwie, poziomie, ATK albo DEF. Przełącznik „Tylko legalne w TCG” jest domyślnie włączony; po wyłączeniu widać też karty zakazane, wydane tylko w OCG i zapowiedzi, ze znaczkiem na kafelku. Wyniki są stronicowane po 48. Kafelek pokazuje obrazek z pamięci podręcznej aplikacji, a gdy go nie ma (także w wersji plikowej), nazwę i typ karty.
- **Talia (pośrodku).** Sekcje Main, Extra i Side z licznikami, liczba potworów, zaklęć i pułapek, krzywa poziomów potworów z Main Decku oraz lista problemów z nazwą karty i powodem. „Sortuj” układa potwory, zaklęcia i pułapki, a w Extra Decku Fusion, Synchro, Xyz i Link.
- **Karta (po prawej).** Tekst z podziałem PSCT, status na liście TCG (bez ograniczeń, limit 2, limit 1, zakazana, poza pulą) i liczba kopii w talii z podziałem na sekcje.
- **Sterowanie.** Klik albo Enter dodaje kartę, prawy klik albo Delete usuwa kopię, strzałki przechodzą po kafelkach, Ctrl+Z cofa, Ctrl+Y ponawia. Myszą można przeciągać karty z wyników do sekcji, między sekcjami i w obrębie sekcji; karta z talii upuszczona na wyniki znika z talii. To ten sam mechanizm przeciągania co w „Treningu z AI”. Na ekranie dotykowym przesunięcie palcem przewija listy, więc do przenoszenia służą przyciski w panelu karty („＋ Side”, „→ Side Deck”). Poniżej 1180 px szerokości panele są zakładkami „Szukaj”, „Talia” i „Karta”.

Kontrola jest ta sama co przy imporcie YDK i trzyma się TCG bez wyjątków: pula kart TCG, lista zakazanych i limitowanych (1, 2 albo 3 kopie według aktualnej listy), wspólny limit kopii w Main + Extra + Side, rozmiary Main 40–60, Extra 0–15 i Side 0–15, potwory Fusion, Synchro, Xyz i Link tylko w Extra Decku. Karty, której nie wolno dodać, edytor nie dodaje i podaje powód (na przykład „zakazana na liście 2026.10 TCG” albo „najwyżej 3 kopie”). Problemy mogą przyjść z importu YDK; wtedy są na liście nad talią.

- **Zapis.** „Zapisz” zapisuje talię w bibliotece aplikacji (ta sama biblioteka w wersji plikowej i w aplikacji z kolejką). „Zapisz jako kopię” tworzy nową pozycję, a poprzednia zostaje bez zmian. Talii z problemami nie da się zapisać jako gotowej do analizy; „Zapisz szkic” odkłada ją w edytorze, poza biblioteką. Przy wyjściu z niezapisanymi zmianami aplikacja pyta o potwierdzenie.
- **YDK.** „Eksportuj YDK” zapisuje plik z nagłówkiem `#created by …`, jeśli talia go miała. „Importuj YDK do edytora” podmienia listę kart w edytorze; „Cofnij” przywraca poprzednią.
- **Talie wbudowane.** Talia wbudowana i przykładowa Toon Tri-Brigade otwierają się jako kopia („Memento (kopia)”) z własnymi kopiami linii i combo. Oryginał i pliki `presets/*.lines.json` nigdy się nie zmieniają.
- **Linie po zmianie talii.** Po zapisie edytor sprawdza każdą linię solvera i każde własne combo talii. Linia, która używa karty usuniętej z talii albo większej liczby kopii, niż talia ma, zostaje oznaczona jako „nieaktualna po zmianie talii”: nie bierze udziału w szukaniu, rankingu ani w bibliotece AI, ale nie jest kasowana i wraca, gdy karta wróci. Podsumowanie po zapisie podaje liczby („Zachowano 20 linii, nieaktualnych 19”) i listę braków; liczbę nieaktualnych linii pokazuje też okno „Zarządzaj”.
- **Analiza.** „Analizuj talię” w edytorze i „Analizuj ponownie” przy talii zapisanej w edytorze dołączają nowe linie i otwarcia do tej samej pozycji biblioteki, więc własne combo oraz linie zachowane i nieaktualne zostają razem. Zapisana talia działa wszędzie jak zaimportowana: analiza, „Własne combo”, „Trening z AI” po obu stronach stołu i test 5 kart.

Ograniczenie: linia jest uznawana za aktualną na podstawie kart, których używa. Zapis decyzji linii powstał dla poprzedniej listy, więc po większej zmianie talii warto uruchomić analizę ponownie.

Logika bez interfejsu jest w `deck-editor.js`, widok w `studio-editor.js`, testy w `deck-editor.test.js` (wchodzą w `npm test`).

## Talie wbudowane

Część talii jest wbudowana w aplikację razem z gotowymi liniami solvera i własnymi combo. Przycisk „Talie wbudowane” w nagłówku i sekcja o tej samej nazwie w oknie „Importuj YDK” pokazują kafle: nazwę, krótki opis i styl gry, zalecaną metodę szukania, liczbę własnych combo i linii solvera. Kliknięcie kafla wczytuje talię od razu, bez liczenia i bez importowania plików. Działa to w samym `studio.html` (dane są w stronie, nic nie jest pobierane z sieci) i w aplikacji z kolejką. Dalej talia działa jak zaimportowana: lista linii z filtrami Solver i Własne, endboardy, odtwarzacz, trening linii, ranking, Trening z AI, „Szukaj wariantów” i dalsze szukanie, które dopisuje linie.

| Talia | Plik | Styl | Zalecana metoda | Własne combo | Linie solvera |
|---|---|---|---|---|---|
| Memento | `memento.ydk` | combo | 1.3 • pogłębianie | 10 (`memento-combos.json`) | 29 |
| Toon FTK | `toon-ftk.ydk` | FTK | 1.3 • FTK / obrażenia | 1 (`toon-ftk-8000.json`) | 73 |
| Branded | `branded.ydk` | combo | 1.3 • do końca tury | — | 79 |
| Unchained | `unchained.ydk` | gra w turze rywala | 1.3 • przez turę rywala (Ancient Rules) | — | 56 |
| Cyber Dragon | `cyber-dragon.ydk` | OTK jako drugi | 1.3 • OTK jako drugi (1 potwór) | — | 77 |
| Skull Servant | `skull-servant.ydk` | OTK jako drugi | 1.3 • OTK jako drugi (1 potwór) | — | 75 |
| Toon Tri-Brigade | `toon.ydk` | combo / kontrola | 1.3 • pogłębianie | — | 74 |
| Ars Magna | `ars-magna.ydk` | combo | 1.3 • pogłębianie | — | 71 |

Wszystkie przechodzą zwykłą kontrolę importu (pula TCG, limity kopii, lista 2026.10 TCG), a własne combo z pakietów tę samą kontrolę co import listy combo; na liście linii mają znaczek „Własne”. Linie solvera to otwarcia solo liczone metodą 1.3 z budżetem 12 i zalecaną metodą talii, do pięciu linii na otwarcie i metodę (jak w analizie w aplikacji).

- **Twoje dane zostają.** Gdy masz już tę talię w bibliotece (wcześniej wczytaną albo zaimportowaną z identyczną listą), wczytanie talii wbudowanej dokłada do niej tylko brakujące linie i otwarcia. To samo pole z tych samych kart startowych to jedna pozycja, a własne combo z tymi samymi wyborami nie powtarza się. Nic nie jest usuwane ani podmieniane. „Zarządzaj” → „Przywróć wbudowane linie” robi to samo dla wybranej talii.
- **Trening z AI.** Lista „Talia AI” zawiera także talie wbudowane („Wbudowana • …”); wybór wczytuje talię z jej liniami i combo jako biblioteką AI. AI nadal nie widzi Twojej ręki ani zakrytych kart.
- **Nieaktualne linie.** Plik linii zapisuje wersję formatu i odcisk listy talii oraz bazy kart (dane i skrypty kart talii, wspólne skrypty silnika, lista TCG, wersja ocgcore-wasm). Gdy coś z tego się zmieni, aplikacja pomija gotowe linie z komunikatem, wczytuje samą talię i importuje pakiet combo w silniku. Linie odtworzy `npm run build:presets`.

Dodanie kolejnej talii:

1. Plik YDK w repozytorium (nagłówek `#created by …` zostaje bez zmian) i opcjonalnie pakiet własnych combo: lista combo JSON w wersji 2 z eksportu „Własnego combo”.
2. Wpis w `presets/index.json`: `id` (małe litery, cyfry, myślnik), `name`, `description`, `style`, `ydk`, opcjonalnie `combos`, `lines` (`presets/<id>.lines.json`), `method` (`deep`, `end`, `burn`, `battle` z polem `battle`: `empty`/`one`/`two`, albo `rival` z polem `rival`: `special`/`summon`) i `source`.
3. `npm run build:presets` (albo `npm run build:presets -- <id>`), potem `npm run build:desktop`, żeby dane trafiły do `studio.html`. Każda talia liczy się w osobnym procesie; dla tych ośmiu to od 25 do 60 s na talię. Wynik nie zależy od zegara ani liczby procesów, więc kolejne uruchomienie daje te same pliki. Talia lub pakiet, które nie przechodzą kontroli TCG, zatrzymują skrypt z nazwą karty.

Rozmiar: osiem plików linii zajmuje około 3,2 MB w repozytorium i około 280 KB w `studio.html` (skompresowane).

## Trening z AI (wersja wstępna)

[Otwórz stół treningowy](studio.html#trening). W Desktop uruchom Start.cmd lub Start.sh i otwórz „Trening z AI”. Przycisk „Pobierz grafiki obu talii” korzysta z kart obu wybranych talii, z usunięciem duplikatów. W wersji plikowej można wczytać grafiki z dysku.

**Zagranie z ręki.** Przeciągnij kartę na podświetloną strefę myszą albo palcem. Wybierz zagranie w oknie pośrodku stołu. Upuszczenie poza podświetleniem nie wykonuje ruchu. Program wykorzysta wybrane miejsce, gdy silnik bezpośrednio po zagraniu zapyta o strefę i udostępni wskazaną pozycję. Przy dodatkowych pytaniach, np. o materiały, wybierz strefę osobno. Aktywacja efektu potwora z ręki nie musi oznaczać przywołania. Nadal można klikać karty i używać listy akcji.

**Atak w Battle Phase.** Przeciągnij swojego potwora na podświetloną kartę AI (również zakrytą) lub na licznik LP przeciwnika, jeśli atak bezpośredni jest dozwolony. Gdy strzałka zmieni kolor na czerwony, puść przycisk myszy albo oderwij palec, żeby zadeklarować atak. Esc lub puszczenie poza celem anuluje gest. Nadal możesz kliknąć kartę i wybrać atak z menu. Zobacz [atak na potwora](docs/ui-ux/atak.png) i [atak bezpośredni](docs/ui-ux/atak-lp.png).

**Okna decyzji.** Opisy efektów pochodzą z bazy kart i podpowiedzi silnika. „Pokaż stół” zamyka okno bez udzielenia odpowiedzi. „Pokaż wybór” otwiera je ponownie. Wybór strefy i deklaracja nazwy pozostają bezpośrednio przy stole.

| Sterowanie | Działanie |
| --- | --- |
| 1–9 | Wybór aktywnej karty na odpowiednim miejscu w ręce |
| ↑ / ↓ i Enter | Wybór i zatwierdzenie akcji w menu karty |
| Spacja | Pas w aktualnym oknie łańcucha, jeśli silnik na to pozwala |
| Esc | Anulowanie przeciągania lub zamknięcie menu bądź okna |
| Prawy przycisk myszy | Zamknięcie menu karty |

**Łańcuch.** Przełącznik jest dostępny przed rozdaniem i podczas gry. „Wszystkie” to ustawienie początkowe. Pokazuje każdą reakcję, którą udostępnia silnik. „Auto” pasuje przy opcjonalnej odpowiedzi na Twoje ostatnie ogniwo. „Ignoruj” automatycznie pasuje we wszystkich opcjonalnych pytaniach o dołączenie do łańcucha. Zmiana trybu dotyczy również bieżącego okna. Obowiązkowe efekty, wybór celu, kosztu i osobne pytania tak/nie nadal wymagają decyzji.

Szybkość animacji i ich wyłączenie są dostępne w „Animacje i szczegóły rozdania”. Dodatkowe efekty świetlne są wyłączone przy systemowym ograniczeniu ruchu.

Zakładka „Trening z AI” (grupa TALIA) to narzędzie treningowe: grasz swoją talią pełny pojedynek przeciw AI, które pilotuje inną talię z biblioteki. Wybierz talię AI, swoją talię (z biblioteki albo plik YDK), kto zaczyna, strategię AI, poziom przeszukiwania i ziarno rozdania, potem kliknij „Start”. Obie strony dobierają po 5 kart. Talie są tasowane z ziarna (mieszanie ziarna i tasowanie Fishera–Yatesa), więc to samo ziarno daje to samo rozdanie na każdym komputerze, a sąsiednie ziarna dają niezależne ręce; od tej wersji to samo ziarno daje inne rozdanie niż w wersjach wcześniejszych, w których pierwsza karta ręki AI powtarzała się dla większości małych ziaren. Gra toczy się tura po turze do LP 0, braku kart do dobrania, poddania przyciskiem „Poddaj się” (z potwierdzeniem) albo limitu 40 tur, po którym kończy się bez rozstrzygnięcia.

**Kto zaczyna.** „Losuj z ziarna” (domyślnie), „Zaczynam ja” albo „Zaczyna AI”. Losowanie wynika wyłącznie z ziarna, więc to samo ziarno daje ten sam wynik; ekran „Rozdanie gotowe” pokazuje go przed pierwszą decyzją. Zaczynający gra turę 1 bez dobierania i bez Battle Phase. Gdy zaczynasz Ty, AI ma w Twojej turze 1 okna reakcji (handtrapy z ręki), a potem gra turę 2 z dobraniem i walką przeciw Twojemu polu. Silnik zawsze daje turę 1 pierwszej stronie, więc w tym układzie AI siedzi w silniku na drugim miejscu, a trening odbija strony w komunikatach.

**Twoje tury.** Wybierasz z listy legalnych opcji silnika albo klikasz kartę na planszy (żółta ramka), co zawęża listę do tej karty: Normal Summon i Set potwora, przywołania specjalne, zakrywanie i aktywacja Spell/Trap, efekty, zmiana pozycji, Battle Phase, atak z wyborem celu albo bezpośredni, Main Phase 2, koniec tury i odrzucanie do limitu ręki. Gdy silnik pyta o strefę, wybierasz ją z listy albo klikasz wolną strefę (także Extra Monster Zone). Pasek nad planszą pokazuje numer tury, czyja to tura, fazę i LP obu stron.

**Tury AI.** Turę budowania pola (pierwszą własną i każdą późniejszą, w której AI ma na polu najwyżej jedną kartę) AI zaczyna od planu na całej ręce. W kopiach pojedynku składa łańcuch tak, jak budowałoby pole krok po kroku (najlepsza linia z biblioteki dla ręki, kolejne linie dla pozostałych kart, przeszukiwania od końca), a resztę budżetu planu wydaje na przeszukiwanie całej tury metodą 1.3, w którym ten łańcuch jest pierwszą rozgrywką, więc wynik nie jest gorszy od łańcucha. Plan to jedna sekwencja grana od początku do końca; własne i importowane combo zostaje na jej czele, gdy daje porównywalną ocenę. Budżet planu to najwyżej 70% limitu myślenia tury (3,6, 4,6 albo 6,3 s zależnie od poziomu). Podczas planowania widać „AI planuje turę…” z tym limitem, a w przebiegu wpis „AI planuje turę na całej ręce • plan: N decyzji” z czasem myślenia. Gdy odpowiesz w turze AI (handtrap, negacja), AI przelicza plan od bieżącego stanu w pozostałym budżecie („AI przelicza plan tury po Twojej odpowiedzi”) i gra dalej. Po turze AI wpis „Pole AI po turze” podaje „pole: N interakcji” i „plan tury: wykonano X z Y decyzji”; ten sam licznik widać w trakcie tury nad planszą. Po planie i w pozostałych turach AI gra w trzech krokach, tych samych dla każdej talii:

1. Linie z biblioteki talii (własne i importowane przed liniami solvera), dopasowane elastycznie i sprawdzone w kopii pojedynku: AI rozgrywa do sześciu kandydatek na próbę, bierze tę, po której ocena pojedynku jest najwyższa, gra ją do miejsca, w którym ocena była najwyższa, i odrzuca linie, które nie poprawiają bieżącego stanu. Dopasowanie: linia nie musi pasować do ręki ani zaczynać się od pierwszego kroku. Wystarczy, że któraś jej czynność jest teraz legalna, także z kartą w innej strefie niż przy nagraniu. Kroki, których nie da się już wykonać (na przykład karta jest już na polu), są pomijane, a po kroku nielegalnym AI próbuje dalszych kroków tej samej linii, zanim z niej zejdzie.
2. Przeszukiwanie od bieżącego stanu metodą 1.3 (pełne rozgrywki do końca Main Phase), gdy żadna linia nie pasuje albo linia się skończyła, także w turze 1 bez pasującej linii. Silnik nie umie skopiować stanu, więc każda rozgrywka to nowy pojedynek z tym samym ziarnem, który dostaje wszystkie dotychczasowe odpowiedzi i gra dalej; koszt rośnie z długością gry. Poziom „Szybki”, „Normalny” albo „Głęboki” to limit 12, 32 albo 64 rozgrywek na pierwsze przeszukiwanie w turze (kolejne mają połowę) i twardy limit czasu myślenia AI na turę (5,2, 6,5 albo 9 s). Do limitu liczy się wyłącznie czas decyzji AI: animacje, pauzy odtwarzania i czekanie na Twoją odpowiedź go nie zużywają. Najlepsza sekwencja jest zagrywana tylko wtedy, gdy ocena jest wyższa niż dla bieżącego stanu. Po zagranej linii albo sekwencji AI wraca do kroku 1 i powtarza oba kroki, dopóki coś poprawia ocenę (najwyżej 400 decyzji na turę). Po turze AI w przebiegu pojawia się wpis z liczbą interakcji jego pola.
3. Polityka: zakrycie pułapek i quick-play, obrona (Set potwora, przejście do pozycji obronnej), Battle Phase i koniec tury.
4. End Phase własnej tury: AI sprawdza w kopiach pojedynku swoje efekty opcjonalne (pytanie o efekt, nieobowiązkowy łańcuch z listą efektów oraz wybory kart, opcji, stref i pozycji, które po nich następują). Punktem odniesienia jest odmowa wszystkiego; kolejne warianty to odstępstwa od niej, w limicie rozgrywek poziomu (12, 32 albo 64) i pozostałego czasu myślenia tury, z którego 0,4 s jest zostawione na End Phase. AI gra wariant o najwyższej ocenie pojedynku po turze, a gdy ocena nie rośnie, odmawia. Linia z biblioteki zapisana „do końca tury” (solvera albo własna) jest odtwarzana razem z jej decyzjami End Phase, o ile pasują i nie dają gorszej oceny niż odmowa; przegląd wypiera je dopiero przy wyraźnie lepszej ocenie. W kopiach gracz pasuje, a ocena widzi tylko jawne karty. Przebieg pokazuje te decyzje jak inne ruchy AI, ze znacznikiem „End Phase”.

Ocena stanu dotyczy pojedynku, nie samego pola: interakcje i wieże własnego pola, LP obu stron, Twoje odkryte potwory (ATK) i znane interakcje na odkrytych kartach, liczba Twoich zakrytych kart (bez wiedzy, czym są), przewaga kart, zabójstwo i obrona. Jeśli suma legalnych ataków wystarcza na Twoje LP, AI atakuje wszystkim. Jeśli Twoje odkryte potwory zadałyby w następnej turze obrażenia zabijające AI, taki stan dostaje karę większą niż każda wartość pola, więc AI wybiera sekwencję, która usuwa lub blokuje, zakrywa potwora zamiast go przywoływać i stawia w obronie potwory, których nie użyje do ataku. Kolejność i cele ataków wynikają z przeliczenia wszystkich podziałów atakujących na cele (zniszczone potwory i obrażenia minus własne straty), a nie z reguły „silniejszy w słabszego”. Przyciski „Krok” i „Odtwarzaj do następnego okna” działają w każdej turze AI; podczas liczenia widać „AI myśli…” z limitem czasu, a silnik pracuje w workerze, więc interfejs nie jest blokowany.

**Reakcje AI.** W Twojej turze AI wycenia to, na co może odpowiedzieć: aktywację z tekstu efektu (usuwanie karty AI, przywołanie z Extra Decku i wyszukanie startera wyżej niż zwykłe wyszukiwanie, przywołanie specjalne, dobieranie i drobny efekt), przywołanie według potwora, atak według obrażeń i strat. Odpowiada dopiero powyżej progu strategii; zapas odpowiedzi obniża próg, atak zabijający AI znosi go całkiem. Efekt musi pasować do sytuacji: negacja aktywacji tylko do rodzaju kart z jej warunku, a na atak tylko efekt, który go zatrzymuje (negacja ataku, usunięcie atakującego, zmiana pozycji, koniec Battle Phase). Do czterech razy na turę kopia pojedynku w silniku sprawdza wynik „z odpowiedzią i bez”; odpowiedź, która niczego nie zmienia, zostaje w ręce. Przebieg pokazuje, czym i na co AI odpowiedziało.

**Strategie.** Strategia to zestaw wag i progów dla oceny, ataku i reakcji, bez reguł pod konkretne karty:

| Strategia | Zachowanie |
|---|---|
| Combo | pełne pole w swojej turze, negacje trzymane na kluczowe efekty, rozbudowa pola przed atakiem |
| Kontrola | oszczędne zasoby, zakrywanie pułapek, usuwanie 1 za 1, atak dopiero przy przewadze |
| Agresja / OTK | szukanie zabójstwa, ataki priorytetem (także wymiana potworów), handtrapy używane wcześnie |
| Midrange | zbalansowane; domyślne, gdy profil talii jest niejednoznaczny |
| Stun / floodgate | ograniczenia i pułapki ważniejsze niż potwory, atak małymi krokami |

„Automatycznie” rozpoznaje strategię z profilu talii i biblioteki linii: udział handtrapów, pułapek, kart ograniczających rywala i kart usuwających pole, średni ATK, karty z obrażeniami lub atakiem bezpośrednim, rozmiar Extra Decku i udział kart przywołujących z niego, liczba starterów oraz długość linii w bibliotece i interakcje ich pól końcowych. Formularz pokazuje rozpoznaną strategię z uzasadnieniem i pozwala wybrać inną ręcznie; przebieg i podsumowanie pokazują, którą strategią AI grało. Dla talii z repozytorium rozpoznanie to: toon.ydk Combo, fraktall-5JLmaw.ydk Combo, demo.ydk Midrange (profil niejednoznaczny).

Podsumowanie po grze pokazuje wynik, kto zaczynał, strategię AI z uzasadnieniem, linie z biblioteki zagrane w kolejnych turach (ile decyzji wykonano, ile kroków pominięto i dlaczego linia się skończyła), Twoje przerwania w turach AI, interakcje zużyte przez AI oraz to, co Ci zostało. „Powtórz to rozdanie” zaczyna grę od nowa z tym samym ziarnem.

**Ograniczenia.** To wersja wstępna i narzędzie treningowe; AI nie jest silnym przeciwnikiem, a zgodność z rulingami zależy od silnika i od tego, które jego pytania trening obsługuje. Wycena aktywacji i dopasowanie odpowiedzi pochodzą z tekstu karty, więc bywają błędne. AI nie zna Twojej ręki ani zakrytych kart, więc w symulacjach nie liczy Twoich handtrapów ani zakrytych pułapek. Liczy natomiast Twoje karty jawne (odkryte na polu, w cmentarzu, wśród odkrytych wygnanych): w symulacjach własnej tury zakłada, że użyjesz jednej z nich w najgorszym dla niego momencie, i ocenia swoją sekwencję jako gorszy z wariantów „pasujesz” i „odpowiadasz na jedną z trzech najwyżej wycenianych aktywacji albo na pierwszą”. O tym, czy odpowiedź jest legalna i co robi, decyduje silnik. Gdy to zmienia decyzję, w przebiegu pojawia się wpis ze znaczkiem „jawne karty”: „AI wabi negację: najpierw … (spodziewa się odpowiedzi: …)” albo „AI zmienia linię: pierwsza wybrana jest wrażliwa na …”; wpis wymienia tylko Twoje jawne karty i kartę AI już aktywowaną. Model zakłada jedno użycie jednej Twojej karty na sekwencję i sprawdza tylko okna po aktywacjach AI, więc negację wielokrotną albo odpowiedź na przywołanie niedoszacowuje. Zakrytego potwora AI atakuje od progu ATK zależnego od strategii. Przeszukiwanie i sprawdzanie reakcji grają kopię pojedynku z tym samym ziarnem, więc efekt, który dobiera albo odsłania karty z talii AI, pokazuje w symulacji prawdziwą kolejność jej talii. Elastyczne dopasowanie może wykonać dalszy krok linii, który bez pominiętych kroków nie ma już sensu. Obrona ogranicza się do Setu potwora i zmiany pozycji przed Battle Phase. Limit rozgrywek daje ten sam przebieg dla tego samego ziarna; na bardzo wolnym komputerze limit czasu może przerwać przeszukiwanie wcześniej i zmienić przebieg. Gdy atak ma tylko jeden legalny cel, silnik bierze go bez pytania. Wybór kilku kart naraz pokazuje najwyżej 48 kombinacji. Rzadkie pytania silnika (wybór sumy poziomów, liczników, typu, atrybutu lub strefy do zablokowania) dostają najprostszą legalną odpowiedź z wpisem „nieobsłużone” w przebiegu.

**Pomiar.** `npm run test:duel` (około 5 minut; rozdania nowym tasowaniem, `--tasowanie 1` gra rozdania sprzed zmiany) rozgrywa trzy zestawy i kończy się błędem, gdy jakakolwiek gra się zatrzyma albo dostanie nieobsłużone pytanie: 28 gier „skrypt kontra AI” na toon.ydk i demo.ydk w obu wariantach startu (`--ostrozny` włącza gracza, który atakuje tylko silniejszym potworem); 72 mecze AI kontra AI, w których nowe AI gra przeciw polityce z wersji 3edfd53 (zachowanej jako opcja `baseline`) na toon.ydk, demo.ydk i fraktall-5JLmaw.ydk, z zamianą stron i obu wariantami startu; oraz strategie między sobą na tej samej talii. `--skrypt`, `--porownanie` i `--strategie` uruchamiają jeden zestaw, `-v` wypisuje gry. Wynik z tej wersji: nowe AI wygrało 47 z 72 gier ze starą polityką (65%), wykonało średnio 4,3 decyzji z linii biblioteki na turę po swojej pierwszej turze (stara polityka 3,3), a przeszukiwanie znalazło sekwencję lepszą niż zachłanny przebieg w 188 z 399 prób; średni czas tury AI to 251 ms. Strategie nie są równie skuteczne: w meczach AI kontra AI na tej samej talii Midrange i Agresja wygrywały częściej niż Combo i Kontrola, także na taliach rozpoznanych jako Combo. Kilka gier z każdego zestawu jest częścią `npm test`.

## Self-play i raport talii (wiersz poleceń)

Self-play rozgrywa bardzo wiele pojedynków AI kontra AI równolegle i zapisuje je do pliku, z którego `npm run report` liczy raport talii. Na razie tylko wiersz poleceń; AI z treningu w aplikacji z raportu nie korzysta (opcje `learned` i `guard` są wyłączone domyślnie i dostępne tylko w self-play).

```
npm run selfplay -- --deck A.ydk [--rival B.ydk] [--games 100] [--threads T] [--seed 1] [--level fast] [--out katalog]
    [--learned raport.json [--learned-mode 1|2]] [--guard] [--side both|a|b|alt] [--explore p [--explore-n 3]]
npm run report -- --deck A.ydk [--from katalog[,katalog2…]] [--save plik.json]
```

- `--rival` domyślnie ta sama talia (lustro). Strona a gra talią A, strona b talią B; przy parzystym ziarnie zaczyna a, przy nieparzystym b, więc przy kolejnych ziarnach start się przeplata. Ziarna to S…S+N−1.
- `--threads` domyślnie liczba rdzeni − 2 (worker_threads). `--level`: `fast` (Szybki, domyślnie), `normal`, `deep` albo `selfplay` (tylko wiersz poleceń: 2 rozgrywki zamiast 4 i 6 zamiast 12 na przeszukiwanie).
- Powtarzalność: tasowanie w wersji 2 i tryb bez zegara (przeszukiwania kończy limit rozgrywek i decyzji, nie czas), więc gra zależy tylko od ziarna i ustawień. To samo polecenie daje ten sam plik bajt w bajt, niezależnie od liczby wątków i obciążenia (plik jest na końcu sortowany po ziarnie).
- Wznawianie: przerwany przebieg (Ctrl+C zamyka wątki i zostawia zapisane gry) kontynuuje się tym samym poleceniem od brakujących ziaren; urwany ostatni wiersz jest pomijany. Pasek postępu i ETA w konsoli.
- AI w self-play nie widzi ręki, talii ani zakrytych kart rywala, tak jak w treningu. Ręce obu stron trafiają tylko do zapisu po fakcie.
- Pliki są danymi użytkownika i leżą poza repozytorium: `<katalog danych>/selfplay/<talia>.<odcisk>-mirror-<poziom>/` (albo `…-vs-<rywal>.<odcisk>-<poziom>`), gdzie katalog danych to `TCG_HOME` albo `~/.local/share/TCG-Explorer` (Windows: `%LOCALAPPDATA%\TCG-Explorer`). W katalogu: `meta.json` (talie, poziom, limit tur), `library-a.json` / `library-b.json` (biblioteka linii zapisana przy pierwszym uruchomieniu), `games.jsonl`, `runs.jsonl` (czas i tempo każdego uruchomienia) oraz raporty `<talia>.report.json`. Katalog z innymi taliami albo ustawieniami jest odrzucany.
- `--explore p` (tylko self-play, dane do nauki wyboru linii): w pierwszej własnej turze obu stron AI z prawdopodobieństwem p gra zamiast najlepszej losową linię spośród `--explore-n` (domyślnie 3) najlepszych kandydatów swojego planu tury; los pochodzi z ziarna gry, więc przebieg jest powtarzalny. Dzięki temu przy tej samej ręce w danych są różne wybory, a raport może je porównać. Bez `--explore` gry są takie same jak bez tej opcji.
- `--learned raport.json`: AI korzysta z raportu swojej talii (opcja `learned` w `createTraining`, domyślnie wyłączona; w aplikacji nieużywana). `--learned-mode 2` (domyślnie, raport w wersji 3 z gier z `--explore`): w pierwszej własnej turze AI wybiera spośród swoich trzech najlepszych linii tę z najwyższą nauczoną szansą wygranej dla swojej roli, cech ręki (handtrapy i przedłużenia poza kartami linii: 0, 1, 2+) i linii, jeśli przewyższa jego własny wybór o co najmniej 2 punkty procentowe; estymata komórki jest ściągnięta ku linii w tej roli, a ta ku średniej roli (siła a priori 30 gier). `--learned-mode 1` (raport w wersji 2 albo 3) to sposób z etapu 3 opisany niżej. `--side` (dawniej `--learned-side`, nadal działa): strona z opcjami `learned` i `guard`: obie strony (`both`, domyślnie), tylko `a` albo `b`, albo `alt`: na przemian niezależnie od tego, kto zaczyna (ziarna 4k i 4k+1 strona a, 4k+2 i 4k+3 strona b), do pomiaru AI z raportem kontra AI bez niego. Wiersz gry ma wtedy pole `learned` (`a`, `b` albo `ab`), a przebieg osobny katalog `…-learned-<odcisk raportu>-<strona>`. Co robi AI z raportem: przy wyborze linii z biblioteki (w planie tury i przy kolejnych liniach) dolicza nauczony % wygranych gier z tą linią w swojej roli (pierwszy / drugi), a w pierwszej własnej turze dolicza do oceny pola nauczoną szansę wygranej i ryzyko przegranej w następnej turze rywala dla zgrubnego pola. Obie liczby są ściągnięte ku średniej talii w danej roli (estymata Beta z siłą a priori 30 gier), więc wpis z małą próbą prawie nic nie zmienia. Raport zawiera tylko statystyki zbiorcze, a AI liczy klucz pola z własnego pola; nadal nie widzi ręki ani zakrytych kart rywala. Raport innej talii jest pomijany; bez raportu gra jest taka sama jak dotąd (te same wiersze).
- `--guard` (opcja `guard` w `createTraining`, domyślnie wyłączona): jawny model ryzyka OTK. Przy ocenie własnego pola AI liczy, ile obrażeń rywal może zadać w swojej następnej turze wyłącznie z informacji jawnych: odkryte potwory rywala, liczba kart w jego ręce (po dobraniu każde dwie karty to jeden nieznany atakujący o typowym ATK bossa, najwyżej trzech: 3000, 2500, 2500), własne potwory z pozycją i ATK/DEF oraz własne interakcje na turę rywala (każda zatrzymuje najsilniejszego nieznanego atakującego). Zabójcze obrażenia są karane ponad każdą wartość pola, mniejsze proporcjonalnie, więc przy zbliżonych ocenach AI woli pole, które przeżywa. W turze bez własnej Battle Phase (tura 1, Main Phase 2) potwory przywoływane odkryte stają w obronie. AI nadal nie czyta ręki ani zakrytych kart rywala (test: inna ręka rywala, te same decyzje). Wiersz gry ma wtedy pole `guard` (strona), katalog przebiegu `…-guard-<strona>`.
- Pomiar `learned` (lustro, Szybki, `--learned-side alt`, raport z gier zwykłego AI na innych ziarnach niż pomiar): branded 699 z 1394 gier = 50,1% (przedział 95%: 47,5–52,8%), toon 420 z 832 = 50,5% (47,1–53,9%). Po jednej iteracji (nowe gry z raportem, przebudowany raport, te same ziarna pomiaru): branded 49,6% (47,0–52,3%, n = 1394), toon 50,2% (46,8–53,5%, n = 861). Brak mierzalnego zysku, dlatego opcja zostaje wyłączona domyślnie i nie ma jej w aplikacji.
- Pomiar `learned` w trybie 2 i `guard` (lustro, Szybki, `--side alt`; tabela z gier z `--explore 1` na ziarnach od 3 000 001: branded 5503 gry, toon 1883; pomiar na ziarnach od 5 000 001). Tabela wyborów nie ma ani jednej komórki istotnej po poprawce (branded 49 porównań, toon 6), a w danych uczących wybór losowy spośród trzech najlepszych linii wygrywa tak samo często jak wybór AI (branded jako pierwszy 42,0% wobec 40,3%, toon 41,7% wobec 43,1%). Wyniki opcji kontra zwykłe AI: branded `learned` 2: 49,6% (47,5–51,7%, n = 2200), `guard` 50,1% (48,0–52,2%, n = 2200), oba 49,5% (47,5–51,6%, n = 2200); toon `learned` 2: 51,9% (49,1–54,8%, n = 1159), `guard` 51,7% (48,7–54,6%, n = 1103), oba 52,1% (49,2–55,1%, n = 1099). Przegrane strony zaczynającej w turze 2 (branded): 13,1% z `guard` wobec 14,8% bez (n = 1100 + 1100), z obiema opcjami 12,8% wobec 14,0%; toon prawie nie przegrywa w turze 2 (0 z 551–580 z opcjami, 5 z ok. 552 bez). Wszystkie przedziały obejmują 50%: brak mierzalnego zysku, obie opcje zostają wyłączone domyślnie.
- Biblioteka linii: talia Toon z przykładu dostaje jego linie, inne talie krótkie linie solvera na sześć pierwszych kart (jak w `npm run test:duel`).
- Tempo (24 wątki, 22 wątki gier, lustro): branded na poziomie Szybkim ok. 100 gier/min (ok. 6000 na godzinę), na poziomie `selfplay` ok. 146 gier/min (ok. 8700 na godzinę); toon na poziomie Szybkim ok. 42 gier/min (ok. 2500 na godzinę; dłuższe gry i biblioteka 1129 linii). Self-play kopiuje pojedynek z pamięci silnika do zapasowego rdzenia zamiast odtwarzać całą historię i kompiluje linie biblioteki raz na wątek; wynik gry jest ten sam bajt w bajt (toon, ziarna 1–110: 521 s przed zmianą, 158 s po niej, 3,3×). W 220 grach `selfplay` kontra Szybki (branded) nie było wykrywalnej różnicy siły (45,9% wygranych `selfplay`, przedział 39,5–52,5%).

**Wiersz `games.jsonl`** (format 2, jedna gra na wiersz): `v` (2), `seed`, `first` (`a`/`b`), `hands` (`{a:[…5 kodów], b:[…]}`, ręce startowe), `winner` (`a`, `b`, `draw` albo `null`), `end` (`win`, `turn-limit`, `stopped`, `crash`), `issue`, `turns`, `lp` (`{a, b}` na końcu) i `log`: jedna pozycja na turę z polami `t` (numer tury), `p` (czyja tura), `plays` (lista `[strona, rodzaj, kod, efekt]`, rodzaj: `a` aktywacja z numerem efektu karty (numer tekstu efektu karty od 0; opis spoza tekstów karty, np. systemowy, zostaje jako napis z liczbą, `null` bez opisu), `n` Normal Summon, `s` Special Summon, `f` Flip Summon, `t` ustawienie; także odpowiedzi rywala w tej turze), `dmg` (obrażenia zadane w tej turze stronie a i b), `lines` (linie AI z biblioteki albo plany tury: `s`, `k` klucz linii albo `null` dla planu z samego przeszukiwania, `plan`, `x` wykonane z `n` decyzji, `end`), `lp` (po turze) i `board` (pole obu stron na końcu tury: `fk` klucze pola jak fieldKeys, `ix` interakcje i `tw` wieże wg board-effects.js z ręką, `ic` karty dające interakcje, `h` karty w ręce). Od formatu 2 pole `pick` (`{a, b}`, `null` gdy strona nie planowała tury z biblioteki): wybór linii w pierwszej własnej turze: `t` tura, `h` ręka w chwili wyboru, `c` kandydaci `[klucz linii, ocena AI]` w kolejności AI, `a` wybór AI, `k` linia zagrana, `n` wielkość puli wyboru (do 3), `x` 1 przy wyborze losowym (`--explore`), `l` 1, gdy wybór zmieniła tabela (`learned` 2); przy opcjach także `learned`, `guard` (strona) i `explore` (p). Katalog z wierszami formatu 1 nie przyjmuje nowych gier (komunikat), ale raport czyta oba formaty.

**Raport `<talia>.report.json`** (`format: "tcg-deck-report"`, `version: 3`; wersja 2 nadal jest czytana) powstaje w katalogu przebiegu (albo w pliku `--save`); konsola pokazuje skrót. `--from` przyjmuje kilka katalogów po przecinku (gry są łączone, np. gry zwykłego AI i gry z raportem). Raport w wersji 1 nie jest już czytany: polecenia, które biorą raport z pliku, odrzucają go z komunikatem, jak go przebudować. W lustrze każda gra daje dwie obserwacje (obie strony), inaczej jedną (strona z badaną talią). Pola:

- `overall`: wygrane jako pierwszy i jako drugi (`n`, `wins`, `rate`, `ci` = przedział Wilsona 95%), `firstVsSecond`, limit tur, remisy, średnia liczba tur i rozkład tury zakończenia;
- `handCards` / `handPairs`: wygrane z kartą (parą kart) w ręce startowej i bez niej, tylko gdy obie grupy mają co najmniej 30 obserwacji (`handCardsSmall`: karty z za małą próbą);
- `firstTurn.first` / `firstTurn.second`: pierwsza własna tura (tura 1 jako pierwszy, tura 2 jako drugi): zagrania z wygraną z nimi i bez nich, najczęstsze pierwsze zagranie w grach wygranych i przegranych, wygrane według liczby interakcji pola po turze i według pola końcowego (`fields.ranked`: dokładne pola z próbą ≥ 30, po dolnej granicy przedziału), `lostNext` (przegrana w turze rywala tuż po tej turze, np. OTK w turze 2) i `fields.coarse`: zgrubne pola z wygranymi, `lostNext` i porównaniem z resztą. Zgrubny klucz to liczba interakcji (0–3, 4+), wież (0, 1+), potworów (0–2, 3+), czy wśród interakcji jest negacja i suma bazowego ATK odkrytych potworów (0, <3000, <6000, 6000+); `coarseMedianSample` i `coarseCovered` mówią, jak duże są typowe grupy (branded, 1519 gier: mediana 73 jako pierwszy i 64 jako drugi, ok. 80% obserwacji w kluczach z próbą ≥ 30);
- `lines`: linie z biblioteki (i plany bez linii), podpisane kartami otwarcia z zapisanej biblioteki: w ilu grach użyte, ile razy, wygrane z linią i bez niej;
- `learn`: surowe liczniki dla AI (`n`, `wins`, `lostNext` dla roli, zgrubnych pól pierwszej własnej tury i linii biblioteki), bez kart rywala;
- `choices` (od wersji 3): tabela wyborów linii w pierwszej własnej turze z gier z `--explore`, tylko z wyborów losowych: komórka = rola, cechy ręki poza kartami linii (`ht` handtrapy, `ex` przedłużenia, czyli karty, które same otwierają linię biblioteki: 0, 1, 2+) i linia; wygrane z tym wyborem i z innymi wyborami przy tych samych cechach i roli, estymata ściągnięta ku średniej, `p` / `q` / `significant` w poprawce całego raportu przy próbie ≥ 30; `choices.learn` to surowe liczniki dla `learned` w trybie 2;
- `method`: przedział, minimalna próba, zasada oceny, liczba porównań i liczba istotnych po poprawce.

Każda liczba ma obok wielkość próby. `verdict` („lepsza” / „gorsza”) pojawia się tylko wtedy, gdy przedziały 95% obu grup są rozłączne; przy pokrywających się przedziałach nic nie jest oznaczane. Każde porównanie (karta, para, zagranie, linia, dokładne i zgrubne pole, wybór linii) ma też `p` (test dwóch proporcji), `q` po poprawce Benjaminiego–Hochberga na wszystkie porównania raportu i `significant` („istotne po poprawce: tak/nie” w konsoli, próg q < 0,05). W lustrze obserwacje obu stron jednej gry są zależne, więc p-wartości są nieco zbyt optymistyczne. Związek karty z wygraną nie jest dowodem przyczyny.

## Ranking linii i nauka talii w 1.2

Wersja 1.2 sama wskazuje, której linii combo warto nauczyć się najpierw. Działa dla dowolnej zaimportowanej talii YDK.

1. Uruchom aplikację z kolejką. Wybierz talię lub „Importuj YDK” → „Otwórz w kolejce zadań”. W „Kolejka” kliknij „Ranking linii”.
2. Ustaw zakres (solo albo solo i pary), budżet wyszukiwania na otwarcie, zestaw handtrapów (szybki 3 karty albo pełny 8 kart, jak w 0.8), liczbę dodatkowych dróg do tego samego pola (0–4), budżet ich wyszukiwania (12, 24 lub 48 przebiegów) i próbę obrony pola. Na początek wybierz solo i szybki zestaw.
3. Jednostką pracy jest jedno otwarcie. Zadanie wyszukuje dla niego do pięciu pól (trzy z rankingu i do dwóch z najcięższym przywołaniem, których ranking nie pokazał), szuka innych dróg do każdego z nich, sprawdza każdą drogę każdym handtrapem (do 16 okien, do 4 przebiegów na cel), symuluje turę 3 i wykonuje próbę Raigeki oraz Harpie’s Feather Duster z 1.1. Wynik jednostki trafia do SQLite razem z licznikiem. „Wstrzymaj”, „Wznów”, zamknięcie procesu i odzyskiwanie po przerwaniu działają jak w pozostałych zadaniach.
   „Metoda” wybiera linie rankingu: „0.8 • pole w Main Phase” (domyślna, jak dotąd) albo „1.3 • do końca tury”. Przy drugiej linie są dogrywane przez End Phase i oceniane od pola po End Phase: pole, interakcje, ręka, długość (z decyzjami End Phase), obrona pola i tura 3. Handtrapy działają w Main Phase, więc ich próby dotyczą części Main Phase (celem odzyskania jest pole na końcu Main Phase). Inna droga do tego samego pola liczy się tylko wtedy, gdy ta sama końcówka End Phase daje to samo pole po End Phase. Linie ręczne zapisane przez End Phase („Własne combo”) wchodzą do rankingu w całości przy obu metodach. Ranking oznacza takie linie znaczkiem „po End Phase”, a poradnik opisuje ich etap End Phase krok po kroku i podaje pole po End Phase jako cel linii.
4. Po zakończeniu karta zadania pokazuje „Naucz się najpierw” z krótkim uzasadnieniem. „Otwórz ranking” zapisuje wynik w bibliotece przeglądarki i otwiera zakładkę „Nauka”. Inne drogi do tego samego pola trafiają do listy linii, więc można je odtwarzać i ćwiczyć.

Zakładka „Nauka” ma cztery widoki. „Rekomendacja” pokazuje pierwszą linię do nauki i kolejność następnych otwarć. „Ranking” zawiera wynik każdej linii ze składnikami, porównanie dróg do tego samego pola i eksport CSV. „Choke pointy” wskazują karty, po których zakłóceniu solver najczęściej nie odzyskuje pola, z podziałem na handtrapy. „Poradnik” to plan nauki z krokami, choke pointami, reakcją na każdy handtrap, innymi drogami i follow-upem, z przyciskami „Odtwórz” i „Ćwicz” oraz eksportem do Markdown. Przewodnik 0.9 pozostaje w „Test talii” → „Przewodnik”.

### Jak liczymy wynik linii

Wynik to suma czterech składników, razem do 100 punktów. Wszystkie są widoczne osobno w aplikacji i w CSV.

| Składnik | Maks. | Jak powstaje |
|---|---:|---|
| Handtrapy | 40 | Średnia po badanych kartach. 1 za brak okna lub pełne pole we wszystkich próbach. Połowa odsetka odzyskanych prób, gdy choć jedna się nie udała. 0 za niepełny test. |
| Pole | 25 | W 50% próba Raigeki i Harpie’s Feather Duster w obu kolejnościach: połowa za źródła obrony (z 2), połowa za zachowane karty. W 30% liczba kart na polu (5 daje komplet). W 20% karty pola z rozpoznaną w tekście negacją, usuwaniem lub ograniczeniem (2 dają komplet). |
| Zasoby | 20 | W 40% ręka po combo (2 karty dają komplet). W 60% opcje w turze 3 z symulacji 0.8 (6 opcji daje komplet). |
| Długość | 15 | Komplet do 4 decyzji, 0 od 40 decyzji, liniowo pomiędzy. |

- Niepełny test nie podnosi wyniku. Handtrap z pominiętymi oknami lub błędem, nieudana próba obrony pola i brak potwierdzonej tury 3 dają 0 punktów w swojej części i są liczone w kolumnie „Niepełne”.
- Dla każdego pola wybieramy drogę z najwyższym wynikiem. Pozostałe drogi widać w szczegółach linii z własnymi składnikami i pierwszą różnicą w decyzjach.
- Linia rozwinięta ma co najmniej dwie karty na polu oraz aktywację lub Special Summon. Tylko takie linie dostają miejsce w rankingu. Pozostałe pokazujemy na końcu bez miejsca, bo brak okna dla handtrapu przy jednej karcie na polu nie świadczy o odporności.
- Remisy rozstrzygają kolejno: mniej niepełnych składników, więcej punktów za handtrapy, więcej punktów za pole, mniej decyzji, identyfikator otwarcia i linii. Kolejność jest więc zawsze taka sama dla tych samych wyników.
- Kolejność nauki bierze najlepszą rozwiniętą linię każdego otwarcia. Wartość nauki = wynik × dostępność otwarcia / najwyższa dostępność w rankingu. Dostępność to szansa na otwarcie w pięciu kartach startowych, liczona z liczby kopii w Main Decku. Dzięki temu pierwsza rekomendacja nie pada na rzadkie otwarcie.
- Choke point linii to karta, na której aktywację rywal odpowiedział albo po której łańcuchu lub przywołaniu zagrał handtrap, z liczbą prób zakończonych bez pełnego pola. W widoku talii karta liczy się raz w każdej linii rankingu, w której wystąpiła choć jedna taka próba.

Wynik nie jest win rate ani oceną siły talii. Porównuje linie w tych samych, ograniczonych testach. Brak odzyskanego pola w limicie nie dowodzi, że linia jest przegrana, a brak okna nie dowodzi odporności. Wagi są umowne. Część „interakcje w tekście” jest wskazówką z angielskiego opisu karty. Rekomendacja może się zmienić przy większym budżecie. Odzyskaną drogę po handtrapie pokazujemy jako listę decyzji, bez osobnego odtwarzacza. Zgodność pola liczymy jak w 0.8, czyli bez sprawdzania, czy efekty kart są nadal dostępne.

### Gotowy ranking Toon

W `studio.html` otwartym bez Node wybierz „Nauka”. Zobaczysz wynik zadania policzonego dla toon.ydk: solo i pary, 12 przebiegów wyszukiwania na otwarcie, 8 handtrapów, do 2 dodatkowych dróg przy 24 przebiegach, z obroną pola. Zadanie objęło 337 otwarć i zapisało 959 linii. 951 z nich przeszło testy, 8 miało puste pole. Miejsce w rankingu dostało 735 linii rozwiniętych. Dla 690 linii znaleziono więcej niż jedną drogę do tego samego pola. 109 linii ma co najmniej jeden niepełny składnik. W 35263 próbach po handtrapie pełne pole odtworzono 25728 razy.

Aplikacja rekomenduje jako pierwszą linię Perfect Toon World → Evil Box, zakryty Toon Terror i Perfect Toon World. Karta ma 3 kopie w 46-kartowym Main Decku, więc trafia do 29,8% rąk startowych. Wynik to 65,0 punktu: handtrapy 35,0, pole 12,2, zasoby 4,0, długość 13,8. Siedem z ośmiu handtrapów nie odebrało pola, a pełne pole odtworzono w 11 z 13 prób. Linię zatrzymuje Ash Blossom & Joyous Spring zagrana na Perfect Toon World albo na Evil Box. W próbie zaklęć pole miało jedno źródło obrony w każdej kolejności. Linia ma 7 decyzji w 3 etapach i zostawia 2 opcje w turze 3.

W samym rankingu ta linia zajmuje 126. miejsce. Najwyżej oceniona jest para Tri-Brigade Nervall + Perfect Toon World z wynikiem 77,0, ale trafia do 2,7% rąk startowych, więc w kolejności nauki jest na 67. miejscu. Kolejne otwarcia do nauki to Funny Dark Rabbit (63,7), Rainbow Bridge Bifrost (57,9) i Tri-Brigade Fraktall (55,1). W kolejności nauki jest 276 otwarć, w tym 12 solo. Najczęstsze choke pointy talii to Evil Box (447 linii, 1172 z 4074 prób bez pola) i Perfect Toon World (372 linie, 1412 z 3941 prób).

Pliki są w folderze [Toon](Toon/): Toon-1.2-ranking.csv, Toon-1.2-choke-pointy.csv i Toon-1.2-poradnik.md z pierwszymi 20 otwarciami. Surowy wynik zadania to insight-example.json.gz. Polecenie `node insight-example.js` powtarza całe zadanie i zapisuje wszystkie cztery pliki. Na 20 wątkach trwało to około 13 minut. Liczbę wątków można podać jako argument. `node insight-example.js --export` odtwarza CSV i poradnik z zapisanego wyniku. Potem `npm run build:desktop` umieszcza przykład w aplikacji.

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
2. W „Kolejka” wybierz „Ranking linii”, aby dostać rekomendację i poradnik opisane wyżej, albo „Przeszukaj otwarcia”, aby tylko zapisać linie. W tym zadaniu „Filtr wyników” ma te same opcje co import w przeglądarce: „Wymagana karta na polu” zostawia tylko pola z wybraną kartą talii (także zakrytą). Dla przeszukiwania zalecane ustawienia początkowe to solo i pary, 12 przebiegów, metoda 0.8 oraz symulacja trzeciej tury. Do długich analiz służą budżety 48 i 96. Metoda łączona przyznaje pełny budżet każdemu algorytmowi. W analizie par uwzględniamy także próby solo do porównania.
3. Kliknij „Dodaj do kolejki”. Zadania wykonują się kolejno, każde z własną pulą wątków. Domyślna liczba wątków pozostawia w miarę możliwości dwa logiczne CPU wolne i nie przekracza 12. Limit ręczny to 24, dostępna równoległość oraz ostrożne oszacowanie na podstawie wolnego i całkowitego RAM. Przy 48 GB RAM limit zazwyczaj wyznaczy procesor. Program nie rezerwuje całej pamięci. Podczas gry lub innych obciążeń zmniejsz liczbę wątków.
4. „Wstrzymaj” zachowuje ukończone jednostki pracy, a „Wznów” zleca brakujące. Przy przerwaniu mogą zostać powtórzone jednostki w trakcie liczenia. „Otwórz linie” kopiuje gotowy wynik do lokalnej biblioteki przeglądarki, gdzie działają trening, analiza i przewodnik.
5. „Zakończ proces” lub Ctrl+C w konsoli zapisuje stan kolejki. Po ponownym uruchomieniu programu zadania przerwane w trakcie pracy wracają do kolejki. Ręcznie wstrzymane zadania czekają na „Wznów”. Uśpienie komputera zatrzymuje wykonywanie obliczeń. Aplikacja nie instaluje usługi ani autostartu.
6. Zwykła analiza w oknie „Importuj YDK” i zakładka „Test talii” nadal używają lokalnych wątków przeglądarki. Tylko zadania z zakładki „Kolejka” działają po zamknięciu interfejsu.
7. Każde zadanie ma pasek postępu: procent, „ukończono X z Y” jednostek pracy, czas pracy i „zostało ok. …”. Zadania czekające pokazują orientacyjny czas startu, gdy da się go policzyć z zadań przed nimi. Ten sam pasek w konsoli procesu odświeża jedną linię, a gdy wyjście trafia do pliku, dopisuje linię co 30 s (zmienna TCG_PROGRESS_SECONDS). Takie same paski mają analizy liczone w przeglądarce: import YDK, test talii, test handtrapu, próby odporności, obrona pola, ranking odporności i symulacja tury 3.

Szacunek czasu powstaje z czasu ostatnich jednostek pracy, osobno dla otwarć solo i par oraz dla etapów optymalizatora, z uwzględnieniem liczby wątków. Przy pierwszych jednostkach zamiast liczby widać „szacowanie…”. Czas pracy nie obejmuje pauzy, przerwy między uruchomieniami procesu ani uśpienia komputera. To prognoza, nie gwarancja: otwarcia różnią się czasem liczenia nawet kilkudziesięciokrotnie. Próba odporności może skończyć się przed limitem przebiegów, więc jej pasek podaje górną granicę. Etapy, w których liczba kroków nie jest znana z góry (szukanie innych dróg, obrona pola przed próbą), mają pasek bez procentu.

Baza SQLite `jobs-v1.sqlite` przechowuje konfiguracje, talie, wyniki otwarć i zweryfikowane sekwencje. Od wersji z paskiem postępu tabela zadań ma dwie dodatkowe kolumny: czas pracy i tempo jednostek. Program dodaje je przy pierwszym otwarciu starszej bazy, bez zmiany istniejących danych, a wersje 1.1 i 1.2 nadal taką bazę otwierają. Numer próby jest unikalny w zadaniu. Dane i licznik są zatwierdzane w tej samej transakcji. Przy sprawdzaniu optymalizatora krok kontrolny zawiera parę rąk. Domyślne katalogi to `%LOCALAPPDATA%\TCG-Explorer` lub `~/.local/share/TCG-Explorer` na Linuksie (z uwzględnieniem XDG_DATA_HOME). Możesz wskazać inny katalog przez TCG_HOME. Dokładna ścieżka znajduje się pod kolejką. Przed skopiowaniem katalogu zamknij proces. Usunięcie zadania usuwa jego wyniki z SQLite. Kopie zapisane w przeglądarce pozostają w bibliotece.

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

W archiwum źródłowym po `npm ci --ignore-scripts` uruchom `npm run build:desktop`, następnie `npm run desktop`. Wymagany jest Node.js 24 z modułem node:sqlite. Komenda `node desktop.js --no-window` uruchamia sam proces. Testy to `npm test` (silnik, ranking, parser PSCT, endboardy, szacowanie czasu), `npm run test:worker`, `npm run test:desktop` (kolejka, postęp w API i pamięć obrazków, bez sieci) i opcjonalnie `python3 desktop-browser.py` z pakietem Playwright i Chromium. Eksperyment odtworzysz przez `node desktop-example.js` i `node desktop-check.js`, a ranking Toon przez `node insight-example.js`. Kompilacja daje te same pliki także z kopii roboczej z końcami wierszy CRLF.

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

Po otwarciu widzisz pole z końca przykładowego combo. Wybierz „Powtórz” albo przechodź między etapami strzałkami. Kliknięcie karty pokazuje ją w panelu karty z angielskim opisem podzielonym na warunek, koszt i efekt. Strefy GY, OUT i EXTRA otwierają listy kart.

1. Kliknij „Importuj YDK” lub przeciągnij plik z dysku. Możesz też wybrać wbudowany test Utopii. Użyj prostego formatu YDK z identyfikatorami kart i sekcjami #main, #extra i !side.
2. Ustaw zakres otwarć i budżet. Przy pierwszym kontakcie z dużą talią wybierz solo i 2 przebiegi. Opcjonalny filtr pozostawia pole zawierające wskazany identyfikator. Nie zmienia strategii przeszukiwania. Zamknięcie dialogu w czasie obliczeń przerywa bieżący proces.
3. Po analizie otwórz wyniki. Wyszukiwanie obejmuje opisy ruchów i nazwy na polu. Gwiazdka oznacza ulubioną linię. „Zarządzaj” pokazuje zawartość talii, eksport YDK, listę wszystkich sprawdzonych otwarć z ostrzeżeniami i import własnych grafik. Nazwy plików powinny odpowiadać numerom kart, np. 87209160.png. Ten sam import jest pod przyciskiem „Obrazki kart”.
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

Przy imporcie domyślna jest metoda 0.8. „0.8 + 0.7” uruchamia obie metody z osobnymi budżetami i łączy wyniki przed wyborem pól (trzy z rankingu i do dwóch z najcięższym przywołaniem). Ta opcja może wymagać około dwukrotnie więcej obliczeń. Analogiczne łączenie dotyczy porównania z próbami solo.

### Metoda 1.3 • pogłębianie

Trzecia pozycja listy „Metoda” przy imporcie YDK i w zadaniu „Przeszukaj otwarcia”. Metody 0.8 i „0.8 + 0.7” działają bez zmian i pozostają domyślne. Ranking linii oraz wbudowane dane Toon nadal korzystają z 0.8.

- Każdy przebieg jest pełną rozgrywką do wyczerpania akcji, z limitem 512 decyzji zamiast 128. Na jednostkę budżetu przypada 8 rozgrywek, więc budżet 12 oznacza do 96 rozgrywek na otwarcie, a obliczenia trwają kilka razy dłużej. Pasek postępu i szacunek czasu liczą się jak dotąd, z czasu ukończonych otwarć.
- Wynikiem rozgrywki jest najlepsze pole, przez które przeszła: najpierw interakcje i wieże rozpoznane z tekstu kart (ten sam licznik co w widoku endboardów, `board-effects.js`), potem zasoby. Kolejne rozgałęzienia wychodzą z rozgrywek o najlepszym wyniku. Każde wykorzystane rozgałęzienie obniża pozycję swojej decyzji i wszystkich rozgrywek z tym samym najlepszym polem, dlatego większy budżet sięga po niżej oceniane opcje zamiast powtarzać te same.
- Wybór, który jako jedyna zmiana poprawił wynik rozgrywki, dostaje pierwszeństwo przy tym samym pytaniu w dalszych rozgrywkach tego otwarcia. Karty wybierane do wysłania na cmentarz oceniamy według efektu cmentarnego. Aktywacja karty czysto reaktywnej w pustej turze schodzi na koniec kolejki.
- Opcje, które są jednym wyborem, liczymy raz: inna kopia tej samej karty, inna kolumna albo ten sam zestaw kart klikany w innej kolejności. Inny efekt tej samej karty i ta sama karta w innym miejscu pozostają osobnymi wyborami (`deep-options.js`).
- Rozgrywka, która dochodzi do pozycji już rozegranej (te same strefy bez względu na kolejność i kolumnę, te same dostępne akcje i te same użyte efekty), kończy się w tym miejscu i przejmuje jej wynik, a jej rozgałęzienia nie trafiają drugi raz do puli. Wybór, który w jednym miejscu nie poprawił wyniku, schodzi niżej wszędzie, gdzie wraca to samo pytanie.
- Solver nie zawiera sekwencji, list kart ani reguł dla konkretnej talii. Licznik interakcji ma natomiast kilka ręcznie opisanych kart z przykładu Toon, więc ich wartość jest dokładniejsza niż kart rozpoznawanych wyłącznie z tekstu.
- Wyniki sortujemy według wartości pola, nie według samych zasobów.
- Niewrażliwość częściową lub warunkową (na przykład „Unaffected by your opponent's activated effects, unless they target this card”) wartość pola liczy jako pół wieży, raz na potwora. Efekt potwora Link zapisany jako „● N+:” pod „based on the number of monsters it points to” liczy się w interakcjach i ochronie dopiero wtedy, gdy na polu jest co najmniej N innych odkrytych potworów; zrzut pola nie zna stref strzałek, więc to warunek konieczny, nie wystarczający.
- W rankingu pól metody 1.3 odkryty potwór wymagający specjalnej procedury przywołania (Ritual, Fusion, Synchro, Xyz, Link albo „Cannot be Normal Summoned/Set”) o poziomie lub randze powyżej 4 (Link Rating liczony podwójnie) albo ATK powyżej 1500 dostaje premię bossa: 0,1 za każdy poziom ponad 4, do 0,3 za ATK między 1500 a 3000 i 0,25, gdy tekst go chroni przed wyborem na cel lub zniszczeniem. To najwyżej około połowy interakcji, więc pole, które zużyło bossa na materiał, stoi wyżej dopiero wtedy, gdy nowy potwór wnosi interakcję albo wieżę. Premia porządkuje znalezione linie i nie steruje wyszukiwaniem: zbiór linii jest taki sam jak bez niej. Mały potwór z Extra Decku (Link-1, Link-2 o niskim ATK) nie dostaje nic.

Talie rytualne. Ritual Summon to dla solvera zwykły ciąg decyzji z wyborem materiałów o wymaganej sumie poziomów (krok „… (suma poziomów 8)”). Po przywołaniu solver gra dalej i często zużywa potwora rytualnego jako materiał Link, jeśli takie pole ma interakcję w turze rywala, więc pole kończące się potworem rytualnym rzadko trafia do trzech pierwszych z rankingu. Dlatego wybór zapisywanych pól gwarantuje miejsce najcięższemu przywołaniu: po trzech polach z rankingu dochodzą najwyżej dwa pola z odkrytym potworem specjalnej procedury (Ritual, Fusion, Synchro, Xyz, Link albo „Cannot be Normal Summoned/Set”), którego nie ma na żadnym z wybranych, jeśli jest to najcięższy taki potwór całego wyniku albo najcięższy potwór procedury, której wybrane pola nie pokazują (poziom lub ranga, Link Rating liczony podwójnie, potem ATK). Takie pole ma na liście linii znaczek „Pole z bossem” i jest widoczne bez filtra; filtr „Wymagana karta na polu” nadal zawęża wyniki do jednej karty. Wyniki zapisane wcześniej otwierają się bez zmian, z trzema polami na otwarcie. Dane rosną o tyle, ile pól dochodzi: w próbkach metody 0.8 o 2–11%, metody 1.3 o 27–38%. Pomiar na `ars-magna.ydk` z jednej karty, metoda 1.3, budżet 6 (48 rozgrywek, 1,4–1,8 s na otwarcie, jeden wątek): Black Chaos kończy rytuał Magician of Dark Chaos - Black Chaos po 39 decyzjach, Griffoh po 43, Ragged Records of Rites po 47. Metoda 0.8 z budżetem 6–24 znajduje dwie pierwsze linie, trzeciej nie. Stary `search.js` z wiersza poleceń (głębokość 36) urywa się przed końcem rytuału; aplikacja go nie używa.

Pomiar na otwarciu Tri-Brigade Fraktall z `fraktall-5JLmaw.ydk` (`node fraktall-bench.js 2 12 24 48`, jeden wątek):

| Metoda | Budżet | Rozgrywki | Czas | Najlepsze pole | Interakcje |
|---|---|---|---|---|---|
| 0.8 | 12 | 12 | 0,3 s | Nervall, Double Dragon Lords, Arms Mouser | 1 |
| 0.8 | 96 | 96 | 2,1 s | Fraktall, Rugal, Ferrijit, Double Dragon Lords | 1 |
| 1.3 | 2 | 16 | 0,4 s | Evil Box, Arms Mouser, zakryty Toon Terror, Perfect Toon World | 2 |
| 1.3 | 12 | 96 | 2,9 s | Funny Dark Rabbit, Evil Box, Arms Mouser, zakryty Toon Terror, Perfect Toon World | 2 |
| 1.3 | 24 | 192 | 7,3 s | Funny Dark Rabbit, Evil Box, Arms Mouser, zakryty Toon Terror, Mind Scan, Perfect Toon World | 3 |
| 1.3 | 48 | 384 | 16 s | to samo pole | 3 |
| 1.3 | 96 | 768 | 34 s | to samo pole | 3 |

Przed sklejaniem opcji i pozycji trzy interakcje pojawiały się dopiero przy budżecie 48, z innym polem (Fraktall, Evil Box, Double Dragon Lords, Arms Mouser, zakryty Toon Terror, Perfect Toon World). Rozgrywki są teraz dłuższe (do 155 decyzji), stąd dłuższy czas przy tym samym budżecie.

Wzorzec gracza dla tego otwarcia ma 174 decyzje, z których 69 to rzeczywiste rozwidlenia po sklejeniu opcji, i kończy się polem z pięcioma interakcjami według obecnego licznika (dwa Funny Dark Rabbit, Double Dragon Lords, Evil Box, Ferrijit, Mind Scan, zakryty Toon Terror, Perfect Toon World). Metoda 1.3 tego pola nie znajduje: jej najlepsze pole ma 5 z 8 kart pola wzorca, linie zgadzają się ze wzorcem do decyzji 38, a 0.8 do decyzji 37. Wzorzec odbiega od domyślnej kolejności wyborów w 26 miejscach, z których kilka pogarsza pole na kilkanaście decyzji przed zyskiem. Sprawdzone i odrzucone jako niepoprawiające wyniku: nagroda za rozwinięcie linii (liczba efektów i kart wyciągniętych z talii) oraz losowane rozgrywki z uczoną polityką (NRPA, poziom 1 i 2). Na talii demo obie metody dają te same najlepsze pola.

### Metoda 1.3 • do końca tury

Czwarta pozycja listy „Metoda” przy imporcie YDK i w zadaniu „Przeszukaj otwarcia”. To wariant metody 1.3 dla talii, które zyskują zasoby dopiero w End Phase (na przykład Branded: potwory Fusion wysłane w turze na cmentarz wyszukują albo przywołują kartę w End Phase). Metody 0.8, „0.8 + 0.7” i zwykłe 1.3 działają bez zmian, a ich linie odtwarzają się jak dotąd.

- Rozgrywka, której skończyły się akcje w Main Phase 1, przechodzi do End Phase (tura 1 nie ma Battle Phase) i gra ją do początku tury rywala. Pytania silnika w End Phase to zwykłe decyzje solvera z rozwidleniami: który efekt aktywować i w jakiej kolejności, jakie karty wybrać, dodać do ręki czy przywołać, co odrzucić do limitu ręki. Solver nie czyta przy tym tekstu kart i nie ma reguł dla konkretnej talii.
- Wynikiem rozgrywki i polem linii jest stan po End Phase, więc karty czekające na cmentarzu liczą się tyle, ile faktycznie dają. Gdy rozgrywka minęła lepsze pole w Main Phase, niż to, na którym skończyła, tura jest dogrywana także z tamtego pola (dodatkowy przebieg poza limitem rozgrywek, raz na pozycję).
- Zapis linii: po etapach Main Phase następuje etap „End Phase” z opisanymi krokami, a ostatni etap to pole po End Phase. Odtwarzacz, przebieg combo i trening pokazują ten etap, a cel linii i endboardy mają oznaczenie „po End Phase”. Linie zapisane wcześniej nie mają tego etapu i działają bez zmian.
- Limity jak w 1.3: 8 rozgrywek na jednostkę budżetu, do 512 decyzji w Main Phase i do 96 kolejnych w End Phase.

Kiedy używać: gdy talia ma karty z efektem „During the End Phase…”. Dla talii bez takich kart wynik jest zwykle taki sam jak w 1.3, a obliczenia trwają o 20–35% dłużej.

Pomiar na otwarciach solo, najlepsza linia każdego otwarcia, jeden wątek (interakcje według `board-effects.js`, karty = pole + ręka na końcu linii; czas na otwarcie):

| Talia | Budżet | Otwarcia | Interakcje 1.3 → do końca tury | Karty 1.3 → do końca tury | Zyskało / straciło | Czas 1.3 → do końca tury |
|---|---|---|---|---|---|---|
| branded.ydk | 6 | 24 | 0,33 → 0,38 | 1,50 → 1,71 | 5 / 0 | 0,33 s → 0,41 s |
| branded.ydk | 12 | 24 | 0,42 → 0,46 | 1,54 → 1,79 | 5 / 1 | 0,67 s → 0,82 s |
| unchained.ydk | 6 | 19 | 0,32 → 0,32 | 0,95 → 0,95 | 0 / 0 | 0,16 s → 0,20 s |
| unchained.ydk | 12 | 19 | 0,32 → 0,32 | 1,00 → 1,00 | 0 / 0 | 0,41 s → 0,50 s |
| skull-servant.ydk | 6 | 18 | 0,11 → 0,11 | 1,28 → 1,28 | 0 / 1 | 0,22 s → 0,30 s |
| skull-servant.ydk | 12 | 18 | 0,11 → 0,11 | 1,39 → 1,44 | 1 / 0 | 0,39 s → 0,54 s |
| toon.ydk (12 otwarć) | 6 | 12 | 0,67 → 0,67 | 1,75 → 1,75 | 0 / 0 | 0,45 s → 0,62 s |
| ars-magna.ydk (12 otwarć) | 6 | 12 | 0,50 → 0,50 | 1,75 → 1,75 | 0 / 0 | 0,76 s → 0,98 s |

Przykład z Branded: otwarcie Fallen of the White Dragon kończy Main Phase bez interakcji, a w End Phase The Dragon that Devours the Dogma z cmentarza wyszukuje Tri-Brigade Mercourier (przy budżecie 2 dodatkowo Branded in High Spirits wraca do ręki). Otwarcie Dogmatika Ecclesia kończy z Dogmatika Fleurdelis przywołaną w End Phase efektem Titaniklad the Ash Dragon (wartość pola 0,53 → 3,46).

Ograniczenia. Przeszukiwanie kieruje się inną oceną niż zwykłe 1.3, więc pojedyncze otwarcie może skończyć nieco gorzej (w pomiarze dwa z 73 otwarć trzech talii, o 0,03 i 0,23 wartości pola). Na otwarciach solo Unchained i tej listy Skull Servant wariant niczego nie zyskuje: Unchained nie dochodzi z jednej karty do pola z Yamą albo Abomination, a lista Skull Servant nie ma karty z efektem End Phase. Symulacja tury 3, obrona pola (Raigeki i Harpie’s Feather Duster), porównanie dróg i „Ranking linii” liczą od pola po End Phase; test handtrapu, presja i warianty wokół linii dotyczą części do końca Main Phase, bo handtrapy działają w Main Phase. Trening z AI i „Własne combo” prowadzą takie linie przez End Phase.

### Metoda 1.3 • FTK / obrażenia

Piąta pozycja listy „Metoda” przy imporcie YDK i w zadaniu „Przeszukaj otwarcia”. To wariant metody 1.3 dla talii, które wygrywają w turze 1 obrażeniami z efektów (FTK), na przykład `toon-ftk.ydk`. Pozostałe metody i ich linie działają bez zmian.

- Każda rozgrywka liczy obrażenia zadane rywalowi i jego LP. Ocena rozgrywki to obrażenia z dużą premią za zwycięstwo, a pole rozstrzyga remisy. Linie są ułożone według zwycięstwa, potem obrażeń, potem pola.
- Solver czyta źródła obrażeń z tekstu kart: „za każdym razem, gdy aktywowany jest Normal Spell, zadaj N” i „poświęć potwora: zadaj N”. Ocena liczy też obrażenia, które pole może jeszcze zadać: źródło na polu razy pasujące karty w ręce albo razy potwory na polu. Ranking przywołuje źródło wcześnie i zostawia Normal Spelle na później, aż źródło stanie na polu. Efekt „poświęć: zadaj” idzie na koniec. Talia bez takich kart jest szeregowana jak w zwykłym 1.3. Nie ma tu nazw kart.
- Gdy LP rywala spadnie do 0, linia kończy się krokiem, który wygrał, jako „FTK”. Jej ostatni etap to pole w chwili zwycięstwa. Silnik odtwarza taką linię i sprawdza zwycięstwo oraz dokładną liczbę obrażeń.
- Lista linii oznacza linię znaczkiem „FTK • 8000” albo „Obrażenia • N”. Odtwarzacz pokazuje LP rywala na planszy i jego spadek po kroku z obrażeniami. Ostatni etap linii FTK nazywa się „WYGRANA W TURZE 1”. Endboardy pokazują linie FTK w osobnym kaflu nad polami.
- Gracz zaczynający nie ma Battle Phase w turze 1, więc liczą się tylko obrażenia z efektów. OTK przez atak jako drugi gracz liczy wariant „1.3 • OTK jako drugi” (niżej).
- „Własne combo” kończy linię razem ze zwycięstwem („Wygrana w turze 1 • LP rywala 0”) i pokazuje obrażenia w przebiegu. Eksport i import JSON przenoszą pola `win` i `damage`, a import odrzuca plik, którego zwycięstwa albo liczby obrażeń silnik nie odtwarza. „Szukaj wariantów” od linii z obrażeniami szuka w tym wariancie: lepsza linia to wygrana, potem więcej obrażeń, a krótsza to ten sam wynik w mniej decyzjach.
- `toon-ftk-8000.json` (lista do importu w „Własnym combo”) to FTK Funny Dark Rabbit + Blue-Eyes Toon Dragon zagrane ręcznie w silniku. Ma 248 decyzji: 6 × 1000 z Dark Eradicator Warlock (5 × Toon Table of Contents, 1 × Toon Bookmark) i 4 × 500 z Toon Cannon Soldier, razem dokładnie 8000.

Pomiar na `toon-ftk.ydk` (22 otwarcia solo i 43 pary z Funny Dark Rabbit lub Blue-Eyes Toon Dragon). Od zera solver nie znajduje FTK przy budżecie 24 ani 96. Obrażenia zadaje 9 z 22 otwarć solo przy obu budżetach i 31 z 43 par (przed tym etapem: 1 / 8 otwarć solo i 2 / 18 par). Najwięcej to 3000 (Funny Dark Rabbit + Toon Bookmark: Warlock i Toon Cannon Soldier), przed tym etapem 1500. Para Funny Dark Rabbit + Blue-Eyes Toon Dragon daje 1000 przy budżecie 24 i 2000 przy 96. Najlepsze linie odchodzą od ręcznego FTK już przy pierwszym efekcie Funny Dark Rabbit (Perfect Toon World do ręki zamiast na pole). Żadna linia nie ma z nim wspólnych więcej niż 16 pierwszych decyzji. Dalej ranking wybiera inne wyszukania (Evil Box zamiast Animimicat) i odmawia wygnania przez Perfect Toon World, od którego zależy pętla. Gdy „Szukaj wariantów” zacznie od pierwszych 160 decyzji ręcznego FTK (3000 obrażeń), solver sam dogrywa zwycięstwo z dokładnie 8000. `skull-servant.ydk` i `cyber-dragon.ydk` nie zadają obrażeń z efektów w turze 1 (pomiar poprzedniego etapu, budżet 12).

### Metoda 1.3 • OTK jako drugi

Szósta pozycja listy „Metoda” przy imporcie YDK i w zadaniu „Przeszukaj otwarcia”, z osobnym wyborem „Pole rywala”. Wariant gra turę gracza, który zaczyna jako drugi: rywal ma turę 1 bez zagrań, a gracz gra turę 2 przez Main Phase 1 i Battle Phase.

- Pole rywala: puste (czysty sufit obrażeń), 1 potwór (Summoned Skull, 2500 ATK w ataku) albo 2 potwory (do tego Mystical Elf, 2000 DEF w obronie). To potwory vanilla położone przed startem pojedynku. Rywal nie ma efektów ani handtrapów i pasuje wszystko.
- Gracz nie dobiera karty w turze 2: ręka to samo otwarcie, jak w pozostałych metodach. Dzięki temu wynik zależy tylko od otwarcia, a nie od losowej szóstej karty.
- Ataki, cele ataku i koniec Battle Phase to zwykłe decyzje solvera z rozwidleniami. Równe ataki (ta sama karta z tym samym ATK) liczą się jako jeden wybór. Kolejność podpowiada najlepszy podział atakujących na potwory rywala. Pole w Main Phase 1 jest oceniane także po obrażeniach, które może zadać w ataku. Gdy rozgrywka minęła lepsze pole do ataku, solver wchodzi do Battle Phase także z niego.
- Linia kończy się zwycięstwem albo na początku Main Phase 2. Ranking: zwycięstwo, potem suma obrażeń (z walki i z efektów), potem pole. Linia zapisuje obrażenia, LP rywala i pole rywala. Ostatni cios liczy pełne obrażenia, więc linia OTK może pokazać więcej niż 8000.
- Lista linii: znaczki „Jako drugi • tura 2 z Battle Phase” oraz „OTK • 8000 • puste pole” albo „Obrażenia • N • 1 potwór”. Odtwarzacz pokazuje pole rywala nad planszą i licznik LP rywala. Etap „BATTLE PHASE” wypisuje ataki (kto atakuje co, obrażenia, zniszczenie). Ostatni etap to „WYGRANA W TURZE 2” albo „MAIN PHASE 2 · PO BATTLE PHASE”. Endboardy mają osobny kafel OTK.
- Takie linie nie trafiają do zadań liczonych od tury 1 (tura 3, presja, sondy, warianty, eksport, ranking dróg) ani do biblioteki Treningu z AI.

Pomiar (otwarcia solo i wszystkie pary, przy 18 procesach równolegle, więc czasy są zawyżone). Kolumna „OTK” podaje liczbę otwarć z wygraną w turze 2:

| Talia | Otwarcia | Budżet | Puste pole | 1 potwór | 2 potwory | Czas na otwarcie |
|---|---|---|---|---|---|---|
| cyber-dragon | solo (22) | 12 / 24 | 1 / 1 | 2 / 4 | 1 / 2 | 1,6–1,8 s / 3,1–3,3 s |
| cyber-dragon | pary (242) | 12 / 24 | 45 / 49 | 55 / 70 | 21 / 35 | 3,2–3,7 s / 5,0–6,3 s |
| skull-servant | solo (18) | 12 / 24 | 0 / 0 | 0 / 0 | 0 / 0 | 1,6–2,0 s / 2,9–3,3 s |
| skull-servant | pary (166) | 12 / 24 | 9 / 13 | 7 / 9 | 2 / 2 | 4,0–4,2 s / 6,7–7,0 s |

Toon i Branded (solo, budżet 12, puste pole) nie mają OTK: najlepsze wyniki to 7100 i 7500. Cyber Dragon częściej wygrywa przy jednym potworze rywala niż przy pustym polu, bo część jego przywołań wymaga potwora po stronie rywala. W Skull Servant 22 pary przy budżecie 24 kończą na 6000–7600 bez wygranej (np. dwa King of the Skull Servants i Vampire Sucker). Nie sprawdzono, czy z tych rąk da się w ogóle zadać 8000.

### Metoda 1.3 • przez turę rywala

Siódma pozycja listy „Metoda” przy imporcie YDK i w zadaniu „Przeszukaj otwarcia”, z osobnym wyborem „Tura rywala”. Wariant gra turę 1 do końca (jak „do końca tury”), potem turę rywala, i kończy linię na początku tury 3 gracza. Służy taliom, które grają w turze rywala (np. Unchained: Link Summon z potworem rywala, efekty po zniszczeniu własnych kart).

- Rywal nie ma efektów ani handtrapów i w swojej turze gra stały skrypt. Scenariusz „Ancient Rules”: Special Summon Summoned Skull (2500), Normal Summon Gene-Warped Warwolf (2000), potem atak. Scenariusz „Normal Summon”: tylko Warwolf i atak. Każdy potwór rywala atakuje najsilniejszego potwora gracza, którego zniszczy, a przy pustym polu atakuje bezpośrednio. Gracz nie dobiera kart.
- Odpowiedzi gracza w turze rywala (okna łańcucha, triggery po zniszczeniu, cele) to zwykłe decyzje solvera z rozwidleniami. Zakończenie tury 1 wcześniej jest gałęzią na każdym kroku Main Phase, więc karty mogą zostać w ręce na turę rywala.
- Ocena i ranking: najpierw różnica zasobów po turze rywala (własne pole i ręka minus pole rywala), potem wartość pola. Linia zapisuje scenariusz, liczbę usuniętych kart rywala, własne karty i LP obu stron.
- Lista linii: znaczek „Przez turę rywala • usunięto N”. Odtwarzacz ma etap „TURA RYWALA” z zagraniami rywala (↯) pomiędzy odpowiedziami gracza, pole rywala i LP obu stron. Ostatni etap to „PO TURZE RYWALA”. Warianty i eksport JSON są ukryte. Takie linie nie trafiają do zadań liczonych od tury 1 ani do Treningu z AI.

Pomiar na `unchained.ydk`, scenariusz „Ancient Rules”. Liczono najlepszą linię otwarcia przy 16 procesach równolegle, więc czasy są zawyżone. Interakcje i wartość nowego wariantu liczą się z pola po turze rywala, po zużyciu kart, więc nie da się ich wprost porównać z polem na końcu tury 1.

| Otwarcia | Budżet | Interakcje 1.3 / do końca tury / przez turę rywala | Usuwa ≥ 1 / ≥ 2 karty rywala | Otwarcia z Link Summon z potworem rywala | Czas (1.3 / do końca tury / przez turę rywala) |
|---|---|---|---|---|---|
| solo (19) | 12 | 0,32 / 0,32 / 0,16 | 0 / 0 | 0 | 0,8 / 1,0 / 1,0 s |
| solo (19) | 24 | 0,37 / 0,32 / 0,21 | 2 / 1 | 1 | 1,5 / 1,8 / 1,7 s |
| pary (183) | 12 | 0,94 / 0,95 / 0,58 | 43 / 12 | 28 (672 linie w 35 otwarciach) | 1,9 / 2,3 / 2,6 s |
| pary (183) | 24 | 0,96 / 0,99 / 0,66 | 48 / 17 | 31 (818 linii w 37 otwarciach) | 3,5 / 4,2 / 4,3 s |

- Przykład: Unchained Twins - Rakea + Reincarnation of the Unchained. Unchained Soul of Rage robi Link Summon z Summoned Skull (Unchained Soul Lord of Yama), a Unchained Hunger z Warwolfem (Unchained Soul of Abominable Rage). Rywal kończy turę z pustym polem, gracz ma 8000 LP.
- Na solo Unchained prawie nie ma czym odpowiedzieć: karta jest zużyta w turze 1 albo jej efekt wymaga drugiej karty. Przy budżecie 24 kartę rywala usuwają tylko Reincarnation of the Unchained i Abomination's Prison. Unchained Soul of Abominable Rage neguje tylko potwora z efektami, więc przeciw waniliowym potworom tych scenariuszy nie działa.
- W 73 parach przy budżecie 24 jakaś linia usuwa więcej kart rywala niż najlepsza. Ranking stawia wyżej linię, która zachowuje więcej własnych kart.
- Dla porównania, solo przy budżecie 12: Toon usuwa kartę rywala w 11 z 25 otwarć, Branded w 2 z 24. Żadna z tych talii nie robi Link Summon z potworem rywala.

## Linie dla rąk 3–5 kart

Solo i pary zostają podstawą biblioteki. Dla konkretnej ręki 3–5 kart (6 dla ręki gracza jako drugiego, granej jak tura 1 bez Battle Phase) solver szuka linii używającej całej ręki: wszystkie karty są prawdziwe, bez wypełniaczy. Ziarnem metody 1.3 są najlepsze znane linie solo i par zawarte w tej ręce. Każda jest odtwarzana z całą ręką, a solver rozszerza je o pozostałe karty. Metoda 0.8 szuka bez ziaren. Warianty End Phase, FTK, OTK i przez turę rywala nie dotyczą rąk 3–6 kart.

- „Test talii” → rozdania: przycisk „Szukaj linii dla tej ręki” przy wylosowanej ręce (lista A, gdy to talia otwarta w bibliotece). Liczy w przeglądarce, zwykle 5–30 s.
- „Kolejka” → „Przeszukaj otwarcia” → zakres „Ręka: wybierz 3–5 kart”: wybór kart z licznikiem kopii. Linie-ziarna strona bierze z biblioteki tej talii, a po „Otwórz linie” wyniki wracają do tej talii.
- Zakres „Najlepsze trójki”: dla N najlepszych par z biblioteki (domyślnie 20, według interakcji pola) zadanie dokłada każdą inną kartę Main Decku i szuka linii dla trójki. Karta gotowego zadania pokazuje trzy trójki z największym zyskiem. Pełnego wyliczania trójek nie ma: na Toon to 2597 trójek, ok. 3,6 h pracy wątku przy budżecie 12.
- Linie rąk mają własny klucz (`<karty ręki>_h<n>`), więc klucze solo i par się nie zmieniają, a stare biblioteki otwierają się jak dotąd. Filtr „Ręce 3–5” pokazuje linie z ręki co najmniej 3 kart. Kafel i „Analiza” podają zysk względem najlepszej znanej linii zawartej w ręce, np. „+1 interakcja względem pary X + Y”. Jeśli ta linia nie przechodzi w całości z pozostałymi kartami w ręce, na przykład dlatego, że wyszukuje kartę, która już jest w ręce, opis to zaznacza.
- Odtwarzacz, drzewo, trening linii, endboardy, próby, analiza i tura 3 działają na takich liniach bez wyjątków. AI treningu bierze linię ręki, gdy ręka AI zawiera wszystkie jej karty, i woli ją od pary przy wyższej ocenie. Ranking linii (Nauka) obejmuje tylko otwarcia solo i par oraz linie ręczne, więc linii rąk w nim nie ma.

Pomiar na tych samych rękach 5-kartowych (tasowanie 2, ziarna 1–200 dla Toon i Branded, 1–100 dla Ars Magna i Unchained). Punktem odniesienia jest dopasowanie, czyli najlepsza linia solo albo pary z biblioteki 1.3 o budżecie 12, zawarta w ręce. Jej pole liczymy z odtworzenia z całą ręką. Dla porównania: cała ręka metodą 1.3 z ziarnami. Czas liczony na wątek przy 20 wątkach równolegle.

| Talia | Interakcje: dopasowanie | Cała ręka, budżet 12 | Cała ręka, budżet 24 | Lepiej / gorzej / bez zmian (12) | Czas na rękę (12 / 24) |
|---|---|---|---|---|---|
| Toon | 4,59 | 5,10 | 5,29 | 106 / 16 / 78 | 10,6 / 20,4 s |
| Branded | 2,65 | 2,91 | 3,02 | 58 / 11 / 131 | 6,1 / 10,3 s |
| Unchained | 2,42 | 2,70 | 2,76 | 27 / 4 / 69 | 7,3 / 12,2 s |
| Ars Magna | 1,59 | 1,65 | 1,71 | 9 / 3 / 88 | 10,3 / 18,7 s |

- Gdy cała ręka wygrywa, zysk to zwykle jedna interakcja. Najczęściej wygrywa w Toon (53% rąk), w Branded i Unchained w ok. 28%, a w Ars Magna prawie nic nie wnosi (9%).
- Prawie wszystkie „gorsze” ręce to te, w których linia pary nie przechodzi w całości z pozostałymi kartami, więc jej pole jest dziś tylko założeniem. Jeśli linia pary przechodzi, cała ręka z ziarnami nie była gorsza w żadnej ręce Toon, Unchained i Ars Magna, a w Branded w jednej ze 165. Takich rąk z linią, która nie przechodzi w całości, jest sporo: Toon 66 z 200, Branded 35 z 200.
- Bez ziaren, czyli od zera, 1.3 na całej ręce przegrywa z dopasowaniem: Toon 4,57 i Branded 2,32 interakcji przy budżecie 12.
- „Najlepsze trójki” (20 par, budżet 12) na Toon: 427 trójek, 175 z zyskiem. Najlepsza trójka Dark-Eyes Illusionist Faceless Mage + Foolish Burial + Fire Formation - Tenki daje 5 interakcji, czyli +4 względem pary Dark-Eyes + Tenki. Druga, 2× Funny Dark Rabbit + Tri-Brigade Kitt, daje 6, czyli +3 względem pary. Na Branded jest 384 trójek, 36 z zyskiem, każda o +1. Najlepsza to Dogmatika Fleurdelis + Tri-Brigade Mercourier + Branded Fusion: 4 interakcje względem 3 z samej Branded Fusion.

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
- Pracę rozdzielamy pomiędzy niezależne moduły Web Worker. Lista par uwzględnia podwójne kopie dostępne w Main. Analiza jest ograniczona liczbą przebiegów, szerokością 4 oraz głębokością 128 decyzji. Metoda 1.3 ma limit 512 decyzji i 8 rozgrywek na jednostkę budżetu. Zapisuje do pięciu różnych układów pola dla otwarcia: trzy pierwsze z rankingu i do dwóch z najcięższym przywołaniem, których ranking nie pokazał. Ręka minimalna ma 1 lub 2 karty (linie dla całej ręki 3–6 kart opisuje sekcja „Linie dla rąk 3–5 kart”), kolejność i ziarno są ustalone. Brak wyniku przy tym budżecie nie wyklucza combo. Nie wszystkie decyzje silnika są obsługiwane. Wysoka ocena zasobów nie gwarantuje silnej pozycji.
- Kontrole TCG wykorzystują przypiętą bazę Project Ignis (baza główna, wydane dodatki i zapowiedzi), listę 2026.10 (obowiązuje od 19.10.2026), daty wydań TCG z data/tcg/released.json oraz korekty z tcg.js. Brak gwarancji zgodności ze wszystkimi rulingami i obecną listą turniejową.
- Własne wyniki korzystają z IndexedDB, ulubione z localStorage. Dostępność i trwałość pamięci przy otwieraniu lokalnego HTML zależą od przeglądarki, trybu oraz ścieżki pliku. Zachowaj źródłowe YDK. Obrazy wczytane z dysku działają do zamknięcia strony. Wbudowane kafelki są schematyczne. Nie dołączono oficjalnych ilustracji. Aplikacja z kolejką może je pobrać na dysk użytkownika na jego żądanie.
- Trening decyzji, drzewo i odtwarzacz obsługują nowe talie. Gotowy quiz handtrapów oraz raport 0.5 dotyczą Toon Tri-Brigade. Nowy test losowych rąk obsługuje importowane talie. Ranking linii, choke pointy i poradnik 1.2 obsługują importowane talie przez zadanie w kolejce. Bez kolejki dostępny jest gotowy wynik Toon. Wcześniejsze etapy opisano w V02.md–V11.md.

## Aktualizacja bazy kart

Gdy import talii zgłasza „Brak karty w bazie kart: kod …” albo „Poza pulą TCG …” dla karty z nowego dodatku, odśwież dane w katalogu data. Komunikat importu wymienia wszystkie problemy talii naraz, z nazwą i kodem każdej karty.

    npm run update:cards
    npm run build:desktop
    npm test

Pierwsze polecenie pobiera najnowsze rewizje BabelCDB, LFLists i CardScripts z Project Ignis (git, płytkie pobranie do katalogu tymczasowego) i podmienia data/db (cards.cdb, release-*.cdb, prerelease-*.cdb), data/lists/0TCG.lflist.conf oraz data/scripts (pliki główne, official, pre-release). Zapisuje nowe rewizje w setup.js i NOTICE.txt. Project Ignis oznacza kartę jako dostępną w TCG dopiero po przeniesieniu jej do bazy głównej, dlatego polecenie pobiera też z YGOPRODeck daty wydań TCG i zapisuje w data/tcg/released.json angielskie nazwy kart już wydanych oraz oficjalne kody kart, które w Project Ignis mają jeszcze kod zapowiedzi. Karta z zapowiedzi bez daty wydania TCG pozostaje poza pulą. Drugie polecenie przebudowuje studio.html z nową bazą, trzecie sprawdza wbudowane przykłady. Po aktualizacji uruchom ponownie aplikację z kolejką. Bez sieci: `node update-cards.js --from <katalog z klonami> --tcg <zapisana odpowiedź cardinfo.php?misc=yes>`. Przykładowe talie z dodatku BETB: ars-magna.ydk i destiny-hero.ydk.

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
