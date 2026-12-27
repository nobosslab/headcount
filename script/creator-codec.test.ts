// Review job only. Exercise the pinned ABI implementation without a network or signing key.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeAbiParameters, decodeFunctionData, getAddress, numberToHex, parseAbi, parseAbiParameters, parseEther, type Hex } from "viem";
import { CREATE_FEE, newLaunchOrder, plan } from "../site/orders.ts";
import { PORTAL, tokenAt } from "../site/salt.ts";
import place from "../site/place.json" with { type: "json" };

const address = "0x1111111111111111111111111111111111111111";
const launch = "0x2222222222222222222222222222222222222222";
const base = { chain: 97, nonce: 3, address } as const;
const usd = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const abi = parseAbi([
  "function newLauncher(address,bytes) payable returns (address)", "function open()",
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
  "function backAsCreator(uint256,uint256[8]) payable",
]);
const tuple = parseAbiParameters("(string name, string symbol, string meta, bytes32 salt, address quoteToken, uint256 people, uint256 ticket, uint256 joinSeconds, uint256 backSeconds) terms");
test("a typed opening decodes independently as the Portal, Headcount factory and exact configuration", () => {
  // Public deterministic test input, never submitted. A salt is not a wallet key.
  let salt: Hex;
  for (let n = 1; ; n++) {
    if (n > 2_000_000) throw Error("No 7777 test salt found");
    salt = numberToHex(n, { size: 32 });
    if (tokenAt(salt).endsWith("7777")) break;
  }
  const config = { name: "Review", symbol: "TEST", meta: "details", salt, quoteToken: usd as Hex,
    people: 3n, ticket: parseEther("550"), joinSeconds: 0n, backSeconds: 3600n };
  const action = newLaunchOrder(config, CREATE_FEE);
  const { steps: [tx], total } = plan({ ...base, ...JSON.parse(JSON.stringify(action)) });
  assert.ok(tx);
  assert.equal(getAddress(tx.to), getAddress(PORTAL));
  assert.equal(tx.value, parseEther("0.005"));
  assert.equal(total, parseEther("0.00508"));
  const decoded = decodeFunctionData({ abi, data: tx.data });
  assert.equal(decoded.functionName, "newLauncher");
  if (decoded.functionName !== "newLauncher") throw Error("Expected newLauncher");
  assert.equal(decoded.args[0], getAddress(place.factory));
  const [terms] = decodeAbiParameters(tuple, decoded.args[1]);
  assert.deepEqual(terms, { ...config, quoteToken: getAddress(usd) });
});
test("the freeze and public ticket use the expected selectors and proof layout", () => {
  const freeze = plan({ ...base, action: "freeze", launch });
  assert.equal(decodeFunctionData({ abi, data: freeze.steps[0]!.data }).functionName, "open");
  const points = [1n,2n,3n,4n,5n,6n,7n,8n], price = parseEther("550");
  const { steps } = plan({ ...base, action: "first", launch, amount: String(price), mark: "9", points: points.map(String) });
  const calls = steps.map(t => decodeFunctionData({ abi, data: t.data }));
  assert.deepEqual(calls.map(c => c.functionName), ["mint", "approve", "backAsCreator"]);
  assert.deepEqual(calls.map(c => c.args), [[address, price], [launch, price], [9n, points]]);
  assert.deepEqual(steps.map(t => getAddress(t.to)), [getAddress(usd), getAddress(usd), launch]);
  assert.deepEqual(steps.map(t => t.nonce), [3,4,5]);
});
