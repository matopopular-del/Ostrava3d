#!/usr/bin/env bash
# Stáhne data Ostravy z OpenStreetMap (Overpass API) do data/osm/*.json.gz
set -euo pipefail
BBOX="49.790,18.140,49.865,18.330"   # jih,západ,sever,východ
OUT=data/osm
mkdir -p "$OUT"
SERVERS=("https://overpass-api.de/api/interpreter" "https://overpass.kumi.systems/api/interpreter" "https://maps.mail.ru/osm/tools/overpass/api/interpreter")

q() { # název, dotaz
  local name=$1 body="[out:json][timeout:600][maxsize:1073741824];($2);out geom qt;"
  for s in "${SERVERS[@]}"; do
    for try in 1 2; do
      echo "== $name z $s (pokus $try)"
      if curl -sS --fail --max-time 900 --data-urlencode "data=$body" "$s" -o "$OUT/$name.json"; then
        if python3 -c "import json,sys;d=json.load(open('$OUT/$name.json'));print(len(d['elements']),'prvků');sys.exit(0 if d['elements'] else 1)"; then
          gzip -9f "$OUT/$name.json"; return 0; fi
      fi
      sleep 20
    done
  done
  echo "Nepodařilo se stáhnout $name"; return 1
}

q buildings  "way[building]($BBOX);relation[building]($BBOX);"
q roads      "way[highway~\"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$\"]($BBOX);"
q rail       "way[railway~\"^(tram|rail|light_rail)$\"]($BBOX);"
q water      "way[natural=water]($BBOX);relation[natural=water]($BBOX);way[waterway~\"^(river|canal|stream)$\"]($BBOX);way[water=river]($BBOX);relation[water=river]($BBOX);"
q green      "way[leisure~\"^(park|garden|pitch|stadium)$\"]($BBOX);way[landuse~\"^(grass|forest|meadow|recreation_ground|cemetery|allotments|industrial|railway)$\"]($BBOX);way[natural~\"^(wood|scrub|heath)$\"]($BBOX);relation[landuse=forest]($BBOX);relation[leisure=park]($BBOX);"
q pois       "node[man_made~\"^(chimney|tower|mineshaft)$\"]($BBOX);way[man_made~\"^(chimney|tower|mineshaft|gasometer|works)$\"]($BBOX);node[\"railway\"=\"tram_stop\"]($BBOX);node[place]($BBOX);node[tourism]($BBOX);"
ls -la "$OUT"
