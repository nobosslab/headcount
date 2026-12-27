// No transport imports. The saved report can be checked without a network or any packages.
export const RPC = "https://bsc-testnet-rpc.publicnode.com";
const NODE = new URL(RPC).hostname, ECHO = "api.ipify.org";
/** Answers any browser with the address it sees. Only the comparison in routing.html asks it, without protection. */
export const STUN = "stun.cloudflare.com";
/** What the pages contact, and how. The routing report prints this table with what was really counted. */
export const FLOWS = {
  rpc: { host: NODE, way: "mixnet", why: "Balances, contract reads and transactions" },
  echo: { host: ECHO, way: "mixnet", why: "Asked once per tunnel which address it sees, so that the way out for joining can be compared with the one for buying. Learns the exit, not who asks" },
  nymApi: { host: "validator.nymtech.net", way: "clearnet", why: "Nym's list of nodes, read before a tunnel can exist. Learns that somebody uses Nym, not what for" },
  gateway: { host: "a Nym entry gateway", way: "clearnet", why: "First hop of the mixnet itself, encrypted. Learns the address, not the destination" },
} as const;
/** Only when a visitor presses the button in routing.html, from an empty frame without our protection. */
export const COMPARED = {
  rpc: { host: NODE, way: "clearnet", why: "Six harmless requests, to show that they do get out without the protection. The node sends two of them on to bsc.publicnode.com. Learns the visitor's address, and that somebody ran the test" },
  echo: { host: ECHO, way: "clearnet", why: "Which address a server sees without the mixnet" },
  stun: { host: STUN, way: "clearnet", why: "One WebRTC question, to show that it gets out without the protection" },
} as const;
