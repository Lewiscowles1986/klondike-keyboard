import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderDocs } from './generate-docs';

const ROOT = resolve(__dirname, '..');

describe('generated reference docs', () => {
  it.each(Object.entries(renderDocs()))('%s matches the source it is generated from', (path, expected) => {
    const actual = readFileSync(resolve(ROOT, path), 'utf8');
    expect(actual.replace(/\r\n/g, '\n')).toBe(expected);
  });
});
