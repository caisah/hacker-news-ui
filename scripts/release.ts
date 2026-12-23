import { join } from 'node:path';

export type Bump = 'patch' | 'minor' | 'major';

export type VersionParts = {
  major: number;
  minor: number;
  patch: number;
};

export type CommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

export type CommandRunner = (
  command: string,
  args: ReadonlyArray<string>,
  cwd: string,
) => CommandResult;

export type ReleaseIO = {
  cwd?: string;
  out?: (text: string) => void;
  error?: (text: string) => void;
  run?: CommandRunner;
};

export type ParsedArgs =
  | { action: 'help' }
  | { action: 'release'; bump: Bump; dryRun: boolean }
  | { action: 'error'; message: string };

const MAX_COMPONENT = 65_535;
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const EXCERPT_LIMIT = 1000;

export const USAGE = `Usage: bun run release <patch|minor|major> [--dry-run]

Update only package.json to the next stable browser-compatible version, run
checks and packaging, then commit package.json and create a local vX.Y.Z tag.
Nothing is pushed.

Arguments:
  patch|minor|major  Version component to bump
  --dry-run          Print the proposed version and tag without changing anything
  -h, --help         Show this help

Guards (also checked by --dry-run): clean working tree, existing HEAD,
attached branch and no existing target tag.`;

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const defaultOut = (text: string): void => {
  process.stdout.write(text);
};

const defaultError = (text: string): void => {
  process.stderr.write(text);
};

export const defaultRunner: CommandRunner = (command, args, cwd) => {
  try {
    const result = Bun.spawnSync({
      cmd: [command, ...args],
      cwd,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    return {
      exitCode: result.exitCode ?? 1,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  } catch (error) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: getErrorMessage(error),
    };
  }
};

export function parseArgs(args: ReadonlyArray<string>): ParsedArgs {
  let bump: Bump | null = null;
  let dryRun = false;

  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      return { action: 'help' };
    }
    if (arg === '--dry-run') {
      if (dryRun) {
        return { action: 'error', message: 'Option --dry-run was provided more than once.' };
      }
      dryRun = true;
      continue;
    }
    if (arg === 'patch' || arg === 'minor' || arg === 'major') {
      if (bump !== null) {
        return { action: 'error', message: `Unexpected extra argument "${arg}".` };
      }
      bump = arg;
      continue;
    }
    if (arg.startsWith('-')) {
      return { action: 'error', message: `Unknown option "${arg}".` };
    }
    return { action: 'error', message: `Unknown argument "${arg}".` };
  }

  if (bump === null) {
    return { action: 'error', message: 'Missing version bump (patch, minor or major).' };
  }
  return { action: 'release', bump, dryRun };
}

export function parseVersion(version: string): VersionParts | null {
  const match = STABLE_VERSION.exec(version);
  if (match === null) {
    return null;
  }
  const majorText = match[1];
  const minorText = match[2];
  const patchText = match[3];
  if (majorText === undefined || minorText === undefined || patchText === undefined) {
    return null;
  }
  const major = Number(majorText);
  const minor = Number(minorText);
  const patch = Number(patchText);
  if (major > MAX_COMPONENT || minor > MAX_COMPONENT || patch > MAX_COMPONENT) {
    return null;
  }
  return { major, minor, patch };
}

export function bumpVersion(version: string, bump: Bump): string {
  const current = parseVersion(version);
  if (current === null) {
    throw new Error(
      `Invalid package version "${version}": expected stable X.Y.Z with components 0-${MAX_COMPONENT} and no leading zeros or prerelease.`,
    );
  }

  let next: VersionParts;
  if (bump === 'major') {
    next = { major: current.major + 1, minor: 0, patch: 0 };
  } else if (bump === 'minor') {
    next = { major: current.major, minor: current.minor + 1, patch: 0 };
  } else {
    next = { major: current.major, minor: current.minor, patch: current.patch + 1 };
  }

  if (next.major > MAX_COMPONENT || next.minor > MAX_COMPONENT || next.patch > MAX_COMPONENT) {
    throw new Error(
      `Version overflow: a ${bump} bump from "${version}" exceeds the browser-compatible maximum component ${MAX_COMPONENT}.`,
    );
  }
  return `${next.major}.${next.minor}.${next.patch}`;
}

export function bumpPackageJson(
  packageJson: string,
  bump: Bump,
): { version: string; packageJson: string } {
  const parsed: unknown = JSON.parse(packageJson);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    !('version' in parsed) ||
    typeof parsed.version !== 'string'
  ) {
    throw new Error('package.json must be a JSON object with a string "version" field.');
  }
  const version = bumpVersion(parsed.version, bump);
  parsed.version = version;
  return {
    version,
    packageJson: `${JSON.stringify(parsed, null, 2)}\n`,
  };
}

const excerpt = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.length <= EXCERPT_LIMIT) {
    return trimmed;
  }
  return `${trimmed.slice(0, EXCERPT_LIMIT)}... (truncated)`;
};

const emitOutput = (
  writeError: (text: string) => void,
  result: CommandResult,
): void => {
  const stdout = excerpt(result.stdout);
  const stderr = excerpt(result.stderr);
  if (stdout !== '') {
    writeError(`stdout:\n${stdout}\n`);
  }
  if (stderr !== '') {
    writeError(`stderr:\n${stderr}\n`);
  }
};

const emitCommandFailure = (
  writeError: (text: string) => void,
  description: string,
  result: CommandResult,
): void => {
  writeError(`Release failed: ${description} exited with code ${result.exitCode}.\n`);
  emitOutput(writeError, result);
};

const emitPostWriteRecovery = (
  writeError: (text: string) => void,
  version: string,
): void => {
  writeError(
    `State: package.json has been updated to version ${version}; no commit or tag was created and nothing was reverted automatically.\n`,
  );
  writeError(
    'Recovery: fix the failure, then restore package.json manually before rerunning or finish the remaining release steps manually; do not repeat the bump blindly.\n',
  );
};

export async function runRelease(
  args: ReadonlyArray<string>,
  io: ReleaseIO = {},
): Promise<number> {
  const cwd = io.cwd ?? process.cwd();
  const out = io.out ?? defaultOut;
  const writeError = io.error ?? defaultError;
  const run = io.run ?? defaultRunner;

  const parsed = parseArgs(args);
  if (parsed.action === 'help') {
    out(`${USAGE}\n`);
    return 0;
  }
  if (parsed.action === 'error') {
    writeError(`Release failed: ${parsed.message}\n\n${USAGE}\n`);
    return 1;
  }

  const packagePath = join(cwd, 'package.json');
  let packageJson: string;
  try {
    packageJson = await Bun.file(packagePath).text();
  } catch (error) {
    writeError(`Release failed: could not read package.json: ${getErrorMessage(error)}\n`);
    return 1;
  }

  let proposed: { version: string; packageJson: string };
  try {
    proposed = bumpPackageJson(packageJson, parsed.bump);
  } catch (error) {
    writeError(`Release failed: ${getErrorMessage(error)}\n`);
    return 1;
  }
  const tag = `v${proposed.version}`;

  const status = run('git', ['status', '--porcelain', '--untracked-files=normal'], cwd);
  if (status.exitCode !== 0) {
    writeError('Release failed: could not inspect the working tree with git status.\n');
    emitOutput(writeError, status);
    return 1;
  }
  if (status.stdout.trim() !== '') {
    writeError(
      'Release failed: working tree is not clean. Commit, stash or remove all tracked and untracked changes before releasing.\n',
    );
    emitOutput(writeError, status);
    return 1;
  }

  const head = run('git', ['rev-parse', '--verify', 'HEAD'], cwd);
  if (head.exitCode !== 0 || head.stdout.trim() === '') {
    writeError(
      'Release failed: repository has no HEAD commit. Create an initial commit before releasing.\n',
    );
    emitOutput(writeError, head);
    return 1;
  }
  const headSha = head.stdout.trim();

  const branch = run('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], cwd);
  if (branch.exitCode !== 0 || branch.stdout.trim() === '') {
    writeError(
      'Release failed: HEAD is not on an attached branch (detached HEAD). Check out a branch before releasing.\n',
    );
    emitOutput(writeError, branch);
    return 1;
  }
  const branchName = branch.stdout.trim();

  const existingTag = run('git', ['tag', '--list', tag], cwd);
  if (existingTag.exitCode !== 0) {
    writeError(`Release failed: could not check whether tag ${tag} already exists.\n`);
    emitOutput(writeError, existingTag);
    return 1;
  }
  if (existingTag.stdout.trim() !== '') {
    writeError(
      `Release failed: tag ${tag} already exists. Choose a different version or remove the existing tag manually; nothing was changed.\n`,
    );
    return 1;
  }

  if (parsed.dryRun) {
    out(
      `Dry run: package.json would be updated to version ${proposed.version} and tag ${tag} would be created.\nNo files or Git state were changed.\n`,
    );
    return 0;
  }

  try {
    await Bun.write(packagePath, proposed.packageJson);
  } catch (error) {
    writeError(`Release failed: could not write package.json: ${getErrorMessage(error)}\n`);
    writeError('No commit or tag was created. Check package.json manually before retrying.\n');
    return 1;
  }
  out(`Updated package.json to version ${proposed.version}.\n`);

  const check = run('bun', ['run', 'check'], cwd);
  if (check.exitCode !== 0) {
    emitCommandFailure(writeError, 'bun run check', check);
    emitPostWriteRecovery(writeError, proposed.version);
    return 1;
  }

  const zip = run('bun', ['run', 'zip'], cwd);
  if (zip.exitCode !== 0) {
    emitCommandFailure(writeError, 'bun run zip', zip);
    emitPostWriteRecovery(writeError, proposed.version);
    return 1;
  }

  let currentPackageJson: string;
  try {
    currentPackageJson = await Bun.file(packagePath).text();
  } catch (error) {
    writeError(`Release failed: could not re-read package.json: ${getErrorMessage(error)}\n`);
    writeError('No commit or tag was created; nothing was reverted automatically.\n');
    return 1;
  }
  if (currentPackageJson !== proposed.packageJson) {
    writeError(
      'Release failed: package.json changed while checks were running. Refusing to commit an unreviewed version.\n',
    );
    writeError(
      `State: no commit or tag was created; nothing was reverted automatically. Restore package.json manually before retrying.\n`,
    );
    return 1;
  }

  const postCheckStatus = run('git', ['status', '--porcelain', '--untracked-files=normal'], cwd);
  if (postCheckStatus.exitCode !== 0) {
    writeError('Release failed: could not re-check the working tree after checks.\n');
    emitOutput(writeError, postCheckStatus);
    return 1;
  }
  const statusLines = postCheckStatus.stdout.split('\n').filter((line) => line !== '');
  if (statusLines.length !== 1 || statusLines[0] !== ' M package.json') {
    writeError(
      'Release failed: working tree changed while checks were running. Refusing to commit.\n',
    );
    writeError('No commit or tag was created; nothing was reverted automatically.\n');
    emitOutput(writeError, postCheckStatus);
    return 1;
  }

  const postCheckHead = run('git', ['rev-parse', '--verify', 'HEAD'], cwd);
  if (postCheckHead.exitCode !== 0 || postCheckHead.stdout.trim() !== headSha) {
    writeError(
      'Release failed: HEAD changed while checks were running. Refusing to commit or tag.\n',
    );
    writeError('State: no commit or tag was created; nothing was reverted automatically.\n');
    emitOutput(writeError, postCheckHead);
    return 1;
  }

  const postCheckBranch = run('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], cwd);
  if (postCheckBranch.exitCode !== 0 || postCheckBranch.stdout.trim() !== branchName) {
    writeError(
      'Release failed: the current branch changed while checks were running. Refusing to commit or tag.\n',
    );
    writeError('State: no commit or tag was created; nothing was reverted automatically.\n');
    emitOutput(writeError, postCheckBranch);
    return 1;
  }

  const add = run('git', ['add', '--', 'package.json'], cwd);
  if (add.exitCode !== 0) {
    emitCommandFailure(writeError, 'git add -- package.json', add);
    emitPostWriteRecovery(writeError, proposed.version);
    return 1;
  }

  const commitMessage = `Release ${tag}`;
  const commit = run('git', ['commit', '-m', commitMessage, '--', 'package.json'], cwd);
  if (commit.exitCode !== 0) {
    emitCommandFailure(
      writeError,
      `git commit -m "${commitMessage}" -- package.json`,
      commit,
    );
    writeError(
      `State: package.json for version ${proposed.version} is staged or modified; the release commit was not created and no tag was created.\n`,
    );
    writeError(
      'Recovery: resolve the commit failure, then commit the staged package.json and create the tag manually; do not repeat the bump blindly.\n',
    );
    return 1;
  }

  const tagResult = run('git', ['tag', tag], cwd);
  if (tagResult.exitCode !== 0) {
    emitCommandFailure(writeError, `git tag ${tag}`, tagResult);
    writeError(`State: commit "${commitMessage}" exists, but tag ${tag} does not.\n`);
    writeError(
      `Recovery: create the missing tag manually with "git tag ${tag}"; do not repeat the bump or push automatically. Nothing was pushed.\n`,
    );
    return 1;
  }

  out(
    `Released version ${proposed.version}: committed package.json as "${commitMessage}" and created tag ${tag}.\n`,
  );
  out('Nothing was pushed. Push the branch and tag manually when ready.\n');
  return 0;
}

if (import.meta.main) {
  process.exitCode = await runRelease(process.argv.slice(2));
}
