# Duel Atelier • druga analiza wygody

Stan na 23 grudnia 2026, wersja 1.7.0. Opisy problemów dotyczą stanu sprzed zmian. **Etapy 1–3 są już w kodzie**, wynik opisuje [Stan wdrożenia](#stan-wdrożenia).

[Klikalna makieta stołu](makieta-symulator.html) • [Zrzuty](analiza-2/) • [Poprzedni plan](PLAN.md)

## Podsumowanie

Stół wygląda dobrze, a przeciąganie, menu przy karcie i podgląd efektów działają. Najwięcej kłopotu sprawia rytm gry:

- **Za dużo pytań.** W jednej turze AI gra zatrzymała się 19 razy. W 10 przypadkach AI niczego nie aktywowało. Tryb „Auto” dał te same 19 pytań.
- **Za mało wyjaśnień.** Dziennik zapisuje ataki AI bez celu i obrażeń. LP spada z 8000 do 1400, a z wpisów nie wynika dlaczego.
- **Brak drogi powrotnej.** Pomyłki nie da się cofnąć, a odświeżenie strony kasuje grę bez ostrzeżenia.
- **Telefon.** Decyzje leżą pod stołem albo zasłaniają go oknem.

Są też dwa błędy do szybkiej naprawy: Spacja na zaznaczonej opcji pasuje zamiast ją wybrać, a widok „Test talii” przerywa rysowanie wyjątkiem.

### Dziewięć zmian w kolejności zysku do kosztu

| Nr | Zmiana | Co zyskuje gracz | Koszt | Problemy |
|---:|---|---|---|---|
| 1 | „Gdy ważne” zamiast „Auto” | 12 pytań zamiast 19 w zbadanej turze | mały | S1 |
| 2 | Spacja i Enter wykonują zaznaczoną opcję | Klawiatura nie marnuje reakcji | mały | S2 |
| 3 | Naprawa „Testu talii” | Lista rąk znów się pokazuje | mały | A1 |
| 4 | Prawdziwe nagłówki i cel wyboru w oknach | Wiadomo, czy karta jest kosztem, materiałem czy celem | mały | S3, S5, S6 |
| 5 | Ostrzeżenie przed zamknięciem trwającej gry | F5 nie kasuje pojedynku po cichu | mały | S13 |
| 6 | Dziennik z celem, obrażeniami i LP | Widać, skąd wzięła się strata | średni | S11 |
| 7 | Panel decyzji zamiast okna, na telefonie stały na dole | Stół jest widoczny podczas decyzji | średni | S4, S18 |
| 8 | Skrót tury AI i czytelny koniec gry | Wiadomo, co zrobiło AI i kiedy gra się odwróciła | średni | S10, S12 |
| 9 | Cofanie decyzji i powrót do tury | Można poprawić pomyłkę i przećwiczyć wariant | duży | S7 |

## Jak sprawdzano

- **Aplikacja.** Osobna kopia z własnym portem i katalogiem danych, Chromium 1217. Działająca aplikacja nie była ruszana.
- **Gry.** Sześć pojedynków, trzy jako pierwszy i trzy jako drugi gracz. Pary: Branded – Memento, Toon Tri-Brigade – Unchained, Cyber Dragon – Skull Servant, Unchained – Branded, Memento – Cyber Dragon, Ars Magna – Toon. Trzy doszły do końca. Część ruchów wykonywał skrypt klikający przyciski.
- **Okna.** 1366 × 768, 1920 × 1080 i telefon 390 × 844 w emulacji.
- **Strona w chmurze.** Lokalna kopia gotowej wersji z około 21 grudnia, z fikcyjnym kontem. Ostatnie niezapisane zmiany w `sites/` oceniono tylko z kodu.

**Czego nie wiadomo.** Nie ma danych od prawdziwych graczy: ani nagrań, ani statystyk, ani rozmów. Wagi problemów to ocena na podstawie własnych gier i liczenia kroków. Nie sprawdzono czytnika ekranu, fizycznego telefonu ani pojedynku dwóch osób przez sieć. Automatyczna kontrola dostępności (axe) objęła stół, stronę główną chmury i okno pokoju, ale nie pozostałe widoki Studia. Czasy mierzono na komputerze obciążonym innymi obliczeniami.

Oznaczenia: **[widziane]** odtworzone w przeglądarce, **[z kodu]** wynika z czytania źródeł, **[przypuszczenie]** wymaga sprawdzenia.

## Symulator: „Trening z AI”

### Liczba kroków

| Zagranie | Dziś | Po zmianach |
|---|---|---|
| Normal Summon myszą | 3: karta, akcja, strefa | bez zmian |
| Normal Summon przeciągnięciem | gest i 1 kliknięcie | bez zmian |
| Aktywacja zaklęcia z ręki | 3 | bez zmian |
| Link-2 z listy w panelu | 3–4: potwór, materiały, strefa | bez zmian |
| Atak | 3 kliknięcia albo 1 przeciągnięcie | bez zmian, wynik widać przed wyborem |
| Tura AI, tryb „Wszystkie” lub „Auto” | 14–19 pasów | 12 zamiast 19 w zmierzonej turze |
| Koniec tury | 1 | 1, a gdy został atak lub Normal Summon: 2 |

Liczba pytań w turze AI pochodzi z pomiaru po wdrożeniu. Pozostałe liczby „po zmianach” wynikają z projektu.

### S1. Gra pyta o reakcję zbyt często
**Waga: krytyczna • koszt: mały, pełna wersja średni • [widziane]**

- **Odtworzenie:** Cyber Dragon kontra Skull Servant, ziarno 5, zaczyna AI, tryb „Wszystkie”.
- **Dowód:** 19 pytań w turze 1, w tym 10 przy pustym łańcuchu. Branded kontra Memento, ziarno 42: 17 pytań, w tym 10 przy pustym. Toon FTK kontra Memento: 14 pytań. „Auto” dało dokładnie tyle samo co „Wszystkie”, bo pomija tylko reakcję na własne ostatnie ogniwo ([studio-duel.js:12](../../studio-duel.js)).
- **Skutek:** gracz zaczyna pasować odruchowo i przepuszcza ważne zagranie. Alternatywa „Ignoruj” wyłącza wszystkie reakcje.
- **Propozycja:** zastąpić „Auto” trybem „Gdy ważne”. Najpierw prosta reguła: pytaj, gdy ostatnie ogniwo należy do AI. Potem dołożyć przywołania i ataki, przy których karta gracza może odpowiedzieć. Obok „Pas” dodać „Nie pytaj do końca tury”.
- **Uwaga:** prosta reguła pominie okna po samym przywołaniu, ważne na przykład dla Infinite Impermanence. „Zawsze” musi zostać.

### S2. Spacja pasuje mimo zaznaczonej karty
**Waga: wysoka • koszt: mały • [widziane]**

- **Odtworzenie:** okno reakcji, Tab do „Dołącz do łańcucha · Ash Blossom”, Spacja.
- **Skutek:** gra pasuje. Ash Blossom zostaje w ręce, a okazja przepada.
- **Dowód:** [02-spacja-na-zaznaczonej.png](analiza-2/02-spacja-na-zaznaczonej.png), [studio-train.js:217](../../studio-train.js).
- **Propozycja:** Spacja na przycisku działa jak kliknięcie. Pasuje tylko wtedy, gdy nic nie jest zaznaczone. Osobny klawisz P pasuje zawsze.

### S3. Nagłówek mówi o zagraniu, którego nie było
**Waga: średnia • koszt: mały • [widziane]**

- **Odtworzenie:** zacznij grę z Branded. Pierwsze pytanie pojawia się we własnej Draw Phase.
- **Skutek:** „Odpowiadasz na zagranie?” i „Dołącz do łańcucha” przy pustym łańcuchu. Nowy gracz szuka zagrania AI, którego nie ma. Online na telefonie dzieje się to samo.
- **Dowód:** [01-reakcja-pusty-lancuch.png](analiza-2/01-reakcja-pusty-lancuch.png), [18-chmura-telefon-reakcja.png](analiza-2/18-chmura-telefon-reakcja.png), [studio-duel.js:67](../../studio-duel.js).
- **Propozycja:** „Draw Phase: chcesz coś aktywować?” i „Aktywuj”. Przy łańcuchu: „AI aktywuje One for One”.

### S4. Okno zasłania stół w chwili decyzji
**Waga: wysoka • koszt: średni • [widziane]**

- **Odtworzenie:** dowolna reakcja lub wybór karty.
- **Skutek:** środek stołu znika pod oknem, reszta ciemnieje. Aby sprawdzić pole, trzeba zamknąć okno i otworzyć je ponownie. Ta sama lista stoi już w prawym panelu. Na telefonie okno zakrywa niemal całe pole.
- **Dowód:** [01-reakcja-pusty-lancuch.png](analiza-2/01-reakcja-pusty-lancuch.png), [08-telefon-reakcja.png](analiza-2/08-telefon-reakcja.png).
- **Propozycja:** jedno miejsce decyzji. Na komputerze prawy panel z ogniwem AI, kartą i skutkiem. Na telefonie stały panel na dole. Okno zostaje dla dużych wyborów z talii.

### S5. Okno wyboru nie mówi, po co wybierasz kartę
**Waga: wysoka • koszt: mały • [widziane]**

- **Odtworzenie:** aktywuj Fallen of the White Dragon albo zrób Link Summon.
- **Skutek:** okno pokazuje „Wybierz · nazwa”, a panel obok „Wyślij z Extra Decku na cmentarz”. Koszt można wziąć za cel. Przy materiałach brakuje licznika, a dwie kopie tej samej karty różni tylko „nr 8” i „nr 9”. Miniatury mają około 30 px.
- **Dowód:** [03-koszt-bez-opisu.png](analiza-2/03-koszt-bez-opisu.png), [05-material-link.png](analiza-2/05-material-link.png). Opis istnieje już w panelu (`optText`).
- **Propozycja:** użyć tego samego opisu w obu miejscach: „Koszt: wyślij na cmentarz”, „Materiał Link 1 z 2”. Kopie połączyć w jedną pozycję „× 2”.

### S6. Pytania „Tak/Nie” są ścianą tekstu
**Waga: średnia • koszt: mały • [widziane]**

- **Odtworzenie:** efekt opcjonalny, na przykład drugi efekt Branded in High Spirits.
- **Skutek:** oba przyciski powtarzają cały angielski opis. Różnią się jednym słowem na początku, a nagłówek brzmi „Odpowiedz na pytanie silnika”.
- **Dowód:** [04-tak-nie.png](analiza-2/04-tak-nie.png).
- **Propozycja:** pytanie raz u góry, pod nim „Tak, dodaj kartę” i „Nie używaj”.

### S7. Pomyłki nie da się cofnąć
**Waga: wysoka • koszt: duży • [widziane]**

- **Odtworzenie:** „Przywołaj normalnie”, potem Esc przy wyborze strefy. Nic się nie dzieje. Trzeba dokończyć zagranie.
- **Skutek:** jedno złe kliknięcie psuje trening. „Zakończ turę” działa od razu, nawet gdy zostały ataki.
- **Dowód:** brak cofania w `studio-train.js`. „Własne combo” ma je w [studio-manual.js:464](../../studio-manual.js).
- **Propozycja:** „Cofnij” do poprzedniej decyzji gracza. Silnik ma ziarno i zapis odpowiedzi, więc może odtworzyć partię bez ostatniej z nich. Trzeba też przywrócić plan i pamięć AI, stąd duży koszt. Partię z cofnięciem oznaczyć w podsumowaniu. Wcześniej, małym kosztem, dodać ostrzeżenie przy końcu tury z niewykorzystanym atakiem.

### S8. Każde zagranie pyta o strefę: zostaje bez zmian
**Decyzja: strefę zawsze wybiera gracz • [widziane]**

- **Dowód:** 21 ze 130 decyzji we własnych turach (około 16%). Na telefonie wybór strefy przewija stronę i ucina górę stołu: [09-telefon-strefa.png](analiza-2/09-telefon-strefa.png).
- **Dlaczego nie automatycznie:** strefa bywa częścią efektu. Karty „Elfnote” sprawdzają na przykład, czy coś stoi na środkowym polu. Automat psułby takie zagrania.
- **Błąd znaleziony przy okazji:** gdy strefę wybierał efekt (np. Elfnotes: Aristeia of Trust), gra po cichu brała pierwszą wolną. Teraz pyta gracza, także przy kilku strefach naraz.
- **Możliwe później:** podpowiedź przy strefie, na którą wskazuje znacznik Link rywala. W zbadanej turze Relinquished Anima wskazywała M4. Podpowiedź niczego nie wybiera.

### S9. Panel podaje listę zamiast skrótu
**Waga: niska • koszt: mały • [widziane]**

- **Odtworzenie:** własna Main Phase z kilkoma zagraniami.
- **Skutek:** każda pozycja zawiera kilka wierszy tekstu efektu. Przy 27 pozycjach lista przewija się nawet na 1920 px. „Zakończ turę” stoi obok „Przejdź do Battle Phase” i wygląda tak samo.
- **Dowód:** [19-po-turze-ai.png](analiza-2/19-po-turze-ai.png).
- **Propozycja:** jedna pozycja na kartę: nazwa i akcja. Tekst po wybraniu karty. Fazy przenieść na pasek nad stołem.

### S10. Trudno zrozumieć turę AI
**Waga: wysoka • koszt: średni • [widziane]**

- **Odtworzenie:** gra, w której zaczyna AI, animacje „normalnie”.
- **Skutek:** przez około 4,5 s planowania ręka i stosy są przygaszone, a nagłówek brzmi „Rozdanie gotowe”. O planowaniu mówi tylko mały wiersz w panelu. Potem około 28 s animacji, podczas których panel pokazuje już przyszłe pytanie. Po negacji na środku znów stoi „Co zagrywasz?”, a reakcję AI widać tylko w dzienniku. Po turze brakuje skrótu.
- **Dowód:** [06-planowanie-ai.png](analiza-2/06-planowanie-ai.png), [19-po-turze-ai.png](analiza-2/19-po-turze-ai.png), [studio-train.js:776](../../studio-train.js).
- **Propozycja:** „AI planuje turę” z paskiem i czytelnym stołem. „Pokaż od razu wynik” podczas animacji. Po turze trzy fakty: co stoi, co grozi, czego nie wiesz.
- **Uczciwość gry:** powód zagrania pokazywać dopiero po jego wykonaniu i bez zdradzania zakrytych kart.

### S11. Dziennik nie wyjaśnia strat
**Waga: wysoka • koszt: średni • [widziane]**

- **Odtworzenie:** Branded kontra Memento, ziarno 42, tura 2.
- **Skutek:** LP spada z 8000 do 1400. Wpisy mówią tylko „Atak · Mementoal Tecuhtlica” i „Atak · S:P Little Knight”. Nie ma celu, obrażeń ani stanu LP.
- **Dowód:** [07-koniec-gry.png](analiza-2/07-koniec-gry.png), [studio-train.js:591](../../studio-train.js). Cała gra to 123 wpisy, z czego 39 w turze 2.
- **Inne kłopoty:** „polityka”, „przeszukiwanie”, „plan tury • 26 rozgrywek”, „1 KROKÓW”. Potwór przywołany jawnie bywa opisany jako „zakryta karta”.
- **Propozycja:** „AI • Atak S:P Little Knight (1600) → bezpośrednio, Ty −1600, zostaje 1400”. Tury zwijane, filtr „Tylko walka”, kliknięcie karty wskazuje ją na polu. Szczegóły planu AI pod rozwinięciem.

### S12. Koniec gry nie uczy
**Waga: średnia • koszt: średni • [widziane]**

- **Odtworzenie:** dograj partię do końca.
- **Skutek:** podsumowanie mówi, że LP spadło do 0, ale nie kiedy i od czego. Dalej jest żargon, na przykład „średnio 72.93 decyzji”. Przyciski następnej gry leżą na końcu przewijanego panelu.
- **Dowód:** [07-koniec-gry.png](analiza-2/07-koniec-gry.png), [studio-train.js:832](../../studio-train.js).
- **Propozycja:** przyciski na górze, potem największa strata LP i tabela LP po turach. Niewykorzystane reakcje podać tylko jako fakt, bez oceny. Reszta pod „Szczegóły”.

### S13. Odświeżenie kasuje grę
**Waga: wysoka • koszt: mały dla ostrzeżenia, średni dla zapisu • [widziane]**

- **Odtworzenie:** F5 lub „Wstecz” podczas gry.
- **Skutek:** gra znika bez pytania. Wracają też domyślne talie i tryb łańcucha „Wszystkie”.
- **Dowód:** jedyne ostrzeżenie w aplikacji ma edytor, [studio-editor.js:89](../../studio-editor.js).
- **Propozycja:** ostrzeżenie w trakcie gry i zapamiętanie ustawień. Później zapis ziarna i decyzji z „Wróć do gry”.

### S14–S20. Pozostałe

| Nr | Ekran i odtworzenie | Skutek i dowód | Waga | Propozycja | Koszt |
|---|---|---|---|---|---|
| S14 | Stół. Kliknij zagrywalną kartę, potem inną. [widziane] | Karta oglądana i zagrywalna mają tę samą złotą ramkę (zmierzone, identyczny cień). | średnia | Trzy znaki: złota ramka z kropką, biała ramka, koralowa kreska dla celu. | mały |
| S15 | Stół, sama klawiatura. [widziane] | 31 naciśnięć Tab do pierwszej karty w ręce. Brak strzałek po polu i skrótów faz. Cyfry nie działają w oknach. | średnia | Strzałki po stole, cyfry dla opcji, B i E dla faz, Z dla cofania. | średni |
| S16 | Panel karty, 1366 × 768. [widziane] | Tekst efektu zaczyna się pod obrazkiem i pięcioma kontrolkami, na dole ekranu. „PL · polski” jest ucięte. [Zrzut](analiza-2/02-spacja-na-zaznaczonej.png) | średnia | Mały obrazek obok nazwy, od razu tekst. Opcje obrazka pod rozwinięciem. | mały |
| S17 | Stół, 1366 × 768. [widziane] | Karty na polu mają około 52 × 76 px, statystyki 8 px. Faza to zwykły tekst. | średnia | Jeden pasek z turą i fazami zamiast dwóch. W makiecie karta ma około 60 × 88 px. | średni |
| S18 | Telefon, własna tura. [widziane] | „Zakończ turę” zaczyna się na 744 px, lista zagrań pod ekranem, dziennik na 1316 px, opis karty na 1566 px. 33 z 50 kontrolek jest niższych niż 44 px. | wysoka | Stały panel decyzji na dole, dziennik i karta wysuwane. | średni |
| S19 | Formularz startu. [widziane] | Na telefonie „Start” leży na 932 px, pod ekranem, a talia AI jest przed Twoją. „Toon Tri-Brigade” występuje dwa razy. [Zrzut](analiza-2/10-telefon-start.png), [komputer](analiza-2/11-start-1366.png) | średnia | Najpierw Twoja talia, „Start” zawsze widoczny, „Zagraj jak ostatnio”. | mały |
| S20 | „Ignoruj”, potem nowa gra. [widziane] | Tryb zostaje w kolejnych grach, choć łatwo o nim zapomnieć. | niska | Zapamiętać tryb świadomie i pokazać go przy „Start”. | mały |

**Co działa dobrze i powinno zostać:** przeciąganie z podświetleniem stref, strzałka ataku, menu przy karcie, ostrzeżenie o odkrytej ręce, wyłączanie animacji przy ograniczonym ruchu. Tekst stołu ma kontrast od 5,1 do 1. Tylko ramka pustej strefy jest słaba (2,1 do 1).

## Pozostała część aplikacji lokalnej

| Nr | Ekran i odtworzenie | Skutek i dowód | Waga | Propozycja | Koszt |
|---|---|---|---|---|---|
| A1 | Więcej → Test talii. [widziane] | Wyjątek „goal is not a function”. Lista rąk się nie rysuje. Zmienna z [studio-lab.js:170](../../studio-lab.js) przesłania funkcję użytą w linii 240. [Zrzut](analiza-2/12-test-talii-blad.png) | wysoka | Zmienić nazwę zmiennej i dodać test. | mały |
| A2 | Dowolna zakładka, potem „Wstecz”. [widziane] | Adres się nie zmienia, więc „Wstecz” opuszcza aplikację. Adres `#trening` działa tylko przy starcie ([studio-app.js:1000](../../studio-app.js)). | średnia | Adres dla każdego widoku. | średni |
| A3 | Odtwarzacz, pierwsze wejście. [widziane] | Nadal otwiera ostatni etap drugiej linii (8 z 8). [Zrzut](analiza-2/13-odtwarzacz.png) | średnia | Zaczynać od ręki. „Pole końcowe” jako osobny przycisk. | mały |
| A4 | Więcej → Nauka. [widziane] | Aktywna talia zmienia się na przykład Toon. [Zrzut](analiza-2/15-nauka.png) | średnia | Zostawić talię gracza, przykład otwierać na życzenie. | średni |
| A5 | Nawigacja. [widziane] | 5 zakładek i lista „Więcej”. Na telefonie jedna lista z 16 pozycjami. „Ćwicz combo” i „Trening z AI” brzmią podobnie. | średnia | Grupy z poprzedniego planu: Linie, Nauka, Trening, Analiza. | duży |
| A6 | Drzewo i Endboardy. [widziane] | Długie teksty przed wynikami. Endboardy na telefonie mają 13 985 px wysokości. | niska | Wynik najpierw, objaśnienia pod rozwinięciem. | średni |
| A7 | Kolejka na telefonie. [widziane] | „Zakończ proces” stoi obok zwykłych akcji. Widać pełną ścieżkę danych. [Zrzut](analiza-2/14-telefon-kolejka.png) | średnia | Przenieść do ustawień z potwierdzeniem. | mały |
| A8 | Własne combo. [widziane] | Start pod dolną krawędzią przy 1366 × 768. | niska | Przycisk przyklejony do dołu formularza. | mały |
| A9 | Stopka każdego widoku. [widziane] | Zawsze mówi o grze jako pierwszy, także przy liniach dla drugiego gracza. | niska | Treść zależna od linii albo krótsza stopka. | mały |
| A10 | Przejście do Odtwarzacza. [przypuszczenie] | 1566 ms na obciążonym komputerze. Lista rysuje wszystkie 1129 linii. | niska | Zmierzyć na wolnym komputerze, dopiero potem rysować tylko widoczne. | średni |

Widok „Ręka” obejrzano pobieżnie i nie oceniano osobno.

## Strona w chmurze

Stół online używa tego samego interfejsu co trening. Problemy S2–S6, S14, S15 i S18 dotyczą więc także gry przez sieć, a jedna poprawka służy obu miejscom.

| Nr | Ekran i odtworzenie | Skutek i dowód | Waga | Propozycja | Koszt |
|---|---|---|---|---|---|
| C1 | Utwórz pokój. [z kodu] | Zaproszenie to 12-znakowy klucz do przepisania. Link działa tylko dla osób, które już dołączyły. | wysoka | „Kopiuj zaproszenie” z linkiem, który otwiera „Dołącz” z wpisanym kluczem. | średni |
| C2 | Okno pokoju lub importu. Kliknij tło. [widziane] | Okno znika, a wpisany pseudonim przepada. Import YDK używa tego samego okna, więc wklejona lista też jest zagrożona [z kodu]. [page.jsx:33](../../sites/app/page.jsx) | średnia | Nie zamykać tłem, gdy coś wpisano. | mały |
| C3 | Strona główna. [widziane] | „Trening z AI” jest tylko małym przyciskiem przy talii. Osoba bez partnera nie widzi, że może zagrać od razu. [Zrzut](analiza-2/16-chmura-1366.png) | średnia | Drugi główny przycisk „Zagraj z AI”. | mały |
| C4 | Talia → Karty → Siatka. [widziane] | 19 obrazków pojawia się przez około 8 s nawet przy natychmiastowej odpowiedzi serwera, bo każdy czeka 450 ms ([page.jsx:244](../../sites/app/page.jsx)). | średnia | Obrazki z pamięci podręcznej serwera pobierać po kilka naraz. Limit zostawić dla nowych. | średni |
| C5 | Nagłówek i tytuł karty. [widziane] | Strona nazywa się TCG Explorer, aplikacja Duel Atelier. [Zrzut](analiza-2/17-chmura-telefon.png) | niska | Jedna nazwa. Zmiana adresu i domeny osobno. | mały |
| C6 | Gra online w tle. [z kodu] | Tytuł karty nie sygnalizuje Twojego ruchu. | średnia | „Twój ruch” w tytule, bez zgód na powiadomienia. | mały |
| C7 | Wyjście, usuwanie, kopiowanie. [z kodu] | Systemowe okna przeglądarki i część surowych komunikatów błędów. | niska | Własne okna i zdania z następnym krokiem. | średni |

Strona główna i okno pokoju przeszły automatyczną kontrolę bez uwag. Na telefonie nie ma poziomego przewijania. 29 z 43 kontrolek jest niższych niż 44 px, najczęściej ma 40 px.

## Co z poprzedniego planu

| Stan | Punkty |
|---|---|
| **Zrobione** | Oprawa stołu, odtwarzacza i treningu. Sterowanie odtwarzacza mieści się przy 1366 × 768. „Porównaj pola” zwinięte. Menu przy karcie, przeciąganie, tryby łańcucha, animacje i dźwięk, ograniczony ruch. Filtry i wyszukiwanie zostają po zmianie zakładki. |
| **Częściowo** | Nawigacja: 5 zakładek i „Więcej” zamiast czterech obszarów. Cele dotykowe 44 px. Klawiatura. Telefon: brak poziomego przewijania, ale układ pozostaje długi. |
| **Zostało** | Linia otwierana od ręki (A3). Nauka bez zmiany talii (A4). Stopka zgodna ze scenariuszem (A9). Pełny raport gry na żądanie (S11, S12). Adres i powrót (A2). Pomiar listy (A10). Sprawdzenie z pięcioma graczami. |
| **Nieaktualne** | Liczby o 13–14 zakładkach i sterowaniu poniżej ekranu. Stara `makieta.html` jako wzór stołu. |

## Proponowane etapy

Każdy etap daje działający fragment i osobny przegląd. Etapy 1–4 dotyczą głównie `studio-train.js`, `studio-duel.js` i `studio.css`, których inni teraz nie zmieniają. `studio.html` trzeba przebudować ze źródeł w uzgodnionym momencie.

| Etap | Zakres | Pliki | Ukończony, gdy | Ryzyko |
|---|---|---|---|---|
| **1. Szybkie poprawki** (mały) | S2, S3, S5, S6, S13 bez zapisu, S14, S20, A1, ostrzeżenie przy końcu tury, nagłówek podczas planowania | `studio-train.js`, `studio-duel.js`, `studio.css`, `studio-lab.js` | Spacja na Ash Blossom aktywuje ją. „Test talii” rysuje się do końca. Okno i panel mają ten sam opis. F5 w grze pyta. | Małe. `studio-lab.js` ma cudze niezapisane zmiany. |
| **2. Mniej pytań** (mały, potem średni) | S1: „Gdy ważne”, „Nie pytaj do końca tury” | `studio-duel.js`, `studio-train.js`, potem `simulator.js`, `sites/arena-src/bridge.js` | Ziarno 5: wyraźnie mniej niż 19 pytań. Ash Blossom na One for One nadal dostępna. „Zawsze” daje 19. | Średnie: pominięte ważne okno. Potrzebne testy dla typowych handtrapów. |
| **3. Stół i telefon** (średni) | S4, S9, S15–S19: panel decyzji, pasek faz | `studio-train.js`, `studio-duel.js`, `studio.css` | Przy 1366 × 768 i 390 × 844 widać całe pole, rękę i decyzję bez przewijania. Turę da się zagrać klawiaturą. | Średnie: ten sam stół działa online. |
| **4. Zrozumieć grę** (średni) | S10, S11, S12: dziennik, skrót tury, koniec gry | `studio-train.js`, `simulator.js` | Suma obrażeń w dzienniku zgadza się z LP. Skrót nie zdradza zakrytych kart. | Średnie: ujawnienie ukrytej informacji. |
| **5. Cofanie i zapis** (duży) | S7, reszta S13, „Wróć do tury” | `simulator.js`, worker treningu, `studio-train.js` | Po cofnięciu pole, ręce, LP i losowanie są identyczne jak przed decyzją. Tylko tryb z AI. | Duże: pamięć AI i czas odtwarzania długich partii. |
| **6. Reszta Studia** (średni) | A2–A4, A7–A9 | `studio-app.js`, `studio-insight.js`, `desktop-ui.js` | „Wstecz” wraca do poprzedniego widoku. Nauka nie zmienia talii. | Średnie: pliki są teraz edytowane przez innych. |
| **7. Chmura** (średni) | C1–C6 | `sites/app/page.jsx`, `sites/app/layout.tsx`, `sites/sync/sync.mjs` | Druga osoba dołącza z linku bez przepisywania. Siatka 19 kart z pamięci w mniej niż 2 s. | Średnie: wymaga osobnego wdrożenia. |

**Rekomendacja:** przed etapem 4 pokazać nowy stół trzem–pięciu graczom.

### Stan wdrożenia

Etapy 1 i 2, stan na 23 grudnia 2026:

| Kryterium | Wynik |
|---|---|
| Spacja na zaznaczonej Ash Blossom | Aktywuje ją. P pasuje zawsze. |
| „Test talii” | Rysuje się do końca z listą rąk. |
| F5 w trwającej grze | Przeglądarka pyta o potwierdzenie. |
| Koniec tury z niewykorzystanym atakiem lub Normal Summon | Pierwsze kliknięcie ostrzega, drugie kończy turę. |
| Ziarno 5, Skull Servant (AI) – Cyber Dragon | „Zawsze” 19 pytań, „Gdy ważne” 12, „Ignoruj” 0. |
| Efekt przenoszący potwora (Aristeia) | Gracz wskazuje środkową strefę i potwór tam trafia. |

Pytań jest 12, a nie 9 z pierwotnego celu. Dziewięć pada po aktywacji AI. Trzy pozostałe to chwile po przywołaniu, w których gracz może użyć Infinite Impermanence, więc ich pominięcie ukrywałoby ważną reakcję.

Tryb porównano też z „Zawsze” w 12 rozegranych zestawieniach, z ręką pełną kart do reakcji albo ze zwykłymi taliami. W turach AI „Gdy ważne” pyta przy 210 z 329 okien, a każda karta, której dało się użyć w turze AI, pojawiła się w niej w pytaniu choć raz. Karty bez wskazanej chwili, np. Called by the Grave i Forbidden Droplet, mają dodatkowe pytanie w Standby Phase AI i w Damage Step, po jednym na fazę i na walkę.

#### Poprawki po partiach testowych

Siedmiu agentów rozegrało w przeglądarce 22 pełne partie. Powstałe po nich poprawki przejrzano w dwóch rundach. Zmieniło się:

- **Pytania, które znikają same.** Panel ich nie pokazuje. Podczas animacji widać „AI gra dalej…”, a Spacja tylko kończy animację.
- **Ofiara.** Gra pyta także o jedyną możliwą ofiarę i uprzedza o niej przed przywołaniem potwora poziomu 5 lub wyższego. Koszt i materiał bez wyboru mają wpis w dzienniku, a jedyna dozwolona strefa komunikat.
- **Nagłówki.** Podają trwającą walkę („Twój atak: X → Y”, „Damage Step: X → Y”) i to, że AI kończy fazę albo turę.
- **Opis pytanego efektu.** Numer efektu pochodzi z kopii pojedynku, więc okno nie opisuje innego efektu tej samej karty. W skanie 5418 pytań z bazy skryptów bez opisu zostało 663 zamiast 2252, a około 1% dopasowań nadal wygląda podejrzanie.
- **Tryby.** „Ignoruj” nadal pyta o wyzwolone efekty Twoich kart. „Gdy ważne” pyta po własnym ogniwie, jeśli AI właśnie dobrało kartę, a przy własnym ataku tylko wtedy, gdy AI odpowiedziało albo Twoja karta działa wyłącznie przy deklaracji.
- **Ukryte karty.** Zakryty potwór AI nie ma nazwy w pytaniu o ofiarę ani o pozycję.

Do etapu 4 odłożono cele i obrażenia AI w dzienniku, niejasny opis negacji oraz wpisy, które zdradzają ukryte interakcje AI.

#### Etap 3: stół i telefon

| Kryterium | Wynik |
|---|---|
| 1366 × 768 i 390 × 844 bez przewijania | Widać całe pole, rękę i pytanie. Długa lista pokazuje pierwsze opcje i znak „Jeszcze N ↓”. Długi opis jednej reakcji bywa na telefonie ucięty i trzeba go przewinąć. |
| Tura samą klawiaturą | Działa: strzałki, cyfry, B, M, E, P i Esc. |
| Stół online | Partia dwóch miejsc, komputera i telefonu, przeszła lokalnie bez błędów. Na serwerze nie sprawdzano. |

- **Panel zamiast okna (S4, S9).** Okno zostało tylko dla karty upuszczonej na strefę i dla wyboru z więcej niż ośmiu różnych kart spoza stołu. We własnej fazie lista ma jedną pozycję na kartę.
- **Pasek faz (S17).** Tura, fazy i tryb pytań są w nagłówku strony. Karty na polu mają przez to więcej miejsca.
- **Atak.** Przy każdym celu widać wynik z samych ATK i DEF, bez efektów kart.
- **Ochrona przed pomyłką.** Klik ani klawisz nie odpowiada na pytanie, zanim skończy się animacja, ani przez pierwsze 0,25 s po jego pojawieniu się.
- **Karta (S16).** Mały obrazek stoi obok nazwy, a pod nim od razu jest tekst.
- **Telefon (S18).** Decyzja, przebieg, karta i opcje gry są w zakładkach pod stołem. „Tak” i „Nie” stoją zawsze na dole panelu.
- **Start (S19).** Twoja talia jest pierwsza, „Start” zawsze widoczny, a „Zagraj jak ostatnio” wczytuje poprzednie zestawienie i od razu rozdaje karty.

Na telefonie karta na polu pokazuje tylko ATK albo DEF. Poziom i znacznik negacji są w zakładce „Karta”. Osobnej decyzji wymaga rezygnacja z wyboru materiałów po omyłkowym przywołaniu, bo zależy od silnika.

#### Etap 4: zrozumieć grę

| Kryterium | Wynik |
|---|---|
| Suma obrażeń w dzienniku zgadza się z LP | Zgadza się po każdym kroku w pełnych grach testowych, razem z kosztami i leczeniem. |
| Skrót nie zdradza zakrytych kart | Liczy tylko odkryte karty. W trakcie gry dziennik nie podaje też liczby interakcji AI. |

- **Dziennik (S11).** Tury są zwijane i mają bilans LP. Atak podaje cel, wynik i pozostałe LP. Cele, koszty i wybory stoją pod swoim zagraniem.
- **Negacje.** Wpis mówi, czyja karta przepadła i co ją zanegowało: „Twoja karta X: efekt zanegowany przez: karta AI Y”.
- **Tura AI (S10).** Podczas planowania widać pasek limitu czasu, a stół zostaje czytelny. Po turze AI jeden wiersz podsumowuje stół.
- **Koniec gry (S12).** Największa strata, LP po turach i niewykorzystane karty są na wierzchu, reszta pod „Szczegóły gry AI”.
- **Pytania.** Okno podaje cel i deklarację AI oraz ogniwo, które zaraz się rozpatrzy, więc kolejne pytania Perfect Toon World się różnią. Częste angielskie nazwy opcji są po polsku, a oryginał jest w opisie. Rzadkie zostają po angielsku.
- **Nazwy jawnych kart.** Potwór Fusion i jego materiały nie są już podpisane jako „zakryta karta”.

Stół online ma nadal prosty dziennik bez wyników ataków i bez skrótu tury.

Większe zmiany nawigacji (A5) i ekranów analizy (A6) najlepiej odłożyć do rozmów z graczami.

## Makieta

[makieta-symulator.html](makieta-symulator.html) działa bez sieci. Ma trzy sceny: turę AI z reakcją, własną turę i koniec gry. Przełącznik „Telefon 390 × 844” pokazuje układ mobilny, a „Co się zmienia” opisuje zmiany.

- Karty i pole pochodzą z prawdziwego rozdania Cyber Dragon – Skull Servant, ziarno 5. Koniec gry używa liczb z partii Branded – Memento, ziarno 42.
- To scenariusz, nie silnik gry. Tura AI jest skrócona, efekty po walce pominięte, a przeciągania i stosów nie odtworzono.
- Sprawdzono ją myszą, klawiaturą i dotykiem w trzech rozmiarach oraz przy ograniczonym ruchu. Kontrola axe zgłosiła tylko pasek makiety, który nie należy do aplikacji.

![Reakcja bez okna zasłaniającego stół](analiza-2/20-makieta-reakcja.png)

![Układ na telefonie](analiza-2/22-makieta-telefon.png)

## Znalezione przy okazji

- Karta 74733322, „Artmage Academic Arcane Arts Acropolis”, pokazała obrazek „Theorealize”. Wygląda to na błąd danych, nie interfejsu, i wymaga osobnego sprawdzenia.
