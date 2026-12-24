# Чарвак разрыв плотины

[![Прорыв плотины, вид на долину Чирчика](public/cover.jpg)](https://charvak.up.railway.app/)

**[Открыть карту](https://charvak.up.railway.app/)** · [In English](README.md)

Что будет, если прорвёт Чарвакскую плотину? Это 3D-карта в браузере: настоящий рельеф, расчёт потока на 24 часа, перемотка времени и время прихода воды в 15 мест от плотины до Сырдарьи. Управление как в Google Earth.

Это гипотетический сценарий по открытым данным, а не прогноз и не официальная карта рисков. Таблица по городам, методика и известные ошибки: [charvak.up.railway.app/model/](https://charvak.up.railway.app/model/)

## Запуск

    npm install
    npm run dev

Обработанные данные (около 95 МБ) уже лежат в репозитории, скачивать ничего не нужно.

## Публикация на Railway

    mkdir -p .deploy && (cd .deploy && railway link)
    ./deploy/deploy.sh

Railway не сжимает `.bin` сам, поэтому эти файлы хранятся как gzip под тем же именем, а распаковывает их воркер в браузере.

## Откуда данные (`pipeline/`)

| Шаг | Что делает |
| --- | --- |
| `00_fetch.sh`, `overture.py` | скачивает Overture Maps и ESA WorldCover |
| `01_dem.py` … `03_grid.py` | рельеф Copernicus GLO‑30, дно Чарвака и Чардары, русло Сырдарьи, расчётная сетка 30 м |
| `04_sources.py`, `swe.swift` | притоки и решатель уравнений мелкой воды на Metal |
| `05_check.py` | пик расхода, времена прихода, карта глубин |
| `06*`, `07_tiles.py` | мозаика Sentinel‑2 и тайлы |
| `08_water.py` | кадры воды для браузера |
| `08b_landcover.py`, `09_buildings.py` | здания и время их разрушения |
| `10_places.py`, `12_tracks.py` | города и путь фронта волны |
| `13_far.py` | земля вокруг карты до горизонта: рельеф ETOPO 2022 и цвета Blue Marble, подогнанные к снимку |

## Тексты

Лежат в `i18n/`. Узбекская кириллица делается из латиницы: `node scripts/uz-cyrl.mjs`. Страницы, карту сайта, `robots.txt` и `llms.txt` собирает `scripts/pages.mjs`.

## Делайте с этим что хотите

Лицензии нет, условий тоже: копируйте, меняйте, продавайте, спрашивать и указывать автора не нужно.

Исключение одно: у чужих данных и шрифта остаются свои условия. Copernicus DEM GLO‑30 (© DLR e.V. 2010–2014, © Airbus Defence and Space GmbH 2014–2018, предоставлено ЕС и ЕКА), Copernicus Sentinel‑2 (4 июля 2025), OpenStreetMap и Overture Maps (ODbL), ESA WorldCover 2021 (CC BY 4.0), ETOPO 2022 (NOAA NCEI), Blue Marble Next Generation (NASA Earth Observatory, через GIBS), Golos Text (OFL).

by [@diyoreg](https://t.me/diyoreg) & Claude :)<br>[другие проекты](https://diyoreg.com/ru#work)
