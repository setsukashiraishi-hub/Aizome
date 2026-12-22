// JavaScript のひな形（候補の一覧に出る。説明は日本語）。文の頭で、名前の頭を打つと出る
// 例：fori → for (let i = 0; i < n; i++) { }　click → ボタンを押したら動かす
import { snippetCompletion, type Completion } from "@codemirror/autocomplete";
import { t } from "../core/i18n";

/** [名前, ひな形, 説明のキー]。${名前} は Tab で順に移れる場所、${} はカーソル */
const SNIPPETS: [string, string, string][] = [
  ["log", "console.log(${});", "log"],
  ["fori", "for (let ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}", "fori"],
  ["forof", "for (const ${item} of ${items}) {\n\t${}\n}", "forof"],
  ["forin", "for (const ${key} in ${obj}) {\n\t${}\n}", "forin"],
  ["foreach", "${items}.forEach((${item}) => {\n\t${}\n});", "foreach"],
  ["switch", "switch (${value}) {\n\tcase ${1}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}", "switch"],
  ["arrow", "const ${name} = (${params}) => {\n\t${}\n};", "arrow"],
  ["asyncfn", "async function ${name}() {\n\ttry {\n\t\t${}\n\t} catch (error) {\n\t\tconsole.error(error);\n\t}\n}", "asyncfn"],
  ["fetchjson", 'const res = await fetch("${url}");\nconst ${data} = await res.json();', "fetchjson"],
  ["click", '${button}.addEventListener("click", () => {\n\t${}\n});', "click"],
  ["listen", '${el}.addEventListener("${input}", (event) => {\n\t${}\n});', "listen"],
  ["query", 'const ${el} = document.querySelector("${#id}");', "query"],
  ["getid", 'const ${el} = document.getElementById("${id}");', "getid"],
  ["timeout", "setTimeout(() => {\n\t${}\n}, ${1000});", "timeout"],
  ["interval", "const ${timer} = setInterval(() => {\n\t${}\n}, ${1000});", "interval"],
  ["readline", 'const readline = require("readline");\nconst rl = readline.createInterface({ input: process.stdin, output: process.stdout });\n\nrl.question("${質問}", (answer) => {\n\t${}\n\trl.close();\n});', "readline"],
  ["readlines", 'const lines = require("fs").readFileSync(0, "utf8").trim().split("\\n");\n${}', "readlines"],
  ["random", "Math.floor(Math.random() * ${6}) + ${1}", "random"],
  ["sleep", "const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));", "sleep"],
  ["canvas", 'const canvas = document.getElementById("${canvas}");\nconst ctx = canvas.getContext("2d");\n${}', "canvas"],
  ["gameloop", "function loop() {\n\t${}\n\trequestAnimationFrame(loop);\n}\nrequestAnimationFrame(loop);", "gameloop"],
  ["savels", 'localStorage.setItem("${key}", JSON.stringify(${data}));', "savels"],
  ["loadls", 'const ${data} = JSON.parse(localStorage.getItem("${key}") ?? "null");', "loadls"],
  ["trycatch", "try {\n\t${}\n} catch (error) {\n\tconsole.error(error);\n}", "trycatch"],
  ["classx", "class ${Name} {\n\tconstructor(${name}) {\n\t\tthis.${name} = ${name};\n\t}\n\n\t${method}() {\n\t\t${}\n\t}\n}", "classx"],
  ["exportfn", "export function ${name}(${params}) {\n\t${}\n}", "exportfn"],
  ["modexp", "module.exports = { ${} };", "modexp"],
  ["promiseall", "const [${a}, ${b}] = await Promise.all([${p1}, ${p2}]);", "promiseall"],
];

/** 文の頭で出すひな形 */
export function jsSnippetOptions(): Completion[] {
  return SNIPPETS.map(([label, template, key]) => snippetCompletion(template, { label, detail: t(`jssnip.${key}`), type: "text", boost: -2 }));
}

/** CodeMirror の JavaScript についているひな形（英語）の説明を、日本語にする */
const DETAIL: Record<string, string> = {
  definition: "jssnip.d.definition",
  loop: "jssnip.d.loop",
  "of loop": "jssnip.d.ofLoop",
  "/ catch block": "jssnip.d.catch",
  block: "jssnip.d.block",
  "/ else block": "jssnip.d.else",
  named: "jssnip.d.named",
  default: "jssnip.d.default",
};

export function jsDetail(detail: string | undefined): string | undefined {
  const key = detail ? DETAIL[detail] : undefined;
  return key ? t(key) : detail;
}
