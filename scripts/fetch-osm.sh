#!/usr/bin/env bash
# Stáhne OSM extrakt ČR z Geofabriku, vyřízne Ostravu a uloží vrstvy jako GeoJSON (data/osm/*.geojson.gz)
# Data: © přispěvatelé OpenStreetMap, licence ODbL
set -euo pipefail
BBOX="18.140,49.790,18.330,49.865"   # západ,jih,východ,sever
OUT=data/osm
mkdir -p "$OUT" /tmp/osm
sudo apt-get update -qq && sudo apt-get install -y -qq osmium-tool >/dev/null
curl -sSL --fail --retry 3 -o /tmp/osm/cz.pbf https://download.geofabrik.de/europe/czech-republic-latest.osm.pbf
ls -la /tmp/osm/cz.pbf
osmium extract -b "$BBOX" --strategy smart -o /tmp/osm/ova.pbf /tmp/osm/cz.pbf --overwrite

layer() { # název, filtry...
  local name=$1; shift
  osmium tags-filter /tmp/osm/ova.pbf "$@" -o /tmp/osm/$name.pbf --overwrite
  osmium export /tmp/osm/$name.pbf -f geojsonseq -o /tmp/osm/$name.geojsonseq --overwrite \
    --attributes=id -x print_record_separator=false
  gzip -9c /tmp/osm/$name.geojsonseq > "$OUT/$name.geojsonseq.gz"
  echo "$name: $(wc -l < /tmp/osm/$name.geojsonseq) prvků"
}
layer buildings  wr/building wr/building:part
layer roads      w/highway=motorway,trunk,primary,secondary,tertiary,unclassified,residential,living_street,service,pedestrian,motorway_link,trunk_link,primary_link,secondary_link,tertiary_link,footway,cycleway
layer rail       w/railway=tram,rail,light_rail
layer water      wr/natural=water wr/water w/waterway=river,canal,stream wr/waterway=riverbank
layer green      wr/leisure=park,garden,pitch,stadium,playground wr/landuse=grass,forest,meadow,recreation_ground,cemetery,allotments,industrial,railway,village_green,orchard,brownfield wr/natural=wood,scrub,heath,grassland
layer pois       n/man_made n/railway=tram_stop n/place n/tourism n/amenity=place_of_worship,townhall,theatre n/historic n/natural=tree wr/man_made=chimney,tower,mineshaft,gasometer,storage_tank,silo
ls -la "$OUT"
