# TOOLVERSE – free online tools (30 tools, pure HTML/CSS/JS)

## Build locally
`python build.py site` then open `site/index.html`. Edit `SITE`, `PUB`, `SLOT`, `EMAIL`, `NEWS` at the top of `build.py`.

## Deploy free on GitHub Pages
1. Create a GitHub repo (e.g. `toolverse`) and push this folder to the `main` branch.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. Set `SITE` in `build.py` to `https://YOUR-USERNAME.github.io/toolverse`, push; the workflow rebuilds and deploys.
4. Submit `SITE/sitemap.xml` in Google Search Console.

## Update / add a tool
Add a tuple to `T` in `build.py`, add `T['your-slug']=r=>{...}` in `assets/tools.js`, push. Pages, sitemap and links regenerate automatically.

## Ads (AdSense)
Nothing loads until you set `PUB` and `SLOT` after Google approves your site. If you serve EEA/UK visitors, add a Google-certified consent banner (CMP).

## Custom domain
Buy a domain, add a file `assets/CNAME` containing it, copy it in `build.py`, set DNS per GitHub docs, change `SITE`.

## Growth notes
Traffic of millions comes from consistently adding useful tools and content over months, not from code alone.
