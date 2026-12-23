import { afterEach, describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bumpPackageJson, bumpVersion, parseArgs, parseVersion, runRelease } from './release';
import type { Bump, CommandResult, CommandRunner, ReleaseIO } from './release';

type RecordedCommand = {
  command: string;
  args: ReadonlyArray<string>;
  cwd: string;
};

type CommandHandler = (
  command: string,
  args: ReadonlyArray<string>,
  cwd: string,
) => CommandResult | undefined;

const ok = (overrides: Partial<CommandResult> = {}): CommandResult => ({
  exitCode: 0,
  stdout: '',
  stderr: '',
  ...overrides,
});

const packageText = (version: string): string =>
  `${JSON.stringify(
    {
      name: 'fixture',
      version,
      private: true,
      scripts: { test: 'echo ok' },
      nested: { keep: [1, 2, 3] },
    },
    null,
    2,
  )}\n`;

const createdDirs: Array<string> = [];

const createWorkspace = async (contents: string = packageText('1.2.3')): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'hn-release-'));
  createdDirs.push(dir);
  await writeFile(join(dir, 'package.json'), contents, 'utf8');
  return dir;
};

afterEach(async () => {
  await Promise.all(
    createdDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

const createRunner = (handler?: CommandHandler) => {
  const calls: Array<RecordedCommand> = [];
  let statusCalls = 0;
  const run: CommandRunner = (command, args, cwd) => {
    calls.push({ command, args: [...args], cwd });
    const custom = handler?.(command, args, cwd);
    if (custom !== undefined) {
      return custom;
    }
    if (command === 'git') {
      if (args[0] === 'status') {
        statusCalls += 1;
        return ok({ stdout: statusCalls === 1 ? '' : ' M package.json\n' });
      }
      if (args[0] === 'rev-parse') {
        return ok({ stdout: 'abc123\n' });
      }
      if (args[0] === 'symbolic-ref') {
        return ok({ stdout: 'main\n' });
      }
      if (args[0] === 'tag' && args[1] === '--list') {
        return ok();
      }
    }
    return ok();
  };
  return { calls, run };
};

const createCapture = (cwd: string, run: CommandRunner) => {
  const stdoutLines: Array<string> = [];
  const stderrLines: Array<string> = [];
  const io: ReleaseIO = {
    cwd,
    run,
    out: (text: string) => {
      stdoutLines.push(text);
    },
    error: (text: string) => {
      stderrLines.push(text);
    },
  };
  return {
    io,
    out: () => stdoutLines.join(''),
    errors: () => stderrLines.join(''),
  };
};

const commandLines = (calls: Array<RecordedCommand>): Array<Array<string>> =>
  calls.map((call) => [call.command, ...call.args]);

const guardLines = (tag: string): Array<Array<string>> => [
  ['git', 'status', '--porcelain', '--untracked-files=normal'],
  ['git', 'rev-parse', '--verify', 'HEAD'],
  ['git', 'symbolic-ref', '--quiet', '--short', 'HEAD'],
  ['git', 'tag', '--list', tag],
];

const postCheckLines = (): Array<Array<string>> => [
  ['git', 'status', '--porcelain', '--untracked-files=normal'],
  ['git', 'rev-parse', '--verify', 'HEAD'],
  ['git', 'symbolic-ref', '--quiet', '--short', 'HEAD'],
];

const assertOnlyGuardCommands = (calls: Array<RecordedCommand>, tag: string): void => {
  expect(commandLines(calls)).toEqual(guardLines(tag));
};

const expectNoPush = (calls: Array<RecordedCommand>): void => {
  for (const call of calls) {
    expect(call.command === 'git' && call.args.includes('push')).toBe(false);
  }
};

describe('version calculation', () => {
  test('computes patch, minor and major bumps and resets lower components', () => {
    expect(bumpVersion('1.2.3', 'patch')).toBe('1.2.4');
    expect(bumpVersion('0.0.0', 'patch')).toBe('0.0.1');
    expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0');
    expect(bumpVersion('1.2.3', 'major')).toBe('2.0.0');
    expect(bumpVersion('1.2.65535', 'minor')).toBe('1.3.0');
    expect(bumpVersion('1.65535.65535', 'major')).toBe('2.0.0');
    expect(bumpVersion('1.2.65534', 'patch')).toBe('1.2.65535');
    expect(bumpVersion('1.65534.65535', 'minor')).toBe('1.65535.0');
    expect(bumpVersion('65534.65535.65535', 'major')).toBe('65535.0.0');
  });

  test('rejects malformed versions and out-of-range components', () => {
    const malformed = [
      '',
      '1',
      '1.2',
      '1.2.3.4',
      '01.2.3',
      '1.02.3',
      '1.2.03',
      'v1.2.3',
      '1.2.3-beta',
      '1.2.3+build',
      '-1.2.3',
      '1.2.x',
      ' 1.2.3',
      '1.2.3 ',
      '65536.0.0',
    ];
    for (const version of malformed) {
      expect(() => bumpVersion(version, 'patch')).toThrow(/Invalid package version/);
      expect(parseVersion(version)).toBeNull();
    }
    expect(parseVersion('65535.65535.65535')).toEqual({
      major: 65_535,
      minor: 65_535,
      patch: 65_535,
    });
  });

  test('rejects overflow past 65535 without touching other boundaries', () => {
    expect(() => bumpVersion('1.2.65535', 'patch')).toThrow(/overflow/i);
    expect(() => bumpVersion('1.65535.0', 'minor')).toThrow(/overflow/i);
    expect(() => bumpVersion('65535.0.0', 'major')).toThrow(/overflow/i);
    expect(() => bumpVersion('65535.65535.65535', 'patch')).toThrow(/overflow/i);
    expect(bumpVersion('65535.0.0', 'patch')).toBe('65535.0.1');
  });

  test('bumpPackageJson preserves other fields and formats with two spaces and trailing newline', () => {
    const updated = bumpPackageJson(packageText('1.2.3'), 'minor');
    expect(updated.version).toBe('1.3.0');
    expect(updated.packageJson).toBe(packageText('1.3.0'));
  });

  test('bumpPackageJson rejects malformed JSON and invalid version fields', () => {
    expect(() => bumpPackageJson('{', 'patch')).toThrow();
    expect(() => bumpPackageJson('[]', 'patch')).toThrow(/package\.json/);
    expect(() => bumpPackageJson('{}', 'patch')).toThrow(/package\.json/);
    expect(() => bumpPackageJson('{"version": 1}', 'patch')).toThrow(/package\.json/);
  });
});

describe('argument parsing', () => {
  test('accepts each bump with optional dry-run in any order', () => {
    expect(parseArgs(['patch'])).toEqual({ action: 'release', bump: 'patch', dryRun: false });
    expect(parseArgs(['minor', '--dry-run'])).toEqual({
      action: 'release',
      bump: 'minor',
      dryRun: true,
    });
    expect(parseArgs(['--dry-run', 'major'])).toEqual({
      action: 'release',
      bump: 'major',
      dryRun: true,
    });
  });

  test('recognizes help flags', () => {
    expect(parseArgs(['--help'])).toEqual({ action: 'help' });
    expect(parseArgs(['-h'])).toEqual({ action: 'help' });
  });

  test('rejects missing, extra, duplicate and unknown arguments', () => {
    const invalid: Array<Array<string>> = [
      [],
      ['patch', 'minor'],
      ['patch', 'extra'],
      ['--unknown'],
      ['-x'],
      ['patch', '--dry-run', 'extra'],
      ['--dry-run', '--dry-run', 'patch'],
    ];
    for (const args of invalid) {
      const parsed = parseArgs(args);
      expect(parsed.action).toBe('error');
      if (parsed.action === 'error') {
        expect(parsed.message.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('runRelease usage and guards', () => {
  test('prints usage on --help with exit code 0 and no commands', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner();
    const capture = createCapture(dir, run);
    const code = await runRelease(['--help'], capture.io);
    expect(code).toBe(0);
    expect(capture.out()).toContain('Usage: bun run release');
    expect(capture.out()).toContain('--dry-run');
    expect(capture.errors()).toBe('');
    expect(calls).toEqual([]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('rejects invalid arguments with exit code 1 and usage', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner();
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch', 'minor'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('Unexpected extra argument "minor"');
    expect(capture.errors()).toContain('Usage: bun run release');
    expect(calls).toEqual([]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('rejects a malformed package.json version before running git', async () => {
    const dir = await createWorkspace(packageText('01.2.3'));
    const { calls, run } = createRunner();
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('Invalid package version');
    expect(calls).toEqual([]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('01.2.3'));
  });

  test('stops on a dirty working tree before any other command or write', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'status') {
        return ok({ stdout: ' M package.json\n?? notes.txt\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('working tree is not clean');
    expect(capture.errors()).toContain('M package.json');
    expect(calls).toEqual([
      { command: 'git', args: ['status', '--porcelain', '--untracked-files=normal'], cwd: dir },
    ]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('stops when HEAD does not exist', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'rev-parse') {
        return ok({ exitCode: 128, stderr: 'fatal: Needed a single revision\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('no HEAD commit');
    expect(capture.errors()).toContain('Needed a single revision');
    expect(commandLines(calls)).toEqual([
      ['git', 'status', '--porcelain', '--untracked-files=normal'],
      ['git', 'rev-parse', '--verify', 'HEAD'],
    ]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('stops on a detached HEAD', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'symbolic-ref') {
        return ok({ exitCode: 128, stderr: 'fatal: ref HEAD is not a symbolic ref\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('detached HEAD');
    expect(capture.errors()).toContain('not a symbolic ref');
    expect(commandLines(calls)).toEqual([
      ['git', 'status', '--porcelain', '--untracked-files=normal'],
      ['git', 'rev-parse', '--verify', 'HEAD'],
      ['git', 'symbolic-ref', '--quiet', '--short', 'HEAD'],
    ]);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('stops when the target tag already exists', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'tag' && args[1] === '--list') {
        return ok({ stdout: 'v1.2.4\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(capture.errors()).toContain('tag v1.2.4 already exists');
    assertOnlyGuardCommands(calls, 'v1.2.4');
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
    expect(await readdir(dir)).toEqual(['package.json']);
  });

  test('dry-run prints patch, minor and major previews without changing files or running mutating commands', async () => {
    const dir = await createWorkspace();
    const original = await readFile(join(dir, 'package.json'), 'utf8');
    const cases: Array<{ bump: Bump; version: string }> = [
      { bump: 'patch', version: '1.2.4' },
      { bump: 'minor', version: '1.3.0' },
      { bump: 'major', version: '2.0.0' },
    ];
    for (const { bump, version } of cases) {
      const { calls, run } = createRunner();
      const capture = createCapture(dir, run);
      const code = await runRelease([bump, '--dry-run'], capture.io);
      expect(code).toBe(0);
      expect(capture.out()).toContain(version);
      expect(capture.out()).toContain(`v${version}`);
      expect(capture.errors()).toBe('');
      assertOnlyGuardCommands(calls, `v${version}`);
      for (const call of calls) {
        expect(call.cwd).toBe(dir);
      }
      expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(original);
      expect(await readdir(dir)).toEqual(['package.json']);
    }
  });
});

describe('runRelease failures and recovery', () => {
  test('stops after a failing check with bumped package.json and recovery state', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'bun' && args.join(' ') === 'run check') {
        return ok({ exitCode: 1, stdout: 'lint output\n', stderr: 'lint failed detail\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.4'));
    expect(commandLines(calls)).toEqual([...guardLines('v1.2.4'), ['bun', 'run', 'check']]);
    expectNoPush(calls);
    const errors = capture.errors();
    expect(errors).toContain('bun run check exited with code 1');
    expect(errors).toContain('lint output');
    expect(errors).toContain('lint failed detail');
    expect(errors).toContain('package.json has been updated to version 1.2.4');
    expect(errors).toContain('no commit or tag was created');
    expect(errors).toContain('Recovery:');
  });

  test('stops after a failing zip with bumped package.json and recovery state', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'bun' && args.join(' ') === 'run zip') {
        return ok({ exitCode: 2, stdout: 'zip stdout\n', stderr: 'zip failed detail\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.4'));
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
    ]);
    expectNoPush(calls);
    const errors = capture.errors();
    expect(errors).toContain('bun run zip exited with code 2');
    expect(errors).toContain('zip stdout');
    expect(errors).toContain('zip failed detail');
    expect(errors).toContain('package.json has been updated to version 1.2.4');
    expect(errors).toContain('no commit or tag was created');
    expect(errors).toContain('Recovery:');
  });

  test('aborts without reverting when package.json changes while checks run', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args, cwd) => {
      if (command === 'bun' && args.join(' ') === 'run zip') {
        writeFileSync(join(cwd, 'package.json'), packageText('1.2.99'));
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.99'));
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
    ]);
    expectNoPush(calls);
    expect(capture.errors()).toContain('package.json changed while checks were running');
    expect(capture.errors()).toContain('nothing was reverted automatically');
  });

  test('aborts without committing when another worktree change appears during checks', async () => {
    const dir = await createWorkspace();
    let statusChecks = 0;
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'status') {
        statusChecks += 1;
        if (statusChecks === 2) {
          return ok({ stdout: ' M package.json\n?? injected.txt\n' });
        }
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ['git', 'status', '--porcelain', '--untracked-files=normal'],
    ]);
    expectNoPush(calls);
    expect(capture.errors()).toContain('working tree changed while checks were running');
    expect(capture.errors()).toContain('injected.txt');
  });

  test('aborts without committing when HEAD changes during checks', async () => {
    const dir = await createWorkspace();
    let headChecks = 0;
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'rev-parse') {
        headChecks += 1;
        if (headChecks === 2) {
          return ok({ stdout: 'def456\n' });
        }
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ['git', 'status', '--porcelain', '--untracked-files=normal'],
      ['git', 'rev-parse', '--verify', 'HEAD'],
    ]);
    expectNoPush(calls);
    expect(capture.errors()).toContain('HEAD changed while checks were running');
  });

  test('aborts without committing when the current branch changes during checks', async () => {
    const dir = await createWorkspace();
    let branchChecks = 0;
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'symbolic-ref') {
        branchChecks += 1;
        if (branchChecks === 2) {
          return ok({ stdout: 'feature\n' });
        }
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ...postCheckLines(),
    ]);
    expectNoPush(calls);
    expect(capture.errors()).toContain('current branch changed while checks were running');
  });

  test('detects untracked files even when status.showUntrackedFiles is disabled', async () => {
    const dir = await createWorkspace();
    const git = (args: Array<string>) => {
      const result = Bun.spawnSync({
        cmd: ['git', ...args],
        cwd: dir,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      if (result.exitCode !== 0) {
        throw new Error(result.stderr.toString());
      }
    };
    git(['init', '--quiet']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'Test User']);
    git(['add', '--', 'package.json']);
    git(['commit', '--quiet', '-m', 'Initial commit']);
    git(['config', 'status.showUntrackedFiles', 'no']);
    await writeFile(join(dir, 'untracked.txt'), 'not tracked yet\n');
    const errors: Array<string> = [];
    const code = await runRelease(['patch', '--dry-run'], {
      cwd: dir,
      out: () => {},
      error: (text) => {
        errors.push(text);
      },
    });
    expect(code).toBe(1);
    expect(errors.join('')).toContain('working tree is not clean');
    expect(errors.join('')).toContain('untracked.txt');
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.3'));
  });

  test('stops after a failing add with bumped package.json and recovery state', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'add') {
        return ok({ exitCode: 1, stderr: 'add failed detail\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.4'));
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ...postCheckLines(),
      ['git', 'add', '--', 'package.json'],
    ]);
    expect(capture.errors()).toContain('add failed detail');
    expect(capture.errors()).toContain('no commit or tag was created');
    expect(capture.errors()).toContain('Recovery:');
  });

  test('stops after a failing commit and reports staged/modified package.json with no tag', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'commit') {
        return ok({ exitCode: 1, stderr: 'commit failed detail\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.4'));
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ...postCheckLines(),
      ['git', 'add', '--', 'package.json'],
      ['git', 'commit', '-m', 'Release v1.2.4', '--', 'package.json'],
    ]);
    expectNoPush(calls);
    const errors = capture.errors();
    expect(errors).toContain('commit failed detail');
    expect(errors).toContain('staged or modified');
    expect(errors).toContain('no tag was created');
    expect(errors).toContain('Recovery:');
    expect(errors).toContain('do not repeat the bump blindly');
  });

  test('stops after a failing tag and reports the existing commit and manual tag recovery', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner((command, args) => {
      if (command === 'git' && args[0] === 'tag' && args[1] === 'v1.2.4') {
        return ok({ exitCode: 128, stderr: 'tag failed detail\n' });
      }
      return undefined;
    });
    const capture = createCapture(dir, run);
    const code = await runRelease(['patch'], capture.io);
    expect(code).toBe(1);
    expect(await readFile(join(dir, 'package.json'), 'utf8')).toBe(packageText('1.2.4'));
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.2.4'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ...postCheckLines(),
      ['git', 'add', '--', 'package.json'],
      ['git', 'commit', '-m', 'Release v1.2.4', '--', 'package.json'],
      ['git', 'tag', 'v1.2.4'],
    ]);
    expectNoPush(calls);
    const errors = capture.errors();
    expect(errors).toContain('tag failed detail');
    expect(errors).toContain('commit "Release v1.2.4" exists');
    expect(errors).toContain('tag v1.2.4 does not');
    expect(errors).toContain('git tag v1.2.4');
    expect(errors).toContain('Nothing was pushed');
  });
});

describe('runRelease success', () => {
  test('updates only package.json, runs check and zip, commits package.json and creates a local tag without pushing', async () => {
    const dir = await createWorkspace();
    const { calls, run } = createRunner();
    const capture = createCapture(dir, run);
    const code = await runRelease(['minor'], capture.io);
    expect(code).toBe(0);
    expect(capture.errors()).toBe('');
    expect(commandLines(calls)).toEqual([
      ...guardLines('v1.3.0'),
      ['bun', 'run', 'check'],
      ['bun', 'run', 'zip'],
      ...postCheckLines(),
      ['git', 'add', '--', 'package.json'],
      ['git', 'commit', '-m', 'Release v1.3.0', '--', 'package.json'],
      ['git', 'tag', 'v1.3.0'],
    ]);
    for (const call of calls) {
      expect(call.cwd).toBe(dir);
    }
    expectNoPush(calls);

    const updated = await readFile(join(dir, 'package.json'), 'utf8');
    expect(updated).toBe(packageText('1.3.0'));
    expect(updated.endsWith('\n')).toBe(true);
    expect(JSON.parse(updated)).toEqual({
      name: 'fixture',
      version: '1.3.0',
      private: true,
      scripts: { test: 'echo ok' },
      nested: { keep: [1, 2, 3] },
    });
    expect(await readdir(dir)).toEqual(['package.json']);
    expect(capture.out()).toContain('1.3.0');
    expect(capture.out()).toContain('v1.3.0');
    expect(capture.out()).toContain('Nothing was pushed');
  });
});
