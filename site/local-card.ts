// One dedicated BSC testnet registration per test card, in this browser profile.
// The app can read its own IndexedDB records. Use a separate profile on a trusted device.
import { Identity } from "@semaphore-protocol/identity";
import { type Address } from "viem";
import type { LocalCard } from "./seat-code.ts";

const storeName = "cards";
type RecordOnDevice = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; value: ArrayBuffer };
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open("headcount-test-cards-v1", 1);
    db.onupgradeneeded = () => db.result.createObjectStore(storeName);
    db.onerror = () => reject(Error("This browser cannot store a test card. Enable site storage first."));
    db.onsuccess = () => resolve(db.result);
  });
}
async function withStore<T>(access: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, access);
      const op = fn(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(Error("The operation was interrupted. Check storage and other open tabs."));
    });
  } finally { db.close(); }
}
const keyFor = (owner: Address, number: bigint) => "97/" + owner.toLowerCase() + "/" + String(number);
export async function saved(owner: Address, number: bigint): Promise<LocalCard | null> {
  const keyName = keyFor(owner, number);
  const rec = await withStore<RecordOnDevice | undefined>("readonly", s => s.get(keyName));
  if (!rec) return null;
  try {
    const algorithm = { name: "AES-GCM", iv: rec.iv, additionalData: new TextEncoder().encode(keyName) };
    const bytes = await crypto.subtle.decrypt(algorithm, rec.key, rec.value);
    return { owner, number, id: Identity.import(new TextDecoder().decode(bytes)) };
  } catch {
    throw Error("This browser cannot open its saved test card. Return to the original browser profile.");
  }
}
export async function createLocal(owner: Address, number: bigint) {
  const existing = await saved(owner, number);
  if (existing) return existing;
  const keyName = keyFor(owner, number);
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt","decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const algorithm = { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(keyName) };
  const id = new Identity();
  const value = await crypto.subtle.encrypt(algorithm, key, new TextEncoder().encode(id.export()));
  // A concurrent tab must never overwrite the existing card.
  await withStore("readwrite", s => s.add({ key, iv, value }, keyName));
  const loaded = await saved(owner, number);
  if (!loaded || loaded.id.commitment !== id.commitment) throw Error("Reload the original card before continuing.");
  return loaded;
}
