export type Stored = {
  name: string;
  file: Blob;
  tier: string;
  hold: boolean;
  created: number;
  hash: string;
  kind: string;
};
export function store<T>(
  key: string,
  value?: T,
  remove = false,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("inframesh-practice", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("objects");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        "objects",
        value !== undefined || remove ? "readwrite" : "readonly",
      );
      const table = tx.objectStore("objects");
      const op = remove
        ? table.clear()
        : value === undefined
          ? table.get(key)
          : table.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(value ?? op.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export const clearPractice = () => store("", undefined, true);

// Keep the non-exportable practice key and its ciphertext in one IndexedDB write.
// This is a browser exercise. Same-origin scripts can still use the key.
type Archive = {
  key: CryptoKey;
  objects: (Stored & { iv: Uint8Array<ArrayBuffer> })[];
};
export async function saveVault(items: Stored[]) {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const objects = await Promise.all(
    items.map(async (item) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        await item.file.arrayBuffer(),
      );
      return { ...item, iv, file: new Blob([bytes], { type: item.file.type }) };
    }),
  );
  await store<Archive>("vault", { key, objects });
}
export async function loadVault(): Promise<Stored[]> {
  const data = await store<Archive | Stored[]>("vault");
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return Promise.all(
    data.objects.map(async ({ iv, ...item }) => {
      const bytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        data.key,
        await item.file.arrayBuffer(),
      );
      return { ...item, file: new Blob([bytes], { type: item.file.type }) };
    }),
  );
}
export async function fingerprint(file: Blob) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
