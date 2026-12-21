# TCG Explorer • Arena

Prywatny test dla dwóch osób. Zaloguj się do ChatGPT i otwórz stronę. Tylko osoby z dostępem do tej witryny mogą zagrać. Klucz pokoju daje miejsce przy stole osobie, która ma już dostęp do witryny.

## Jak rozpocząć

1. Na komputerze gospodarza wybierz gotową talię lub zaimportuj YDK. Gotowce są chronione przed nadpisaniem. Wybierz „Karty” i „Edytuj kopię”, aby zapisać osobną wersję.
2. Kliknij „Utwórz pokój”. Wybierz TCG albo Genesys, ustaw pseudonim i wskaż, kto rozpoczyna. W Genesys domyślny limit to 100 punktów. Data listy jest wyświetlana przy limicie. Obowiązuje jedna lista i limit dla obu stron, a punkty obejmują Main, Extra i Side. Bez własnej talii możesz wybrać „Cyber Dragon · start”. Do samodzielnego testu zaznacz „Próba solo”.
3. W grze dwuosobowej przekaż klucz zaproszonej osobie. Wybiera ona „Dołącz z kluczem” i wskazuje własną talię. Gra zacznie się automatycznie.
4. Wybieraj zagrania z listy. Spacja pasuje przy opcjonalnej odpowiedzi. Kliknięcie karty pokazuje jej tekst. Polecenie „Poddaj się” kończy grę.

## Gdzie działa silnik

### Obrazki kart

Wybierz talię i otwórz „Obrazki kart”. „Pobierz obrazki talii” zapisuje pliki na tym urządzeniu, a „Zapisz ZIP” eksportuje już dostępne grafiki z bieżącego zestawu. Każda karta ma w archiwum najlepszą pobraną wersję oraz opcjonalną ilustrację z końcówką `.art.jpg`. Gdy pobieranie się przerwie, wybierz „Wznów pobieranie”. Pliki zapisane w przeglądarce zostaną pominięte. „Sprawdź połączenie” sprawdza początek próbnego pliku JPEG na serwerze.

Jeżeli masz już grafiki z wersji desktopowej, możesz wskazać katalog `images` z podfolderami `small`, `full` i `cropped`. Aplikacja odczyta z niego karty z bieżącego zestawu i zachowa je lokalnie.

### Tłumaczenia z MCP

Studio i Atelier domyślnie pokazują polski opis, gdy jest dostępny. W panelu karty można przełączyć język na oryginał. „Zarządzaj” → „Tłumaczenia MCP” pozwala wybrać język, sprawdzić pokrycie bieżącej talii i odświeżyć bibliotekę. Galeria, Studio, trening i pokój 1v1 korzystają z jednego wyboru języka na danym urządzeniu i koncie. Jeśli nie ma tłumaczenia, pojawia się oryginał. Listę języków znajdziesz też obok przycisku „Oryginał” w panelu karty. Zmiana języka nie wymaga ponownego rozpoczynania gry. Zmiany w otwartym Studio są sprawdzane co minutę i po powrocie do karty przeglądarki.

Biblioteka tłumaczeń jest wspólna dla osób z dostępem do prywatnej witryny. Synchronizacja działa w jedną stronę. Komputer przekazuje najnowszy zapis ChatGPT dla pary karta–język, bez danych talii, historii czatu, ustawień i wpisów Ollamy. Serwer odrzuca nieaktualne wersje względem nazwy i tekstu karty. Zachowuje podział PSCT i ostrzeżenia „do sprawdzenia”. Usunięcie pliku na komputerze nie usuwa udostępnionego tłumaczenia.

Moduł Windows jest w `sync/`. Wersja zainstalowana w `%LOCALAPPDATA%\TCG-Explorer\TranslationSync` zawiera program Node.js 24 i pomocniczy plik `SyncCredential.exe` budowany z `SyncCredential.cs`. Klucze są przechowywane wyłącznie w Menedżerze poświadczeń Windows. Dostęp usługi Sites jest ograniczony do skonfigurowanej domeny HTTPS. Zapis wymaga dodatkowego klucza, którego skrót administrator ustawia w sekrecie `TCG_TRANSLATION_HASH`. Program `node sync.mjs --configure` przyjmuje konfigurację przez ukryte wejście terminala. Nie umieszczaj kluczy w repozytorium lub poleceniach. Plik `settings.json` zawiera wyłącznie ścieżkę do katalogu tłumaczeń.

Zadanie „TCG Explorer - MCP translations” sprawdza zmiany co minutę przy zalogowanym użytkowniku Windows i działającym WSL. Bez zmian pomija wysyłkę i raz na godzinę porównuje stan zdalny. `status.json` zawiera liczniki ostatniej kontroli. W razie problemu kolejne uruchomienie ponowi próbę. Aby zatrzymać synchronizację, wyłącz zadanie w Harmonogramie zadań Windows.

### Rozgrywka

Pojedynek prowadzi przeglądarka, w której utworzono pokój. Proces Web Worker na komputerze gospodarza uruchamia silnik OCGCore WASM. Obie przeglądarki korzystają ze zwykłego HTTPS do tej samej witryny. Nie ma połączeń przychodzących do domowej sieci. W czasie gry pozostaw otwartą kartę z planszą. Gdy przeglądarka ją uśpi, spotkanie czeka na gospodarza. Wejdź ponownie w „Wznów grę” z tego samego konta. Komputer odtworzy stan z zapisanego rozdania i kolejnych decyzji. Pokój wygasa po 30 minutach oczekiwania, po 6 godzinach bez ruchu lub 5 minut po zakończeniu. Wygasłe rekordy są usuwane przy tworzeniu kolejnego pokoju.

Sites sprawdza konto i miejsce gracza, numer stanu oraz indeks opcji. Gotowce pochodzą z wbudowanego katalogu. D1 przechowuje listy gracza oraz stan pokojów, w tym kopie obu talii, ziarna tasowania i decyzje. Gość otrzymuje swój widok, bez ukrytych kart przeciwnika. Komputer gospodarza zna obie talie i może zmienić przebieg gry. Graj z osobami zaufanymi. To wersja towarzyska. Do gry rankingowej potrzebny jest niezależny serwer rozstrzygający ruchy.

W prywatnym teście obsługiwany jest TCG, pojedynczy pojedynek, do 100 tur i 5000 decyzji. Część nietypowych efektów ma ograniczoną liczbę propozycji lub jedną odpowiedź domyślną. Na planszy online możesz używać przeciągania, ataków strzałką i przełącznika reakcji tak jak w treningu z AI. Przycisk „Grafiki kart” otwiera import z dysku i opcjonalne pobieranie z YGOPRODeck do pamięci przeglądarki. Arena, edytor, wyszukiwanie combo i trening z AI korzystają ze wspólnej galerii. Wybierz talię w galerii i skorzystaj z paska akcji. Analiza gotowca tworzy kopię po ukończeniu pracy. Studio działa także po przełączeniu na galerię w tej samej karcie. Zamknięcie okna analizy lub odświeżenie strony przerywa obliczenia.

Zapis w edytorze synchronizuje talie i linie z D1. Poczekaj na napis „Zapisano na koncie”. Limit wynosi 100 talii, poniżej 1 125 000 bajtów na skompresowaną analizę oraz 250 tys. znaków na zestaw szkiców. Gdy synchronizacja się nie powiedzie, pozostaje lokalna wersja w pamięci Studio, o ile przeglądarka umożliwia zapis. Przy konflikcie zapisz kopię przed odświeżeniem. Starsze talie z tej przeglądarki można przenieść przez „Zarządzaj” i „Zapisz na koncie”. Listy spoza aktualnych zasad TCG oraz Genesys są dostępne w Studio i nie pojawiają się przy tworzeniu pokoju. Szkice znajdziesz na stronie głównej edytora. Obrazki talii, widocznych wyników i pojedynczej karty pobiera się na żądanie. Grafiki, ustawienia i przebieg treningu pozostają na urządzeniu. Ilustracje nie są zawarte w projekcie.

W oknie karty możesz włączyć „Nowy wygląd karty (podgląd)”. Zaznaczanie kart oraz akcje w podglądzie cmentarza, kart wygnanych i Extra Decku korzystają z interfejsu treningu. Parowanie telefonu w sieci lokalnej i tłumaczenia przez lokalną Ollamę działają w wersji desktopowej. Witryna nie łączy się z prywatną siecią komputera.

## Źródła i budowanie

Katalog `sites/` zawiera kod aplikacji nakładany na projekt Vinext z ChatGPT Sites. W repozytorium witryny pozostają konfiguracja hostingu, wersje zależności, identyfikator projektu i pliki wynikowe. W tym katalogu nie przechowujemy kluczy, danych użytkowników ani drugiej kopii skompresowanego Studio.

1. Użyj kopii roboczej witryny z bazą D1 `DB`. Przenieś z tego katalogu pliki aplikacji z `app/`, `public/`, `db/`, `drizzle/` oraz `arena-src/`. Zachowaj konfigurację witryny i pozostałe pliki szablonu. Utwórz katalog `lib/`, jeżeli go brakuje.
2. Do generowania danych wybierz osobną, czystą kopię projektu silnika. Polecenia poniżej tworzą w niej pliki tymczasowe. Test `play.mjs` sprawdza widoczność kart oraz odtwarzanie ruchów z obu perspektyw dla ośmiu talii.
3. Przed publikacją odśwież archiwum źródeł `public/sources.tar.gz.bin` w kopii witryny, uwzględniając wyłącznie publiczny kod, licencje i zależności. Zbuduj witrynę i uruchom lokalny podgląd na porcie 49189 z lokalnymi migracjami D1.
4. Uruchom `node /ścieżka/do/sites/checks/arena.mjs` z katalogu witryny. Test tworzy fikcyjne konta wyłącznie w lokalnej bazie, sprawdza prywatność, konflikty zapisu i odrzucenie nieprawidłowego wyboru kart.

GNU AGPL v3. Silnik i dane z https://github.com/Talorvi/ygo-forever/tree/cd788c152c052561edcd4608b41ddcb5cba90448 . Pozostałe informacje zawiera public/licencja.txt. Projekt niezależny, nieoficjalny.

W czystej kopii podanej rewizji z Node.js 24 wykonaj npm ci. Nałóż aktualizacje z engine-src, a następnie skopiuj pliki JS i MJS z arena-src do katalogu głównego tej kopii. Wykonaj node pack.mjs ABSOLUTNA_SCIEZKA_WITRYNY, następnie node arena-build.mjs ABSOLUTNA_SCIEZKA_WITRYNY oraz node play.mjs ABSOLUTNA_SCIEZKA_WITRYNY. W katalogu witryny zainstaluj zależności z package-lock.json i wykonaj npm run build. Aplikacja używa Vinext, integracji logowania Sites i bazy D1 o nazwie DB. Migracje są w drizzle. Nie wystawiaj lokalnego podglądu publicznie. Uwierzytelnione nagłówki pochodzą od platformy Sites.

### Profile gotowych talii

W lokalnej aplikacji z kolejką otwórz **Talie wbudowane → O talii → Edytuj profil**. Wybierz zdjęcie (najlepiej 3:1), wpisz opis, opcjonalne lore i strategię. Tekst obsługuje podzbiór HTML i Markdown (m.in. akapity, nagłówki, pogrubienie, kursywę, listy i odsyłacze HTTP/HTTPS). Pusty opis przywraca opis z pakietu. Możesz wyróżnić do 12 różnych linii z pakietu, nadając każdej własny podpis. W galerii Areny otwórz **Gotowe → O talii**. Kliknięcie wyróżnienia uruchamia odtwarzacz. Profil jest wspólny dla graczy. Nie umieszczaj w nim danych prywatnych.

W MCP ygo-ai wywołaj `tcgCombos` z `{"action":"profile","deck":"memento"}`. Odpowiedź zawiera bieżący profil, flagę hasBanner i katalog lines. Do zapisu użyj `action: "saveProfile"` z tym samym deck i polem profile jako tekstem JSON. Podaj wartość updated z odczytu i tylko zmieniane pola. Przykład pierwszego zapisu po sprawdzeniu klucza w katalogu:

```json
{"action":"saveProfile","deck":"memento","profile":"{\"updated\":0,\"strategy\":\"**Plan gry**\",\"featured\":[{\"key\":\"54550967_m186-1pcrryj\",\"name\":\"Otwarcie z Angwitch\"}]}"}
```

Pola description, lore i strategy przyjmują po 12 000 znaków, banner to data URI JPEG/PNG/WebP do 320 000 znaków. Pusty ciąg usuwa zdjęcie, a featured jako pusta tablica usuwa wyróżnienia. Konflikt wersji wymaga ponownego odczytu. Przechowywane są klucze linii z pakietu. Jeśli linia zniknie po wymianie pakietu, wyróżnienie jest ukrywane.

Źródłem danych jest katalog profiles obok translations w TCG_HOME. Windows bez własnego TCG_HOME używa folderu wskazanego przez TranslationSync/settings.json, jeśli skonfigurowano synchronizację. Zadanie synchronizacji przesyła profile do prywatnej Areny jednokierunkowo. Zapis z przeglądarki gracza jest wyłączony. Po aktualizacji kodu MCP uruchom ponownie istniejący serwer, jeśli nadal udostępnia poprzedni schemat narzędzia.
