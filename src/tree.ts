import type { Board } from "./core/session";
export function tree(list: Board[], q: string) {
  const docs = new Map<
    string,
    { name: string; pages: Map<string, { name: string; items: Board[] }> }
  >();
  const terms = q.trim().toLowerCase().split(/\s+/);
  for (const item of list) {
    const line = [item.documentName, item.pageName, item.name]
      .join(" ")
      .toLowerCase();
    if (!terms.every((t) => line.includes(t))) continue;
    if (!docs.has(item.document))
      docs.set(item.document, { name: item.documentName, pages: new Map() });
    const doc = docs.get(item.document)!;
    if (!doc.pages.has(item.pageId))
      doc.pages.set(item.pageId, { name: item.pageName, items: [] });
    doc.pages.get(item.pageId)!.items.push(item);
  }
  return docs;
}
