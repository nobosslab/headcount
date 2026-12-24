// The other half of the comparison in routing.html: an empty page without policy, guard or mixnet. It waits to be asked.
import { seen } from "./net.ts";
import { tryWays, type Tried } from "./ways.ts";
export type Compared = { ways: Tried[]; ip?: string };
addEventListener("message", async (e) => {
  if (e.origin !== location.origin || e.source !== parent || e.data !== "try") return;
  const [ways, ip] = await Promise.all([tryWays({ fetch }, "frame"), seen(fetch).catch(() => undefined)]);
  parent.postMessage({ ways, ip } satisfies Compared, location.origin);
});
parent.postMessage("ready", location.origin);
