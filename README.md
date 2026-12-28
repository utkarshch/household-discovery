# Kobe Cinema

A Stremio add-on made of plain files. `npm run build` reads the feeds, matches films to IMDb, ranks them and writes `dist/`.

Rows, sources, limits and ranking all live in `config/setup.json`. Change them in the portal, not by hand:
**https://utkarshch.github.io/household-discovery/portal/**

## The portal
- **Rows:** what is in Stremio, and ready-made rows to add, as poster shelves or a list. Open one to see its posters with IMDb ratings, and change its sources and order. Drag to reorder.
- **Sources:** everything in the library, grouped by kind, split into in use and available. Each page shows its titles and which rows use it.
- **Watching happens in Stremio.** The add-on sends each film's synopsis, IMDb rating, length, director, logo and backdrop, so Stremio can show them while you browse.
- **Key:** one GitHub fine-grained token for this repository only, with Contents set to "Read and write". It is stored in the browser that entered it. Never commit it.
- **Publishing** saves `config/setup.json` to `main`, which rebuilds the add-on in about two minutes. Every change is a commit, so any of them can be reverted.

This repository is public, so row names, links and pasted lists are public too.

## Sources
| Plugin | Reads | How often |
|---|---|---|
| `wikipedia` | Film links on award and film-movement pages, matched to exact IMDb ids through Wikidata | Weekly |
| `site` | The newest lists on a site: BFI, Taste of Cinema | Nightly |
| `page` | Any single page with "Title (Year)" or IMDb links | Nightly |
| `criterion` | Criterion's films, from Wikidata | Weekly |
| `imdb` | A search over IMDb's non-commercial data | Weekly |
| `saved`, `list` | Saved and pasted lists | Never changes |
| `hackertube` | The HackerTube export in `data/`, split by video length with `minMinutes` and `maxMinutes` | When the file is replaced |

`keep: true` holds on to earlier finds from pages that only show their latest. Sources no visible row uses have no effect on ranking.
Readers follow robots.txt. Left out because they block or refuse automated readers: Letterboxd, Criterion's own site, Senses of Cinema, Screen Slate, BBC Culture, They Shoot Pictures. High on Films, The Film Stage and iCheckMovies ask AI crawlers to stay away, so nothing new is collected from them.
Article links from Wikipedia are used under CC BY-SA 4.0; Wikidata is CC0. The portal typeface is Schibsted Grotesk (OFL).

## Ranking
Each title gets points out of 100 from four dials: quality, agreement between sources, new finds and a nightly shuffle (`rank.mjs`). Nothing is learned from viewing yet.
A title is new for three weeks if it appears on a page after the source was added. The published site remembers first-seen dates and each page's last good copy in `portal/memory/`.

## Checking a build
`npm test`, `npm run build`, then read `cache/report.json`. Saved lists are in `data/snapshots/`.

## Put it on the TV
1. Every push to `main`, and a nightly run, rebuilds and publishes the add-on to GitHub Pages.
2. Sign in to Stremio on a computer with the same account as the TV.
3. On the Addons page, add `https://utkarshch.github.io/household-discovery/manifest.json` and install.
4. Restart Stremio on the TV.

## TV test sheet
| Check | Result |
|---|---|
| The rows appear on the home screen, in order | |
| A film tile opens the normal Stremio page with your sources | |
| A video plays with "YouTube" | |
| "Open in YouTube" works as a fallback | |
| Like or love buttons are visible on a film page | |
| The reason for each pick is visible somewhere | |

## HackerTube
Video picks come from `data/hackertube/videos.jsonl`. See `data/hackertube/ATTRIBUTION.md` for credit and how to update it.
Without a YouTube key, the longs row shows lectures, courses, documentaries and podcasts instead.

## Video lengths
Add a free YouTube Data API key as the repository secret `YOUTUBE_API_KEY`. It switches on lengths and the longs rows.

## Stremio signals (read-only)
Set `STREMIO_AUTH_KEY` in the environment and run `npm run signals`. That key opens the whole account: never commit or paste it.
