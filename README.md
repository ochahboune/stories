# حديث المحبرة — stories

Arabic short-story blog by Othman Chahboune. Hand-written stories, Arabic-
first typography, minimal reading experience.

> **LIVE at [stories.chahbouneothman.workers.dev](https://stories.chahbouneothman.workers.dev)**

## Stack

- Static-site generator based on EmDash
- Deployed to [Cloudflare Workers](https://workers.cloudflare.com/) with D1
  (metadata) and R2 (assets)
- Arabic typography, RTL layout, low-JS reading experience
- Globe visualisation of reader locations, SEO, read-counter, sort/filter

## Deploy

Manual push (no CI):

```bash
pnpm install
pnpm deploy
```

## Layout

```
src/
  pages/      — story pages + archive
  components/ — reader UI
  content/    — Arabic stories (.md)
public/       — fonts + static assets
```

Template bootstrapped from [EmDash blog-cloudflare](https://github.com/emdash-cms/emdash).
All stories and customisations © Othman Chahboune.
