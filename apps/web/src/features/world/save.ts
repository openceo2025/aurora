import { townSchema } from "./game.ts";
import { fileSchema, slots, transition, type FileChange, type IslandFile, type Slot } from "./files.ts";

let database: Promise<IDBDatabase> | undefined;
const id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
function open() {
  if (database) return database;
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("aurora-harbour", 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      const store = db.objectStoreNames.contains("world")
        ? req.transaction!.objectStore("world")
        : db.createObjectStore("world");
      const legacy = store.get("local");
      legacy.onsuccess = () => {
        if (legacy.result === undefined) return;
        try {
          store.add(
            { phase: "legacy", token: id(), savedAt: new Date().toISOString(), town: townSchema.parse(legacy.result) },
            1,
          );
          store.delete("local");
        } catch {
          req.transaction?.abort();
        }
      };
    };
    req.onerror = () => reject(new Error("航海記録を開けません。ブラウザの保存設定を確認してください。"));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
  }).catch((e: unknown) => {
    database = undefined;
    throw e;
  });
  return database;
}
export async function readFiles(): Promise<(IslandFile | null)[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("world", "readonly");
    const reads = slots.map((slot) => tx.objectStore("world").get(slot));
    tx.oncomplete = () => {
      try {
        resolve(reads.map((r) => (r.result === undefined ? null : fileSchema.parse(r.result))));
      } catch {
        reject(new Error("記録の形式を読み取れませんでした。"));
      }
    };
    tx.onabort = () => reject(new Error("航海記録を読み取れませんでした。"));
  });
}
// Check the file's identity and apply the whole move under the same write lock.
export async function writeFile(slot: Slot, token: string | null, change: FileChange): Promise<IslandFile | null> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("world", "readwrite"),
      store = tx.objectStore("world");
    let result: IslandFile | null = null;
    const read = store.get(slot);
    read.onsuccess = () => {
      try {
        const previous = read.result === undefined ? null : fileSchema.parse(read.result);
        result = transition(previous, token, change, new Date().toISOString(), previous?.token ?? id());
        if (result === null) store.delete(slot);
        else if (result !== previous) store.put(result, slot);
      } catch (e) {
        reject(e);
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error("保存できませんでした。ブラウザの空き容量を確認してください。"));
  });
}
