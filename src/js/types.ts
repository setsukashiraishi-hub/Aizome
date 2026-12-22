// JavaScript の式が「何の型か」を、書き方からだいたい決める（候補の一覧・説明・チェックに使う）。
// 例：[1, 2] → Array、"a" → String、document.getElementById(…) → Element、new Map() → Map、
//     arr.map(…) → Array、await fetch(…) → Response、const x = prompt(…) の x → String
import { JS_API, NODE_MODULES, STATIC_OBJECTS } from "./apiData";
import type { Decl } from "./analyze";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** クラス：Class:名前（このファイルで作ったクラスの中身を出す） */
export type JsType = string;

const NEW_TYPES: Record<string, string> = {
  Map: "Map",
  Set: "Set",
  WeakMap: "Map",
  WeakSet: "Set",
  Date: "Date",
  Promise: "Promise",
  URL: "URL",
  URLSearchParams: "URLSearchParams",
  FormData: "FormData",
  RegExp: "RegExp",
  Array: "Array",
  String: "String",
  Number: "Number",
  Boolean: "Boolean",
  Object: "Object",
  Error: "Error",
  TypeError: "Error",
  RangeError: "Error",
  SyntaxError: "Error",
  ReferenceError: "Error",
  Audio: "Element",
  Image: "Element",
  Function: "Function",
};

/** await したときの中身（fetch(…) → Response） */
const AWAITED: Record<string, string> = { "Global.fetch": "Response", "Response.text": "String", "Response.json": "Any", "Element.play": "Void" };

/** イベントの名前（どれでも Event の表を使う） */
const LISTEN_METHODS = new Set(["addEventListener", "on", "once"]);

export interface TypeContext {
  /** 名前 → その名前を作った場所（いちばん近いもの） */
  declOf: (name: string, at: number) => Decl | null;
  /** このファイルで作ったクラス（名前 → class の node） */
  classes: Map<string, N>;
  /** 関数の引数の型（すでにわかっているもの） */
  params?: Map<N, string>;
}

function staticTable(name: string): string | null {
  return STATIC_OBJECTS[name] ?? null;
}

/** メソッドの戻り値・プロパティの型 */
function memberType(objType: string | null, prop: string): string | null {
  if (!objType) return null;
  if (objType.startsWith("Class:")) return null;
  const m = JS_API.get(objType)?.get(prop);
  if (!m?.ret || m.ret === "Void" || m.ret === "Any") return null;
  return m.ret;
}

/** 式の型（わからなければ null） */
export function typeOf(node: N, ctx: TypeContext, depth = 0): JsType | null {
  if (!node || depth > 6) return null;
  switch (node.type) {
    case "Literal":
      if (node.regex) return "RegExp";
      if (typeof node.value === "string") return "String";
      if (typeof node.value === "number" || typeof node.value === "bigint") return "Number";
      if (typeof node.value === "boolean") return "Boolean";
      return null;
    case "TemplateLiteral":
      return "String";
    case "ArrayExpression":
      return "Array";
    case "ObjectExpression":
      return "Object";
    case "FunctionExpression":
    case "ArrowFunctionExpression":
      return "Function";
    case "ParenthesizedExpression":
    case "ChainExpression":
      return typeOf(node.expression, ctx, depth + 1);
    case "NewExpression": {
      if (node.callee.type !== "Identifier") return null;
      const n = node.callee.name;
      if (NEW_TYPES[n]) return NEW_TYPES[n];
      if (ctx.classes.has(n)) return `Class:${n}`;
      return null;
    }
    case "AwaitExpression": {
      const a = node.argument;
      if (a?.type === "CallExpression") {
        const key = calleeKey(a.callee, ctx, depth);
        if (key && AWAITED[key]) return AWAITED[key] === "Any" || AWAITED[key] === "Void" ? null : AWAITED[key];
      }
      const t = typeOf(a, ctx, depth + 1);
      return t === "Promise" ? null : t;
    }
    case "CallExpression": {
      const c = node.callee;
      if (c.type === "Identifier") {
        if (c.name === "require" && node.arguments[0]?.type === "Literal") return NODE_MODULES[String(node.arguments[0].value)] ?? null;
        const g = JS_API.get("Global")?.get(c.name);
        if (g?.ret && g.ret !== "Void" && g.ret !== "Any") return g.ret;
        return null;
      }
      if (c.type === "MemberExpression" && !c.computed && c.property.type === "Identifier") {
        // canvas.getContext("2d") は、canvas がどこから来たかわからなくても 2D の描画
        if (c.property.name === "getContext" && node.arguments[0]?.type === "Literal" && node.arguments[0].value === "2d") return "Context2D";
        const objT = objectType(c.object, ctx, depth);
        return memberType(objT, c.property.name);
      }
      return null;
    }
    case "MemberExpression": {
      if (node.computed) {
        // arr[0] のような番号：配列の中身はわからない。文字の [i] は文字
        const objT = typeOf(node.object, ctx, depth + 1);
        return objT === "String" ? "String" : null;
      }
      if (node.property.type !== "Identifier") return null;
      return memberType(objectType(node.object, ctx, depth), node.property.name);
    }
    case "Identifier": {
      const d = ctx.declOf(node.name, node.start);
      if (!d) return staticTable(node.name);
      if (d.kind === "class") return `Class:${d.name}`;
      if (d.kind === "param") return ctx.params?.get(d) ?? null;
      if (d.kind === "import" && d.node?.source) return NODE_MODULES[String(d.node.source.value)] ?? null;
      if (d.init) return typeOf(d.init, ctx, depth + 1);
      return null;
    }
    case "BinaryExpression": {
      if (["==", "===", "!=", "!==", "<", ">", "<=", ">=", "in", "instanceof"].includes(node.operator)) return "Boolean";
      if (node.operator === "+") {
        const l = typeOf(node.left, ctx, depth + 1);
        const r = typeOf(node.right, ctx, depth + 1);
        if (l === "String" || r === "String") return "String";
        if (l === "Number" && r === "Number") return "Number";
        return null;
      }
      return "Number";
    }
    case "UnaryExpression":
      if (node.operator === "!") return "Boolean";
      if (node.operator === "typeof") return "String";
      if (node.operator === "-" || node.operator === "+" || node.operator === "~") return "Number";
      return null;
    case "UpdateExpression":
      return "Number";
    case "LogicalExpression": {
      const l = typeOf(node.left, ctx, depth + 1);
      const r = typeOf(node.right, ctx, depth + 1);
      return l && l === r ? l : (l ?? r);
    }
    case "ConditionalExpression": {
      const a = typeOf(node.consequent, ctx, depth + 1);
      const b = typeOf(node.alternate, ctx, depth + 1);
      return a && a === b ? a : null;
    }
    case "AssignmentExpression":
      return typeOf(node.right, ctx, depth + 1);
    case "SequenceExpression":
      return typeOf(node.expressions[node.expressions.length - 1], ctx, depth + 1);
    default:
      return null;
  }
}

/** オブジェクトの型（Math・document などは表の名前） */
function objectType(obj: N, ctx: TypeContext, depth: number): string | null {
  if (obj.type === "Identifier") {
    const d = ctx.declOf(obj.name, obj.start);
    if (!d) return staticTable(obj.name);
  }
  return typeOf(obj, ctx, depth + 1);
}

/** 呼んでいるものの名前（"Global.fetch"・"Response.json" のような形） */
function calleeKey(c: N, ctx: TypeContext, depth: number): string | null {
  if (c.type === "Identifier") return `Global.${c.name}`;
  if (c.type === "MemberExpression" && !c.computed && c.property.type === "Identifier") {
    const t = objectType(c.object, ctx, depth);
    return t ? `${t}.${c.property.name}` : null;
  }
  return null;
}

/**
 * 関数の引数の型を、使われ方から決める（ファイル全体を 1 回見る）
 * - el.addEventListener("click", (e) => …) の e → Event
 * - rl.on("line", (line) => …)・rl.question("…", (answer) => …) → String
 * - [1, 2].forEach((x) => …) の x → 中身が全部同じ型ならその型
 */
export function paramTypes(ast: N, ctx: TypeContext, decls: Decl[], walk: (n: N, enter: (n: N, p: N | null) => void) => void): Map<Decl, string> {
  const out = new Map<Decl, string>();
  const declAt = new Map<number, Decl>();
  for (const d of decls) if (d.kind === "param") declAt.set(d.start, d);
  const firstParam = (fn: N): Decl | null => {
    const p = fn?.params?.[0];
    return p?.type === "Identifier" ? (declAt.get(p.start) ?? null) : null;
  };
  walk(ast, (n) => {
    if (n.type !== "CallExpression" || n.callee.type !== "MemberExpression" || n.callee.computed) return;
    const m = n.callee.property.name;
    const args = n.arguments;
    const fnArg = args.find((a: N) => a.type === "ArrowFunctionExpression" || a.type === "FunctionExpression");
    if (!fnArg) return;
    const p = firstParam(fnArg);
    if (!p) return;
    if (LISTEN_METHODS.has(m) && args[0]?.type === "Literal") {
      const ev = String(args[0].value);
      if (m === "on" && (ev === "line" || ev === "data")) out.set(p, "String");
      else if (m === "addEventListener") out.set(p, "Event");
      return;
    }
    if (m === "question") {
      out.set(p, "String");
      return;
    }
    if (["forEach", "map", "filter", "find", "findIndex", "some", "every", "flatMap", "findLast"].includes(m)) {
      const arr = n.callee.object;
      let lit: N = arr;
      if (arr.type === "Identifier") lit = ctx.declOf(arr.name, arr.start)?.init ?? null;
      if (lit?.type === "ArrayExpression" && lit.elements.length) {
        const types = new Set(lit.elements.map((e: N) => (e ? typeOf(e, ctx) : null)));
        if (types.size === 1) {
          const only = [...types][0] as string | null;
          if (only) out.set(p, only);
        }
      }
      if (lit?.type === "CallExpression" && lit.callee.type === "MemberExpression" && /querySelectorAll|getElementsBy/.test(lit.callee.property?.name ?? "")) out.set(p, "Element");
    }
  });
  return out;
}

/** このファイルで作ったクラスのメンバー（メソッド・フィールド・this.x =） */
export function classMembers(cls: N): { name: string; method: boolean; params: string }[] {
  const out: { name: string; method: boolean; params: string }[] = [];
  const seen = new Set<string>();
  const add = (name: string, method: boolean, params = "") => {
    if (seen.has(name) || name === "constructor") return;
    seen.add(name);
    out.push({ name, method, params });
  };
  for (const m of cls.body.body) {
    if (m.key?.type !== "Identifier") continue;
    if (m.type === "MethodDefinition") {
      if (m.kind === "constructor") {
        // constructor の中の this.x = …
        const visit = (n: N) => {
          if (!n || typeof n !== "object") return;
          if (Array.isArray(n)) return n.forEach(visit);
          if (n.type === "AssignmentExpression" && n.left.type === "MemberExpression" && n.left.object.type === "ThisExpression" && n.left.property.type === "Identifier") add(n.left.property.name, false);
          for (const k of Object.keys(n)) if (k !== "type" && n[k] && typeof n[k] === "object") visit(n[k]);
        };
        visit(m.value.body);
        continue;
      }
      add(m.key.name, m.kind === "method", m.value.params.map((p: N) => (p.type === "Identifier" ? p.name : "…")).join(", "));
    } else if (m.type === "PropertyDefinition") add(m.key.name, false);
  }
  return out;
}
