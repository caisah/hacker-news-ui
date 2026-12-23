import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(import.meta.dir, 'verify-release-asset.sh');
const createdDirs: Array<string> = [];

afterEach(async () => {
  await Promise.all(createdDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const createZip = async (path: string, entries: Record<string, string>, compress: 'store' | 'deflate'): Promise<void> => {
  const archive = new Bun.Archive(entries, { format: 'zip', compress });
  await Bun.write(path, await archive.bytes());
};

const runScript = (local: string, remote: string) =>
  Bun.spawnSync({
    cmd: ['bash', script, local, remote],
    stdout: 'pipe',
    stderr: 'pipe',
  });

describe('verify-release-asset.sh', () => {
  test('matches unpacked contents even when ZIP metadata/compression differs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hn-asset-'));
    createdDirs.push(dir);
    const local = join(dir, 'local.zip');
    const remote = join(dir, 'remote.zip');
    const entries = {
      'manifest.json': '{"version":"1.2.3"}',
      'content-scripts/content.js': 'console.log("same");\n'.repeat(100_000),
    };
    await createZip(local, entries, 'deflate');
    await createZip(remote, { ...entries }, 'store');
    expect(await Bun.file(local).bytes()).not.toEqual(await Bun.file(remote).bytes());
    const result = runScript(local, remote);
    expect(result.exitCode).toBe(0);
  });

  test('fails when unpacked contents differ or an archive is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hn-asset-'));
    createdDirs.push(dir);
    const local = join(dir, 'local.zip');
    const remote = join(dir, 'remote.zip');
    await createZip(local, { 'manifest.json': '{"version":"1.2.3"}' }, 'deflate');
    await createZip(remote, { 'manifest.json': '{"version":"1.2.4"}' }, 'deflate');
    const mismatch = runScript(local, remote);
    expect(mismatch.exitCode).toBe(1);
    expect(mismatch.stderr.toString()).toContain('content mismatch');

    const missing = runScript(local, join(dir, 'missing.zip'));
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr.toString()).toContain('Missing or empty archive');

    await writeFile(join(dir, 'empty.zip'), '');
    const empty = runScript(local, join(dir, 'empty.zip'));
    expect(empty.exitCode).toBe(1);
  });
});
