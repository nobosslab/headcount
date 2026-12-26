// Draws the picture that shared links show, site/card.png, 1200 by 630, with the seats of our own page: node script/card.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const { chromium } = await import("playwright");
const here = (p) => new URL(`../${p}`, import.meta.url).pathname, draw = here("site/.card.ts");
writeFileSync(draw, `import { seat, turnAway } from "./ui.ts"; seat(0, "face", "creator"); for (const i of [1, 3, 4]) seat(i, "mask", "somebody"); turnAway(2);`);
const js = execFileSync("bun", ["build", draw, "--target", "browser"], { encoding: "utf8" });
execFileSync("rm", [draw]);
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>${readFileSync(here("site/style.css"), "utf8")}
body{width:1200px;height:630px;padding:54px 70px;overflow:hidden}h1{font-size:60px;margin:0 0 10px;max-width:none;white-space:nowrap}
.lead{font-size:31px;max-width:none}.seats{position:absolute;left:70px;right:70px;bottom:40px;gap:26px}.seat{max-width:180px;font-size:24px}.seat svg{max-width:172px}*{animation:none!important}</style>
<h1>Ten wallets can be one person.</h1><p class="lead"><b>Headcount</b> is a token launch where one card buys one seat, however many wallets you have. A zero-knowledge proof hides which card it was.</p><div class="seats" id="seats"></div>`);
await page.addScriptTag({ content: js, type: "module" });
await page.waitForSelector(".turned");
if (!await page.evaluate(() => {
  const title = document.querySelector("h1"), lead = document.querySelector(".lead");
  return title.scrollWidth <= title.clientWidth && lead.getBoundingClientRect().bottom < document.querySelector(".seats").getBoundingClientRect().top;
})) throw new Error("The shared picture would clip its title or overlap the tickets");
await page.screenshot({ path: here("site/card.png") });
await browser.close();
