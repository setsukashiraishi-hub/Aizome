// src/lang/*/ の文法（.grammar）から、読み取りのプログラム（parser.ts）を作り直す。
// 使い方：npm run grammar（全部）／ npm run grammar -- java（1 つだけ）
import { readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const root = new URL("../src/lang/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const only = process.argv[2];
const bin = join(root, "../../node_modules/.bin", process.platform === "win32" ? "lezer-generator.cmd" : "lezer-generator");
for (const name of readdirSync(root)) {
  if (only && name !== only) continue;
  const grammar = join(root, name, `${name}.grammar`);
  if (!existsSync(grammar)) continue;
  execFileSync(bin, ["--typeScript", grammar, "-o", join(root, name, "parser.ts")], { stdio: "inherit", shell: process.platform === "win32" });
}
