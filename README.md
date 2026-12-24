# Charvak Dam Break

[![The breach seen from above the Chirchik valley](public/cover.jpg)](https://charvak.up.railway.app/en/)

**[Open the map](https://charvak.up.railway.app/en/)** · [На русском](README.ru.md) · [O‘zbekcha](https://charvak.up.railway.app/uz/) · [Ўзбекча](https://charvak.up.railway.app/uz-cyrl/)

What would happen if the Charvak dam in Uzbekistan failed? This is a 3D map that runs in the browser: real terrain, a 24-hour flood simulation, a timeline you can drag, and arrival times for 15 places from the dam to the Syr Darya. Controls work like Google Earth.

It is a hypothetical scenario built from open data, not a forecast and not an official risk map.

| Place | Water arrives in | Depth up to |
| --- | --- | --- |
| Gazalkent | 1 h 17 min | 17 m |
| Chirchik | 1 h 53 min | 17 m |
| Kuylyuk, Tashkent | 3 h 31 min | 7.7 m |
| Sergeli, Tashkent | 4 h 47 min | 2.2 m |
| Chinaz | 9 h 43 min | 1.7 m |

All places, method and known errors: [charvak.up.railway.app/en/model/](https://charvak.up.railway.app/en/model/)

## Run it

    npm install
    npm run dev

The repository already contains the processed data (about 95 MB), so nothing else has to be downloaded.

## How it works

- **Flood.** A 2D shallow water solver written for this project (`pipeline/swe.swift`, Metal compute): finite volumes, HLLC fluxes, 30 m grid, 34 million cells, 161,000 steps for one day. The run takes about four minutes on an M1 Pro. The grid follows the whole flood, down to the Shardara Reservoir on the Syr Darya.
- **Picture.** Three.js and WebGL 2. Ground and water are one surface: the shader compares the water level with the terrain in every pixel, so the shoreline is sharp at any zoom. Terrain is a quadtree of tiles, and heavy work happens in workers. While a tile is loading, the best one already on hand stays on screen, so there are never holes. Beyond the detailed area the land goes on to the horizon as coarse relief with smooth colours.
- **Tashkent streets.** 4,100 streets, 600 quarters and 13 districts with names in four languages. White streets stay dry, yellow ones flood, red ones are under water now. Click any spot to get its street, district, arrival time and peak depth. One button hides the layer.
- **Weak devices.** Three quality levels are chosen automatically, and resolution drops if frames get slow. A first visit downloads 4 to 7 MB.
- **Languages.** Texts are in `i18n/`. Uzbek Cyrillic is generated from the Latin version by `scripts/uz-cyrl.mjs`.

| Folder | What is inside |
| --- | --- |
| `src/` | the map: rendering, camera, interface |
| `scripts/pages.mjs` | builds pages in four languages, sitemap, `robots.txt`, `llms.txt` |
| `pipeline/` | turns raw terrain and imagery into the files in `public/data` |
| `public/data/` | terrain, imagery, buildings and water frames; `.bin` files are gzip |

## Do whatever you want

There is no licence and there are no conditions. Copy it, change it, sell it, use it without asking or naming anyone.

The only exception is other people's data and font, which keep their own terms: Copernicus DEM GLO-30 (© DLR e.V. 2010–2014, © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA), Copernicus Sentinel-2 imagery (4 July 2025), OpenStreetMap and Overture Maps (ODbL), ESA WorldCover 2021 (CC BY 4.0), ETOPO 2022 (NOAA NCEI), Blue Marble Next Generation (NASA Earth Observatory, via GIBS), Golos Text (OFL).

by [@diyoreg](https://t.me/diyoreg) & Claude :)<br>[other projects](https://diyoreg.com/#work)
