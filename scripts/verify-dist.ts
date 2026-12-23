import { join } from 'node:path';

type BrowserTarget = {
  browser: 'chrome' | 'firefox';
  dir: 'chrome-mv3' | 'firefox-mv2';
  manifestVersion: 2 | 3;
};

type ValidatedManifest = {
  js: Array<string>;
  css: Array<string>;
};

const TARGETS: ReadonlyArray<BrowserTarget> = [
  { browser: 'chrome', dir: 'chrome-mv3', manifestVersion: 3 },
  { browser: 'firefox', dir: 'firefox-mv2', manifestVersion: 2 },
];

const FORBIDDEN_ZIP_PATH = /(^|\/)(sources\.zip|node_modules|entrypoints|src)(\/|$)/u;
const EXPECTED_MATCHES = ['https://news.ycombinator.com/*'];

const readJsonObject = async (path: string): Promise<object> => {
  const text = await Bun.file(path).text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${path}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${path}: expected a JSON object`);
  }
  return parsed;
};

const readPackageVersion = async (cwd: string): Promise<string> => {
  const pkg = await readJsonObject(join(cwd, 'package.json'));
  if (!('version' in pkg) || typeof pkg.version !== 'string' || pkg.version === '') {
    throw new Error('package.json: missing string version');
  }
  return pkg.version;
};

const readStringArray = (value: unknown, label: string): Array<string> => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${label} must be a non-empty string array`);
  }
  const result: Array<string> = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || entry === '') {
      throw new Error(`${label} must contain only non-empty strings`);
    }
    result.push(entry);
  }
  return result;
};

const validateManifest = (
  label: string,
  raw: object,
  expectedVersion: string,
  expectedManifestVersion: number,
): ValidatedManifest => {
  if (!('version' in raw) || typeof raw.version !== 'string') {
    throw new Error(`${label}: missing string version`);
  }
  if (raw.version !== expectedVersion) {
    throw new Error(`${label}: version ${raw.version} !== ${expectedVersion}`);
  }
  if (!('manifest_version' in raw) || typeof raw.manifest_version !== 'number') {
    throw new Error(`${label}: missing manifest_version`);
  }
  if (raw.manifest_version !== expectedManifestVersion) {
    throw new Error(
      `${label}: manifest_version ${raw.manifest_version} !== ${expectedManifestVersion}`,
    );
  }
  if (!('permissions' in raw) || !Array.isArray(raw.permissions)) {
    throw new Error(`${label}: permissions must be exactly ["storage"]`);
  }
  const permissions = readStringArray(raw.permissions, `${label}: permissions`);
  if (JSON.stringify(permissions) !== JSON.stringify(['storage'])) {
    throw new Error(`${label}: permissions must be exactly ["storage"]`);
  }
  if ('host_permissions' in raw) {
    if (!Array.isArray(raw.host_permissions) || raw.host_permissions.length > 0) {
      throw new Error(`${label}: unexpected host_permissions`);
    }
  }
  if (
    ('background' in raw && raw.background) ||
    ('action' in raw && raw.action) ||
    ('browser_action' in raw && raw.browser_action) ||
    ('page_action' in raw && raw.page_action)
  ) {
    throw new Error(`${label}: unexpected manifest entrypoint`);
  }
  if (!('content_scripts' in raw) || !Array.isArray(raw.content_scripts)) {
    throw new Error(`${label}: expected exactly one content script entry`);
  }
  const scripts = raw.content_scripts;
  if (scripts.length !== 1) {
    throw new Error(`${label}: expected exactly one content script entry`);
  }
  const script: unknown = scripts[0];
  if (typeof script !== 'object' || script === null || Array.isArray(script)) {
    throw new Error(`${label}: content script entry must be an object`);
  }
  if (!('matches' in script) || !Array.isArray(script.matches)) {
    throw new Error(`${label}: unexpected content script matches`);
  }
  if (JSON.stringify(script.matches) !== JSON.stringify(EXPECTED_MATCHES)) {
    throw new Error(`${label}: unexpected content script matches`);
  }
  if ('all_frames' in script && script.all_frames === true) {
    throw new Error(`${label}: all_frames must not be enabled`);
  }
  if (!('run_at' in script) || script.run_at !== 'document_start') {
    throw new Error(`${label}: run_at must be document_start`);
  }
  if (!('js' in script)) {
    throw new Error(`${label}: content script js assets are missing`);
  }
  const js = readStringArray(script.js, `${label}: content script js assets`);
  if (!('css' in script)) {
    throw new Error(`${label}: content script css assets are missing`);
  }
  const css = readStringArray(script.css, `${label}: content script css assets`);
  return { js, css };
};

const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean => {
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
};

const readArchiveFile = async (file: File): Promise<Uint8Array> =>
  new Uint8Array(await file.arrayBuffer());

export async function verifyDist(cwd: string = process.cwd()): Promise<string> {
  const version = await readPackageVersion(cwd);
  const outputDir = join(cwd, '.output');
  const outputEntries: Array<string> = [];
  for await (const entry of new Bun.Glob('*.zip').scan({ cwd: outputDir, onlyFiles: true })) {
    outputEntries.push(entry);
  }
  const expectedZips = TARGETS.map((target) => `hacker-news-ui-${version}-${target.browser}.zip`);
  if (
    outputEntries.length !== expectedZips.length ||
    expectedZips.some((name) => !outputEntries.includes(name))
  ) {
    throw new Error(
      `Expected exactly two ZIPs ${expectedZips.join(', ')} in .output, found: ${outputEntries.sort().join(', ') || 'none'}`,
    );
  }

  for (const target of TARGETS) {
    const builtDir = join(outputDir, target.dir);
    const manifestPath = join(builtDir, 'manifest.json');
    const rawManifest = await readJsonObject(manifestPath);
    const manifest = validateManifest(
      `${target.dir}/manifest.json`,
      rawManifest,
      version,
      target.manifestVersion,
    );
    const zipName = `hacker-news-ui-${version}-${target.browser}.zip`;
    const zipPath = join(outputDir, zipName);
    const archive = new Bun.Archive(new Uint8Array(await Bun.file(zipPath).arrayBuffer()));
    const files = await archive.files();

    for (const entry of files.keys()) {
      if (FORBIDDEN_ZIP_PATH.test(entry)) {
        throw new Error(`${zipName}: unexpected source or nested archive entry "${entry}"`);
      }
    }

    const zipManifestFile = files.get('manifest.json');
    if (!zipManifestFile) {
      throw new Error(`${zipName}: missing root manifest.json`);
    }
    const builtManifestBytes = new Uint8Array(await Bun.file(manifestPath).arrayBuffer());
    if (!bytesEqual(await readArchiveFile(zipManifestFile), builtManifestBytes)) {
      throw new Error(`${zipName}: manifest.json does not match built ${target.dir}/manifest.json`);
    }

    for (const asset of [...manifest.js, ...manifest.css]) {
      const archiveFile = files.get(asset);
      if (!archiveFile || archiveFile.size === 0) {
        throw new Error(`${zipName}: missing or empty content script asset "${asset}"`);
      }
      const archiveBytes = await readArchiveFile(archiveFile);
      const builtPath = join(builtDir, asset);
      const builtFile = Bun.file(builtPath);
      if (!(await builtFile.exists())) {
        throw new Error(`${zipName}: built asset "${asset}" does not exist at ${builtPath}`);
      }
      const builtBytes = new Uint8Array(await builtFile.arrayBuffer());
      if (builtBytes.length === 0) {
        throw new Error(`${zipName}: built content script asset "${asset}" is empty`);
      }
      if (!bytesEqual(archiveBytes, builtBytes)) {
        throw new Error(`${zipName}: content script asset "${asset}" differs from the built file`);
      }
    }
  }
  return version;
}

if (import.meta.main) {
  try {
    const version = await verifyDist();
    process.stdout.write(`Verified manifests and ZIP asset contents for version ${version}.\n`);
  } catch (error) {
    process.stderr.write(
      `Distribution verification failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
