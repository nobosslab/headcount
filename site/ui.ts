// What both launch pages share: seats, the two lists, buttons.
export const YOU = 1, SEATS = 5;
export const $ = (id: string) => document.getElementById(id)!;
export const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

const skin = ["#e8b48c", "#f0cda6", "#b97f56", "#8d5a3b", "#dca27a"], hair = ["#3a2a22", "#a4472a", "#22242c", "#d9a441", "#6b6f7a"];
const head = (i: number, look: "empty" | "face" | "mask") => {
  if (look === "empty") return `<svg viewBox="0 0 80 90" aria-hidden="true"><path d="M22 88V56h36v32M18 56h44" fill="none" stroke="#b9ae9a" stroke-width="3" stroke-linecap="round"/></svg>`;
  const eyes = look === "mask"
    ? `<path d="M14 34q26-9 52 0v8q-3 11-15 10-7-1-11-7-4 6-11 7-12 1-15-10z" fill="#1f2330"/><ellipse cx="28" cy="41" rx="5" ry="3.6" fill="#fff"/><ellipse cx="52" cy="41" rx="5" ry="3.6" fill="#fff"/><circle cx="29" cy="41" r="2" fill="#1f2330"/><circle cx="53" cy="41" r="2" fill="#1f2330"/>`
    : `<circle cx="29" cy="41" r="3" fill="#1f2330"/><circle cx="51" cy="41" r="3" fill="#1f2330"/>`;
  return `<svg viewBox="0 0 80 90" aria-hidden="true"><path d="M12 90q2-20 28-20t28 20z" fill="${["#c93f20", "#256b4a", "#3b5b92", "#8a5a9e", "#c98a1b"][i]}"/><ellipse cx="40" cy="42" rx="25" ry="28" fill="${skin[i]}"/><path d="M15 38q0-28 25-28t25 28q-8-13-25-13T15 38z" fill="${hair[i]}"/>${eyes}<path d="M32 58q8 ${i % 2 ? 6 : 3} 16 0" fill="none" stroke="#1f2330" stroke-width="2.4" stroke-linecap="round"/></svg>`;
};
export const seat = (i: number, look: "empty" | "face" | "mask", label = "") => {
  const el = $("seats").children[i]!;
  el.className = look === "empty" ? "seat" : "seat in";
  el.innerHTML = head(i, look) + `<span>${label || "empty"}</span>`;
};
/** The chair is free again after a moment, or with `stay` when somebody else sits down. */
export const turnAway = (i: number, stay = false, label = "turned away") => {
  const el = $("seats").children[i]!;
  el.className = "seat turned";
  el.innerHTML = head(i === 2 ? YOU : 0, "mask") + `<span class="no">${label}</span>`;
  if (!stay) setTimeout(() => { if (el.classList.contains("turned")) seat(i, "empty"); }, 2200); // somebody may sit there by then
};
$("seats").innerHTML = '<div class="seat"></div>'.repeat(SEATS);
for (let i = 0; i < SEATS; i++) seat(i, "empty");
/** The problem as a picture: one person on every chair, each time with another wallet. */
export const onePerson = () => {
  for (let i = 0; i < SEATS; i++) $("seats").children[i]!.innerHTML = head(YOU, "face") + `<span>wallet ${i + 1}</span>`;
};
/** For launches of any size: the creator with an open face, then masks. More people than chairs are counted at the last one. */
export function chairs(people: number, paid = 0, creator = "creator") {
  const n = Math.max(1, Math.min(people, SEATS));
  $("seats").innerHTML = '<div class="seat"></div>'.repeat(n);
  for (let i = 0; i < n; i++) {
    if (i === n - 1 && people > SEATS) seat(i, paid === people ? "mask" : "empty", `and ${people - n} more`);
    else seat(i, i >= paid ? "empty" : i ? "mask" : "face", i ? (i < paid ? "somebody" : "") : creator);
  }
}

export const say = (html: string) => { $("say").innerHTML = html; };
const list = (id: string) => {
  let first = true;
  return (html: string) => {
    if (first) $(id).innerHTML = "";
    first = false;
    $(id).insertAdjacentHTML("beforeend", `<li>${html}</li>`);
  };
};
export const everybody = list("public"), only = list("secret");
/** Shows the buttons and waits for a click. */
export const choose = (...labels: string[]) => new Promise<number>((done) => {
  $("buttons").replaceChildren(...labels.map((label, i) => {
    const b = document.createElement("button");
    b.textContent = label;
    if (i) b.className = "quiet";
    b.onclick = () => { $("buttons").querySelectorAll("button").forEach((x) => (x.disabled = true)); done(i); };
    return b;
  }));
  if (document.activeElement === document.body) ($("buttons").firstElementChild as HTMLElement).focus({ preventScroll: true });
});
