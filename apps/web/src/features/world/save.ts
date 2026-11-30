import { applyMove, newTown, townSchema, type Move, type Town } from "./game.ts";
let database: Promise<IDBDatabase> | undefined;
function open() {
  if (database) return database;
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("aurora-harbour", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("world");
    request.onerror = () => reject(Error("街の保存場所を開けません。"));
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
  }).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
  return database;
}
// Reading and spending happen in the same transaction, including across tabs.
export async function snapshot(move?: Move): Promise<Town> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("world", move ? "readwrite" : "readonly");
    const store = tx.objectStore("world");
    const request = store.get("local");
    let state: Town;
    request.onsuccess = () => {
      try {
        const old = request.result === undefined ? newTown() : townSchema.parse(request.result);
        state = move ? applyMove(old, move) : old;
        if (move && state !== old) store.put(state, "local");
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(state);
    tx.onabort = () => reject(Error("街を保存できませんでした。空き容量をご確認ください。"));
    tx.onerror = () => reject(Error("街の記録を読み書きできませんでした。"));
  });
}
