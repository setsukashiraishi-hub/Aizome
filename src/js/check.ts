// JavaScript の書きながらのチェック（本物の文法 acorn を使う）。
// - 文法のまちがいを、場所といっしょにやさしい日本語で（全角の記号・閉じ忘れ・await の付け忘れ など）
// - まだ作っていない名前（つづりのまちがいの候補つき）・const の変えすぎ・作る前に使っている名前
// - はじめての人がよくするまちがい（if の中の =、setTimeout(f())、<= length、prompt の答えの足し算 など）
// 画面に依存しないので、node からそのまま試せる
import type { Fix, Problem } from "../editor/codeCheck";
import { analyzeScopes, lineColOf, parseJs, walk, type Decl, type JsParsed, type JsSyntaxError, type ScopeResult } from "./analyze";
import { BROWSER_ONLY, knownGlobals, NODE_ONLY, P5_GLOBALS } from "./globals";
import { COMPLETE_TYPES, JS_API, KNOWN_MEMBERS, STATIC_OBJECTS } from "./apiData";
import { classMembers, paramTypes, typeOf, type TypeContext } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** 全角の記号 → 半角 */
export const JS_ZENKAKU: Record<string, string> = {
  "（": "(", "）": ")", "：": ":", "，": ",", "、": ",", "。": ".", "．": ".", "＝": "=", "＋": "+", "－": "-", "＊": "*", "／": "/",
  "＜": "<", "＞": ">", "［": "[", "］": "]", "｛": "{", "｝": "}", "＂": '"', "＇": "'", "“": '"', "”": '"', "‘": "'", "’": "'", "　": " ",
  "；": ";", "！": "!", "％": "%", "＆": "&", "｜": "|", "＄": "$", "＿": "_", "｀": "`", "＠": "@", "？": "?", "＾": "^", "～": "~",
};

export interface JsAnalysis {
  text: string;
  parsed: JsParsed | null;
  syntax: JsSyntaxError | null;
  scope: ScopeResult | null;
  ctx: TypeContext | null;
  /** p5.js のグローバルモード（setup・draw）のファイル */
  p5: boolean;
  /** /* global a, b *\/ で知らせてある名前 */
  declared: Set<string>;
}

const cache = new Map<string, JsAnalysis>();

/** 読んで調べる（同じ文は覚えておく） */
export function analyzeJs(text: string): JsAnalysis {
  const hit = cache.get(text);
  if (hit) return hit;
  const res = parseJs(text);
  let a: JsAnalysis;
  if (!res.ok) a = { text, parsed: null, syntax: res.error, scope: null, ctx: null, p5: false, declared: new Set() };
  else {
    const scope = analyzeScopes(res.parsed.ast, res.parsed.module);
    const byName = new Map<string, Decl[]>();
    for (const d of scope.decls) (byName.get(d.name) ?? byName.set(d.name, []).get(d.name)!).push(d);
    const classes = new Map<string, N>();
    for (const d of scope.decls) if (d.kind === "class" && d.node) classes.set(d.name, d.node);
    const ctx: TypeContext = {
      // いちばん近い（前にある）作った場所。前になければ最初のもの
      declOf: (name, at) => {
        const list = byName.get(name);
        if (!list?.length) return null;
        let best: Decl | null = null;
        for (const d of list) if (d.start <= at && (!best || d.start > best.start)) best = d;
        return best ?? list[0];
      },
      classes,
    };
    const params = paramTypes(res.parsed.ast, ctx, scope.decls, walk);
    ctx.params = params as unknown as Map<N, string>;
    const declared = new Set<string>();
    for (const c of res.parsed.comments) {
      const m = /^\s*globals?\s+([\s\S]+)$/.exec(c.value);
      if (m) for (const name of m[1].split(/[\s,]+/)) if (/^[A-Za-z_$][\w$]*/.test(name)) declared.add(name.replace(/:.*$/, ""));
    }
    const p5 = (scope.names.has("setup") || scope.names.has("draw")) && /\b(createCanvas|background|ellipse|rect|fill|noCanvas)\s*\(/.test(text);
    a = { text, parsed: res.parsed, syntax: null, scope, ctx, p5, declared };
  }
  cache.set(text, a);
  while (cache.size > 12) cache.delete(cache.keys().next().value as string);
  return a;
}

// ───────── つづりのまちがいの候補

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** よく使う名前（同じくらい近いときは、こちらを先に） */
const COMMON = ["console", "document", "window", "length", "Math", "JSON", "function", "return", "const", "let", "alert", "prompt", "parseInt", "Number", "String", "Array", "Object", "setTimeout", "setInterval", "fetch", "addEventListener", "getElementById", "querySelector", "innerHTML", "textContent", "value", "push", "forEach", "map", "filter", "log"];

/** name のつづりのまちがいらしい、いちばん近い名前（なければ null） */
export function closestName(name: string, pool: Iterable<string>, opts: { prefix?: boolean } = {}): string | null {
  const list = [...new Set(pool)].filter((c) => c !== name && c.length >= 2);
  const lower = name.toLowerCase();
  const sameCase = list.find((c) => c.toLowerCase() === lower);
  if (sameCase) return sameCase;
  if (name.length < 3) return null;
  const max = name.length >= 8 ? 2 : 1;
  let best: string | null = null;
  let bestD = max + 1;
  const rank = (c: string) => {
    const i = COMMON.indexOf(c);
    return i < 0 ? 99 : i;
  };
  for (const cand of list) {
    if (cand.length < 3) continue;
    const dist = editDistance(name, cand, max);
    if (dist < bestD || (dist === bestD && best && rank(cand) < rank(best))) {
      bestD = dist;
      best = cand;
    }
  }
  if (best) return best;
  // 打ちかけ（cons → console）
  if (opts.prefix && name.length >= 3) {
    const pre = list.filter((c) => c.startsWith(name) && c.length - name.length <= 5).sort((a, b) => rank(a) - rank(b) || a.length - b.length);
    if (pre.length) return pre[0];
  }
  return null;
}

// ───────── 文法のまちがい

const OPEN_FOR: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** その行の、文字列・コメントの外にある全角の記号を半角に直す変更 */
function zenkakuChanges(text: string, lineFrom: number, lineTo: number): { from: number; to: number; insert: string }[] {
  const out: { from: number; to: number; insert: string }[] = [];
  let q: string | null = null;
  for (let i = lineFrom; i < lineTo; i++) {
    const ch = text[i];
    if (q) {
      if (ch === "\\") i++;
      else if (ch === q) q = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") q = ch;
    else if (ch === "/" && text[i + 1] === "/") break;
    else if (JS_ZENKAKU[ch] !== undefined) out.push({ from: i, to: i + 1, insert: JS_ZENKAKU[ch] });
  }
  return out;
}

function lineBounds(text: string, pos: number): { from: number; to: number } {
  const from = text.lastIndexOf("\n", pos - 1) + 1;
  let to = text.indexOf("\n", pos);
  if (to < 0) to = text.length;
  return { from, to };
}

/** 前の、空白でない文字の位置 */
function prevNonSpace(text: string, pos: number): number {
  let i = pos - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  return i;
}

/** await を使っている場所をふくむ関数の頭に async を足す位置（見つからなければ null） */
function asyncInsertPos(text: string, pos: number): number | null {
  let depth = 0;
  let q: string | null = null;
  for (let i = pos - 1; i >= 0; i--) {
    const ch = text[i];
    if (q) {
      if (ch === q && text[i - 1] !== "\\") q = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      q = ch;
      continue;
    }
    if (ch === "}") depth++;
    else if (ch === "{") {
      if (depth > 0) {
        depth--;
        continue;
      }
      // この { の前が関数の頭か
      const head = text.slice(Math.max(0, i - 300), i);
      let m: RegExpExecArray | null;
      if ((m = /(?:^|[^\w$.])(function\b\s*\*?\s*[\w$]*\s*\([^()]*\)\s*)$/.exec(head))) return i - m[1].length;
      if ((m = /((?:\([^()]*\)|[\w$]+)\s*=>\s*)$/.exec(head))) return i - m[1].length;
      if ((m = /(?:^|[\s,{;])((?:static\s+)?([\w$]+)\s*\([^()]*\)\s*)$/.exec(head)) && !/^(if|for|while|switch|catch|with|function)$/.test(m[2])) return i - m[1].length + (/^static\s+/.exec(m[1])?.[0].length ?? 0);
      // if・for などの { はそのまま外へ
    }
  }
  return null;
}

function tokenAt(text: string, pos: number): { tok: string; end: number } {
  if (pos >= text.length) return { tok: "", end: pos };
  const id = /^[\w$\u00c0-\uffff]+/.exec(text.slice(pos, pos + 60));
  if (id) return { tok: id[0], end: pos + id[0].length };
  const op = /^(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\.\.\.|[^\s])/.exec(text.slice(pos, pos + 4));
  const tok = op ? op[0] : text[pos];
  return { tok, end: pos + tok.length };
}

export function syntaxProblem(text: string, err: JsSyntaxError): Problem {
  const pos = Math.min(err.pos, text.length);
  const msg = err.message;
  const { tok, end } = tokenAt(text, pos);
  const at = { from: pos, to: Math.max(end, pos + (pos < text.length ? 1 : 0)) };
  const line = lineBounds(text, pos);
  const P = (key: string, args: Record<string, string> = {}, fixes: Fix[] = [], range = at): Problem => ({ from: range.from, to: Math.min(Math.max(range.to, range.from + 1), text.length || 1), kind: "syntax", severity: "error", msg: key, args, fixes });
  let m: RegExpExecArray | null;

  if ((m = /^Unexpected character '(.+)'/.exec(msg))) {
    const c = m[1];
    if (JS_ZENKAKU[c] !== undefined) {
      const changes = zenkakuChanges(text, line.from, line.to);
      return P("js.zenkaku", { c, to: JS_ZENKAKU[c] }, changes.length ? [{ label: "js.fix.zenkaku", changes }] : []);
    }
    return P("js.badChar", { c });
  }
  if (/^Unterminated string constant/.test(msg)) {
    const quote = text[pos] === "'" ? "'" : '"';
    const lineEnd = line.to;
    return P("js.unclosedString", { q: quote }, [{ label: "js.fix.addQuote", args: { q: quote }, changes: [{ from: lineEnd, to: lineEnd, insert: quote }] }], { from: pos, to: lineEnd });
  }
  if (/^Unterminated template/.test(msg)) return P("js.unclosedTemplate", {}, [{ label: "js.fix.addQuote", args: { q: "`" }, changes: [{ from: text.length, to: text.length, insert: "`" }] }]);
  if (/^Unterminated comment/.test(msg)) return P("js.unclosedComment", {}, [{ label: "js.fix.closeComment", changes: [{ from: text.length, to: text.length, insert: " */" }] }], { from: pos, to: pos + 2 });
  if (/^Unterminated regular expression/.test(msg)) return P("js.unclosedRegex", {}, [], { from: pos, to: Math.max(pos + 1, line.to) });
  if ((m = /^Identifier '(#?[\w$]+)' has already been declared/.exec(msg))) {
    const before = text.slice(line.from, pos);
    const kw = /(\b(?:let|const|var)\s+)$/.exec(before);
    const fixes: Fix[] = kw ? [{ label: "js.fix.removeKeyword", args: { kw: kw[1].trim() }, changes: [{ from: pos - kw[1].length, to: pos, insert: "" }] }] : [];
    return P("js.redeclared", { name: m[1] }, fixes);
  }
  if (/^Assigning to rvalue|Invalid left-hand side/.test(msg)) return P("js.badAssign");
  if (/^'return' outside of function/.test(msg)) return P("js.returnOutside");
  if (/await/.test(msg) && /outside (?:an|of) async/.test(msg)) {
    const ins = asyncInsertPos(text, pos);
    return P("js.awaitOutside", {}, ins !== null ? [{ label: "js.fix.addAsync", changes: [{ from: ins, to: ins, insert: "async " }] }] : []);
  }
  if ((m = /^Missing initializer in (const|using) declaration/.exec(msg))) {
    const before = text.slice(line.from, pos + 1);
    const kw = /\bconst\s/.exec(text.slice(line.from, line.to));
    void before;
    return P("js.constNoInit", {}, kw ? [{ label: "js.fix.toLet", changes: [{ from: line.from + kw.index, to: line.from + kw.index + 5, insert: "let" }] }] : []);
  }
  if ((m = /^Unsyntactic (\w+)/.exec(msg))) return P("js.badBreak", { kw: m[1] });
  if ((m = /^The keyword '(\w+)' is reserved/.exec(msg))) return P("js.reserved", { name: m[1] });
  if ((m = /^Unexpected keyword '(\w+)'/.exec(msg))) return P(m[1] === "else" ? "js.elseAlone" : "js.unexpectedKeyword", { name: m[1] });
  if (/^Shorthand property assignments/.test(msg)) {
    const eq = text.indexOf("=", pos);
    const fixes: Fix[] = eq >= 0 && eq < line.to ? [{ label: "js.fix.colon", changes: [{ from: eq, to: eq + 1, insert: ":" }] }] : [];
    return P("js.objEquals", {}, fixes);
  }
  if (/^Missing catch or finally/.test(msg)) return P("js.tryAlone");
  if (/^Invalid number|^Identifier directly after number/.test(msg)) {
    const word = /^[\w$]+/.exec(text.slice(lineBounds(text, pos).from <= pos ? Math.max(line.from, pos - 30) : pos));
    void word;
    return P("js.badNumber");
  }
  if (/^Unexpected token/.test(msg)) {
    if (!text.slice(pos).trim()) return P("js.unexpectedEnd", {}, [], { from: Math.max(0, prevNonSpace(text, text.length)), to: text.length });
    if (OPEN_FOR[tok]) return P("js.extraClose", { c: tok });
    const prev = prevNonSpace(text, pos);
    const pc = prev >= 0 ? text[prev] : "";
    if (tok === ";") {
      // console.log("a"; のように、( が閉じる前に ;
      const seg = text.slice(line.from, pos);
      const opens = (seg.match(/\(/g) ?? []).length - (seg.match(/\)/g) ?? []).length;
      if (opens > 0) return P("js.semicolonInParen", {}, [{ label: "js.fix.addClose", args: { c: ")" }, changes: [{ from: pos, to: pos, insert: ")".repeat(opens) }] }]);
    }
    if (/[\w$"'`)\]]/.test(pc) && /^[\w$"'`(\[]/.test(tok)) {
      if (/^(else|catch|finally)$/.test(tok)) return P("js.unexpectedKeyword", { name: tok });
      return P("js.missingOperator", { tok });
    }
    return P("js.unexpected", { tok: tok || "?" });
  }
  if (/'import' and 'export' may appear only/.test(msg)) return P("js.moduleOnly");
  if (/Cannot use 'import\.meta' outside a module/.test(msg)) return P("js.moduleOnly");
  return P("js.syntaxOther", { msg });
}

// ───────── 名前とよくあるまちがい

export interface JsCheckOptions {
  cursor?: number | null;
  /** ほかのファイル（同じフォルダの .js・HTML の <script>）で作っている名前 */
  extraGlobals?: Iterable<string>;
}

const TIMER_FNS = new Set(["setTimeout", "setInterval", "requestAnimationFrame", "queueMicrotask"]);
const EVENT_NAMES = [
  "click", "dblclick", "mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave", "contextmenu", "wheel",
  "keydown", "keyup", "keypress", "input", "change", "submit", "reset", "focus", "blur", "focusin", "focusout", "load", "unload",
  "beforeunload", "DOMContentLoaded", "resize", "scroll", "scrollend", "touchstart", "touchmove", "touchend", "touchcancel", "pointerdown",
  "pointerup", "pointermove", "pointerover", "pointerout", "pointerenter", "pointerleave", "pointercancel", "drag", "dragstart", "dragend",
  "dragover", "dragenter", "dragleave", "drop", "copy", "cut", "paste", "select", "selectionchange", "animationstart", "animationend",
  "animationiteration", "transitionend", "transitionstart", "play", "pause", "ended", "timeupdate", "volumechange", "canplay",
  "canplaythrough", "loadeddata", "loadedmetadata", "error", "abort", "message", "storage", "hashchange", "popstate", "online", "offline",
  "visibilitychange", "fullscreenchange", "toggle", "close", "cancel", "invalid", "search", "gamepadconnected", "gamepaddisconnected",
  "deviceorientation", "devicemotion", "line", "data", "end", "exit", "open", "connection", "request", "listening",
];
/** 呼ばないと値にならない、よく使うメソッド（Math.random などを () なしで使ったとき） */
const METHOD_ONLY = new Set(["toUpperCase", "toLowerCase", "trim", "toFixed", "join", "reverse", "pop", "shift", "getFullYear", "getMonth", "getDate", "getDay", "getHours", "getMinutes", "getSeconds", "getTime", "toISOString", "toLocaleDateString", "toLocaleTimeString", "random", "now", "json", "text", "keys", "values", "entries"]);
/** 型がわからなくても、メソッドだとわかる名前 */
const DISTINCT_METHODS = new Set(["toUpperCase", "toLowerCase", "trim", "toFixed", "getFullYear", "getMonth", "getDate", "getDay", "getHours", "getMinutes", "getSeconds", "getTime", "toISOString", "toLocaleDateString", "toLocaleTimeString"]);
/** 大文字小文字・1 文字のちがいでも、まちがいとして知らせないメンバー（自分のオブジェクトによくある名前） */
const GENERIC_PROPS = new Set(["name", "value", "type", "data", "text", "id", "key", "size", "items", "item", "list", "next", "prev", "count", "index", "left", "right", "top", "bottom", "x", "y", "w", "h", "speed", "score", "state", "title", "label", "color", "width", "height", "time", "date", "age", "level", "mode", "result", "done", "max", "min", "sum", "total", "body", "head", "tail", "parent", "children", "on", "off"]);

function isNodeish(a: JsAnalysis): boolean {
  if (!a.scope) return false;
  return a.scope.refs.some((r) => !r.decl && (r.name === "require" || r.name === "process" || r.name === "__dirname" || r.name === "module")) || /\bfrom\s+["'](node:|fs\b|path\b|readline\b|http\b|os\b|child_process\b)/.test(a.text);
}
function isBrowserish(a: JsAnalysis): boolean {
  if (!a.scope) return false;
  return a.scope.refs.some((r) => !r.decl && (r.name === "document" || r.name === "window"));
}

/** JavaScript のチェックの結果 */
export function jsProblems(text: string, opts: JsCheckOptions = {}): Problem[] {
  const a = analyzeJs(text);
  if (a.syntax) return [syntaxProblem(text, a.syntax)];
  if (!a.parsed || !a.scope || !a.ctx) return [];
  const out: Problem[] = [];
  const { refs } = a.scope;
  const ctx = a.ctx;
  const cursor = opts.cursor ?? null;
  const known = knownGlobals({ p5: a.p5 });
  for (const n of opts.extraGlobals ?? []) known.add(n);
  for (const n of a.declared) known.add(n);
  const module = a.parsed.module;
  const nodeish = isNodeish(a);
  const browserish = isBrowserish(a);
  const atCursor = (s: number, e: number) => cursor !== null && cursor >= s && cursor <= e;
  const fileNames = new Set([...a.scope.names, ...a.declared, ...(opts.extraGlobals ?? [])]);
  const pool = () => [...fileNames, ...known];
  const lineOf = (pos: number) => lineColOf(text, pos).line;

  // 値を入れて作っている名前（let なしの x = 1）。あとで読むのはエラーにしない
  const implicit = new Set<string>();
  for (const r of refs) if (!r.decl && r.write && !known.has(r.name)) implicit.add(r.name);
  const implicitWarned = new Set<string>();
  let undefinedCount = 0;

  for (const r of refs) {
    const d = r.decl;
    if (!d) {
      if (r.typeofOnly || known.has(r.name) || r.name === "arguments") continue;
      if (atCursor(r.start, r.end)) continue;
      if (r.write) {
        if (implicitWarned.has(r.name)) continue;
        implicitWarned.add(r.name);
        const p = r.parent;
        const canFix = p && (p.type === "AssignmentExpression" || p.type === "ForInStatement" || p.type === "ForOfStatement") && (p.type !== "AssignmentExpression" || p.start === r.start);
        out.push({
          from: r.start,
          to: r.end,
          kind: "undefined",
          severity: module ? "error" : "warning",
          msg: module ? "js.implicitStrict" : "js.implicit",
          args: { name: r.name },
          fixes: canFix ? [{ label: "js.fix.addLet", changes: [{ from: r.start, to: r.start, insert: "let " }] }] : [],
        });
        continue;
      }
      if (implicit.has(r.name)) continue;
      if (++undefinedCount > 100) continue;
      const near = closestName(r.name, pool());
      if (near) {
        out.push({ from: r.start, to: r.end, kind: "undefined", severity: "warning", msg: "js.undefinedNear", args: { name: r.name, near }, fixes: [{ label: "js.fix.rename", args: { name: near }, changes: [{ from: r.start, to: r.end, insert: near }] }] });
        continue;
      }
      out.push({ from: r.start, to: r.end, kind: "undefined", severity: "warning", msg: module || nodeish ? "js.undefined" : "js.undefinedMaybe", args: { name: r.name }, fixes: [] });
      continue;
    }
    // const を変えている
    if (r.write && (d.kind === "const" || d.kind === "import")) {
      if (d.kind === "import") {
        out.push({ from: r.start, to: r.end, kind: "runtime", severity: "error", msg: "js.importAssign", args: { name: r.name }, fixes: [] });
        continue;
      }
      const kw = d.keywordStart !== undefined && text.startsWith("const", d.keywordStart) ? d.keywordStart : null;
      // for (const x of …) の x はくり返しのたびに作られるので、中で変えたときだけ
      out.push({
        from: r.start,
        to: r.end,
        kind: "runtime",
        severity: "error",
        msg: "js.constAssign",
        args: { name: r.name, line: String(lineOf(d.start)) },
        fixes: kw !== null ? [{ label: "js.fix.constToLet", args: { name: r.name }, changes: [{ from: kw, to: kw + 5, insert: "let" }] }] : [],
      });
      continue;
    }
    // 作る前に使っている（let・const・class）
    if ((d.kind === "let" || d.kind === "const" || d.kind === "class") && r.start < d.readyAt && r.fnNode === d.fnNode && !(r.start >= d.start && r.end <= d.end)) {
      if (!atCursor(r.start, r.end)) out.push({ from: r.start, to: r.end, kind: "runtime", severity: "error", msg: "js.tdz", args: { name: r.name, line: String(lineOf(d.start)) }, fixes: [] });
      continue;
    }
    // class を new なしで呼んでいる
    if (r.isCall && d.kind === "class") {
      out.push({ from: r.start, to: r.end, kind: "runtime", severity: "error", msg: "js.classNoNew", args: { name: r.name }, fixes: [{ label: "js.fix.addNew", changes: [{ from: r.start, to: r.start, insert: "new " }] }] });
    }
  }

  // ブラウザだけの名前を Node.js のファイルで、Node.js だけの名前をブラウザのファイルで
  if (nodeish && !browserish) {
    for (const r of refs) {
      if (r.decl || !BROWSER_ONLY.has(r.name) || r.typeofOnly) continue;
      out.push({ from: r.start, to: r.end, kind: "runtime", severity: "warning", msg: "js.browserOnly", args: { name: r.name }, fixes: [] });
    }
  } else if (browserish && !nodeish) {
    for (const r of refs) {
      if (r.decl || !NODE_ONLY.has(r.name) || r.typeofOnly || r.name === "module" || r.name === "exports") continue;
      out.push({ from: r.start, to: r.end, kind: "runtime", severity: "warning", msg: "js.nodeOnly", args: { name: r.name }, fixes: [] });
    }
  }

  out.push(...patternProblems(a, text, ctx, known, cursor));
  return out.filter((p) => p.from <= text.length);
}

/** prompt の答え・入力欄の value のように、文字が入る名前 */
function stringSources(decls: Decl[]): Set<Decl> {
  const out = new Set<Decl>();
  for (const d of decls) {
    const init = d.init;
    if (!init || d.kind === "param") continue;
    const call = init.type === "CallExpression" ? init : null;
    const isPrompt = call && ((call.callee.type === "Identifier" && call.callee.name === "prompt") || (call.callee.type === "MemberExpression" && call.callee.property?.name === "prompt" && call.callee.object?.name === "window"));
    const isValue = init.type === "MemberExpression" && !init.computed && init.property?.name === "value";
    if (isPrompt || isValue) out.add(d);
  }
  return out;
}

function patternProblems(a: JsAnalysis, text: string, ctx: TypeContext, known: Set<string>, cursor: number | null): Problem[] {
  const out: Problem[] = [];
  const ast = a.parsed!.ast;
  const scope = a.scope!;
  const strs = stringSources(scope.decls);
  const refAt = new Map<number, (typeof scope.refs)[number]>();
  for (const r of scope.refs) refAt.set(r.start, r);
  const userFns = new Map<string, N>();
  for (const d of scope.decls) {
    if (d.kind === "function" && d.node) userFns.set(d.name, d.node);
    else if ((d.kind === "const" || d.kind === "let") && d.init && (d.init.type === "ArrowFunctionExpression" || d.init.type === "FunctionExpression")) userFns.set(d.name, d.init);
  }
  const returnsFunction = (fn: N) => /return\s+(function\b|\(?[\w$,\s]*\)?\s*=>)/.test(text.slice(fn.start, fn.end));
  const src = (n: N) => text.slice(n.start, n.end);
  const push = (p: Problem) => out.push(p);
  const fileProps = scope.props;
  const funcCount = new Map<string, N[]>();

  walk(ast, (n, parent) => {
    switch (n.type) {
      case "IfStatement":
      case "WhileStatement":
      case "DoWhileStatement":
      case "ForStatement":
      case "ConditionalExpression": {
        const test = n.test;
        if (test?.type === "AssignmentExpression" && test.operator === "=") {
          // (( … )) のように 2 重にかっこで囲んでいるのは、わざと
          const b1 = prevNonSpace(text, test.start);
          const b2 = b1 >= 0 ? prevNonSpace(text, b1) : -1;
          if (text[b1] === "(" && text[b2] === "(") break;
          const opAt = text.indexOf("=", test.left.end);
          if (opAt >= 0 && opAt < test.right.start) {
            push({ from: opAt, to: opAt + 1, kind: "runtime", severity: "warning", msg: "js.assignInCond", fixes: [{ label: "js.fix.replace", args: { to: "===" }, changes: [{ from: opAt, to: opAt + 1, insert: "===" }] }] });
          }
        }
        // if (x); { … } のように、すぐ後ろの ; で終わっている
        if (n.type !== "ConditionalExpression" && n.type !== "DoWhileStatement") {
          const body = n.type === "IfStatement" ? n.consequent : n.body;
          if (body?.type === "EmptyStatement") {
            const after = text.slice(body.end).match(/^\s*\{/);
            if (after) push({ from: body.start, to: body.end, kind: "runtime", severity: "warning", msg: "js.emptyBody", args: { kw: n.type === "IfStatement" ? "if" : n.type === "ForStatement" ? "for" : "while" }, fixes: [{ label: "js.fix.removeSemicolon", changes: [{ from: body.start, to: body.end, insert: "" }] }] });
          }
        }
        // if (関数名) … のように、関数を呼ばずに使っている
        if (n.type === "IfStatement" && test?.type === "Identifier" && userFns.has(test.name) && refAt.get(test.start)?.decl) {
          push({ from: test.start, to: test.end, kind: "runtime", severity: "warning", msg: "js.fnAsValue", args: { name: test.name }, fixes: [{ label: "js.fix.addCall", args: { name: test.name }, changes: [{ from: test.end, to: test.end, insert: "()" }] }] });
        }
        if (n.type === "ForStatement" && test?.type === "BinaryExpression" && test.operator === "<=" && test.right.type === "MemberExpression" && !test.right.computed && test.right.property.name === "length") {
          const opAt = text.indexOf("<=", test.left.end);
          if (opAt >= 0) push({ from: opAt, to: opAt + 2, kind: "runtime", severity: "warning", msg: "js.loopLE", args: { arr: src(test.right.object) }, fixes: [{ label: "js.fix.replace", args: { to: "<" }, changes: [{ from: opAt, to: opAt + 2, insert: "<" }] }] });
        }
        break;
      }
      case "ForInStatement": {
        const t = typeOf(n.right, ctx);
        if (t === "Array" || t === "String") {
          const inAt = text.slice(n.left.end, n.right.start).search(/\bin\b/);
          if (inAt >= 0) {
            const at = n.left.end + inAt;
            push({ from: at, to: at + 2, kind: "runtime", severity: "warning", msg: "js.forInArray", args: { name: src(n.right) }, fixes: [{ label: "js.fix.replace", args: { to: "of" }, changes: [{ from: at, to: at + 2, insert: "of" }] }] });
          }
        }
        break;
      }
      case "CallExpression": {
        const c = n.callee;
        const name = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed ? c.property.name : null;
        const args = n.arguments;
        // setTimeout(f(), 1000)・addEventListener("click", f())
        const cbIndex = name && TIMER_FNS.has(name) && (c.type === "Identifier" || c.object?.name === "window") ? 0 : name === "addEventListener" ? 1 : -1;
        const cb = cbIndex >= 0 ? args[cbIndex] : null;
        if (cb?.type === "CallExpression" && cb.callee.type === "Identifier" && userFns.has(cb.callee.name) && !returnsFunction(userFns.get(cb.callee.name))) {
          const fname = cb.callee.name;
          const fix = cb.arguments.length === 0 ? fname : `() => ${src(cb)}`;
          push({ from: cb.start, to: cb.end, kind: "runtime", severity: "warning", msg: "js.callNotPass", args: { name: fname, call: src(cb) }, fixes: [{ label: "js.fix.replace", args: { to: fix }, changes: [{ from: cb.start, to: cb.end, insert: fix }] }] });
        }
        // getElementById("#id")・getElementsByClassName(".x")
        if ((name === "getElementById" || name === "getElementsByClassName") && args[0]?.type === "Literal" && typeof args[0].value === "string") {
          const v = args[0].value as string;
          const mark = name === "getElementById" ? "#" : ".";
          if (v.startsWith(mark)) push({ from: args[0].start, to: args[0].end, kind: "runtime", severity: "warning", msg: name === "getElementById" ? "js.getByIdHash" : "js.getByClassDot", args: { v, fixed: v.slice(1) }, fixes: [{ label: "js.fix.removeMark", args: { c: mark }, changes: [{ from: args[0].start + 1, to: args[0].start + 2, insert: "" }] }] });
        }
        // addEventListener("onclick")・つづりのまちがい
        if (name === "addEventListener" && args[0]?.type === "Literal" && typeof args[0].value === "string") {
          const ev = args[0].value as string;
          if (!EVENT_NAMES.includes(ev)) {
            const bare = ev.replace(/^on/i, "");
            const exact = EVENT_NAMES.find((e) => e.toLowerCase() === bare.toLowerCase());
            if (/^on/i.test(ev) && exact) push({ from: args[0].start, to: args[0].end, kind: "runtime", severity: "warning", msg: "js.eventOn", args: { ev, fixed: exact }, fixes: [{ label: "js.fix.replace", args: { to: `"${exact}"` }, changes: [{ from: args[0].start + 1, to: args[0].end - 1, insert: exact }] }] });
            else {
              const near = closestName(ev, EVENT_NAMES);
              if (near) push({ from: args[0].start, to: args[0].end, kind: "runtime", severity: "warning", msg: "js.eventName", args: { ev, near }, fixes: [{ label: "js.fix.replace", args: { to: `"${near}"` }, changes: [{ from: args[0].start + 1, to: args[0].end - 1, insert: near }] }] });
            }
          }
        }
        // .length()
        if (c.type === "MemberExpression" && !c.computed && c.property.name === "length" && args.length === 0) {
          push({ from: c.property.start, to: n.end, kind: "runtime", severity: "error", msg: "js.lengthCall", fixes: [{ label: "js.fix.removeParens", changes: [{ from: c.end, to: n.end, insert: "" }] }] });
        }
        // arr.map(parseInt)
        if (name === "map" && args[0]?.type === "Identifier" && args[0].name === "parseInt") {
          push({ from: args[0].start, to: args[0].end, kind: "runtime", severity: "warning", msg: "js.mapParseInt", fixes: [{ label: "js.fix.replace", args: { to: "Number" }, changes: [{ from: args[0].start, to: args[0].end, insert: "Number" }] }] });
        }
        // arr.map((x) => { x * 2 }) のように、{ } の中に return がない
        if (name && ["map", "filter", "find", "findIndex", "some", "every", "flatMap", "findLast", "findLastIndex", "sort", "toSorted"].includes(name)) {
          const fn = args[0];
          if (fn?.type === "ArrowFunctionExpression" && fn.body.type === "BlockStatement" && fn.body.body.length === 1) {
            const st = fn.body.body[0];
            if (st.type === "ExpressionStatement" && !["CallExpression", "AssignmentExpression", "UpdateExpression", "AwaitExpression", "YieldExpression"].includes(st.expression.type)) {
              push({ from: st.start, to: st.end, kind: "runtime", severity: "warning", msg: "js.arrowNoReturn", args: { name }, fixes: [{ label: "js.fix.addReturn", changes: [{ from: st.start, to: st.start, insert: "return " }] }] });
            }
          }
        }
        break;
      }
      case "AssignmentExpression": {
        // el.onclick = f() のように、関数を入れるところで呼んでいる
        const l = n.left;
        const r = n.right;
        if (l.type === "MemberExpression" && !l.computed && /^on[a-z]+$/.test(l.property.name ?? "") && r.type === "CallExpression" && r.callee.type === "Identifier" && userFns.has(r.callee.name) && !returnsFunction(userFns.get(r.callee.name))) {
          const fix = r.arguments.length === 0 ? r.callee.name : `() => ${src(r)}`;
          push({ from: r.start, to: r.end, kind: "runtime", severity: "warning", msg: "js.callNotPass", args: { name: r.callee.name, call: src(r) }, fixes: [{ label: "js.fix.replace", args: { to: fix }, changes: [{ from: r.start, to: r.end, insert: fix }] }] });
        }
        // el.onClick = …（大文字の C では動かない）
        if (l.type === "MemberExpression" && !l.computed && /^on[A-Z]\w+$/.test(l.property.name ?? "")) {
          const fixed = l.property.name.toLowerCase();
          push({ from: l.property.start, to: l.property.end, kind: "runtime", severity: "warning", msg: "js.onCase", args: { name: l.property.name, fixed }, fixes: [{ label: "js.fix.replace", args: { to: fixed }, changes: [{ from: l.property.start, to: l.property.end, insert: fixed }] }] });
        }
        break;
      }
      case "BinaryExpression": {
        const op = n.operator;
        // prompt の答え（文字）と数の足し算
        if (op === "+") {
          for (const [side, other] of [
            [n.left, n.right],
            [n.right, n.left],
          ]) {
            if (side.type !== "Identifier") continue;
            const d = refAt.get(side.start)?.decl;
            if (!d || !strs.has(d)) continue;
            const ot = typeOf(other, ctx);
            if (ot !== "Number") continue;
            push({ from: side.start, to: side.end, kind: "runtime", severity: "warning", msg: "js.stringPlus", args: { name: side.name }, fixes: [{ label: "js.fix.toNumber", args: { name: side.name }, changes: [{ from: side.start, to: side.end, insert: `Number(${side.name})` }] }] });
            break;
          }
        }
        if (["<", ">", "<=", ">="].includes(op)) {
          const ls = n.left.type === "Identifier" && strs.has(refAt.get(n.left.start)?.decl as Decl);
          const rs = n.right.type === "Identifier" && strs.has(refAt.get(n.right.start)?.decl as Decl);
          const rn = typeOf(n.right, ctx) === "String" || rs;
          if (ls && rn) push({ from: n.start, to: n.end, kind: "runtime", severity: "warning", msg: "js.stringCompare", args: { name: n.left.name }, fixes: [] });
        }
        if (["===", "==", "!==", "!="].includes(op)) {
          const isNaNNode = (x: N) => (x.type === "Identifier" && x.name === "NaN") || (x.type === "MemberExpression" && x.object?.name === "Number" && x.property?.name === "NaN");
          const other = isNaNNode(n.left) ? n.right : isNaNNode(n.right) ? n.left : null;
          if (other) {
            const fix = `${op.startsWith("!") ? "!" : ""}Number.isNaN(${src(other)})`;
            push({ from: n.start, to: n.end, kind: "runtime", severity: "warning", msg: "js.nanCompare", fixes: [{ label: "js.fix.replace", args: { to: fix }, changes: [{ from: n.start, to: n.end, insert: fix }] }] });
          }
          // typeof x === "array"
          const ty = n.left.type === "UnaryExpression" && n.left.operator === "typeof" ? n.left : n.right.type === "UnaryExpression" && n.right.operator === "typeof" ? n.right : null;
          const lit = ty === n.left ? n.right : n.left;
          if (ty && lit.type === "Literal" && lit.value === "array") {
            const fix = `${op.startsWith("!") ? "!" : ""}Array.isArray(${src(ty.argument)})`;
            push({ from: n.start, to: n.end, kind: "runtime", severity: "warning", msg: "js.typeofArray", fixes: [{ label: "js.fix.replace", args: { to: fix }, changes: [{ from: n.start, to: n.end, insert: fix }] }] });
          }
          // x === [] ・ x === {}
          const empty = (x: N) => (x.type === "ArrayExpression" && x.elements.length === 0 ? "[]" : x.type === "ObjectExpression" && x.properties.length === 0 ? "{}" : null);
          const e = empty(n.right) ?? empty(n.left);
          if (e) {
            const target = empty(n.right) ? n.left : n.right;
            const fixes: Fix[] = e === "[]" ? [{ label: "js.fix.replace", args: { to: `${src(target)}.length ${op.startsWith("!") ? "!==" : "==="} 0` }, changes: [{ from: n.start, to: n.end, insert: `${src(target)}.length ${op.startsWith("!") ? "!==" : "==="} 0` }] }] : [];
            push({ from: n.start, to: n.end, kind: "runtime", severity: "warning", msg: "js.compareEmpty", args: { e }, fixes });
          }
        }
        break;
      }
      case "ReturnStatement": {
        // return のすぐ後ろで改行（何も返さない）
        if (!n.argument) {
          const after = text.slice(n.start + 6, n.start + 200);
          const m = /^([ \t]*\r?\n\s*)([^\s};/])/.exec(after);
          if (m && n.end <= n.start + 7) {
            const from = n.start + 6;
            push({ from: n.start, to: n.start + 6, kind: "runtime", severity: "warning", msg: "js.returnNewline", fixes: [{ label: "js.fix.joinLine", changes: [{ from, to: from + m[1].length, insert: " " }] }] });
          }
        }
        break;
      }
      case "SwitchStatement": {
        // case の最後に break がない（次の case も動く）
        const cases = n.cases;
        for (let i = 0; i < cases.length - 1; i++) {
          const body = cases[i].consequent;
          if (!body.length) continue;
          const last = body[body.length - 1];
          const ends = (s: N): boolean => ["BreakStatement", "ReturnStatement", "ThrowStatement", "ContinueStatement"].includes(s.type) || (s.type === "BlockStatement" && s.body.length > 0 && ends(s.body[s.body.length - 1]));
          if (ends(last)) continue;
          const between = text.slice(last.end, cases[i + 1].start);
          if (/fall\s*-?\s*through|そのまま|次へ/i.test(between)) continue;
          const indent = /\n([ \t]*)[^\n]*$/.exec(text.slice(0, last.start))?.[1] ?? "  ";
          push({ from: cases[i].start, to: cases[i].start + 4, kind: "runtime", severity: "warning", msg: "js.noBreak", fixes: [{ label: "js.fix.addBreak", changes: [{ from: last.end, to: last.end, insert: `\n${indent}break;` }] }] });
        }
        break;
      }
      case "ObjectExpression": {
        // 同じキーを 2 回
        const seen = new Map<string, N>();
        for (const p of n.properties) {
          if (p.type !== "Property" || p.computed || p.kind !== "init") continue;
          const k = p.key.type === "Identifier" ? p.key.name : p.key.type === "Literal" ? String(p.key.value) : null;
          if (!k) continue;
          if (seen.has(k)) push({ from: p.key.start, to: p.key.end, kind: "runtime", severity: "warning", msg: "js.dupKey", args: { key: k, line: String(lineColOf(text, seen.get(k).start).line) }, fixes: [] });
          else seen.set(k, p.key);
        }
        break;
      }
      case "FunctionDeclaration": {
        if (n.id && parent && (parent.type === "Program" || parent.type === "BlockStatement")) {
          const key = `${parent.start}:${n.id.name}`;
          (funcCount.get(key) ?? funcCount.set(key, []).get(key)!).push(n);
        }
        break;
      }
      case "MemberExpression": {
        if (n.computed || n.property.type !== "Identifier") break;
        const prop = n.property.name as string;
        const isCallee = parent?.type === "CallExpression" && parent.callee === n;
        const isWrite = (parent?.type === "AssignmentExpression" && parent.left === n) || (parent?.type === "UpdateExpression" && parent.argument === n);
        if (cursor !== null && cursor >= n.property.start && cursor <= n.property.end) break;
        // el.onClick = … は別に知らせている
        if (isWrite && /^on[A-Z]\w+$/.test(prop)) break;
        // Math.random を () なしで使っている
        if (!isCallee && !isWrite && METHOD_ONLY.has(prop) && parent && ["TemplateLiteral", "BinaryExpression", "VariableDeclarator", "ReturnStatement", "CallExpression"].includes(parent.type) && !(parent.type === "CallExpression" && parent.arguments.includes(n) && parent.callee?.property?.name !== "log")) {
          const objT = n.object.type === "Identifier" && !refAt.get(n.object.start)?.decl && STATIC_OBJECTS[n.object.name] ? STATIC_OBJECTS[n.object.name] : typeOf(n.object, ctx);
          const knownM = objT ? JS_API.get(objT)?.get(prop) : null;
          const isMethod = knownM ? knownM.params !== null : !objT && DISTINCT_METHODS.has(prop);
          if (isMethod) {
            push({ from: n.property.start, to: n.property.end, kind: "runtime", severity: "warning", msg: "js.methodNoCall", args: { name: prop }, fixes: [{ label: "js.fix.addCall", args: { name: prop }, changes: [{ from: n.end, to: n.end, insert: "()" }] }] });
            break;
          }
        }
        // 決まった道具（Math・console・JSON など）にないメンバー
        const obj = n.object;
        const objDecl = obj.type === "Identifier" ? refAt.get(obj.start)?.decl : null;
        const table = obj.type === "Identifier" && !objDecl ? STATIC_OBJECTS[obj.name] : null;
        if (table) {
          const members = JS_API.get(table)!;
          if (members.has(prop) || (table === "Storage" && isWrite)) break;
          const near = closestName(prop, members.keys(), { prefix: true });
          if (near) {
            push({ from: n.property.start, to: n.property.end, kind: "runtime", severity: COMPLETE_TYPES.has(table) ? "error" : "warning", msg: "js.memberNear", args: { obj: obj.name, name: prop, near }, fixes: [{ label: "js.fix.rename", args: { name: near }, changes: [{ from: n.property.start, to: n.property.end, insert: near }] }] });
          } else if (COMPLETE_TYPES.has(table)) {
            push({ from: n.property.start, to: n.property.end, kind: "runtime", severity: "error", msg: "js.memberMissing", args: { obj: obj.name, name: prop }, fixes: [] });
          }
          break;
        }
        // どのオブジェクトでも：innerHtml・lenght・addEventListner のようなつづりのまちがい
        if (KNOWN_MEMBERS.has(prop) || fileProps.has(prop) || GENERIC_PROPS.has(prop.toLowerCase())) break;
        if (obj.type === "ThisExpression") break;
        const objT = typeOf(obj, ctx);
        if (objT?.startsWith("Class:")) {
          const cls = ctx.classes.get(objT.slice(6));
          const names = cls ? classMembers(cls).map((m) => m.name) : [];
          if (names.includes(prop)) break;
          const near = closestName(prop, names);
          if (near) push({ from: n.property.start, to: n.property.end, kind: "runtime", severity: "warning", msg: "js.propNear", args: { name: prop, near }, fixes: [{ label: "js.fix.rename", args: { name: near }, changes: [{ from: n.property.start, to: n.property.end, insert: near }] }] });
          break;
        }
        const pool = objT && JS_API.get(objT) ? [...JS_API.get(objT)!.keys()] : [...KNOWN_MEMBERS];
        const near = closestName(prop, pool);
        // 型がわからないときは、大文字小文字だけのちがいか、長い名前の 1〜2 文字のちがいだけにする
        if (near && (objT || near.toLowerCase() === prop.toLowerCase() || (near.length >= 6 && editDistance(prop, near, 2) <= (near.length >= 9 ? 2 : 1)))) {
          push({ from: n.property.start, to: n.property.end, kind: "runtime", severity: "warning", msg: "js.propNear", args: { name: prop, near }, fixes: [{ label: "js.fix.rename", args: { name: near }, changes: [{ from: n.property.start, to: n.property.end, insert: near }] }] });
        }
        break;
      }
    }
  });

  // 同じ名前の function を 2 回
  for (const list of funcCount.values()) {
    for (const f of list.slice(1)) out.push({ from: f.id.start, to: f.id.end, kind: "runtime", severity: "warning", msg: "js.dupFunction", args: { name: f.id.name, line: String(lineColOf(text, list[0].start).line) }, fixes: [] });
  }

  // await を忘れた fetch・res.json()
  out.push(...missingAwait(a, text, ctx));
  void known;
  return out;
}

/** const res = fetch(url); res.json() のように、await を忘れている */
function missingAwait(a: JsAnalysis, text: string, ctx: TypeContext): Problem[] {
  const out: Problem[] = [];
  const scope = a.scope!;
  const promiseDecls = new Map<Decl, N>();
  for (const d of scope.decls) {
    const init = d.init;
    if (!init || init.type !== "CallExpression") continue;
    const c = init.callee;
    const isFetch = c.type === "Identifier" && c.name === "fetch";
    const isBody = c.type === "MemberExpression" && !c.computed && ["json", "text", "blob", "arrayBuffer"].includes(c.property.name) && typeOf(c.object, ctx) === "Response";
    if (isFetch || isBody) promiseDecls.set(d, init);
  }
  if (!promiseDecls.size) return out;
  const flagged = new Set<Decl>();
  walk(a.parsed!.ast, (n) => {
    if (n.type !== "MemberExpression" || n.computed || n.object.type !== "Identifier") return;
    const prop = n.property.name;
    if (["then", "catch", "finally"].includes(prop)) return;
    const r = scope.refs.find((x) => x.start === n.object.start);
    const d = r?.decl;
    if (!d || !promiseDecls.has(d) || flagged.has(d)) return;
    flagged.add(d);
    const init = promiseDecls.get(d);
    out.push({ from: n.object.start, to: n.end, kind: "runtime", severity: "warning", msg: "js.missingAwait", args: { name: d.name }, fixes: [{ label: "js.fix.addAwait", changes: [{ from: init.start, to: init.start, insert: "await " }] }] });
  });
  void text;
  return out;
}

/** p5.js で使う名前（ほかのモジュールから） */
export function isP5Name(name: string): boolean {
  return P5_GLOBALS.has(name);
}
