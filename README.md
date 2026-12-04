# Thursday 3 December 2026 — The World in One Day

[![news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/xnightgarap-95jp/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/xnightgarap-95jp/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203)

A newspaper front page summing up the world's news of **Thursday 3 December 2026** in one image:
[make.fun/bounty/news-image-20261203](https://make.fun/bounty/news-image-20261203).

## What it shows

39 dated stories across 9 regions and 13 fields, all from Thursday 3 December 2026:

- **14 featured stories**, each with a small drawn scene, headline, and source line:
  Kyiv shopping-centre strike; tanker explodes on a Hormuz mine; Nvidia's Huang grilled
  in the Senate; India votes to expand parliament to about 850 seats; Nepal declares
  ~4,000 flood missing dead; rain floods 20,000 tents in Gaza; Norway ousts the Nobel
  Peace Prize chair; 224 feared dead as a migrant boat runs aground off Mauritania;
  the strongest El Nino on record; Carney drops Canada's 2030 climate target;
  Eisenkot's coalition bid revives; Syria's navy chief dies in Saudi Arabia;
  at least 17 killed in Papua unrest; Ressa ends her testimony at the Duterte trial.
- **25 more dated stories** in the "Also on" list, each naming its source.
- A world map with numbered pins for the 14 featured stories, a UTC timeline, and a
  date-check footer that names what was deliberately left out (the COP31 collapse of
  22 Nov and the Duterte trial opening of 30 Nov are background, not today's news).

Every number was checked against at least two independent sources (Reuters, AP, AFP,
BBC, NYT, WMO, US Labour Dept). Claims are labelled CLAIM, unverified reports REPORTED,
official statements OFFICIAL, and confirmed counts CONFIRMED. Scenes are drawn
illustrations, not photographs.

## How to run

Node 22, standard library only, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This writes `out/entry.png` (1024x1024 PNG, under 1 MiB). The program is
deterministic: repeated runs write byte-identical files.

## Licence

MIT — see [LICENSE](LICENSE).
