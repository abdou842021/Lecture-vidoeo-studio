const DB_NAME = "lecture-video-studio-media";
const DB_VERSION = 1;
const STORE_NAME = "assets";

export type LocalMediaKind = "image" | "video" | "audio" | "music";
export type StoredLocalMedia = {
  projectId: string;
  sceneId: number;
  kind: LocalMediaKind;
  blob: Blob;
  fileName: string;
  mimeType: string;
  updatedAt: number;
};

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support local media storage."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ["projectId", "sceneId", "kind"] });
        store.createIndex("projectId", "projectId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local media storage."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local media storage request failed."));
  });
}

export async function saveLocalMedia(projectId: string, sceneId: number, kind: LocalMediaKind, file: File): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    if (kind === "image" || kind === "video") {
      const cursorRequest = store.index("projectId").openCursor(IDBKeyRange.only(projectId));
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        const existing = cursor.value as StoredLocalMedia;
        if (existing.sceneId === sceneId && existing.kind !== "audio") cursor.delete();
        cursor.continue();
      };
    }
    store.put({
      projectId, sceneId, kind, blob: file, fileName: file.name,
      mimeType: file.type || "application/octet-stream", updatedAt: Date.now()
    } satisfies StoredLocalMedia);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save this media file."));
      tx.onabort = () => reject(tx.error ?? new Error("Media save was interrupted."));
    });
  } finally { db.close(); }
}

export async function listProjectMedia(projectId: string): Promise<StoredLocalMedia[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readonly");
    const index = tx.objectStore(STORE_NAME).index("projectId");
    return await requestResult(index.getAll(IDBKeyRange.only(projectId))) as StoredLocalMedia[];
  } finally { db.close(); }
}

export async function copySceneMedia(projectId: string, sourceSceneId: number, targetSceneId: number): Promise<StoredLocalMedia[]> {
  if (sourceSceneId === targetSceneId) return [];
  const sourceRecords = (await listProjectMedia(projectId)).filter((record) => record.sceneId === sourceSceneId);
  if (!sourceRecords.length) return [];

  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const copies = sourceRecords.map((record) => ({ ...record, sceneId: targetSceneId }));
    for (const record of copies) store.put(record);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not duplicate the scene media."));
      tx.onabort = () => reject(tx.error ?? new Error("Scene media duplication was interrupted."));
    });
    return copies;
  } finally { db.close(); }
}

export async function saveProjectMusic(projectId: string, file: File): Promise<void> {
  await saveLocalMedia(projectId, 0, "music", file);
}

export async function deleteProjectMusic(projectId: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete([projectId, 0, "music"]);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear project background music."));
      tx.onabort = () => reject(tx.error ?? new Error("Background music removal was interrupted."));
    });
  } finally { db.close(); }
}

export async function deleteProjectMedia(projectId: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const index = tx.objectStore(STORE_NAME).index("projectId");
    const keys = await requestResult(index.getAllKeys(IDBKeyRange.only(projectId)));
    for (const key of keys) tx.objectStore(STORE_NAME).delete(key);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete project media."));
      tx.onabort = () => reject(tx.error ?? new Error("Media deletion was interrupted."));
    });
  } finally { db.close(); }
}


export async function deleteSceneMedia(projectId: string, sceneId: number): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const objectStore = tx.objectStore(STORE_NAME);
    for (const kind of ["image", "video", "audio"] as const) {
      objectStore.delete([projectId, sceneId, kind]);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not remove deleted scene media."));
      tx.onabort = () => reject(tx.error ?? new Error("Scene media deletion was interrupted."));
    });
  } finally { db.close(); }
}
