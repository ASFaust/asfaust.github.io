#!/bin/bash
# The histograms behind the posters: out/<name>.f32 and .json, about 200 MB per band each.
# usage: ./histograms.sh [name ...]   (all when no name is given)
# The number of workers is part of each recipe: it decides how the random numbers are divided up.
# Needs up to 40 GB of memory. All of them take about 40 minutes with 20 workers on a 32-thread PC.
cd "$(dirname "$0")" && mkdir -p out
want=" $* "
J() {   # name workers json
  [[ $# -eq 3 && ( "$want" == "  " || "$want" == *" $1 "* ) ]] || return 0
  echo "{\"resolution\":7016,$3}" > out/$1.params.json
  nice -n 10 node --max-old-space-size=60000 render.mjs out/$1.params.json out/$1 $2 | tail -1
}
NB='"colour_mode":"length","band_short":100,"band_mid":1000,"max_iter":5000'
BD='"xmin":-2.0,"xmax":1.15,"ymin":-1.575,"ymax":1.575,"method":"direct","sampler":"bisection"'
J F_embers 6 "$BD,\"samples\":600,\"seed\":7,\"max_iter\":100000"
J F_ameth 6 "$BD,\"samples\":150,\"nearby_points\":200,\"nearby_spread\":1e-4,\"max_iter\":200000,\"seed\":11"
J F_ghost 20 '"samples":1000000000,"max_iter":20,"xmin":-2.25,"xmax":1.35,"ymin":-1.8,"ymax":1.8,"method":"direct"'
J F_full2 20 '"samples":400000000,"max_iter":20000,"colour_mode":"length","band_short":200,"band_mid":2000,"xmin":-2.0,"xmax":0.9,"ymin":-1.45,"ymax":1.45,"method":"direct"'
J F_mini 20 "\"samples\":300000000,$NB,\"xmin\":-1.805,\"xmax\":-1.715,\"ymin\":-0.045,\"ymax\":0.045"
J F_head 20 "\"samples\":300000000,$NB,\"xmin\":-2.08,\"xmax\":-0.98,\"ymin\":-0.55,\"ymax\":0.55"
J F_heart 20 "\"samples\":200000000,$NB,\"xmin\":-0.75,\"xmax\":0.45,\"ymin\":-0.6,\"ymax\":0.6"
