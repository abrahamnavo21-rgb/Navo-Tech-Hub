#!/bin/sh
# Downloads the training photos (about 2.8 GB).   sh download.sh DATA_FOLDER
set -e
mkdir -p "$1/ccmt"; cd "$1"
H=https://huggingface.co/datasets
get() { echo "$2"; curl -fL --retry 3 -sS -o "$2" "$H/$1"; }
for i in 0 1 2; do get "Project-AgML/crop_pest_disease_classification/resolve/main/raw/train-0000$i-of-00003.parquet" "ccmt/$i.parquet"; done
for i in 0 4; do get "dpdl-benchmark/cassava/resolve/main/data/train-0000$i-of-00008.parquet" "ug_train$i.parquet"; done
get dpdl-benchmark/cassava/resolve/main/data/test-00000-of-00003.parquet ug_cassava.parquet
get InriaXagriscienceFM/cassava_tapioca_cassava_leaf_disease_tamil_nadu_classificati/resolve/main/data/train-00000-of-00001.parquet india.parquet
get AI-Lab-Makerere/beans/resolve/main/data/validation-00000-of-00001.parquet beans_a.parquet
get AI-Lab-Makerere/beans/resolve/main/data/test-00000-of-00001.parquet beans_b.parquet
get frgfm/imagenette/resolve/main/320px/validation-00000-of-00001.parquet nette.parquet
