# Musicline

Twórz tematyczne zestawy muzyczne i drukuj karty do gry przy stole. Na jednej połowie karty jest kod QR, na drugiej rok wydania, tytuł i wykonawca.

## Uruchomienie

1. Zainstaluj zależności przez `pnpm install`.
2. Skopiuj `.env.example` do `.env` i uzupełnij `DATABASE_URL` (MySQL) oraz `ADMIN_SECRET`.
3. Uruchom `pnpm exec prisma migrate deploy`. Jeśli istniejąca baza nie ma historii migracji i odpowiada dokładnie schematowi `0_init`, przed pierwszym wdrożeniem oznacz ten stan przez `pnpm exec prisma migrate resolve --applied 0_init`.
4. Opcjonalnie uruchom `pnpm db:seed`, aby dodać przykładowe zestawy.
5. Uruchom `pnpm dev`.

## Zestawy i druk

Wybierz **Nowy zestaw**, wpisz nazwę i klucz administratora. Dodaj utwory ręcznie lub użyj przycisku **Zaproponuj utwory**. Generator zwraca propozycje z potwierdzonym nagraniem YouTube, więc wymaga `NUXT_YOUTUBE_API_KEY` i może zwrócić mniej pozycji, niż zamówiono. Gdy temat odpowiada istniejącej kategorii, generator najpierw sprawdza jej utwory. Nowe propozycje z DeepSeek wymagają `NUXT_DEEPSEEK_API_KEY`. Przed zapisem można zmienić propozycje, w tym rok wydania i identyfikator filmu. Zapis nowego zestawu i zbiorcze dopisywanie sprawdzają ostateczne nagrania ponownie. Bezpośrednie audio pozostaje dostępne przy edycji pojedynczego utworu w katalogu.

Otwórz zestaw i wybierz **Sprawdź odtwarzalność zestawu**, aby zobaczyć, które źródła udało się potwierdzić. Z wyników możesz otworzyć każdy odtwarzacz i odsłuchać nagranie albo ponowić sprawdzanie pozostałych utworów. Opcja **Drukuj tylko potwierdzone karty** filtruje awers i rewers bez zmiany zawartości katalogu.

Drukuj w dwóch przebiegach. Każda strona A4 mieści do 48 kart w układzie 4 × 12. Najpierw wybierz **Drukuj awers (QR)**. Przełóż arkusze na drugą stronę wzdłuż długiej krawędzi i użyj **Drukuj rewers (odpowiedzi)** w tej samej kolejności arkuszy. W obu przebiegach ustaw A4, skalę 100% i wyłącz nagłówki oraz stopki. Możesz też zapisać obie strony kart jako osobne pliki PDF. Zacznij od kartki próbnej, żeby ustalić sposób podawania papieru w swojej drukarce.

W środowisku docelowym ustaw `NUXT_PUBLIC_SITE_URL` na publiczny adres aplikacji przed wygenerowaniem PDF. Telefon musi mieć dostęp do tego adresu również po wydrukowaniu kart.

## Odtwarzanie

Kod QR otwiera odtwarzacz bez logowania. W sekcji **Ustawienia gry** na stronie głównej ustaw początek i długość fragmentu dla wszystkich kart. Odtwarzacz korzysta z ustawień zapisanych w lokalnej pamięci przeglądarki na urządzeniu odtwarzającym, niezależnie od danych utworu. Domyślnie fragment zaczyna się w 20. sekundzie i trwa 30 sekund. Odtwarzanie kończy się najpóźniej wraz z nagraniem. Jeśli początek wypada poza nagraniem, odtwarzanie zaczyna się od zera. Test odtwarzalności zalicza utwór po 5 sekundach faktycznego odtwarzania. Jeśli przeglądarka zablokuje autoodtwarzanie, gracz może nacisnąć **Odtwórz**.

Bezpośredni adres audio HTTPS pozwala odtwarzać nagranie bez pokazywania tytułu, wykonawcy i roku. Użyj pliku audio dostępnego dla urządzeń graczy. Bez adresu audio aplikacja używa odtwarzacza YouTube, który może pokazywać informacje o filmie. Ustaw `NUXT_YOUTUBE_API_KEY`, aby wyszukiwać filmy dla utworów bez podanego identyfikatora YouTube.

## Zarządzanie katalogiem

Otwórz **Zarządzaj katalogiem** i wpisz klucz administratora. Możesz tworzyć i edytować kategorie i utwory oraz przenosić utwory między kategoriami. Adres QR pozostaje ten sam przy edycji lub przenoszeniu utworu.

Usunięcie kategorii usuwa także wszystkie jej utwory. Wydrukowane kody QR dla usuniętych utworów przestają działać.

## Import JSON do zestawu

Na stronie zestawu wybierz **Importuj JSON**. Wklej JSON lub wczytaj plik i podaj klucz administratora. Możesz użyć tablicy lub obiektu z polem `songs`, po maksymalnie 60 utworów na import.

```json
{
  "songs": [
    {
      "title": "Never Gonna Give You Up",
      "artist": "Rick Astley",
      "releaseYear": 1987,
      "youtubeId": "dQw4w9WgXcQ",
      "startTime": 0,
      "clipLength": 30
    }
  ]
}
```

Wymagane są `title`, `artist` i liczbowy `releaseYear`. `youtubeId` to opcjonalny identyfikator filmu. Bez niego aplikacja wyszuka nagranie. Opcjonalne pola `startTime` (0–3600) i `clipLength` (1–3600) przyjmują całkowite sekundy. Start 0 oznacza początek nagrania. Kategorię wyznacza otwarty zestaw. Duplikaty są pomijane. Jeśli nagrania YouTube nie uda się potwierdzić, utwór nadal zostanie zaimportowany, a formularz pokaże ostrzeżenie.
