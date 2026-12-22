// 「値を見る」の JavaScript 版：本物の文法（acorn）で読んで、記録する文を足したコードを作る。
// 記録するもの：
// - 変数に値を入れた文のあと（const x = …・x += 1・arr.push(…)・this.score = … など）→ その行の「変わった値」
// - 何も変えていない文・if・return などの行 → その行で使っている値（薄く出す）
// - for のくり返しごとの変数（i・for…of の x）、関数を呼んだときの引数
// - 関数・メソッドを呼んだ結果（戻り値）→ 呼んだ行に
// - console.log などの出力 → 出した行に
// 行番号が変わらないように、足すものはすべて同じ行の中に書く（記録する関数は最後の行のあとに足す）
import { analyzeScopes, parseJs, walk, type Decl, type Ref } from "./analyze";
import { nodeRuntime, pageRuntime, workerRuntime } from "./runtime";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

export interface JsInstrumented {
  code: string;
  /** 記録する場所の数 */
  points: number;
  /** ES モジュールとして動かす */
  module: boolean;
  /** 元のコードの行の数 */
  lines: number;
  /** 行ごとの、足した文字（元の列, 長さ）。エラーの列を元に戻すのに使う（mapColumn） */
  colMap: Record<number, [number, number][]>;
}

interface Edit {
  pos: number;
  /** 置きかえるときの終わり（足すだけなら pos と同じ） */
  end: number;
  text: string;
  /** 同じ位置のときの順番（小さいほど左に） */
  rank: number;
}

/** 記録する名前（そのまま値を取り出す式にもなる：x・this.score・player.hp など） */
interface Target {
  name: string;
}

/** 中身を変えるメソッド（arr.push(…) のあとは arr を記録する） */
const MUTATORS = new Set(["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill", "copyWithin", "set", "delete", "add", "clear", "append", "prepend", "remove", "toggle", "replace"]);
const CONSOLE = new Set(["log", "info", "warn", "error", "debug", "table", "dir", "trace", "group", "groupCollapsed", "groupEnd", "time", "timeEnd", "timeLog", "count", "countReset", "assert", "clear"]);
const FN_SET = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
/** 戻り値を記録しない呼び出し（タイマー・イベントの登録・つなげて書くためのもの） */
const NO_RETURN = new Set(["setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "queueMicrotask", "addEventListener", "removeEventListener", "on", "once", "off", "emit", "listen", "pipe", "then", "catch", "finally", "write", "end", "send", "use", "get", "post", "put", "patch"]);
/** 値として見ても意味のないもの（関数・クラス） */
const VALUE_LESS = new Set(["FunctionExpression", "ArrowFunctionExpression", "ClassExpression"]);

export const JS_TRACE_MAX = 50000;

export interface InstrumentOptions {
  /** node：Node.js（記録はファイル）　worker：裏の Web Worker　page：右のプレビュー（ブラウザ） */
  target: "node" | "worker" | "page";
  /** Node.js で動かすときの記録のファイル */
  logPath?: string;
  /** 記録の数の上限 */
  max?: number;
  /** import がなくても ES モジュールとして動く（.mjs など） */
  forceModule?: boolean;
}

/** 記録する文を足したコードを作る（読めないとき・記録するところがないときは null） */
export function instrumentJs(src: string, opts: InstrumentOptions): JsInstrumented | null {
  // 裏で動かすときは最初に守りを入れるので、#! の行はコメントにする（同じ長さ）
  if (opts.target === "worker" && src.startsWith("#!")) src = "//" + src.slice(2);
  const res = parseJs(src);
  if (!res.ok) return null;
  const { ast, module } = res.parsed;
  if (!ast.body.length) return null;
  const scope = analyzeScopes(ast, module);
  const refAt = new Map<number, Ref>();
  for (const r of scope.refs) refAt.set(r.start, r);
  const declAt = new Map<number, Decl>();
  for (const d of scope.decls) declAt.set(d.start, d);
  const parentOf = new Map<N, N | null>();
  walk(ast, (n, parent) => parentOf.set(n, parent));
  const edits: Edit[] = [];
  let points = 0;

  // 行番号を速く出す
  const lineStarts: number[] = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) lineStarts.push(i + 1);
  const L = (pos: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  /** 自分で作った変数か（関数・クラス・import は記録しない） */
  const isUserVar = (id: N): boolean => {
    const d = declAt.get(id.start) ?? refAt.get(id.start)?.decl ?? null;
    if (d) return d.kind !== "function" && d.kind !== "class" && d.kind !== "import";
    return !!refAt.get(id.start)?.write;
  };

  /** obj.a.b・this.x の形なら「obj.a.b」、arr[i] なら「arr」（自分で作った変数か this から始まるものだけ） */
  const memberTarget = (m: N): Target | null => {
    const chain: N[] = [];
    let cur = m;
    while (cur.type === "MemberExpression") {
      chain.push(cur);
      cur = cur.object;
    }
    if (cur.type === "Identifier") {
      if (!isUserVar(cur)) return null;
    } else if (cur.type !== "ThisExpression") return null;
    chain.reverse();
    let name = cur.type === "ThisExpression" ? "this" : cur.name;
    let depth = 0;
    for (const c of chain) {
      if (c.computed || c.optional || depth >= 3) break;
      if (c.property.type === "Identifier") name += "." + c.property.name;
      else if (c.property.type === "PrivateIdentifier") name += ".#" + c.property.name;
      else break;
      depth++;
    }
    return name === "this" ? null : { name };
  };

  const patternTargets = (p: N, out: Target[]) => {
    if (!p) return;
    switch (p.type) {
      case "Identifier":
        if (isUserVar(p)) out.push({ name: p.name });
        return;
      case "MemberExpression": {
        const t = memberTarget(p);
        if (t) out.push(t);
        return;
      }
      case "ObjectPattern":
        for (const x of p.properties) patternTargets(x.type === "RestElement" ? x.argument : x.value, out);
        return;
      case "ArrayPattern":
        for (const x of p.elements) patternTargets(x, out);
        return;
      case "AssignmentPattern":
        patternTargets(p.left, out);
        return;
      case "RestElement":
        patternTargets(p.argument, out);
        return;
    }
  };

  /** 式が値を変えているもの（文の一番外の式だけを見る。中の関数の中は見ない） */
  const changedBy = (e: N, out: Target[]) => {
    if (!e) return;
    switch (e.type) {
      case "AssignmentExpression":
        if (!VALUE_LESS.has(e.right.type)) patternTargets(e.left, out);
        changedBy(e.right, out);
        return;
      case "UpdateExpression":
        patternTargets(e.argument, out);
        return;
      case "SequenceExpression":
        for (const x of e.expressions) changedBy(x, out);
        return;
      case "UnaryExpression":
        if (e.operator === "delete" && e.argument.type === "MemberExpression") {
          const obj = e.argument.object;
          if (obj.type === "Identifier") patternTargets(obj, out);
          else if (obj.type === "MemberExpression") {
            const t = memberTarget(obj);
            if (t) out.push(t);
          }
        }
        return;
      case "AwaitExpression":
        changedBy(e.argument, out);
        return;
      case "ChainExpression":
        changedBy(e.expression, out);
        return;
      case "LogicalExpression":
        // ok && (count = 1) のような書き方
        changedBy(e.right, out);
        return;
      case "CallExpression": {
        const c = e.callee.type === "ChainExpression" ? e.callee.expression : e.callee;
        if (c.type !== "MemberExpression" || c.computed) return;
        // Object.assign(obj, …)
        if (c.object.type === "Identifier" && c.object.name === "Object" && c.property.name === "assign" && e.arguments[0]) {
          patternTargets(e.arguments[0], out);
          return;
        }
        if (MUTATORS.has(c.property.name)) {
          if (c.object.type === "Identifier") patternTargets(c.object, out);
          else if (c.object.type === "MemberExpression") {
            const t = memberTarget(c.object);
            if (t) out.push(t);
          }
        }
        return;
      }
    }
  };

  /** 式の中で使っている、自分で作った変数（最大 4 つ。中の関数の中は見ない） */
  const readsIn = (node: N, out: Target[], parent: N | null = null) => {
    if (!node || typeof node !== "object" || out.length >= 4) return;
    if (Array.isArray(node)) {
      for (const x of node) readsIn(x, out, parent);
      return;
    }
    if (typeof node.type !== "string" || FN_SET.has(node.type) || node.type === "ClassExpression") return;
    // this.hp（メソッドの呼び出し this.f() は除く）
    if (node.type === "MemberExpression" && node.object.type === "ThisExpression" && !node.computed && (node.property.type === "Identifier" || node.property.type === "PrivateIdentifier")) {
      if (parent?.type === "CallExpression" && parent.callee === node) return;
      const name = `this.${node.property.type === "PrivateIdentifier" ? "#" : ""}${node.property.name}`;
      if (!out.some((x) => x.name === name)) out.push({ name });
      return;
    }
    if (node.type === "Identifier") {
      if (parent?.type === "CallExpression" && parent.callee === node) return;
      if (parent?.type === "MemberExpression" && parent.property === node && !parent.computed) return;
      if (parent?.type === "Property" && parent.key === node && !parent.computed && !parent.shorthand) return;
      if (!isUserVar(node) || refAt.get(node.start)?.write) return;
      if (!out.some((x) => x.name === node.name)) out.push({ name: node.name });
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === "type" || key === "start" || key === "end") continue;
      const v = node[key];
      if (v && typeof v === "object") readsIn(v, out, node);
    }
  };

  const unique = (ts: Target[]) => {
    const seen = new Set<string>();
    return ts.filter((t) => !seen.has(t.name) && !!seen.add(t.name));
  };
  /** 記録する 1 文（p：その行の始まりの記録） */
  const rec = (line: number, kind: "c" | "r", ts: Target[], p = false) => {
    const names = ts.map((t) => t.name);
    points++;
    return `__az(${line},"${kind}",${JSON.stringify(names)},()=>[${names.join(",")}]${p ? ",1" : ""});`;
  };
  const add = (pos: number, text: string, rank = 0) => edits.push({ pos, end: pos, text, rank });

  // ── 文のまとまりの中の 1 つずつ
  const statementList = (list: N[]) => {
    for (const st of list) statement(st, false);
  };
  /** if・for などの中身が { } でなければ、記録を足せるように { } で囲む */
  const body = (st: N, head: (() => string) | null) => {
    if (!st) return;
    if (st.type === "BlockStatement") {
      if (head) add(st.start + 1, head(), 5);
      statementList(st.body);
      return;
    }
    if (st.type === "EmptyStatement" || st.type === "FunctionDeclaration" || st.type === "ClassDeclaration") return;
    add(st.start, "{" + (head ? head() : ""), -200);
    statement(st, false);
    add(st.end, "}", 50);
  };
  /** 文の前に「使っている値」の記録（ラベルのついた文の前には置けない） */
  const before = (st: N, expr: N, labeled: boolean) => {
    if (labeled || !expr) return;
    const reads: Target[] = [];
    readsIn(expr, reads);
    const u = unique(reads);
    if (u.length) add(st.start, rec(L(st.start), "r", u, true), 20);
  };

  const statement = (st: N, labeled: boolean) => {
    if (!st) return;
    switch (st.type) {
      case "VariableDeclaration": {
        const ts: Target[] = [];
        for (const d of st.declarations) {
          if (!d.init || VALUE_LESS.has(d.init.type)) continue;
          // const fs = require("fs") は記録しない
          if (d.init.type === "CallExpression" && d.init.callee.type === "Identifier" && d.init.callee.name === "require") continue;
          patternTargets(d.id, ts);
        }
        const u = unique(ts);
        if (u.length) add(st.end, ";" + rec(L(st.start), "c", u), 0);
        return;
      }
      case "ExpressionStatement": {
        if (st.directive) return;
        const ts: Target[] = [];
        changedBy(st.expression, ts);
        let u = unique(ts);
        if (u.length) add(st.end, ";" + rec(L(st.start), "c", u), 0);
        else {
          const reads: Target[] = [];
          readsIn(st.expression, reads);
          u = unique(reads);
          if (u.length) add(st.end, ";" + rec(L(st.start), "r", u), 0);
        }
        return;
      }
      case "ReturnStatement":
      case "ThrowStatement":
        before(st, st.argument, labeled);
        return;
      case "IfStatement":
        before(st, st.test, labeled);
        body(st.consequent, null);
        if (st.alternate) body(st.alternate, null);
        return;
      case "ForStatement": {
        const ts: Target[] = [];
        if (st.init?.type === "VariableDeclaration") for (const d of st.init.declarations) patternTargets(d.id, ts);
        else if (st.init) changedBy(st.init, ts);
        const u = unique(ts);
        const line = L(st.start);
        body(st.body, u.length ? () => rec(line, "c", u, true) : null);
        return;
      }
      case "ForInStatement":
      case "ForOfStatement": {
        const ts: Target[] = [];
        if (st.left.type === "VariableDeclaration") for (const d of st.left.declarations) patternTargets(d.id, ts);
        else patternTargets(st.left, ts);
        const u = unique(ts);
        const line = L(st.start);
        body(st.body, u.length ? () => rec(line, "c", u, true) : null);
        return;
      }
      case "WhileStatement": {
        const reads: Target[] = [];
        readsIn(st.test, reads);
        const u = unique(reads);
        const line = L(st.start);
        body(st.body, u.length ? () => rec(line, "r", u, true) : null);
        return;
      }
      case "DoWhileStatement":
        body(st.body, null);
        return;
      case "BlockStatement":
        statementList(st.body);
        return;
      case "LabeledStatement":
        statement(st.body, true);
        return;
      case "SwitchStatement":
        before(st, st.discriminant, labeled);
        for (const c of st.cases) statementList(c.consequent);
        return;
      case "TryStatement":
        statementList(st.block.body);
        if (st.handler) {
          const ts: Target[] = [];
          if (st.handler.param) patternTargets(st.handler.param, ts);
          const u = unique(ts);
          if (u.length) add(st.handler.body.start + 1, rec(L(st.handler.start), "c", u, true), 5);
          statementList(st.handler.body.body);
        }
        if (st.finalizer) statementList(st.finalizer.body);
        return;
      case "ExportNamedDeclaration":
        if (st.declaration?.type === "VariableDeclaration") statement({ ...st.declaration, end: st.end }, false);
        return;
    }
  };

  // ── 関数（引数）・呼び出し（戻り値）・console（出力）は、ファイル全体から
  // console という名前を自分で作っているところ（function f(console) など）の console は置きかえない
  const consoleShadowed = (id: N) => !!refAt.get(id.start)?.decl;
  // 置きかえ（console → __azCon(行)）は、同じ位置に足すものより先に当てる（足すものはその左に入る）
  const REPLACE = 2_000_000_000;
  walk(ast, (n, parent) => {
    if (n.type === "StaticBlock") {
      statementList(n.body);
      return;
    }
    if (FN_SET.has(n.type)) {
      if (n.body.type === "BlockStatement") statementList(n.body.body);
      const ts: Target[] = [];
      for (const p of n.params) patternTargets(p, ts);
      const u = unique(ts);
      if (n.body.type === "BlockStatement") {
        if (!u.length) return;
        // "use strict" などの指令は先頭のままにする
        let at = n.body.start + 1;
        for (const s of n.body.body) {
          if (s.type === "ExpressionStatement" && s.directive) at = s.end;
          else break;
        }
        add(at, rec(L(n.params[0].start), "c", u, true), 5);
      } else {
        // x => x * 2 は「(引数の記録, 中身)」にする。中身で値を変えるとき（x => total += x）は、そのあとの値も
        const ch: Target[] = [];
        changedBy(n.body, ch);
        const cu = unique(ch);
        if (!u.length && !cu.length) return;
        const head = u.length ? rec(L(n.params[0].start), "c", u, true).replace(/;$/, "") + "," : "";
        // 中身は ( ) で包む（(a++, a * 10) のような , の式も 1 つの値として渡すため）
        if (cu.length) {
          const names = cu.map((t) => t.name);
          points++;
          add(n.body.start, `(${head}__azK((`, 15);
          add(n.body.end, `),${L(n.body.start)},${JSON.stringify(names)},()=>[${names.join(",")}]))`, -500);
        } else {
          add(n.body.start, `(${head}(`, 15);
          add(n.body.end, "))", -500);
        }
      }
      return;
    }
    if (n.type === "MemberExpression" && !n.computed && parent?.type === "CallExpression" && parent.callee === n) {
      // console.log(…) → __azCon(行).log(…)
      if (n.object.type === "Identifier" && n.object.name === "console" && !consoleShadowed(n.object) && n.property.type === "Identifier" && CONSOLE.has(n.property.name)) {
        edits.push({ pos: n.object.start, end: n.object.end, text: `__azCon(${L(n.start)})`, rank: REPLACE });
        return;
      }
      // process.stdout.write(…)
      const o = n.object;
      if (n.property.name === "write" && o.type === "MemberExpression" && !o.computed && o.object.type === "Identifier" && o.object.name === "process" && o.property.name === "stdout") {
        edits.push({ pos: o.start, end: o.end, text: `__azOut(${L(n.start)})`, rank: REPLACE });
        return;
      }
    }
    if (n.type === "AwaitExpression" && n.argument?.type === "CallExpression" && parent && parent.type !== "ExpressionStatement" && parent.type !== "ChainExpression") {
      const label = callLabel(src, n);
      add(n.start, `__azC(${L(n.start)},${JSON.stringify(label)},`, 1000000 - (n.end - n.start));
      add(n.end, ")", -1000000 + (n.end - n.start));
      return;
    }
    if (n.type === "CallExpression") {
      if (!parent) return;
      // 結果を使っていない呼び出し（文そのもの）は記録しない
      const outer = parent.type === "ChainExpression" ? parentOf.get(parent) : parent;
      if (!outer || outer.type === "ExpressionStatement" || outer.type === "AwaitExpression") return;
      const c = n.callee;
      if (c.type === "Super" || FN_SET.has(c.type)) return;
      if (c.type === "Identifier" && (c.name === "require" || c.name.startsWith("__az"))) return;
      if (c.type === "MemberExpression" && c.object.type === "Identifier" && c.object.name === "console") return;
      // タイマー・イベントの登録などは、戻り値を見ても意味がない
      const callee = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed ? c.property.name : "";
      if (NO_RETURN.has(callee)) return;
      if (n.optional) return;
      // a?.b().c のように ?. のつながりの途中にあるものは包めない
      if (parent.type !== "ChainExpression" && hasOptionalInside(c)) return;
      const label = callLabel(src, n);
      add(n.start, `__azC(${L(n.start)},${JSON.stringify(label)},`, 1000000 - (n.end - n.start));
      add(n.end, ")", -1000000 + (n.end - n.start));
    }
  });

  statementList(ast.body);
  if (!points && !edits.some((e) => /^__az(Con|Out|C)\(/.test(e.text))) return null;

  // 記録の準備（最初の文の前。"use strict" などの指令のあと）
  let first = ast.body[0].start;
  for (const s of ast.body) {
    if (s.type === "ExpressionStatement" && s.directive) first = s.end;
    else break;
  }
  const isModule = module || !!opts.forceModule;
  add(first, (opts.target === "node" && isModule ? `import * as __azFsM from "node:fs";` : "") + "__azS();", -10_000_000);
  if (opts.target === "worker") add(0, "__azGuard();", -100_000_000);

  // 後ろから当てる（同じ位置は rank の小さいものが左に）
  edits.sort((a, b) => b.pos - a.pos || b.rank - a.rank);
  let code = src;
  const colMap: Record<number, [number, number][]> = {};
  for (const e of edits) {
    code = code.slice(0, e.pos) + e.text + code.slice(e.end);
    const line = L(e.pos);
    const col = e.pos - lineStarts[line - 1];
    const len = e.text.length - (e.end - e.pos);
    const list = (colMap[line] ??= []);
    const same = list.find((x) => x[0] === col);
    if (same) same[1] += len;
    else list.push([col, len]);
  }
  for (const k of Object.keys(colMap)) colMap[Number(k)].sort((a, b) => a[0] - b[0]);
  const ropts = { max: opts.max ?? JS_TRACE_MAX, lines: lineStarts.length, colMap };
  const tail = opts.target === "node" ? nodeRuntime(opts.logPath ?? "values.log", ropts) : opts.target === "page" ? pageRuntime(ropts) : workerRuntime(ropts);
  code += `\n${tail}`;
  // 裏で動かすとき：最後まで来たら（タイマーが全部終わったら）知らせる
  if (opts.target === "worker") code += "\n__azDone();\n";
  // 念のため、足したあとのコードが読めるか確かめる（読めなければ使わない）
  if (!parseJs(code).ok) return null;
  return { code, points, module: isModule, lines: lineStarts.length, colMap };
}

/** 動かしたコードの列（1 から）→ 元のコードの列（1 から）。ランタイムの __azCol と同じ */
export function mapColumn(colMap: Record<number, [number, number][]>, line: number, col: number): number {
  const ins = colMap[line];
  if (!ins) return col;
  const c = col - 1;
  let added = 0;
  for (const [at, len] of ins) {
    const s = at + added;
    if (c < s) break;
    if (c < s + len) return at + 1;
    added += len;
  }
  return Math.max(1, c - added + 1);
}

/** 呼び出しの見出し（長いものは短く、改行はつめる） */
function callLabel(src: string, n: N): string {
  let s = src.slice(n.start, n.end).replace(/\s+/g, " ");
  if (s.length > 40) {
    const open = s.indexOf("(");
    s = open > 0 && open < 32 ? s.slice(0, open) + "(…)" : s.slice(0, 38) + "…";
  }
  return s;
}

function hasOptionalInside(n: N): boolean {
  let x = n;
  while (x) {
    if (x.optional) return true;
    if (x.type === "MemberExpression") x = x.object;
    else if (x.type === "CallExpression") x = x.callee;
    else break;
  }
  return false;
}
