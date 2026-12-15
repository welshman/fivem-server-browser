# FiveM Static Server Browser

A production-ready, single-page FiveM server browser designed for GitHub Pages. A scheduled GitHub Action downloads and decodes the official Cfx.re Protobuf server stream, then publishes lightweight JSON files under `data/`.

## Features

- FiveM Legacy and FiveM Enhanced edition switching
- Hourly automated data refresh through GitHub Actions
- Browser-side check for new data every 5 minutes
- Instant search, locale/tag/player filters, and sorting
- Paginated server list designed for thousands of servers
- Detailed server drawer with resources, metadata, and player list
- One-click copy for the FiveM console connect command
- No backend, database, or client-side Protobuf parsing

## Setup

### 1. Create a GitHub repository

Create a new public repository, for example `fivem-server-browser`.

### 2. Push these files

From the project folder:

```bash
git init
git add .
git commit -m "Initial FiveM server browser"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/fivem-server-browser.git
git push -u origin main
```

### 3. Enable GitHub Actions write permissions

In the repository, open **Settings → Actions → General → Workflow permissions**, select **Read and write permissions**, and save.

Then open **Actions → Update FiveM server data → Run workflow** to generate the first `data/*.json` files. The workflow also runs automatically every hour.

### 4. Enable GitHub Pages

Open **Settings → Pages**, set **Source** to **Deploy from a branch**, choose the `main` branch and the `/ (root)` folder, then save.

Your site will be available at:

```text
https://YOUR_USERNAME.github.io/fivem-server-browser/
```

## Local development

```bash
npm install
npm run fetch
npx serve .
```

Open the local URL printed by `serve`. Opening `index.html` directly with `file://` will prevent the browser from loading the JSON files.

## Data pipeline

The fetcher:

1. Downloads `https://frontend.cfx-services.net/api/servers/streamRedir/`.
2. Reads repeated little-endian `uint32` message lengths.
3. Decodes each length-prefixed `master.Server` Protobuf message.
4. Removes RedM servers and normalizes FiveM server data.
5. Splits servers into `data/legacy.json` and `data/enhanced.json`.
6. Writes `data/meta.json` with refresh time and aggregate counts.

Enhanced servers are detected through `enhancedHostSupport`, the game name, server variables, or gametype metadata.

## Files

```text
.github/workflows/update-servers.yml
scripts/fetch-servers.js
data/legacy.json          generated automatically
data/enhanced.json        generated automatically
data/meta.json            generated automatically
index.html
styles.css
app.js
package.json
README.md
```

## Notes

- The official stream is roughly 20 MB. Do not fetch it directly from browser JavaScript.
- GitHub Pages may take a short time to publish newly committed data after each workflow run.
- Server icons are loaded directly from the Cfx icon CDN with a built-in fallback.
- If the upstream stream is temporarily unavailable, the workflow fails without replacing the last good data files.
