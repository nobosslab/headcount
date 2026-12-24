// Our own internet address must not get into a file we publish. Throws when it is in the text, whole or as its network part.
import { networkInterfaces } from "node:os";
export async function withoutOurs(text) {
  const { ip } = await (await fetch("https://api.ipify.org?format=json")).json();
  const here = Object.values(networkInterfaces()).flat().filter((a) => !a.internal && !a.address.startsWith("fe80")).map((a) => a.address.includes(":") ? a.address.split(":").slice(0, 4).join(":") : a.address);
  const found = [ip, ip.split(".").slice(0, 3).join(".") + ".", ...here].filter((a) => text.includes(a));
  if (found.length) throw Error(`Our own address is in the text, ${found.length} time(s). Nothing was written.`);
  return text;
}
