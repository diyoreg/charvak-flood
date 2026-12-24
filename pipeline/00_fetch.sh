#!/bin/bash
# Загрузка открытых данных: Overture Maps и ESA WorldCover. Аргументы: python, каталог raw
PY=$1; RAW=$2; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p $RAW/ovt $RAW/lc; cd $RAW/ovt
D=68.6,40.65,70.56,42.12
$PY -I $HERE/overture.py base water "id,names.primary as name,subtype,class,geometry" "" $D water.parquet >water.log 2>&1 &
$PY -I $HERE/overture.py base infrastructure "id,names.primary as name,subtype,class,height,geometry" "" 69.9,41.58,70.05,41.68 infra.parquet >infra.log 2>&1 &
$PY -I $HERE/overture.py divisions division "id,names.primary as name,names.common as common,subtype,class,population,geometry" "" $D div.parquet >div.log 2>&1 &
$PY -I $HERE/overture.py buildings building "id,height,num_floors,class,geometry" "" 68.7,40.88,70.2,41.75 bld.parquet >bld.log 2>&1 &
for t in N39E066 N39E069 N42E066 N42E069; do
  curl -s -f -o ../lc/$t.tif https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${t}_Map.tif || echo "lc $t failed" &
done
wait; tail -n 2 *.log; ls -la ../lc
