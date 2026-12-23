import { describe, expect, test } from 'bun:test';

import { DEFAULT_SETTINGS } from './settings';
import type { Settings } from './settings';
import { createStorageSync } from './storage-sync';
import type { StorageChanges, SyncStorage } from './storage-sync';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const createManualScheduler = () => {
  let current: (() => void) | null = null;
  return {
    scheduler: {
      schedule: (callback: () => void) => {
        current = callback;
      },
      cancel: () => {
        current = null;
      },
    },
    count: () => (current === null ? 0 : 1),
    async run() {
      const callback = current;
      current = null;
      callback?.();
      await tick();
      await tick();
    },
  };
};

const makeStorage = (initial: Partial<Settings> = {}) => {
  const data: Partial<Settings> = { ...initial };
  const sets: Array<Partial<Settings>> = [];
  const apply = (patch: Partial<Settings>): void => {
    Object.assign(data, patch);
  };
  const storage: SyncStorage = {
    get: async (keys) => {
      const result: Partial<Settings> = {};
      for (const key of keys) {
        if (Object.hasOwn(data, key)) {
          Object.assign(result, { [key]: data[key] });
        }
      }
      return result;
    },
    set: async (patch) => {
      sets.push(patch);
      apply(patch);
    },
  };
  return {
    storage,
    sets,
    apply,
    snapshot: () => ({ ...data }),
  };
};

describe('createStorageSync initial load', () => {
  test('keeps an edit made before a deferred load and Retry writes that edit, not the stale snapshot', async () => {
    const get = deferred<object>();
    const store = makeStorage();
    store.storage.get = () => get.promise;
    let failureMode = true;
    store.storage.set = async (patch) => {
      store.sets.push(patch);
      if (failureMode) {
        failureMode = false;
        throw new Error('storage unavailable');
      }
      store.apply(patch);
    };

    const manual = createManualScheduler();
    const events: Array<{ state: Settings; unsaved: boolean }> = [];
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      flushDelayMs: 0,
      onChange: (state, unsaved) => {
        events.push({ state, unsaved });
      },
    });

    const loadPromise = sync.load();
    sync.updateLocal({ textSize: 21 });
    expect(sync.getState().textSize).toBe(21);
    await manual.run();
    expect(events.at(-1)?.unsaved).toBe(true);
    expect(sync.hasUnsaved()).toBe(true);

    get.resolve({ textSize: 17 });
    await loadPromise;
    expect(sync.getState().textSize).toBe(21);
    expect(sync.hasUnsaved()).toBe(true);

    failureMode = false;
    sync.retry();
    await manual.run();
    expect(store.sets.at(-1)).toMatchObject({ textSize: 21 });
    expect(sync.getState().textSize).toBe(21);
    expect(sync.hasUnsaved()).toBe(false);
    expect(events.at(-1)?.unsaved).toBe(false);
  });

  test('keeps an early edit that persisted before a deferred load resolves', async () => {
    const get = deferred<object>();
    const store = makeStorage();
    store.storage.get = () => get.promise;
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    const loadPromise = sync.load();
    sync.updateLocal({ textSize: 21 });
    await manual.run();
    expect(store.snapshot().textSize).toBe(21);

    get.resolve({ textSize: 17 });
    await loadPromise;
    expect(sync.getState().textSize).toBe(21);
    expect(sync.hasUnsaved()).toBe(false);
  });

  test('merges stored values with edits and replays storage events queued before load', async () => {
    const store = makeStorage({ dark: false, textSize: 20, pageWidth: 70 });
    const manual = createManualScheduler();
    const events: Array<{ state: Settings; unsaved: boolean }> = [];
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: (state, unsaved) => {
        events.push({ state, unsaved });
      },
    });
    sync.updateLocal({ background: 'ink' });
    sync.handleStorageChange({ font: { newValue: 'georgia' } }, 'local');
    await sync.load();
    expect(sync.getState()).toEqual({
      ...DEFAULT_SETTINGS,
      dark: false,
      background: 'ink',
      font: 'georgia',
      textSize: 20,
      pageWidth: 70,
    });
    expect(events.length).toBeGreaterThan(0);
  });
});

describe('createStorageSync failures and cross-tab updates', () => {
  test('accepts remote changes for failed keys and stops retrying stale local values', async () => {
    const store = makeStorage();
    let shouldFail = true;
    store.storage.set = async (patch) => {
      store.sets.push(patch);
      if (shouldFail) {
        throw new Error('write failed');
      }
      store.apply(patch);
    };
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    await sync.load();
    sync.updateLocal({ textSize: 20 });
    await manual.run();
    expect(sync.getState().textSize).toBe(20);
    expect(sync.hasUnsaved()).toBe(true);

    sync.handleStorageChange({ textSize: { newValue: 18 } }, 'local');
    expect(sync.getState().textSize).toBe(18);
    expect(sync.hasUnsaved()).toBe(false);

    shouldFail = false;
    sync.retry();
    const setsBefore = store.sets.length;
    await manual.run();
    expect(store.sets.length).toBe(setsBefore);
    expect(sync.getState().textSize).toBe(18);
  });

  test('keeps remote updates flowing for unrelated keys while another key is failed', async () => {
    const store = makeStorage();
    store.storage.set = async () => {
      throw new Error('write failed');
    };
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    await sync.load();
    sync.updateLocal({ textSize: 20 });
    await manual.run();
    expect(sync.hasUnsaved()).toBe(true);
    sync.handleStorageChange({ pageWidth: { newValue: 72 } }, 'local');
    expect(sync.getState().pageWidth).toBe(72);
    expect(sync.hasUnsaved()).toBe(true);
    expect(sync.getState().textSize).toBe(20);
  });
});

describe('createStorageSync flush ordering and reloads', () => {
  test('coalesces rapid local updates into one trailing storage write', async () => {
    const store = makeStorage();
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    await sync.load();
    sync.updateLocal({ textSize: 17 });
    sync.updateLocal({ textSize: 18 });
    sync.updateLocal({ textSize: 19, letterSpacing: 0.05 });
    expect(manual.count()).toBe(1);
    await manual.run();
    expect(store.sets).toEqual([{ textSize: 19, letterSpacing: 0.05 }]);
  });

  test('flushes the final slider value during navigation even when a first write is suspended', async () => {
    const store = makeStorage();
    const firstWrite = deferred<void>();
    let calls = 0;
    store.storage.set = async (patch) => {
      calls += 1;
      store.sets.push(patch);
      if (calls === 1) {
        await firstWrite.promise;
        store.apply(patch);
        return;
      }
      store.apply(patch);
    };
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    await sync.load();
    sync.updateLocal({ textSize: 20 });
    await manual.run();
    expect(store.snapshot().textSize).toBeUndefined();
    sync.updateLocal({ textSize: 24 });
    const exit = sync.flushOnExit();
    expect(store.snapshot().textSize).toBe(24);
    sync.destroy();
    firstWrite.resolve();
    await exit;
    expect(store.snapshot().textSize).toBe(24);
  });

  test('flushes Reset after an older suspended write and overrides it', async () => {
    const store = makeStorage();
    const firstWrite = deferred<void>();
    let calls = 0;
    store.storage.set = async (patch) => {
      calls += 1;
      store.sets.push(patch);
      if (calls === 1) {
        await firstWrite.promise;
        store.apply(patch);
        return;
      }
      store.apply(patch);
    };
    const manual = createManualScheduler();
    const sync = createStorageSync({
      storage: store.storage,
      scheduler: manual.scheduler,
      onChange: () => {},
    });
    await sync.load();
    sync.updateLocal({ textSize: 20 });
    await manual.run();
    sync.reset();
    const exit = sync.flushOnExit();
    expect(store.snapshot()).toMatchObject(DEFAULT_SETTINGS);
    firstWrite.resolve();
    await exit;
    expect(store.snapshot()).toMatchObject(DEFAULT_SETTINGS);
  });
});

describe('createStorageSync change handling', () => {
  test('ignores non-local areas and unrelated change keys', async () => {
    const store = makeStorage({ textSize: 18 });
    const sync = createStorageSync({ storage: store.storage, onChange: () => {} });
    await sync.load();
    expect(sync.getState().textSize).toBe(18);
    sync.handleStorageChange({ textSize: { newValue: 20 } }, 'sync');
    expect(sync.getState().textSize).toBe(18);
    const changes: StorageChanges = {};
    sync.handleStorageChange(changes, 'local');
    expect(sync.getState().textSize).toBe(18);
  });
});
