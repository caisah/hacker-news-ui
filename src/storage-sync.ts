import {
  DEFAULT_SETTINGS,
  SETTING_KEYS,
  pickSettings,
  sanitizeSetting,
  sanitizeSettings,
} from './settings';
import type { SettingKey, Settings } from './settings';

export type StorageChanges = Partial<Record<SettingKey, { newValue?: unknown }>>;

export type SyncStorage = {
  get: (keys: ReadonlyArray<SettingKey>) => Promise<object | undefined>;
  set: (patch: Partial<Settings>) => Promise<void>;
};

export type SyncScheduler = {
  schedule: (callback: () => void, delayMs: number) => void;
  cancel: () => void;
};

export type StorageSyncOptions = {
  storage: SyncStorage;
  onChange: (state: Settings, unsaved: boolean) => void;
  scheduler?: SyncScheduler;
  flushDelayMs?: number;
};

export type StorageSync = {
  getState: () => Settings;
  hasUnsaved: () => boolean;
  load: () => Promise<void>;
  handleStorageChange: (changes: StorageChanges, areaName: string) => void;
  updateLocal: (patch: Partial<Settings>) => void;
  reset: () => void;
  retry: () => void;
  flushOnExit: () => Promise<void>;
  destroy: () => void;
};

const DEFAULT_FLUSH_DELAY_MS = 100;

const createDefaultScheduler = (): SyncScheduler => {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule: (callback, delayMs) => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      timeoutId = setTimeout(() => {
        timeoutId = null;
        callback();
      }, delayMs);
    },
    cancel: () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    },
  };
};

const hasKey = (patch: Partial<Settings> | null, key: SettingKey): boolean =>
  patch !== null && Object.hasOwn(patch, key);

const hasKeys = (patch: Partial<Settings> | null): boolean =>
  patch !== null && SETTING_KEYS.some((key) => Object.hasOwn(patch, key));

const assignSetting = <K extends SettingKey>(
  target: Settings,
  key: K,
  value: Settings[K],
): void => {
  target[key] = value;
};

export function createStorageSync(options: StorageSyncOptions): StorageSync {
  const { storage, onChange } = options;
  const scheduler = options.scheduler ?? createDefaultScheduler();
  const flushDelayMs = options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS;

  let state: Settings = { ...DEFAULT_SETTINGS };
  let loaded = false;
  let destroyed = false;
  let flushing = false;
  let pendingPatch: Partial<Settings> = {};
  let inFlightPatch: Partial<Settings> | null = null;
  let inFlightStorage: Promise<void> | null = null;
  let scheduledFlush = false;
  const failedKeys = new Set<SettingKey>();
  const touchedBeforeLoad = new Set<SettingKey>();
  const queuedChanges: Array<StorageChanges> = [];

  const notify = (): void => {
    onChange(state, failedKeys.size > 0);
  };

  const isLocalKey = (key: SettingKey): boolean =>
    hasKey(pendingPatch, key) || hasKey(inFlightPatch, key);

  const localKeys = (): Set<SettingKey> => {
    const keys = new Set<SettingKey>();
    for (const key of SETTING_KEYS) {
      if (isLocalKey(key) || failedKeys.has(key)) {
        keys.add(key);
      }
    }
    return keys;
  };

  const cancelScheduled = (): void => {
    if (scheduledFlush) {
      scheduler.cancel();
      scheduledFlush = false;
    }
  };

  const writeExitPatch = (patch: Partial<Settings>): Promise<void> => {
    try {
      return Promise.resolve(storage.set(patch)).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };

  const flushOnExit = (): Promise<void> => {
    cancelScheduled();
    if (destroyed) {
      return Promise.resolve();
    }
    const keys = localKeys();
    if (keys.size === 0) {
      return Promise.resolve();
    }
    const patch = pickSettings(state, keys);
    const immediate = writeExitPatch(patch);
    if (inFlightStorage === null) {
      return immediate;
    }
    const afterInFlight = inFlightStorage.then(
      () => writeExitPatch(patch),
      () => writeExitPatch(patch),
    );
    return Promise.all([immediate, afterInFlight]).then(() => undefined);
  };

  const flush = async (): Promise<void> => {
    if (flushing || destroyed) {
      return;
    }
    flushing = true;
    try {
      while (!destroyed) {
        const patch = pendingPatch;
        if (!hasKeys(patch)) {
          break;
        }
        pendingPatch = {};
        inFlightPatch = patch;
        try {
          const write = storage.set(patch);
          inFlightStorage = write;
          await write;
          if (destroyed) {
            return;
          }
          let clearedFailure = false;
          for (const key of SETTING_KEYS) {
            if (Object.hasOwn(patch, key) && failedKeys.delete(key)) {
              clearedFailure = true;
            }
          }
          if (clearedFailure) {
            notify();
          }
        } catch {
          if (destroyed) {
            break;
          }
          let addedFailure = false;
          for (const key of SETTING_KEYS) {
            if (Object.hasOwn(patch, key) && !failedKeys.has(key)) {
              failedKeys.add(key);
              addedFailure = true;
            }
          }
          if (addedFailure) {
            notify();
          }
        } finally {
          inFlightStorage = null;
          inFlightPatch = null;
        }
      }
    } finally {
      flushing = false;
    }
  };

  const requestFlush = (immediate: boolean): void => {
    if (destroyed) {
      return;
    }
    if (immediate) {
      cancelScheduled();
      void flush();
      return;
    }
    if (flushing) {
      return;
    }
    cancelScheduled();
    scheduledFlush = true;
    scheduler.schedule(() => {
      scheduledFlush = false;
      void flush();
    }, flushDelayMs);
  };

  const applyChanges = (changes: StorageChanges): void => {
    let next = state;
    let changed = false;
    let clearedFailure = false;
    for (const key of SETTING_KEYS) {
      if (isLocalKey(key)) {
        continue;
      }
      if (!Object.hasOwn(changes, key)) {
        continue;
      }
      const change = changes[key];
      const value = sanitizeSetting(key, change?.newValue);
      if (value !== state[key]) {
        if (!changed) {
          next = { ...state };
          changed = true;
        }
        assignSetting(next, key, value);
      }
      if (failedKeys.delete(key)) {
        clearedFailure = true;
      }
    }
    if (changed) {
      state = next;
    }
    if (changed || clearedFailure) {
      notify();
    }
  };

  const load = async (): Promise<void> => {
    let stored: unknown;
    try {
      stored = await storage.get(SETTING_KEYS);
    } catch {
      stored = undefined;
    }
    if (destroyed) {
      return;
    }
    const next = sanitizeSettings(stored);
    const local = localKeys();
    if (!loaded) {
      for (const key of touchedBeforeLoad) {
        local.add(key);
      }
    }
    const merged: Settings = next;
    for (const key of local) {
      assignSetting(merged, key, state[key]);
    }
    touchedBeforeLoad.clear();
    const finalState = sanitizeSettings(merged);
    loaded = true;
    const changed = SETTING_KEYS.some((key) => finalState[key] !== state[key]);
    if (changed) {
      state = finalState;
      notify();
    }
    for (const replay of queuedChanges.splice(0)) {
      applyChanges(replay);
    }
  };

  const updateLocal = (patch: Partial<Settings>): void => {
    if (destroyed) {
      return;
    }
    const next = sanitizeSettings({ ...state, ...patch });
    const changedKeys: Array<SettingKey> = [];
    for (const key of SETTING_KEYS) {
      if (next[key] !== state[key]) {
        changedKeys.push(key);
      }
    }
    if (changedKeys.length === 0) {
      return;
    }
    state = next;
    for (const key of changedKeys) {
      failedKeys.delete(key);
      if (!loaded) {
        touchedBeforeLoad.add(key);
      }
    }
    pendingPatch = {
      ...pendingPatch,
      ...pickSettings(state, new Set(changedKeys)),
    };
    notify();
    requestFlush(false);
  };

  const reset = (): void => {
    if (destroyed) {
      return;
    }
    const next: Settings = { ...DEFAULT_SETTINGS };
    const changed = SETTING_KEYS.some((key) => next[key] !== state[key]);
    const hadFailure = failedKeys.size > 0;
    state = next;
    failedKeys.clear();
    if (!loaded) {
      for (const key of SETTING_KEYS) {
        touchedBeforeLoad.add(key);
      }
    }
    pendingPatch = { ...pendingPatch, ...DEFAULT_SETTINGS };
    if (changed || hadFailure) {
      notify();
    }
    requestFlush(true);
  };

  const retry = (): void => {
    if (destroyed || failedKeys.size === 0) {
      return;
    }
    if (!loaded) {
      for (const key of failedKeys) {
        touchedBeforeLoad.add(key);
      }
    }
    pendingPatch = {
      ...pendingPatch,
      ...pickSettings(state, new Set(failedKeys)),
    };
    requestFlush(true);
  };

  const handleStorageChange = (changes: StorageChanges, areaName: string): void => {
    if (areaName !== 'local' || destroyed) {
      return;
    }
    if (!loaded) {
      queuedChanges.push(changes);
      return;
    }
    applyChanges(changes);
  };

  const destroy = (): void => {
    if (destroyed) {
      return;
    }
    void flushOnExit();
    destroyed = true;
    cancelScheduled();
  };

  return {
    getState: () => state,
    hasUnsaved: () => failedKeys.size > 0,
    load,
    handleStorageChange,
    updateLocal,
    reset,
    retry,
    flushOnExit,
    destroy,
  };
}
