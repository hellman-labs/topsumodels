# topsumodels

Daily-updated leaderboard of the most powerful currently available abliterated models and their hosted API prices — [topsumodels.treewidth.cc](https://topsumodels.treewidth.cc).

## Refresh the catalog

```bash
node scripts/update.mjs
```

This writes `data/models.json` and `public/data/models.json`. If `OPENROUTER_API_KEY` is set, ranking notes are refined through OpenRouter; otherwise the script uses deterministic capability ranking.

## Local preview

```bash
node scripts/preview.mjs
```

Open `http://127.0.0.1:4173`. The preview serves `/api/models.json` from the bundled catalog.

## Deploy

The site is a Cloudflare Worker with static assets in `public/`. `/api/models.json` proxies the GitHub catalog with a 10-minute edge cache and falls back to the bundled file.
