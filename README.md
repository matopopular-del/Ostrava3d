# Ostrava 3D

3D hra ve stylu GTA odehrávající se ve skutečné Ostravě – pro Android.

Celé město je postavené ze skutečných dat:
- **OpenStreetMap** – půdorysy 42 000 budov, silnice s jednosměrkami, tramvajové tratě se zastávkami, řeky, komíny, těžní věže
- **ČÚZK – DMP 1G a DMR 5G** (laserové skenování) – skutečné výšky budov a tvary střech, 80 000 stromů na skutečných místech, terén (Halda Ema, údolí Ostravice)
- **ČÚZK – Ortofoto ČR** – letecké snímky jako povrch země a barvy střech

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
| `.github/workflows/fetch-cuzk.yml` | stáhne ortofoto a výškové modely ČÚZK do `data/cuzk/` |
| `scripts/build-map.mjs` | převede OSM data do `map.bin` + `map.json` (herní formát) |
| `npm run build` | zabalí hru (`src/`, Three.js) do `game.js` |
| `.github/workflows/build-apk.yml` | sestaví APK (WebView obal) a vydá ho do Releases |

Lokální test v prohlížeči: `npm ci && node scripts/build-map.mjs && npm run build`,
pak `python3 -m http.server` ve složce `app/src/main/assets`.

## Licence dat

Mapová data © přispěvatelé OpenStreetMap, licence ODbL – https://www.openstreetmap.org/copyright
Ortofoto ČR, DMR 5G, DMP 1G © ČÚZK, licence CC BY 4.0
