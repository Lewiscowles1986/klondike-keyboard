import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Guards the generated service worker's logic.
 *
 * The worker only exists in a build, so it cannot be imported. Its template is
 * read here instead: this asserts the behaviour that keeps the game playable
 * offline, which is not otherwise covered by a unit test.
 */
const template = readFileSync(resolve(process.cwd(), 'sw/sw-template.js'), 'utf8');

describe('service worker template', () => {
  it('precaches on install, rather than fetching lazily', () => {
    expect(template).toMatch(/addEventListener\('install'/);
    expect(template).toContain('cache.addAll(PRECACHE)');
  });

  it('ignores Vary when matching, or cached assets never match again', () => {
    // Vite serves assets with `Vary: Origin`, and the built HTML requests the
    // script with `crossorigin`. The precached response therefore differs from
    // the real request by an `Origin` header, and honouring `Vary` makes a
    // present file look absent - the game fails offline with every asset cached.
    const matches = template.match(/caches\.match\([^)]*\)/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
    const withoutIgnoreVary = matches.filter((call) => !call.includes('ignoreVary: true'));
    expect(withoutIgnoreVary).toEqual([]);
  });

  it('stores runtime responses against the URL alone, so the same match works', () => {
    expect(template).toContain('new Request(request.url)');
  });

  it('falls back to the cached shell when a navigation cannot reach the network', () => {
    expect(template).toMatch(/request\.mode === 'navigate'/);
    expect(template).toContain('caches.match(SHELL');
  });

  it('leaves cross-origin and non-GET requests untouched', () => {
    expect(template).toMatch(/request\.method !== 'GET'/);
    expect(template).toContain('url.origin !== self.location.origin');
  });

  it('deletes caches from older builds and claims open pages', () => {
    expect(template).toContain('caches.keys()');
    expect(template).toContain('caches.delete');
    expect(template).toContain('self.clients.claim()');
  });
});
