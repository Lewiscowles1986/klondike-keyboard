import { test, expect, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * PWA and offline coverage.
 *
 * These run against the production build (the default), because the pieces
 * being checked - the emitted worker, its precache list, and the manifest -
 * only exist there. The dev server has no worker at all, by design.
 *
 * The offline test does not use Playwright's `context.setOffline()`. That flag
 * fails every request at the CDP layer, including the ones a service worker
 * would have answered from its cache, so it reports a worker as broken when it
 * is fine. Instead the page is loaded once, the network is blocked below the
 * worker's cache, and the reload is served by the worker - which is what a real
 * outage looks like to a controlled page.
 */

const board = (page: Page) => page.getByTestId('board');

test.describe('installable app', () => {
  test('declares a manifest with the icons a store needs', async ({ page }) => {
    // The manifest href is rebased by the build, so ask the page what it points
    // at rather than guessing the base path.
    const response = await page.goto('/');
    expect(response?.ok()).toBe(true);

    const href = await page.getAttribute('link[rel="manifest"]', 'href');
    expect(href).toBeTruthy();

    const manifestResponse = await page.request.get(href!);
    expect(manifestResponse.ok()).toBe(true);
    const manifest = await manifestResponse.json();

    expect(manifest.name).toBe('Klondike Keyboard');
    expect(manifest.short_name).toBeTruthy();
    // Standalone is what makes it feel like an app rather than a bookmark.
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBeTruthy();

    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');

    const purposes = manifest.icons.map((icon: { purpose?: string }) => icon.purpose ?? 'any');
    // Android masks the icon into a shape, so a maskable variant is required
    // or the artwork gets cropped.
    expect(purposes).toContain('maskable');
  });

  test('also serves the manifest at the conventional /manifest.json', async ({ page }) => {
    await page.goto('/');
    const href = await page.getAttribute('link[rel="manifest"]', 'href');

    // Tools and third-party sites that look for a manifest still probe the
    // older `/manifest.json` name, so it is published alongside the linked one.
    const alias = new URL('manifest.json', new URL(href!, page.url()));
    const linked = new URL(href!, page.url());

    const aliasResponse = await page.request.get(alias.toString());
    expect(aliasResponse.status(), 'manifest.json should be served').toBe(200);
    // `.json` is served as `application/json` by any static host, which the spec
    // allows: a manifest is just a JSON document. Only GitHub Pages' extension
    // mapping decides this, so pinning `manifest+json` here would assert
    // something the deployment cannot control.
    expect(aliasResponse.headers()['content-type']).toMatch(/application\/(manifest\+)?json/);

    // Both URLs must serve the same document. They are emitted from one source
    // file so they cannot drift, and this pins that.
    expect(await aliasResponse.json()).toEqual(await (await page.request.get(linked.toString())).json());

    // Icon paths are relative to the manifest, so the alias only works from the
    // site root - the same directory the linked manifest sits in.
    expect(new URL(alias).pathname).toBe(new URL(linked).pathname.replace(/[^/]+$/, 'manifest.json'));
  });

  test('every declared icon actually exists at the size it claims', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.getAttribute('link[rel="manifest"]', 'href');
    const manifest = await (await page.request.get(href!)).json();

    const base = new URL(page.url());
    for (const icon of manifest.icons as { src: string; sizes: string }[]) {
      const url = new URL(icon.src, base);
      const response = await request.get(url.toString());
      expect(response.status(), `${icon.src} should be served`).toBe(200);
      expect(response.headers()['content-type']).toContain('image/');

      // The bytes must match the declared `sizes`, not merely exist. A file
      // saved at the wrong resolution still loads, so serving these unchecked
      // let a 768px "512x512" icon ship: Firefox reads the real dimensions and
      // rejects the icon, leaving the app with no installable artwork.
      const actual = await page.evaluate(async (src) => {
        const bitmap = await createImageBitmap(await (await fetch(src)).blob());
        return `${bitmap.width}x${bitmap.height}`;
      }, url.toString());
      expect(actual, `${icon.src} declares ${icon.sizes}`).toBe(icon.sizes);
    }
  });

  test('links the apple touch icon and a theme colour', async ({ page }) => {
    await page.goto('/');
    await expect(board(page)).toBeVisible();

    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    const theme = await page.getAttribute('meta[name="theme-color"]', 'content');
    // Must be a real colour, not a CSS variable the browser cannot read.
    expect(theme).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

test.describe('link previews', () => {
  test('exposes an absolute social image with its dimensions', async ({ page, request }) => {
    await page.goto('/');

    const image = await page.getAttribute('meta[property="og:image"]', 'content');
    expect(image, 'og:image must be present').toBeTruthy();
    // Crawlers do not resolve relative URLs, so an absolute one is required.
    expect(image!.startsWith('https://')).toBe(true);
    expect(image!.endsWith('social-preview.png')).toBe(true);

    expect(await page.getAttribute('meta[property="og:image:width"]', 'content')).toBe('1280');
    expect(await page.getAttribute('meta[property="og:image:height"]', 'content')).toBe('640');

    // And the file it names is really present in this build. The tag is
    // absolute (crawlers need that), so only the path is exercised here: the
    // host is the live site, which this test must not depend on.
    const imagePath = new URL(image!).pathname;
    const response = await request.get(imagePath);
    expect(response.status(), `${imagePath} should be served`).toBe(200);
    expect(response.headers()['content-type']).toContain('image/');

    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image'
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image!);
  });
});

test.describe('offline play', () => {
  test('the worker precaches the shell, the bundle and the icons', async ({ page }) => {
    await page.goto('/');
    await expect(board(page)).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);

    // Wait for the install step to finish filling the cache.
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const names = await caches.keys();
            if (names.length === 0) return 0;
            const cache = await caches.open(names[0]);
            return (await cache.keys()).length;
          }),
        { timeout: 15_000 }
      )
      .toBeGreaterThan(0);

    const paths = await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open(names[0]);
      return (await cache.keys()).map((request) => new URL(request.url).pathname);
    });

    // Enough to start and play with no network: the shell, a script, a
    // stylesheet, and the icons the manifest names.
    expect(paths.some((path) => /\/assets\/index-.*\.js$/.test(path))).toBe(true);
    expect(paths.some((path) => /\/assets\/index-.*\.css$/.test(path))).toBe(true);
    expect(paths.some((path) => path.endsWith('icon-192.png'))).toBe(true);
    expect(paths.some((path) => path.endsWith('icon-maskable-512.png'))).toBe(true);
    expect(paths.some((path) => path.endsWith('site.webmanifest'))).toBe(true);
    expect(paths.some((path) => path.endsWith('manifest.json'))).toBe(true);

    // The social preview is for crawlers, never needed to play, so it must not
    // cost every player bandwidth.
    expect(paths.some((path) => path.endsWith('social-preview.png'))).toBe(false);
  });

  /**
   * Proves the game really plays with the origin unreachable.
   *
   * This test serves the build itself rather than using the suite's shared
   * server, because it has to *stop* the server to create the outage. Playwright
   * cannot do that: `context.setOffline()` and `route.abort()` both fail
   * requests before a service worker sees them, so a working worker is reported
   * as broken. Owning the server is the only faithful way to test this.
   */
  test('a reload with the server stopped still starts and deals a game', async ({ browser }) => {
    const port = 5391;
    const server = spawn(
      process.execPath,
      [
        resolve('node_modules/vite/bin/vite.js'),
        'preview',
        '--port',
        String(port),
        '--strictPort',
        // The suite's own web server already holds a command lock for this
        // project, and Vite refuses a second preview without this.
        '--bypass-lock',
      ],
      { stdio: 'ignore', cwd: process.cwd() }
    );

    // Surface why the server did not come up, if it does not: a silent spawn
    // failure otherwise looks identical to a slow start.
    let exitInfo = '';
    server.on('exit', (code, signal) => (exitInfo = `exited code=${code} signal=${signal}`));

    // Wait for the server to answer before opening the page.
    await expect
      .poll(
        async () => {
          try {
            const response = await fetch(`http://localhost:${port}/klondike-keyboard/`);
            return response.status;
          } catch {
            return 0;
          }
        },
        { timeout: 30_000, intervals: [200] }
      )
      .toBe(200)
      .catch((error) => {
        throw new Error(`${error.message}\n${exitInfo}`);
      });

    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await page.goto(`http://localhost:${port}/klondike-keyboard/`);
      await expect(board(page)).toBeVisible();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

      // Everything the game needs must now be cached. Wait for install to finish
      // rather than assuming it has.
      await expect
        .poll(
          async () =>
            page.evaluate(async () => {
              const names = await caches.keys();
              if (names.length === 0) return 0;
              const cache = await caches.open(names[0]);
              const paths = (await cache.keys()).map((r) => new URL(r.url).pathname);
              return paths.filter((p) => /\/assets\/index-.*\.(js|css)$/.test(p)).length;
            }),
          { timeout: 20_000 }
        )
        .toBe(2);

      // The outage: no server to talk to at all.
      server.kill('SIGKILL');
      await expect
        .poll(
          async () => {
            try {
              await fetch(`http://localhost:${port}/klondike-keyboard/`);
              return 'reachable';
            } catch {
              return 'unreachable';
            }
          },
          { timeout: 15_000, intervals: [200] }
        )
        .toBe('unreachable');

      // Reload with nothing to fetch from.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(board(page)).toBeVisible({ timeout: 15_000 });

      // Rendered is not the same as playable: deal a card.
      const before = await page.getByTestId('deck').textContent();
      await page.getByTestId('deck').click();
      await expect(page.getByTestId('deck')).not.toHaveText(before!);
      await expect(
        page
          .getByTestId(/^tableau-\d+$/)
          .locator('[data-testid="card"], [data-testid="card-back"]')
      ).toHaveCount(28);

      // A second reload, so this cannot pass on a one-shot in-memory copy.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(board(page)).toBeVisible({ timeout: 15_000 });
    } finally {
      server.kill('SIGKILL');
      await context.close();
    }
  });
});
