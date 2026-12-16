# FiveM Static Server Browser

A single-page FiveM server browser hosted on GitHub Pages. A GitHub Action downloads and decodes the official Cfx.re Protobuf server stream every hour, then deploys the result as static JSON alongside the site. Data is published as a Pages artifact, so it never enters git history and the repository stays small.

## Demo

https://welshman.github.io/fivem-server-browser/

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
