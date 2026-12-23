import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { verifyDist } from './verify-dist';

const createdDirs: Array<string> = [];

afterEach(async () => {
  await Promise.all(createdDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const createZip = async (path: string, entries: Record<string, string | Uint8Array>): Promise<void> => {
  const archive = new Bun.Archive(entries, { format: 'zip', compress: 'store' });
  await Bun.write(path, await archive.bytes());
};

const createFixture = async (overrides: {
  chromeZip?: Record<string, string | Uint8Array>;
  firefoxZip?: Record<string, string | Uint8Array>;
  chromeContent?: string;
} = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'hn-dist-'));
  createdDirs.push(dir);
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.2.3' }));
  const output = join(dir, '.output');
  const chromeDir = join(output, 'chrome-mv3');
  const firefoxDir = join(output, 'firefox-mv2');
  const contentDir = join(chromeDir, 'content-scripts');
  const firefoxContentDir = join(firefoxDir, 'content-scripts');
  await mkdir(contentDir, { recursive: true });
  await mkdir(firefoxContentDir, { recursive: true });

  const chromeManifest = JSON.stringify({
    manifest_version: 3,
    name: 'Hacker News UI',
    version: '1.2.3',
    permissions: ['storage'],
    content_scripts: [
      {
        matches: ['https://news.ycombinator.com/*'],
        all_frames: false,
        run_at: 'document_start',
        css: ['content-scripts/content.css'],
        js: ['content-scripts/content.js'],
      },
    ],
  });
  const firefoxManifest = JSON.stringify({
    manifest_version: 2,
    name: 'Hacker News UI',
    version: '1.2.3',
    permissions: ['storage'],
    content_scripts: [
      {
        matches: ['https://news.ycombinator.com/*'],
        all_frames: false,
        run_at: 'document_start',
        css: ['content-scripts/content.css'],
        js: ['content-scripts/content.js'],
      },
    ],
  });
  const css = 'body { color: red; }\n';
  const js = 'console.log("content");\n';
  await writeFile(join(chromeDir, 'manifest.json'), chromeManifest);
  await writeFile(join(firefoxDir, 'manifest.json'), firefoxManifest);
  await writeFile(join(chromeDir, 'content-scripts/content.css'), css);
  await writeFile(join(chromeDir, 'content-scripts/content.js'), overrides.chromeContent ?? js);
  await writeFile(join(firefoxDir, 'content-scripts/content.css'), css);
  await writeFile(join(firefoxDir, 'content-scripts/content.js'), js);

  const defaultEntries = {
    'manifest.json': chromeManifest,
    'content-scripts/content.css': css,
    'content-scripts/content.js': js,
  };
  await createZip(join(output, 'hacker-news-ui-1.2.3-chrome.zip'), overrides.chromeZip ?? defaultEntries);
  await createZip(
    join(output, 'hacker-news-ui-1.2.3-firefox.zip'),
    overrides.firefoxZip ?? {
      'manifest.json': firefoxManifest,
      'content-scripts/content.css': css,
      'content-scripts/content.js': js,
    },
  );
  return dir;
};

describe('verifyDist', () => {
  test('accepts valid manifests and ZIPs whose content script assets match the build', async () => {
    const dir = await createFixture();
    expect(await verifyDist(dir)).toBe('1.2.3');
  });

  test('rejects a manifest-only ZIP that omits content script assets', async () => {
    const dir = await createFixture({
      chromeZip: {
        'manifest.json': JSON.stringify({
          manifest_version: 3,
          name: 'Hacker News UI',
          version: '1.2.3',
          permissions: ['storage'],
          content_scripts: [
            {
              matches: ['https://news.ycombinator.com/*'],
              all_frames: false,
              run_at: 'document_start',
              css: ['content-scripts/content.css'],
              js: ['content-scripts/content.js'],
            },
          ],
        }),
      },
    });
    await expect(verifyDist(dir)).rejects.toThrow(/missing or empty content script asset/);
  });

  test('rejects empty or mismatched content script assets and forbidden source entries', async () => {
    const mismatch = await createFixture({
      chromeZip: {
        'manifest.json': JSON.stringify({
          manifest_version: 3,
          name: 'Hacker News UI',
          version: '1.2.3',
          permissions: ['storage'],
          content_scripts: [
            {
              matches: ['https://news.ycombinator.com/*'],
              all_frames: false,
              run_at: 'document_start',
              css: ['content-scripts/content.css'],
              js: ['content-scripts/content.js'],
            },
          ],
        }),
        'content-scripts/content.css': 'body { color: red; }\n',
        'content-scripts/content.js': 'different();\n',
      },
    });
    await expect(verifyDist(mismatch)).rejects.toThrow(/differs from the built file/);

    const forbidden = await createFixture({
      chromeZip: {
        'manifest.json': JSON.stringify({
          manifest_version: 3,
          name: 'Hacker News UI',
          version: '1.2.3',
          permissions: ['storage'],
          content_scripts: [
            {
              matches: ['https://news.ycombinator.com/*'],
              all_frames: false,
              run_at: 'document_start',
              css: ['content-scripts/content.css'],
              js: ['content-scripts/content.js'],
            },
          ],
        }),
        'content-scripts/content.css': 'body { color: red; }\n',
        'content-scripts/content.js': 'console.log("content");\n',
        'entrypoints/content.ts': 'source',
      },
    });
    await expect(verifyDist(forbidden)).rejects.toThrow(/unexpected source or nested archive entry/);
  });
});
