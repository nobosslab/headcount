// The page for the reviewers of OpenFour, one HTML file: openfour/review/index.html
// Its own code runs here against made-up nodes. Nothing is sent out.
import { expect, test } from "bun:test";
import { encodeAbiParameters, parseAbiParameters, toFunctionSelector } from "viem";

const html = await Bun.file(new URL("../openfour/review/index.html", import.meta.url)).text();
const app = new Function("document", "fetch", html.match(/<script>([\s\S]+?)<\/script>/)![1]!);
const word = (n: bigint | number | string) => BigInt(n).toString(16).padStart(64, "0");
const fixed = (name: string) => html.match(new RegExp(name + ' = "([^"]+)"'))![1]!;
const version = "2.0", code = "0x602a", validator = fixed("VALIDATOR");
const receipt = (id: number, result: any) => ({ id, jsonrpc: version, result });
function group(otherKey = false) {
  const fields = [20261224, 480, 512, 544, 1, 1, validator, 0, 0, 0, "0x" + fixed("TRADE_KEY"), 0, 0,
    otherKey ? 0 : "0x" + fixed("DATA_KEY"), 0, 0, 0, 0];
  const preset = "0x" + [32, ...fields].map(word).join("");
  return ["0x61", "0x2a", preset, ...[fixed("DATA"), fixed("TRADE"), 73, 15, 5, 5, 3].map(x => "0x" + word(x))];
}
type Row = { id: number; method: string; params: any[] };
function page(reply: (calls: Row[]) => any = () => ["0x61",code,"0x"]) {
  const make = (value = ""): any => ({ value, textContent: "", children: [], disabled: false,
    append(item: any) { this.children.push(item); }, replaceChildren() { this.children = []; },
    addEventListener(event: string, handler: any) { this["on" + event] = handler; } });
  const el = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"([^>]+)?>/g)].map(([,id,tail]) =>
    [id!,make(tail?.match(/value="([^"]+)"/)?.[1])]));
  const requests: Row[][] = [];
  app({ getElementById: (i: string) => el[i], createElement: () => make() }, async (_url: string, init: RequestInit) => {
    const calls: Row[] = JSON.parse(String(init.body));
    requests.push(calls);
    if (calls.length > 3 && !el.refresh) throw Error("automatic read");
    const a = await reply(calls);
    if (a instanceof Response) return a;
    return Response.json(a.map((x: any, id: number) => x?.error ? { id, jsonrpc:version,...x } : receipt(id,x)).reverse());
  });
  const messages = () => el.out.children.map((c:any) => c.textContent).join(" ");
  const success = () => el.out.children.some((c:any) => c.className === "yes");
  return {el, requests, messages, success, refresh:()=>el.refresh.onclick(),
    submit:()=>el.form.onsubmit({preventDefault(){}}) };
}

test("review page and local editing send nothing until an explicit, labeled click", () => {
  const p = page();
  p.el.people.value = "3";
  p.el.form.oninput();
  expect(p.requests).toHaveLength(0);
  expect(html).toMatch(/direct[\s\S]{1,140}IP address/i);
  expect(p.messages()).toContain("266,666,666.666666666666666667");
});
test("non-divisible sales use the ceiling in token base units, including a leading zero", () => {
  const p = page();
  p.el.people.value="17"; p.el.sale.value="35"; p.el.form.oninput();
  expect(p.messages()).toContain("2.058823529411764706 tokens");
  p.el.people.value="5"; p.el.form.oninput();
  expect(p.messages()).toContain("7 tokens");
});
test("state read handles unordered answers and keeps the last good block on failure", async () => {
  let fail = false;
  const p = page(() => { if (fail) throw Error(); return group(); });
  await p.refresh();
  expect(p.el["v-list"].textContent).toBe("73");
  expect(p.el["v-code"].textContent).toBe("yes");
  expect(p.el.when.textContent).toContain("block 42");
  fail = true;
  await p.refresh();
  expect(p.el.when.textContent).toMatch(/failed.*block 42/i);
  expect(p.el["v-list"].textContent).toBe("73");
  expect(p.el.refresh.disabled).toBe(false);
});
test("a preset pointing at a different module no longer gets a match", async () => {
  const p = page(() => group(true));
  await p.refresh();
  expect(p.el["v-code"].textContent).toStartWith("no");
});
test("a short or wrong-chain state answer leaves the dated record alone", async () => {
  let bad = group();
  bad[0] = "0x38";
  const p = page(() => bad);
  await p.refresh();
  expect(p.el.when.textContent).toMatch(/failed.*December 25/i);
  bad = group(); bad[5] = "0x1";
  await p.refresh();
  expect(p.el["v-list"].textContent).not.toBe("1");
});
test("validator read has the expected selector, creator inputs and strict result for void", async () => {
  const p = page();
  p.el.people.value = "7"; p.el.join.value = "21";
  await p.submit();
  expect(p.requests).toHaveLength(1);
  const c = p.requests.at(-1)!;
  expect(c.map(x=>x.method)).toEqual(["eth_chainId","eth_getCode","eth_call"]);
  expect(c[1]!.params).toEqual([validator,"latest"]);
  const {to,data} = c[2]!.params[0];
  expect(to).toBe(validator);
  expect(data.slice(0,10)).toBe(toFunctionSelector("validate(uint256,(string,string,string,uint256,uint256,uint256,address,bytes32,bytes,bytes,bytes,bytes,bytes,bytes))"));
  expect(data.endsWith(word(7) + word(21))).toBe(true);
  expect(p.success()).toBe(true);
  expect(p.messages()).toMatch(/creation.*other checks/i);
  expect(p.messages()).toContain("30 seconds");
});
for (const [label, result] of Object.entries({
  chain:["0x38",code,"0x"], empty:["0x61","0x","0x"], malformed:["0x61","0x1","0x"],
  null:["0x61",code,null], body:["0x61",code,"0x00"], incomplete:["0x61",code],
  duplicate:Response.json([receipt(0,"0x61"),receipt(1,code),receipt(1,"0x")]),
  status:Response.json([receipt(0,"0x61"),receipt(1,code),receipt(2,"0x")], {status:503})
})) test("no validator verdict for an invalid response: " + label, async () => {
  const p = page(calls => calls.length === 1 ? [null] : result instanceof Response ? result.clone() : result);
  await p.submit();
  expect(p.success()).toBe(false);
  expect(p.messages()).toMatch(/no usable answer/i);
  expect(p.el.ask.disabled).toBe(false);
});
test("an explicit revert gives the reason and never a positive verdict", async () => {
  const data = "0x08c379a0" + encodeAbiParameters(parseAbiParameters("string"),["too few people"]).slice(2);
  const p = page(() => ["0x61",code,{error:{message:"execution reverted",data}}]);
  await p.submit();
  expect(p.success()).toBe(false);
  expect(p.messages()).toContain("too few people");
});
test("a response for another set of inputs cannot answer for the new form", async () => {
  const p = page();
  const response = p.submit();
  p.el.people.value = "0";
  p.el.form.oninput();
  await response;
  expect(p.success()).toBe(false);
  expect(p.el.ask.disabled).toBe(false);
});
