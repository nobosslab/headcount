// Copies what the site needs from forge's output: node script/artifacts.ts after every forge build.
import { readFileSync, writeFileSync } from "node:fs";
const pick = (file: string, name = file) => {
  const a = JSON.parse(readFileSync(new URL(`../out/${file}.sol/${name}.json`, import.meta.url), "utf8"));
  return { abi: a.abi, code: a.bytecode.object };
};
const out = {
  registry: pick("PeopleRegistry"), launcher: pick("HeadcountLauncher"), factory: pick("HeadcountFactory"),
  verifier: pick("SemaphoreVerifier"), poseidon: pick("PoseidonT3"), babt: pick("Headcount.t", "MockBABT"),
};
const text = JSON.stringify(out);
writeFileSync(new URL("../site/contracts.json", import.meta.url), text);
console.log(`site/contracts.json ${Math.round(text.length / 1024)} KB`);
