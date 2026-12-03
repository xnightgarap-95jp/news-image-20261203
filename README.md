# news-image-20261203 — Thursday 3 December 2026 in one image

[![news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/xnightgarap-95jp/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/xnightgarap-95jp/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203)

A newspaper front page that sums up the world news of Thursday 3 December 2026:
39 dated stories across 8 regions — Kim Jong Un due home after his Beijing state
visit, the Epstein files bill reaching Trump's desk, and the UN report saying
Israel committed war crimes in Lebanon, plus 36 more stories with their sources.

## How it works

`main.py` (Python 3.13, standard library only) draws the whole page with a tiny
built-in 5x7 bitmap font and a small vector rasterizer — masthead, key-numbers
strip, region tally, 3 hero panels, 12 story panels and a 24-item "also on"
list — and writes a deterministic 1024x1024 PNG to `$MAKEFUN_OUTPUT_DIR`
(or `/output`).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out python3 main.py
```

Run it twice and the bytes are identical (same SHA-256 every run). Every scene
is clipped to its own panel, so no drawing can paint over a neighbouring panel.

## Layout

- Masthead: "THURSDAY 3 DECEMBER 2026" with the day's three biggest stories.
- Key numbers: 96 (Buffett's age), 481 (Apple's trade-secret count), 24 killed
  in Russian strikes on Ukraine, 875 sq km retaken, M6.8 Mexico quake, 2 MSF
  staff killed in Gaza.
- Heroes: Kim's Beijing visit ends, Epstein files bill passes the Senate, UN
  report on Lebanon.
- Grid: Buffett dies at 96, MSF staff killed in Gaza, German embassy in Kyiv
  damaged, Russia struggling at the front, LA storm floods, AAP defections,
  Gukesh draws Game 7, NASA grows veg in space-like chambers, Pantone's 2027
  colour, Apple v OpenAI, Sinner's knee surgery, the Pope condemns church attacks.
- Also on: 24 more dated stories, each with its source.
- Date check footer: every story happened, or was first reported, on 3 Dec 2026
  unless dated there (Buffett died 1 Dec, Caine died 2 Dec, Kim arrived Beijing
  1 Dec, China's space-weapon test was in October, reported 1 Dec).

## Sources

Reuters, Xinhua, SCMP, BBC, The Hindu, India Today, Times of India, MSF, UN,
NATO, Bloomberg, Digitimes, Pantone, Air Media, Rappler, Disclosure News,
Newsmriti, WH News, Inovatif. Each story names its source on the page.

## License

MIT — see [LICENSE](LICENSE).
