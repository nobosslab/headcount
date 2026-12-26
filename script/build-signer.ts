// One file, no remote scripts, dependencies, fonts or styles. Inspect it with the network disconnected.
import { readFileSync, writeFileSync } from "node:fs";
const html = readFileSync("site/test-signer.html", "utf8");
const { outputs, success, logs } = await Bun.build({ entrypoints: ["site/test-signer.ts"], format: "iife", target: "browser", minify: true });
if (!success || outputs.length !== 1) throw Error("Cannot build signer " + logs.join("\n"));
const code = await outputs[0]!.text();
if (/<\/script/i.test(code)) throw Error("Cannot inline this script");
writeFileSync((process.argv[2] ?? "dist") + "/test-signer.html", html.replace("/* OFFLINE_BUNDLE */", () => code));
