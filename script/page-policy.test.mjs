// Check Headcount's guard against a tiny DOM double. No browser, package, key, wallet or network needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

const stub = "data:text/javascript,export const custom = null, keccak256 = null";
registerHooks({ resolve(name, ctx, next) {
  if (name === "viem") return { shortCircuit: true, url: stub };
  if (!/^(node:|data:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
} });
const { installGuard, closeDirect } = await import("../site/net.ts");
const file = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

function realm() {
  const sink = [];
  class Node {
    appendChild(n) { sink.push(n.localName); return n; }
    insertBefore(n) { return this.appendChild(n); }
  }
  class Element extends Node {
    constructor(name) { super(); this.localName = name; }
    get innerHTML() { return ""; }
    set innerHTML(text) { sink.push(text); }
    set outerHTML(text) { sink.push(text); }
    insertAdjacentHTML(where, text) { sink.push(text); }
    setAttribute(name, value) { sink.push([name, value]); }
    append(...nodes) { sink.push(...nodes.map(n => n.localName)); }
    querySelector() { return null; }
  }
  class DOMTokenList {
    add(value) { sink.push(value); }
    set value(value) { sink.push(value); }
  }
  class HTMLLinkElement extends Element {
    get relList() { return new DOMTokenList(); }
    set relList(value) { sink.push(value); }
    constructor() { super("link"); }
    set rel(value) { sink.push(value); }
  }
  class Document {
    head = new Element("head");
    body = new Element("body");
    createElement(tag) { return tag === "link" ? new HTMLLinkElement() : new Element(String(tag).toLowerCase()); }
    createElementNS(ns, tag) { return new Element(tag); }
    write(text) { sink.push(text); }
  }
  const doc = new Document();
  const scope = { Document, Element, Node, HTMLLinkElement, DOMTokenList, document: doc, fetch: async () => { throw Error("No fetch"); } };
  return { scope, doc, sink };
}
function page() {
  const p = realm();
  installGuard(p.scope);
  return p;
}
test("a fresh empty frame is refused synchronously, including before the tunnel stands", () => {
  const { doc, sink } = page();
  for (const tag of ["iframe", "iFRaME", "frame", "object", "embed"]) {
    assert.throws(() => doc.body.append(doc.createElement(tag)), /Headcount/);
    assert.throws(() => doc.createElementNS("http://www.w3.org/1999/xhtml", "x:" + tag), /Headcount/);
  }
  assert.deepEqual(sink, []);
});
test("no speculative link can be created or repurposed in Headcount's page", () => {
  const { doc, scope, sink } = page();
  assert.throws(() => {
    const link = doc.createElement("link");
    link.rel = "preconnect";
    link.href = "https://unused.invalid";
    doc.head.append(link);
  }, /Headcount/);
  const old = new scope.HTMLLinkElement();
  assert.throws(() => { old.rel = "alternate PRECONNECT"; }, /Headcount/);
  assert.throws(() => old.setAttribute("REL", "dns-prefetch"), /Headcount/);
  assert.throws(() => old.relList.add("preconnect"), /Headcount/);
  assert.throws(() => { old.relList.value = "preconnect"; }, /Headcount/);
  assert.throws(() => { old.relList = "dns-prefetch"; }, /Headcount/);
  assert.deepEqual(sink, []);
});
test("reject risky markup before invoking a browser parser or attaching existing nodes", () => {
  const { doc, scope, sink } = page();
  for (const bad of ["<IFRAME>", "<svg><foreignObject><iframe /></foreignObject></svg>", "<link\nrel=preconnect>", "<FRAME/>"]) {
    assert.throws(() => { doc.body.innerHTML = bad; }, /Headcount/);
    assert.throws(() => { doc.body.outerHTML = bad; }, /Headcount/);
    assert.throws(() => doc.body.insertAdjacentHTML("beforeend", bad), /Headcount/);
    assert.throws(() => doc.write(bad), /Headcount/);
  }
  const frame = new scope.Element("iframe");
  assert.throws(() => doc.body.appendChild(frame), /Headcount/);
  assert.throws(() => doc.body.append(frame), /Headcount/);
  const wrapper = new scope.Element("div");
  wrapper.querySelector = () => frame;
  assert.throws(() => doc.body.insertBefore(wrapper, null), /Headcount/);
  assert.deepEqual(sink, []);
});
test("the stricter meta policy, normal UI and the separate control realm still work", () => {
  const { doc, sink } = page(), control = realm();
  closeDirect(doc);
  doc.body.append(doc.createElement("button"));
  doc.body.innerHTML = "<a href='/'>Home</a>";
  doc.body.insertAdjacentHTML("beforeend", "<svg></svg>");
  assert.deepEqual(sink, ["meta", "button", "<a href='/'>Home</a>", "<svg></svg>"]);
  control.doc.body.append(control.doc.createElement("iframe"));
  control.doc.head.append(control.doc.createElement("link"));
  assert.deepEqual(control.sink, ["iframe", "link"]);
});
test("transaction pages have no static exception, only the routing comparison has a frame", () => {
  for (const n of ["flap", "live", "seat", "buyer"]) {
    const html = file("site/" + n + ".html");
    assert.doesNotMatch(html, /<(?:iframe|frame|object|embed)\b|\bpreconnect\b/i);
    assert.match(html, /frame-src 'none'/);
    assert.match(file("site/" + n + "-page.ts"), /from ".\/visit.ts"/);
  }
  assert.match(file("site/visit.ts"), /installGuard\(\)/);
  assert.match(file("site/routing.ts"), /installGuard\(\)/);
  assert.equal(file("site/routing.html").match(/<iframe\b/g)?.length, 1);
  assert.doesNotMatch(file("site/unprotected.ts"), /installGuard\(/);
});

test("the local indicator needs a specific refusal for each element", async () => {
  const { checkElements } = await import("../site/page-policy.ts");
  assert.deepEqual(checkElements(page().doc), { frame: true, preconnect: true });
  assert.deepEqual(checkElements(realm().doc), { frame: false, preconnect: false });
  assert.deepEqual(checkElements({ createElement() { throw Error("unavailable"); } }), { frame: false, preconnect: false });
});
test("Chrome verdict needs real controls, positive refusals and a quiet log", async () => {
  const { checkBrowserRecord } = await import("./browser-record.mjs");
  const b = JSON.parse(file("nym/browser.json"));
  const old = { ...b, elements: { frame: true, preconnect: true }, good: true };
  const clean = { ...old, left: { rtc: "refused", worker: "refused", stunSent: false, preconnect: "refused", linkRefused: true, linkEvents: 0, early: 0 } };
  assert.equal(checkBrowserRecord(clean), true);
  assert.equal(checkBrowserRecord({ ...clean, elements: {} }), false);
  assert.equal(checkBrowserRecord({ ...clean, directAddressDiffers: false }), false);
  for (const bad of [{ rtc: "got out" }, { rtc: "no answer" }, { stunSent: true }, { early: 1 }, { preconnect: "got out" }, { linkRefused: false }, { linkEvents: 1 }])
    assert.equal(checkBrowserRecord({ ...clean, left: { ...clean.left, ...bad } }), false);
  assert.equal(checkBrowserRecord({ ...clean, guard: { policy: true, guard: false } }), false);
  assert.equal(checkBrowserRecord({ ...clean, log: {} }), false);
  assert.equal(checkBrowserRecord({ ...clean, ways: [...clean.ways.slice(0,6), clean.ways[0]] }), false);
  const mismatch = structuredClone(clean);
  mismatch.ways[0].frame.way = "Image";
  assert.equal(checkBrowserRecord(mismatch), false);
  for (const role of ["page", "frame"]) {
    const changed = structuredClone(clean);
    changed.log[role].fetch = role === "page" ? 1 : 0;
    assert.equal(checkBrowserRecord(changed), false);
  }
});
