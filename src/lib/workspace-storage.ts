import type { StateStorage } from "zustand/middleware";
import type { DataRow } from "./types";

const DATABASE_NAME = "chart-studio-storage";
const DATABASE_VERSION = 1;
const STORE_NAME = "workspace";
const LOCAL_STORAGE_LIMIT = 1_000_000;
const DATASET_STORAGE_KEY = "chart-studio-dataset-v2";
const LEGACY_DATASET_STORAGE_KEY = "chart-studio-dataset-v1";
export const WORKSPACE_STORAGE_ERROR_EVENT = "chart-studio:workspace-storage-error";

let databasePromise: Promise<IDBDatabase> | null = null;
const memoryFallback = new Map<string, string>();

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open browser storage."));
    request.onblocked = () => reject(new Error("Browser storage is busy in another tab."));
  });
  const result = opening.catch((error: unknown) => {
    databasePromise = null;
    throw error;
  });
  databasePromise = result;
  return result;
}

function readDatabase(database: IDBDatabase, name: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(name);
    request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error("Could not read browser storage."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Browser storage read was interrupted."));
  });
}

function writeDatabase(database: IDBDatabase, name: string, value: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, name);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save browser storage."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Browser storage write was interrupted."));
  });
}

function removeDatabase(database: IDBDatabase, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(name);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear browser storage."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Browser storage removal was interrupted."));
  });
}

function readStructuredValue(database: IDBDatabase, name: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not read dataset storage."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Dataset storage read was interrupted."));
  });
}

function writeStructuredValue(database: IDBDatabase, name: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, name);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save dataset storage."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Dataset storage write was interrupted."));
  });
}

function parseLegacyDataset(value: unknown): DataRow[] | null {
  if (Array.isArray(value)) return value as DataRow[];
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value) as { rows?: unknown };
    return Array.isArray(parsed.rows) ? parsed.rows as DataRow[] : null;
  } catch { return null; }
}

export async function loadWorkspaceDataset(): Promise<DataRow[] | null> {
  try {
    const database = await openDatabase();
    const current = await readStructuredValue(database, DATASET_STORAGE_KEY);
    if (Array.isArray(current)) return current as DataRow[];
    const oldValue = await readStructuredValue(database, LEGACY_DATASET_STORAGE_KEY);
    const migrated = parseLegacyDataset(oldValue);
    if (migrated) return migrated;
  } catch { /* Try the legacy storage adapter and let the caller retain in-memory rows if needed. */ }
  return parseLegacyDataset(await workspaceStorage.getItem(LEGACY_DATASET_STORAGE_KEY));
}

export async function saveWorkspaceDataset(rows: DataRow[]): Promise<void> {
  try {
    const database = await openDatabase();
    await writeStructuredValue(database, DATASET_STORAGE_KEY, rows);
    await removeDatabase(database, LEGACY_DATASET_STORAGE_KEY);
  } catch {
    notifyStorageError();
  }
}

export async function removeWorkspaceDataset(): Promise<void> {
  try {
    const database = await openDatabase();
    await removeDatabase(database, DATASET_STORAGE_KEY);
    await removeDatabase(database, LEGACY_DATASET_STORAGE_KEY);
  } catch { /* The dataset is already cleared from the active workspace. */ }
}

function getLegacyItem(name: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(name);
  } catch {
    return null;
  }
}

function removeLegacyItem(name: string) {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(name);
  } catch {
    // IndexedDB already contains the workspace; a denied localStorage cleanup is harmless.
  }
}

function notifyStorageError() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WORKSPACE_STORAGE_ERROR_EVENT));
}

export const workspaceStorage: StateStorage = {
  async getItem(name) {
    try {
      const database = await openDatabase();
      const saved = await readDatabase(database, name);
      if (saved !== null) {
        memoryFallback.set(name, saved);
        return saved;
      }

      const legacy = getLegacyItem(name);
      if (legacy !== null) {
        await writeDatabase(database, name, legacy);
        removeLegacyItem(name);
        memoryFallback.set(name, legacy);
        return legacy;
      }
    } catch {
      const legacy = getLegacyItem(name);
      if (legacy !== null) {
        memoryFallback.set(name, legacy);
        return legacy;
      }
    }
    return memoryFallback.get(name) ?? null;
  },

  async setItem(name, value) {
    try {
      const database = await openDatabase();
      await writeDatabase(database, name, value);
      memoryFallback.set(name, value);
      removeLegacyItem(name);
      return;
    } catch {
      memoryFallback.set(name, value);
      try {
        if (value.length <= LOCAL_STORAGE_LIMIT && typeof localStorage !== "undefined") {
          localStorage.setItem(name, value);
          return;
        }
      } catch {
        // Keep the current tab usable and show a visible warning when no durable storage remains.
      }
      notifyStorageError();
    }
  },

  async removeItem(name) {
    memoryFallback.delete(name);
    try {
      const database = await openDatabase();
      await removeDatabase(database, name);
    } catch {
      // The local copy is still removed below when IndexedDB is unavailable.
    }
    removeLegacyItem(name);
  },
};
