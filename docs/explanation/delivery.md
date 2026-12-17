# Delivery

How a commit reaches a URL. This is the reasoning behind the workflows; the commands they run are in the [command reference](../reference/commands.md).

## Production

`.github/workflows/deploy_pages.yml` builds the site on every push to `main` and deploys it to GitHub Pages.

## Previews

`.github/workflows/preview_pages.yml` publishes a preview for each pull request and posts a sticky comment with the link. The comment is edited on each deploy rather than appended, so the thread does not fill with stale links.

GitHub Pages has a single publishing source, and every deploy replaces the whole site. Publishing only the preview would therefore erase the live site, so the preview workflow republishes production alongside it ([D28](decisions.md)).

> [!WARNING]
> One preview at a time. The workflow rebuilds production and copies in a single `pr-<slug>` directory, so deploying a preview removes the preview of any other pull request. A stale preview link will 404 rather than show an old build. To test two branches, merge or close one, or check out and run the other locally, or re-run the CI to deploy for the one you'd like to test if it's 404'ing or been displaced by another build. Whilst comitting to branch would overcome this, right now I am the solve maintainer, so I dont need to solve. I'm also interested in other approaches.

A push to `main` deploys production alone, which drops the previews until the next pull request event; that is self-correcting, with no state carried between runs.

## The base path is not optional

GitHub Pages serves this project from `/klondike-keyboard/`, so every asset URL is rebased onto that subpath. A preview is served from `/klondike-keyboard/pr-<slug>/`, which the workflow passes as `VITE_BASE`. The [tutorial](../tutorials/play-your-first-hand.md) and the preview comment both rely on that path.

The preview workflow sets `VITE_SITE_URL` so link cards point at the preview rather than production.

## Crawlers need absolute URLs

`og:image` and `twitter:image` must be absolute, because preview crawlers do not resolve relative paths. `vite.config.mts` substitutes the URL at build time, defaulting to the live site.

## Related

- [Offline play](offline.md): what the deployed build caches.
- [Commands](../reference/commands.md): the scripts CI runs.
