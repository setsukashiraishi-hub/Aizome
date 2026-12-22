// JavaScript の「.」のあとの候補と、関数・メソッドの説明（日本語）。
// - 受け手の型を書き方から決める（arr. → 配列のメソッド、document.getElementById(…). → 要素のもの、
//   自分で作ったクラス・オブジェクトなら、その中身）
// - 打ちかけの「.名前」は仮の名前に置きかえて読む。それでも読めないときは、その行をのぞいて読んだ結果を使う
import { parseExpressionAt } from "acorn";
import { walk } from "./analyze";
import { analyzeJs, type JsAnalysis } from "./check";
import { JS_API, STATIC_OBJECTS, membersOf, type ApiMember } from "./apiData";
import { classMembers, typeOf } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

export interface MemberItem {
  name: string;
  /** メソッドなら引数（"x, y"）。プロパティなら null */
  params: string | null;
  ret: string | null;
  doc: string;
  /** このファイルで作ったもの（クラス・オブジェクトの中身） */
  own?: boolean;
}

const PLACEHOLDER = "__aizomeMember__";

/** 型の見出し（日本語） */
export const TYPE_LABEL: Record<string, string> = {
  Array: "配列", String: "文字列", Number: "数", Boolean: "真偽値", Object: "オブジェクト", Function: "関数", Map: "Map", Set: "Set",
  Promise: "Promise", Date: "日付（Date）", RegExp: "正規表現", Error: "エラー", Element: "要素（HTML）", ClassList: "classList", Style: "style",
  Event: "イベント", Response: "fetch の返事（Response）", Context2D: "canvas の 2D", NodeList: "要素の一覧（NodeList）", Storage: "localStorage",
  URL: "URL", URLSearchParams: "URLSearchParams", FormData: "FormData", Interface: "readline", console: "console", Math: "Math", JSON: "JSON",
  document: "document", window: "window", location: "location", navigator: "navigator", history: "history", performance: "performance",
  crypto: "crypto", process: "process", Stream: "ストリーム", fs: "fs（ファイル）", path: "path", readline: "readline", os: "os", http: "http",
  "Object.static": "Object", "Array.static": "Array", "Number.static": "Number", "String.static": "String", "Promise.static": "Promise",
  "Date.static": "Date", "Map.static": "Map", Global: "そのまま使える関数", Iterator: "順に取り出すもの", Any: "",
};

/** 受け手の式の始まり（arr・document.getElementById("a")・this.items・"abc"・[1, 2] など）。見つからなければ -1 */
export function receiverStart(text: string, dot: number): number {
  let i = dot - 1;
  while (i >= 0) {
    const ch = text[i];
    if (/[\w$]/.test(ch)) {
      i--;
      continue;
    }
    if (ch === ")" || ch === "]") {
      i = matchBack(text, i);
      if (i < 0) return -1;
      i--;
      continue;
    }
    if (ch === "." && i > 0) {
      i -= text[i - 1] === "?" ? 2 : 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const open = text.lastIndexOf(ch, i - 1);
      if (open < 0) return -1;
      i = open - 1;
      continue;
    }
    break;
  }
  let start = i + 1;
  if (text.slice(Math.max(0, start - 4), start) === "new ") start -= 4;
  return start < dot ? start : -1;
}

/** 閉じていないかっこ（{ ( [）を閉じる文字（文字列・コメントの中は数えない） */
export function closers(text: string): string {
  const stack: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "/" && text[i + 1] === "/") {
      const nl = text.indexOf("\n", i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch) {
        if (text[j] === "\\") j++;
        else if (ch !== "`" && text[j] === "\n") break;
        j++;
      }
      i = j + 1;
      continue;
    }
    if (ch === "{") stack.push("}");
    else if (ch === "(") stack.push(")");
    else if (ch === "[") stack.push("]");
    else if ((ch === "}" || ch === ")" || ch === "]") && stack[stack.length - 1] === ch) stack.pop();
    i++;
  }
  return stack.reverse().join("\n");
}

/** 閉じかっこ（) か ]）に対応する開きかっこの位置 */
function matchBack(text: string, close: number): number {
  let depth = 0;
  for (let i = close; i >= 0 && close - i < 2000; i--) {
    const ch = text[i];
    if (ch === ")" || ch === "]" || ch === "}") depth++;
    else if (ch === "(" || ch === "[" || ch === "{") {
      depth--;
      if (depth === 0) return i;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      const open = text.lastIndexOf(ch, i - 1);
      if (open < 0) return -1;
      i = open;
    }
  }
  return -1;
}

/** 受け手の型と、AST の中の受け手（見つからなければ null） */
interface Receiver {
  node: N;
  analysis: JsAnalysis;
}

/** 打ちかけの「.名前」を仮の名前にして読み、受け手を探す */
function findReceiver(text: string, dot: number, partialEnd: number, optional: boolean): Receiver | null {
  const repaired = text.slice(0, dot) + "." + PLACEHOLDER + text.slice(partialEnd);
  const full = analyzeJs(repaired);
  const hit = full.parsed ? memberAt(full.parsed.ast, dot + 1) : null;
  if (hit) return { node: hit, analysis: full };
  // 読めない：その行を空にしたファイル → その行より前だけ（閉じていないかっこは閉じる）を読んで、
  // 名前を作った場所を調べ、受け手の式だけを読む
  const lineStart = text.lastIndexOf("\n", dot - 1) + 1;
  const lineEnd = text.indexOf("\n", partialEnd);
  const blanked = text.slice(0, lineStart) + " ".repeat((lineEnd < 0 ? text.length : lineEnd) - lineStart) + (lineEnd < 0 ? "" : text.slice(lineEnd));
  let base = analyzeJs(blanked);
  if (!base.ctx) {
    const head = text.slice(0, lineStart);
    base = analyzeJs(head + closers(head));
  }
  if (!base.ctx) return null;
  const start = receiverStart(text, optional ? dot - 1 : dot);
  if (start < 0) return null;
  try {
    const expr = parseExpressionAt(repaired, start, { ecmaVersion: "latest", allowAwaitOutsideFunction: true }) as N;
    const node = memberAt(expr, dot + 1);
    return node ? { node, analysis: base } : null;
  } catch {
    return null;
  }
}

/** property が pos から始まる「仮の名前」のメンバーの、受け手の式 */
function memberAt(ast: N, pos: number): N | null {
  let found: N | null = null;
  walk(ast, (n) => {
    if (found || n.type !== "MemberExpression" || n.computed) return;
    if (n.property.type === "Identifier" && n.property.name === PLACEHOLDER && n.property.start === pos) found = n.object;
  });
  return found;
}

/** pos を囲むクラス（this. の候補のため） */
function classAround(ast: N, pos: number): N | null {
  let best: N | null = null;
  walk(ast, (n) => {
    if ((n.type === "ClassDeclaration" || n.type === "ClassExpression") && n.start <= pos && pos <= n.end) {
      if (!best || n.start >= best.start) best = n;
    }
  });
  return best;
}

/** オブジェクトのリテラル（{ name: "a", hp: 10 }）のキー */
function objectKeys(obj: N): MemberItem[] {
  const out: MemberItem[] = [];
  for (const p of obj.properties ?? []) {
    if (p.type !== "Property" || p.computed) continue;
    const name = p.key.type === "Identifier" ? p.key.name : p.key.type === "Literal" ? String(p.key.value) : null;
    if (!name) continue;
    const fn = p.method || p.value?.type === "FunctionExpression" || p.value?.type === "ArrowFunctionExpression";
    out.push({ name, params: fn ? paramText(p.value) : null, ret: null, doc: fn ? "このファイルで作ったメソッド" : "このファイルで作ったプロパティ", own: true });
  }
  return out;
}

function paramText(fn: N): string {
  return (fn?.params ?? [])
    .map((p: N) => (p.type === "Identifier" ? p.name : p.type === "AssignmentPattern" && p.left.type === "Identifier" ? `${p.left.name} = …` : p.type === "RestElement" && p.argument.type === "Identifier" ? `...${p.argument.name}` : "…"))
    .join(", ");
}

function fromApi(m: ApiMember): MemberItem {
  return { name: m.name, params: m.params, ret: m.ret, doc: m.doc };
}

/**
 * カーソルの前が「受け手.打ちかけ」なら、受け手の型とメンバーの候補。
 * dot は「.」の位置、pos はカーソル（打ちかけの終わり）
 */
export function memberCompletions(text: string, dot: number, pos: number): { type: string; label: string; items: MemberItem[] } | null {
  const optional = text[dot - 1] === "?";
  const recv = findReceiver(text, dot, pos, optional);
  if (!recv) return null;
  const { node, analysis } = recv;
  const ctx = analysis.ctx!;
  // this. → 囲んでいるクラスの中身
  if (node.type === "ThisExpression") {
    const cls = analysis.parsed ? classAround(analysis.parsed.ast, dot) : null;
    if (!cls) return null;
    const items = classMembers(cls).map((m) => ({ name: m.name, params: m.method ? m.params : null, ret: null, doc: m.method ? "このクラスのメソッド" : "このクラスのプロパティ", own: true }));
    return items.length ? { type: `Class:${cls.id?.name ?? ""}`, label: cls.id?.name ? `クラス ${cls.id.name}` : "このクラス", items } : null;
  }
  // 自分で作ったオブジェクト（const player = { … }）
  if (node.type === "Identifier") {
    const d = ctx.declOf(node.name, node.start);
    if (d?.init?.type === "ObjectExpression") {
      const own = objectKeys(d.init);
      const extra = [...(membersOf("Object")?.values() ?? [])].map(fromApi);
      return { type: "Object", label: `オブジェクト ${node.name}`, items: [...own, ...extra.filter((e) => !own.some((o) => o.name === e.name))] };
    }
  }
  let type = typeOf(node, ctx);
  // Math・console などは、自分で同じ名前を作っていなければ表の名前
  if (!type && node.type === "Identifier" && !ctx.declOf(node.name, node.start)) type = STATIC_OBJECTS[node.name] ?? null;
  if (!type) return null;
  if (type.startsWith("Class:")) {
    const cls = ctx.classes.get(type.slice(6));
    if (!cls) return null;
    const items = classMembers(cls).map((m) => ({ name: m.name, params: m.method ? m.params : null, ret: null, doc: m.method ? `クラス ${type!.slice(6)} のメソッド` : `クラス ${type!.slice(6)} のプロパティ`, own: true }));
    return items.length ? { type, label: `クラス ${type.slice(6)}`, items } : null;
  }
  const table = membersOf(type);
  if (!table) return null;
  const items = [...table.values()].map(fromApi);
  // 要素（Element）にはイベントの登録・classList などがあるので、そのまま
  return { type, label: TYPE_LABEL[type] ?? type, items };
}

// ───────── マウスを乗せたときの説明（日本語）

export interface ApiDoc {
  /** 見出し（push(...items) → Number） */
  title: string;
  doc: string;
  /** どの型のものか（配列・文字列 など） */
  owner: string;
}

/**
 * pos の名前が、知っている関数・メソッド・プロパティなら、その説明。
 * 自分で作った変数・関数は対象外（値の小窓にまかせる）
 */
export function apiDocAt(text: string, pos: number): { from: number; to: number; doc: ApiDoc } | null {
  let s = pos;
  let e = pos;
  while (s > 0 && /[\w$]/.test(text[s - 1])) s--;
  while (e < text.length && /[\w$]/.test(text[e])) e++;
  if (s === e) return null;
  const name = text.slice(s, e);
  const a = analyzeJs(text);
  // .name（メンバー）
  if (text[s - 1] === "." && s >= 2) {
    const dot = s - 1;
    const recv = a.parsed && a.ctx ? memberObject(a.parsed.ast, s) : null;
    let type: string | null = null;
    if (recv && a.ctx) {
      type = typeOf(recv, a.ctx);
      if (!type && recv.type === "Identifier" && !a.ctx.declOf(recv.name, recv.start)) type = STATIC_OBJECTS[recv.name] ?? null;
    } else {
      // 読めないとき：受け手を仮の名前で読む
      const res = memberCompletions(text.slice(0, s) + text.slice(e), dot, s);
      type = res?.type ?? null;
    }
    const m = type ? membersOf(type)?.get(name) : null;
    if (m) return { from: s, to: e, doc: { title: head(m), doc: m.doc, owner: TYPE_LABEL[type!] ?? type! } };
    return null;
  }
  // そのまま使える関数（parseInt・setTimeout・fetch など）と、Math・console などの名前
  if (a.ctx?.declOf(name, s)) return null;
  const g = JS_API.get("Global")?.get(name);
  if (g) return { from: s, to: e, doc: { title: head(g), doc: g.doc, owner: TYPE_LABEL.Global } };
  const stat = STATIC_OBJECTS[name];
  if (stat && OBJECT_DOC[name]) return { from: s, to: e, doc: { title: name, doc: OBJECT_DOC[name], owner: TYPE_LABEL[stat] ?? stat } };
  return null;
}

/** property が pos から始まる、ふつうのメンバーの受け手 */
function memberObject(ast: N, pos: number): N | null {
  let found: N | null = null;
  walk(ast, (n) => {
    if (found || n.type !== "MemberExpression" || n.computed) return;
    if (n.property.start === pos) found = n.object;
  });
  return found;
}

function head(m: ApiMember): string {
  return `${m.params !== null ? `${m.name}(${m.params})` : m.name}${m.ret && m.ret !== "Void" && m.ret !== "Any" ? ` → ${TYPE_LABEL[m.ret] ?? m.ret}` : ""}`;
}

/** Math・console などの、ものそのものの説明 */
const OBJECT_DOC: Record<string, string> = {
  console: "画面（コンソール）に文字を出すためのもの。console.log(…) で表示、console.error(…) でエラーとして表示",
  Math: "計算の関数と定数の入れもの。Math.floor・Math.random・Math.max・Math.PI など",
  JSON: "データと文字（JSON）を行き来させるもの。JSON.stringify で文字に、JSON.parse でデータに",
  Object: "オブジェクトを調べたり作ったりする関数の入れもの。Object.keys・Object.entries・Object.assign など",
  Array: "配列を作る関数の入れもの。Array.from・Array.isArray など",
  Number: "数の関数の入れもの。Number.parseInt・Number.isInteger など",
  String: "文字列の関数の入れもの。String.fromCharCode など",
  Promise: "あとで値が決まるもの（非同期）。Promise.all でまとめて待つ",
  Date: "日付と時刻。new Date() で今の日時",
  document: "表示している HTML のページ。getElementById・querySelector で要素を取り出す（ブラウザだけ）",
  window: "ブラウザの窓そのもの。alert・setTimeout・innerWidth などはここのもの（ブラウザだけ）",
  location: "今のページの URL（ブラウザだけ）",
  navigator: "ブラウザの情報（言語・クリップボードなど）",
  history: "ブラウザの「戻る・進む」の履歴",
  performance: "時間を細かく計る（performance.now()）",
  crypto: "安全な乱数・UUID を作る（crypto.randomUUID()）",
  localStorage: "ブラウザに文字を保存する（ページを閉じても消えない。ブラウザだけ）",
  sessionStorage: "ブラウザに文字を保存する（タブを閉じると消える。ブラウザだけ）",
  process: "動いている Node.js のプログラムの情報（引数 process.argv・終了 process.exit など。Node.js だけ）",
};
