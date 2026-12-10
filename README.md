# Ostrava 3D

3D hra ve stylu GTA odehrávající se ve skutečné Ostravě – pro Android.

Celé město je postavené z dat OpenStreetMap: 42 000 budov podle skutečných půdorysů a výšek
(věž Nové radnice, Bolt Tower na vysoké peci, katedrála, Gong, Trojhalí), silnice s jednosměrkami,
tramvajové tratě se zastávkami, Ostravice s mosty, parky, lesy, komíny a těžní věže.

## Stažení

Hotové APK je v **Releases** (vpravo na stránce repozitáře) → `Ostrava3D.apk`.
Na telefonu povol instalaci z neznámých zdrojů.

## Co ve hře je

- chůze, plavání, kradení aut (řidiče vytáhneš), 6 typů aut, taxi
- provoz řízený podle skutečné silniční sítě, chodci, tramvaje DPO, které stavějí na zastávkách
- policie s hledaností 1–5 hvězd, pronásledování po silnicích, zatčení, lakovny
- 8 příběhových misí po celé Ostravě (Stodolní, Dolní oblast Vítkovice, Halda Ema, Poruba…)
- 30 schovaných hornických kahanů
- střídání dne a noci, neony na Stodolní, lampy, svítící okna
- minimapa a velká mapa celého města, ukládání postupu

## Jak se to staví

| Krok | Co dělá |
|---|---|
| `.github/workflows/fetch-osm.yml` | stáhne extrakt ČR z Geofabriku a vyřízne Ostravu do `data/osm/` |
| `scripts/build-map.mjs` | převede OSM data do `map.bin` + `map.json` (herní formát) |
| `npm run build` | zabalí hru (`src/`, Three.js) do `game.js` |
| `.github/workflows/build-apk.yml` | sestaví APK (WebView obal) a vydá ho do Releases |

Lokální test v prohlížeči: `npm ci && node scripts/build-map.mjs && npm run build`,
pak `python3 -m http.server` ve složce `app/src/main/assets`.

## Licence dat

Mapová data © přispěvatelé OpenStreetMap, licence ODbL – https://www.openstreetmap.org/copyright
