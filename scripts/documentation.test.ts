import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

/** Holds the shape rules in AGENTS.md, so a long comment fails here rather than in review. */

const ROOT = resolve(__dirname, '..');
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.mts', '.yml', '.html', '.css']);
const SKIP_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  'modernize',
]);
const MARKDOWN_LIMIT = 2_000;

function walk(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory)) {
    if (SKIP_DIRECTORIES.has(entry)) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (SOURCE_EXTENSIONS.has(extname(path))) found.push(path);
  }
  return found;
}

function relative(path: string): string {
  return path.slice(ROOT.length + 1);
}

function multiLineComments(source: string): string[] {
  const offenders: string[] = [];
  const lines = source.split('\n');

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    const opensBlock = line.startsWith('/*') || line.startsWith('{/*');
    const opensRun = line.startsWith('//') && !line.startsWith('// eslint') && !line.startsWith('// @ts');

    if (opensBlock) {
      let end = index;
      while (end < lines.length && !lines[end].includes('*/')) end++;
      if (end !== index) offenders.push(`${index + 1}: block comment spans ${end - index + 1} lines`);
      index = end;
      continue;
    }

    if (opensRun) {
      let end = index;
      while (
        end + 1 < lines.length &&
        lines[end + 1].trim().startsWith('//') &&
        !lines[end + 1].trim().startsWith('// eslint') &&
        !lines[end + 1].trim().startsWith('// @ts')
      ) {
        end++;
      }
      if (end > index) offenders.push(`${index + 1}: ${end - index + 1} comment lines in a row`);
      index = end;
    }
  }

  return offenders;
}

describe('comment shape', () => {
  const files = [
    ...walk(join(ROOT, 'lib')),
    ...walk(join(ROOT, 'components')),
    ...walk(join(ROOT, 'src')),
    ...walk(join(ROOT, 'sw')),
    ...walk(join(ROOT, 'e2e')),
  ];

  it.each(files.map((file) => [relative(file), file]))('%s keeps every comment to one line', (_name, file) => {
    expect(multiLineComments(readFileSync(file, 'utf8'))).toEqual([]);
  });
});

describe('documentation budget', () => {
  const markdown = readdirSync(ROOT, { recursive: true })
    .map(String)
    .filter((path) => path.endsWith('.md'))
    .filter((path) => !path.split('/').some((segment) => SKIP_DIRECTORIES.has(segment)))
    .map((path) => join(ROOT, path));

  it.each(markdown.map((file) => [relative(file), file]))(
    '%s stays within the reading-time limit',
    (_name, file) => {
      const words = readFileSync(file, 'utf8').split(/\s+/).filter(Boolean).length;
      expect(words).toBeLessThanOrEqual(MARKDOWN_LIMIT);
    }
  );
});
