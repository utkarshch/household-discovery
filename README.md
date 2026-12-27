# Household Discovery (spike)

A Stremio add-on made of plain files. `npm run build` reads the feeds, matches films to IMDb, ranks them and writes `dist/`.

- Add, remove or tune a source: `config/feeds.json` (`filter` sets rating, votes and length limits)
- Add, remove, rename or reorder a row: `config/rows.json`
- Never show something: `config/hidden.json`
- Saved source lists: `data/snapshots/`
- What matched and what did not: `cache/report.json`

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
