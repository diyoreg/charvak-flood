#!/bin/bash
# Загрузка открытых данных: Overture Maps, ESA WorldCover, Copernicus DEM GLO-30 и его водная маска. Аргументы: python, каталог raw
PY=$1; RAW=$2; HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p $RAW/ovt $RAW/lc $RAW/dem $RAW/wbm; cd $RAW/ovt
D=68.6,40.65,70.56,42.12
$PY -I $HERE/overture.py base water "id,names.primary as name,subtype,class,geometry" "" $D water.parquet >water.log 2>&1 &
$PY -I $HERE/overture.py base infrastructure "id,names.primary as name,subtype,class,height,geometry" "" 69.9,41.58,70.05,41.68 infra.parquet >infra.log 2>&1 &
$PY -I $HERE/overture.py divisions division "id,names.primary as name,names.common as common,subtype,class,population,geometry" "" $D div.parquet >div.log 2>&1 &
$PY -I $HERE/overture.py buildings building "id,height,num_floors,class,geometry" "" 68.7,40.88,70.2,41.75 bld.parquet >bld.log 2>&1 &
# запад: Сырдарья до Чардары
W=67.5,40.5,68.75,41.9
$PY -I $HERE/overture.py divisions division "id,names.primary as name,names.common as common,subtype,class,population,geometry" "" $W div_w.parquet >div_w.log 2>&1 &
$PY -I $HERE/overture.py buildings building "id,height,num_floors,class,geometry" "" 67.85,40.6,68.75,41.3 bld_w.parquet >bld_w.log 2>&1 &
# Ташкент: улицы, кварталы и границы районов (шаг 14)
T=69.08,41.14,69.54,41.45; mkdir -p tas
$PY -I $HERE/overture.py transportation segment "id,names,class,subclass,subtype,geometry" "and subtype='road' and names.primary is not null" $T tas/seg.parquet >seg.log 2>&1 &
$PY -I $HERE/overture.py divisions division_area "id,division_id,names,subtype,class,country,region,geometry" "" $T tas/area.parquet >area.log 2>&1 &
$PY -I $HERE/overture.py divisions division "id,names,subtype,class,population,hierarchies,geometry" "" $T tas/div.parquet >tdiv.log 2>&1 &
for t in N39E066 N39E069 N42E066 N42E069; do
  curl -s -f -o ../lc/$t.tif https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${t}_Map.tif || echo "lc $t failed" &
done
for t in N40_00_E067 N40_00_E068 N40_00_E069 N40_00_E070 N41_00_E067 N41_00_E068 N41_00_E069 N41_00_E070 N42_00_E067 N42_00_E068 N42_00_E069 N42_00_E070; do
  n=Copernicus_DSM_COG_10_$t; u=https://copernicus-dem-30m.s3.amazonaws.com/${n}_DEM
  curl -s -f -o ../dem/${n}_DEM.tif $u/${n}_DEM.tif || echo "dem $t failed" &
  case $t in N4[01]_00_E06[78]|N40_00_E069) curl -s -f -o ../wbm/$t.tif $u/AUXFILES/${n}_WBM.tif || echo "wbm $t failed" & ;; esac
done
wait; tail -n 2 *.log; ls -la ../lc
