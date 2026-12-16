# FiveM Static Server Browser

A single-page FiveM server browser hosted on GitHub Pages. A GitHub Action downloads and decodes the official Cfx.re Protobuf server stream every hour, then deploys the result as static JSON alongside the site. Data is published as a Pages artifact, so it never enters git history and the repository stays small.

## Demo

https://welshman.github.io/fivem-server-browser/

## Features

- FiveM Legacy and Enhanced edition switching
- Hourly automated data refresh and deploy
- Browser check for new data every 5 minutes
- Search, locale, tag, build, OneSync, Pure Mode and player-count filters
- Favourites, shareable URLs, list and grid views, keyboard shortcuts
- Server drawer with resources, metadata and players, loaded on demand

## Setup

1. Create a public GitHub repository.
2. Push these files to the `main` branch.
3. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
4. Open **Actions > Update FiveM server data and deploy site > Run workflow**.

The site is then available at `https://YOUR_USERNAME.github.io/REPOSITORY_NAME/`.

## Local development

```bash
npm install
npm run fetch
npx serve .
```

Open the printed local URL. Opening `index.html` through `file://` blocks the JSON requests.

## Data pipeline

`scripts/fetch-servers.js` downloads `https://frontend.cfx-services.net/api/servers/streamRedir/`, decodes the length-prefixed `master.Server` messages, removes RedM servers, redacts Cfx server keys, and writes:

- `data/meta.json` for refresh time and totals
- `data/legacy.json` and `data/enhanced.json` for the lightweight server lists
- `data/details/<edition>/<first character>.json` for resources, players and versions, loaded when a server is opened

The workflow assembles the site and data into one artifact and deploys it with `actions/deploy-pages`. Nothing generated is committed.
