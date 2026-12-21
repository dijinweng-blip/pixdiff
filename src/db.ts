import type { RecordQA } from "./review";
export type Summary = Pick<RecordQA, "name" | "date" | "url" | "pageId">;
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("sketch-web-qa", 1);
  req.onupgradeneeded = () => {
    for (const name of ["records", "index"])
      req.result.createObjectStore(name, { keyPath: "pageId" });
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function write(data: RecordQA | string) {
  const tx = (await db).transaction(["records", "index"], "readwrite");
  if (typeof data === "string") {
    for (const store of ["records", "index"])
      tx.objectStore(store).delete(data);
  } else {
    const { name, date, url, pageId } = data;
    tx.objectStore("records").put(data);
    tx.objectStore("index").put({ name, date, url, pageId });
  }
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || Error("历史记录写入失败"));
  });
}
export async function read<T extends string | undefined>(
  key: T,
): Promise<T extends string ? RecordQA : Summary[]> {
  const conn = await db;
  return new Promise((resolve, reject) => {
    const req = key
      ? conn.transaction("records").objectStore("records").get(key)
      : conn.transaction("index").objectStore("index").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
