# Household Discovery

A Stremio add-on made of plain files. `npm run build` reads the feeds, matches films to IMDb, ranks them and writes `dist/`.

Rows, sources, limits and ranking all live in `config/setup.json`. Change them in the portal, not by hand:
**https://utkarshch.github.io/household-discovery/portal/**

## The portal
- **Rows:** add, rename, reorder, hide or delete; choose which sources a row includes or excludes; set the ranking dials and preview the result.
- **Sources:** a web page (read again every night), a pasted list, or an IMDb search. Each shows how many titles were found, used and not recognised.
- **Access key:** one GitHub fine-grained token for this repository only, with Contents set to "Read and write". It is stored in the browser that entered it. Never commit it.
- **Publishing** saves `config/setup.json` to `main`, which rebuilds the add-on in about two minutes. Every change is a commit, so any of them can be reverted.

This repository is public, so row names, links and pasted lists are public too.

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
