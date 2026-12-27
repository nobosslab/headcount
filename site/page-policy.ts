// The Dec 24 Chrome log showed two connections that connect-src did not stop.
// Prevent the markup / DOM operation *before* it can create a new realm or start DNS.
// Headcount needs ordinary anchors and two static <link>s, never dynamically created
// links or embedded documents. Only routing.html has a static control frame.
// This guards our page code, not extensions or malicious code with native references.
const embedded = "iframe,frame,object,embed,link";
const forbidden = new Set(embedded.split(","));
const hints = /(?:^|\s)(?:preconnect|dns-prefetch|prefetch|prerender)(?:$|\s)/i;
const installed = new WeakSet<object>();

export function protectPage(scope: typeof globalThis, record: (tag: string) => void) {
  const doc = scope.Document.prototype;
  if (installed.has(doc)) return;
  const block = (tag: string): never => {
    record(tag);
    throw Object.assign(Error("Headcount refused a dynamic " + tag + " before it could connect."), {
      name: "HeadcountPagePolicy", blockedTag: tag,
    });
  };
  const tag = (value: unknown) => {
    const name = String(value).split(":").pop()!.toLowerCase();
    if (forbidden.has(name)) block(name);
  };
  const markup = (value: unknown) => {
    const match = /<(?:[\w.-]+:)?(iframe|frame|object|embed|link)(?=[\s/>])/i.exec(String(value));
    if (match) block(match[1]!.toLowerCase());
  };
  const node = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (value.localName) tag(value.localName);
    const child = value.querySelector?.(embedded);
    if (child) tag(child.localName);
  };
  const rel = (value: unknown) => { if (hints.test(String(value))) block("link"); };

  // Operate on this window's prototypes only. No observer can reliably undo a preconnect.
  function method(proto: any, key: string, before: (self: any, args: any[]) => void) {
    const d = proto && Object.getOwnPropertyDescriptor(proto, key);
    if (!d?.value) return;
    Object.defineProperty(proto, key, { ...d, value: function (this: unknown, ...args: unknown[]) {
      before(this, args);
      return Reflect.apply(d.value, this, args);
    } });
  }
  function setter(proto: any, key: string, check: (value: unknown, self: any) => void) {
    const d = proto && Object.getOwnPropertyDescriptor(proto, key);
    if (!d?.set) return;
    Object.defineProperty(proto, key, { ...d, set(value: unknown) {
      check(value, this);
      return d.set!.call(this, value);
    } });
  }
  method(doc, "createElement", (_, a) => tag(a[0]));
  method(doc, "createElementNS", (_, a) => tag(a[1]));
  for (const key of ["write", "writeln"]) method(doc, key, () => block("document.write"));
  const element = scope.Element.prototype;
  for (const proto of [element, scope.ShadowRoot?.prototype]) {
    for (const key of ["innerHTML", "outerHTML"]) setter(proto, key, markup);
    for (const key of ["setHTML", "setHTMLUnsafe"]) method(proto, key, (_, a) => markup(a[0]));
  }
  method(element, "insertAdjacentHTML", (_, a) => markup(a[1]));
  method(scope.Range?.prototype, "createContextualFragment", (_, a) => markup(a[0]));
  for (const key of ["appendChild", "insertBefore", "replaceChild"]) method(scope.Node.prototype, key, (_, a) => node(a[0]));
  method(element, "insertAdjacentElement", (_, a) => node(a[1]));
  for (const proto of [element, doc, scope.DocumentFragment?.prototype, scope.CharacterData?.prototype]) {
    for (const key of ["append", "prepend", "replaceChildren", "before", "after", "replaceWith"])
      method(proto, key, (_, a) => a.forEach(node));
  }
  // Existing stylesheet and icon links must stay passive.
  setter(scope.HTMLLinkElement.prototype, "rel", rel);
  setter(scope.HTMLLinkElement.prototype, "relList", rel);
  for (const [name, i] of [["setAttribute", 0], ["setAttributeNS", 1]] as const) {
    method(element, name, (el, a) => {
      if (el.localName === "link" && String(a[i]).toLowerCase() === "rel") rel(a[i + 1]);
    });
  }
  const link = scope.HTMLLinkElement.prototype, list = Object.getOwnPropertyDescriptor(link, "relList");
  if (list?.get && scope.DOMTokenList) {
    const links = new WeakSet<DOMTokenList>();
    Object.defineProperty(link, "relList", { ...list, get() {
      const current = list.get!.call(this);
      links.add(current);
      return current;
    } });
    setter(scope.DOMTokenList.prototype, "value", (value, self) => { if (links.has(self)) rel(value); });
    for (const key of ["add", "toggle", "replace"]) method(scope.DOMTokenList.prototype, key, (self, a) => {
      if (links.has(self)) a.forEach(rel);
    });
  }
  installed.add(doc);
}

// A local check without a URL, STUN server or connection. Absence of traffic alone
// is not a pass. The independent browser run also checks the actual network log.
export function checkElements(page = document) {
  const refused = (name: "iframe" | "link") => {
    try { page.createElement(name); }
    catch (e: any) { return e?.name === "HeadcountPagePolicy" && e.blockedTag === name; }
    return false;
  };
  return { frame: refused("iframe"), preconnect: refused("link") };
}
