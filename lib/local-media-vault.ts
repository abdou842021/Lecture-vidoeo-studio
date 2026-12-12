"use client";

export type LocalMediaKind = "music" | "scene-media" | "scene-audio";
export type LocalMediaRecord = {
  key: string;
  projectId: string;
  kind: LocalMediaKind;
  sceneId?: number;
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
};

const DB_NAME = "lecture-video-studio-media";
const STORE_NAME = "project-media";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Persistent browser media storage is unavailable in this browser."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local media library."));
    request.onblocked = () => reject(new Error("The local media library is busy in another tab. Close other studio tabs and try again."));
  });
}

function makeKey(projectId: string, kind: LocalMediaKind, sceneId?: number) {
  return [projectId, kind, sceneId ?? "project"].join(":");
}

export async function saveProjectMedia(projectId: string, kind: LocalMediaKind, file: File, sceneId?: number): Promise<void> {
  if (!projectId.trim()) throw new Error("A project must be selected before saving media.");
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({
        key: makeKey(projectId, kind, sceneId), projectId, kind, sceneId,
        name: file.name || "uploaded-media", type: file.type || "application/octet-stream",
        lastModified: file.lastModified || Date.now(), blob: file
      } satisfies LocalMediaRecord);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save media to this browser."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Media save was cancelled."));
    });
  } finally {
    db.close();
  }
}

export async function listProjectMedia(projectId: string): Promise<Array<{ record: LocalMediaRecord; file: File }>> {
  if (!projectId.trim()) return [];
  const db = await openDatabase();
  try {
    const records = await new Promise<LocalMediaRecord[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as LocalMediaRecord[]).filter(item => item.projectId === projectId));
      request.onerror = () => reject(request.error ?? new Error("Could not read the local media library."));
    });
    return records.map(record => ({
      record,
      file: new File([record.blob], record.name, { type: record.type, lastModified: record.lastModified })
    }));
  } finally {
    db.close();
  }
}

export async function removeProjectMedia(projectId: string, kind: LocalMediaKind, sceneId?: number): Promise<void> {
  if (!projectId.trim()) return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(makeKey(projectId, kind, sceneId));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove media from this browser."));
    });
  } finally {
    db.close();
  }
}

export async function clearProjectMedia(projectId: string): Promise<void> {
  if (!projectId.trim()) return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        for (const record of request.result as LocalMediaRecord[]) {
          if (record.projectId === projectId) store.delete(record.key);
        }
      };
      request.onerror = () => {
        try { transaction.abort(); } catch { /* The transaction may already be inactive. */ }
        reject(request.error ?? new Error("Could not read this project's local media."));
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear this project's local media."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Clearing this project's local media was cancelled."));
    });
  } finally {
    db.close();
  }
}
