// JavaScript を本物の文法（acorn）で読み、名前がどこで作られ、どこで使われているかを調べる。
// - 文法のまちがい（場所とメッセージ）
// - まだ作っていない名前・const の変えすぎ・作る前に使っている名前（let / const / class）
// 画面に依存しないので、node からそのまま試せる
import { Parser, type Options } from "acorn";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

export interface JsComment {
  value: string;
  start: number;
  end: number;
  block: boolean;
}

export interface JsParsed {
  ast: N;
  /** import / export を使っている（モジュールとして読んだ） */
  module: boolean;
  comments: JsComment[];
}

export interface JsSyntaxError {
  /** 文字の位置（0 から） */
  pos: number;
  /** acorn の英語のメッセージ（場所の (1:2) は外したもの） */
  message: string;
}

/** import / export / import.meta を使っているか（モジュールとして読む） */
const MODULE_SYNTAX = /(^|[\n;}])[ \t]*(import[ \t]*[\w*{"'$]|export[ \t]+|export[ \t]*\{)|\bimport\.meta\b/;

function parseAs(text: string, module: boolean, comments: JsComment[]): N {
  const opts: Options = {
    ecmaVersion: "latest",
    sourceType: module ? "module" : "script",
    allowHashBang: true,
    allowReturnOutsideFunction: false,
    onComment: (block, value, start, end) => {
      comments.push({ value, start, end, block });
    },
  };
  return Parser.parse(text, opts);
}

/** 読む。まちがいがあれば、最初の 1 つを返す */
export function parseJs(text: string): { ok: true; parsed: JsParsed } | { ok: false; error: JsSyntaxError } {
  const attempt = (module: boolean): { ok: true; parsed: JsParsed } | { ok: false; error: JsSyntaxError } => {
    const comments: JsComment[] = [];
    try {
      const ast = parseAs(text, module, comments);
      return { ok: true, parsed: { ast, module, comments } };
    } catch (e) {
      const err = e as { pos?: number; message?: string };
      const message = String(err.message ?? e).replace(/\s*\(\d+:\d+\)\s*$/, "");
      return { ok: false, error: { pos: typeof err.pos === "number" ? err.pos : 0, message } };
    }
  };
  if (MODULE_SYNTAX.test(text)) return attempt(true);
  const script = attempt(false);
  if (script.ok) return script;
  // スクリプトとして読めないときは、モジュールとしても読んでみる（いちばん上の await・import.meta）。
  // await の付け忘れは、モジュールとして読んだほうが「async がない」とはっきりわかる
  if (/\bawait\b|import\.meta|'import' and 'export'/.test(text + script.error.message)) {
    const mod = attempt(true);
    if (mod.ok) return mod;
    if (/await/.test(mod.error.message)) return mod;
  }
  return script;
}

// ───────── 名前の場所

export type DeclKind = "var" | "let" | "const" | "function" | "class" | "param" | "import" | "catch" | "implicit";

export interface Decl {
  name: string;
  kind: DeclKind;
  /** 名前の場所 */
  start: number;
  end: number;
  /** 値が入る（使えるようになる）場所。let・const・class はここより前で使うとエラー */
  readyAt: number;
  /** const の宣言（let に直すときに使う）の「const」の場所 */
  keywordStart?: number;
  /** 関数・クラスの中身（呼び出し方を見るため） */
  node?: N;
  /** 初期値（型の見当に使う） */
  init?: N;
  /** 作った場所の、いちばん近い関数（作る前に使っているかの判断に使う） */
  fnNode?: N | null;
  used: boolean;
}

interface Scope {
  kind: "global" | "function" | "block" | "class" | "catch";
  parent: Scope | null;
  vars: Map<string, Decl>;
  /** var・function の行き先（いちばん近い関数かファイル） */
  fn: Scope;
  /** 関数の始まり（作る前に使っているかの判断で、別の関数の中かを見る） */
  fnNode: N | null;
}

export interface Ref {
  name: string;
  start: number;
  end: number;
  /** 値を入れている（= ・++ など） */
  write: boolean;
  /** typeof x（作っていなくてもエラーにならない） */
  typeofOnly: boolean;
  /** 見つかった作った場所（なければ null） */
  decl: Decl | null;
  /** その参照がある、いちばん近い関数 */
  fnNode: N | null;
  /** new X() の X */
  isNew: boolean;
  /** X() と呼んでいる */
  isCall: boolean;
  /** 書いている場所の上の node（親） */
  parent: N | null;
}

export interface ScopeResult {
  refs: Ref[];
  decls: Decl[];
  /** ファイルの中で作っている名前（すべての場所） */
  names: Set<string>;
  /** オブジェクトのキー・クラスのメンバー・this.x = のように、このファイルで作っているプロパティの名前 */
  props: Set<string>;
}

function walkPattern(p: N, cb: (id: N) => void) {
  if (!p) return;
  switch (p.type) {
    case "Identifier":
      cb(p);
      break;
    case "ObjectPattern":
      for (const prop of p.properties) walkPattern(prop.type === "RestElement" ? prop.argument : prop.value, cb);
      break;
    case "ArrayPattern":
      for (const el of p.elements) if (el) walkPattern(el, cb);
      break;
    case "RestElement":
      walkPattern(p.argument, cb);
      break;
    case "AssignmentPattern":
      walkPattern(p.left, cb);
      break;
  }
}

/** パターンの中の初期値（{ a = f() } の f()）。名前ではなく式として読む */
function patternDefaults(p: N, cb: (expr: N) => void) {
  if (!p) return;
  switch (p.type) {
    case "ObjectPattern":
      for (const prop of p.properties) {
        if (prop.type === "RestElement") patternDefaults(prop.argument, cb);
        else {
          if (prop.computed) cb(prop.key);
          patternDefaults(prop.value, cb);
        }
      }
      break;
    case "ArrayPattern":
      for (const el of p.elements) if (el) patternDefaults(el, cb);
      break;
    case "RestElement":
      patternDefaults(p.argument, cb);
      break;
    case "AssignmentPattern":
      cb(p.right);
      patternDefaults(p.left, cb);
      break;
    case "MemberExpression":
      cb(p);
      break;
  }
}

const FN_TYPES = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

/** 名前を作っている場所と、使っている場所を集める */
export function analyzeScopes(ast: N, module: boolean): ScopeResult {
  const global: Scope = { kind: "global", parent: null, vars: new Map(), fn: null as unknown as Scope, fnNode: null };
  global.fn = global;
  const decls: Decl[] = [];
  const names = new Set<string>();
  const props = new Set<string>();
  const scopeOf = new Map<N, Scope>();

  const declare = (scope: Scope, id: N, kind: DeclKind, readyAt: number, extra: Partial<Decl> = {}) => {
    if (!id || id.type !== "Identifier") return;
    const target = kind === "var" || (kind === "function" && scope.kind !== "block") ? scope.fn : scope;
    // 同じ名前の var・function はまとめる（あとの宣言は使わない）
    if (target.vars.has(id.name)) return;
    const d: Decl = { name: id.name, kind, start: id.start, end: id.end, readyAt, fnNode: target.fnNode, used: false, ...extra };
    target.vars.set(id.name, d);
    decls.push(d);
    names.add(id.name);
  };

  const newScope = (kind: Scope["kind"], parent: Scope, fnNode: N | null): Scope => {
    const s: Scope = { kind, parent, vars: new Map(), fn: null as unknown as Scope, fnNode };
    s.fn = kind === "function" ? s : parent.fn;
    if (kind !== "function") s.fnNode = parent.fnNode;
    return s;
  };

  // ── 1 回目：作っている名前をスコープに入れる
  const hoistVars = (node: N, scope: Scope) => {
    // ブロックの中の var も、関数の頭まで持ち上げる
    const visit = (n: N) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        n.forEach(visit);
        return;
      }
      if (FN_TYPES.has(n.type) || n.type === "ClassDeclaration" || n.type === "ClassExpression") return;
      if (n.type === "VariableDeclaration" && n.kind === "var") {
        for (const d of n.declarations) walkPattern(d.id, (id) => declare(scope, id, "var", -1, { keywordStart: n.start, init: d.init ?? undefined }));
      }
      for (const key of Object.keys(n)) {
        if (key === "type" || key === "start" || key === "end" || key === "loc") continue;
        const v = n[key];
        if (v && typeof v === "object") visit(v);
      }
    };
    visit(node);
  };

  const declareBlock = (body: N[], scope: Scope) => {
    for (const st of body) {
      if (!st) continue;
      const s = st.type === "ExportNamedDeclaration" || st.type === "ExportDefaultDeclaration" ? st.declaration : st;
      if (!s) {
        continue;
      }
      if (s.type === "VariableDeclaration" && s.kind !== "var") {
        for (const d of s.declarations) {
          walkPattern(d.id, (id) => declare(scope, id, s.kind === "const" ? "const" : "let", d.end, { keywordStart: s.start, init: d.init ?? undefined }));
        }
      } else if (s.type === "FunctionDeclaration" && s.id) {
        declare(scope, s.id, "function", -1, { node: s });
        // { } の中の function は、モジュールでなければ外からも使える（古い書き方との互換）
        if (!module && scope.kind === "block") declare(scope.fn, s.id, "function", -1, { node: s });
      } else if (s.type === "ClassDeclaration" && s.id) {
        declare(scope, s.id, "class", s.end, { node: s });
      }
      if (st.type === "ImportDeclaration") {
        for (const sp of st.specifiers) declare(scope, sp.local, "import", -1, { node: st });
      }
    }
  };

  // ── 2 回目：使っている場所を調べる
  const refs: Ref[] = [];
  const lookup = (scope: Scope, name: string): Decl | null => {
    for (let s: Scope | null = scope; s; s = s.parent) {
      const d = s.vars.get(name);
      if (d) return d;
    }
    return null;
  };
  const addRef = (scope: Scope, id: N, extra: Partial<Ref> = {}) => {
    const decl = lookup(scope, id.name);
    if (decl && !extra.write) decl.used = true;
    refs.push({ name: id.name, start: id.start, end: id.end, write: false, typeofOnly: false, decl, fnNode: scope.fnNode, isNew: false, isCall: false, parent: null, ...extra });
  };

  const expr = (n: N, scope: Scope, parent: N | null = null): void => {
    if (!n) return;
    switch (n.type) {
      case "Identifier":
        addRef(scope, n, { parent });
        return;
      case "Literal":
      case "ThisExpression":
      case "Super":
      case "MetaProperty":
      case "TemplateElement":
      case "PrivateIdentifier":
        return;
      case "MemberExpression":
        expr(n.object, scope, n);
        if (n.computed) expr(n.property, scope, n);
        return;
      case "ChainExpression":
        expr(n.expression, scope, n);
        return;
      case "CallExpression":
        if (n.callee.type === "Identifier") addRef(scope, n.callee, { isCall: true, parent: n });
        else expr(n.callee, scope, n);
        for (const a of n.arguments) expr(a, scope, n);
        return;
      case "NewExpression":
        if (n.callee.type === "Identifier") addRef(scope, n.callee, { isNew: true, parent: n });
        else expr(n.callee, scope, n);
        for (const a of n.arguments) expr(a, scope, n);
        return;
      case "UnaryExpression":
        if (n.operator === "typeof" && n.argument.type === "Identifier") addRef(scope, n.argument, { typeofOnly: true, parent: n });
        else expr(n.argument, scope, n);
        return;
      case "UpdateExpression":
        if (n.argument.type === "Identifier") addRef(scope, n.argument, { write: true, parent: n });
        else expr(n.argument, scope, n);
        return;
      case "AssignmentExpression":
        if (n.left.type === "Identifier") {
          addRef(scope, n.left, { write: true, parent: n });
          // a += 1 は読んでもいる
          if (n.operator !== "=") {
            const d = lookup(scope, n.left.name);
            if (d) d.used = true;
          }
        } else if (n.left.type === "MemberExpression") {
          expr(n.left, scope, n);
          if (!n.left.computed && n.left.object.type === "ThisExpression" && n.left.property.type === "Identifier") props.add(n.left.property.name);
        } else {
          walkPattern(n.left, (id) => addRef(scope, id, { write: true, parent: n }));
          patternDefaults(n.left, (e) => expr(e, scope, n));
        }
        expr(n.right, scope, n);
        return;
      case "ObjectExpression":
        for (const p of n.properties) {
          if (p.type === "SpreadElement") expr(p.argument, scope, n);
          else {
            if (p.computed) expr(p.key, scope, p);
            else if (p.key.type === "Identifier") props.add(p.key.name);
            else if (p.key.type === "Literal") props.add(String(p.key.value));
            expr(p.value, scope, p);
          }
        }
        return;
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        fn(n, scope);
        return;
      case "ClassExpression":
        cls(n, scope);
        return;
      case "TaggedTemplateExpression":
        expr(n.tag, scope, n);
        expr(n.quasi, scope, n);
        return;
      default:
        for (const key of Object.keys(n)) {
          if (key === "type" || key === "start" || key === "end" || key === "loc") continue;
          const v = n[key];
          if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && expr(x, scope, n));
          else if (v && typeof v === "object" && typeof v.type === "string") expr(v, scope, n);
        }
    }
  };

  const fn = (n: N, scope: Scope) => {
    const s = newScope("function", scope, n);
    scopeOf.set(n, s);
    // 名前つきの関数式は、自分の名前を中で使える
    if (n.type === "FunctionExpression" && n.id) declare(s, n.id, "function", -1, { node: n });
    // function の中では arguments が使える（アロー関数は外の arguments）
    if (n.type !== "ArrowFunctionExpression") s.vars.set("arguments", { name: "arguments", kind: "param", start: -1, end: -1, readyAt: -1, used: true });
    for (const p of n.params) walkPattern(p, (id) => declare(s, id, "param", -1));
    for (const p of n.params) patternDefaults(p, (e) => expr(e, s, n));
    if (n.body.type === "BlockStatement") {
      hoistVars(n.body.body, s);
      declareBlock(n.body.body, s);
      for (const st of n.body.body) stmt(st, s);
    } else expr(n.body, s, n);
  };

  const cls = (n: N, scope: Scope) => {
    if (n.superClass) expr(n.superClass, scope, n);
    const s = newScope("class", scope, scope.fnNode);
    if (n.type === "ClassExpression" && n.id) declare(s, n.id, "class", -1, { node: n });
    for (const m of n.body.body) {
      if (m.type === "StaticBlock") {
        const b = newScope("function", s, m);
        hoistVars(m.body, b);
        declareBlock(m.body, b);
        for (const st of m.body) stmt(st, b);
        continue;
      }
      if (m.computed) expr(m.key, s, m);
      else if (m.key?.type === "Identifier") props.add(m.key.name);
      if (m.type === "MethodDefinition") fn(m.value, s);
      else if (m.type === "PropertyDefinition" && m.value) {
        // フィールドの初期値は、メソッドと同じように後で動く
        const f = newScope("function", s, m);
        expr(m.value, f, m);
      }
    }
  };

  const block = (body: N[], scope: Scope, kind: Scope["kind"] = "block") => {
    const s = newScope(kind, scope, scope.fnNode);
    declareBlock(body, s);
    for (const st of body) stmt(st, s);
    return s;
  };

  const stmt = (n: N, scope: Scope): void => {
    if (!n) return;
    switch (n.type) {
      case "ExpressionStatement":
        expr(n.expression, scope, n);
        return;
      case "VariableDeclaration":
        for (const d of n.declarations) {
          patternDefaults(d.id, (e) => expr(e, scope, d));
          if (d.init) expr(d.init, scope, d);
          // var x = …（宣言しなおし）は値を入れている
          if (n.kind === "var" && d.init) walkPattern(d.id, (id) => refs.push({ name: id.name, start: id.start, end: id.end, write: true, typeofOnly: false, decl: lookup(scope, id.name), fnNode: scope.fnNode, isNew: false, isCall: false, parent: d }));
        }
        return;
      case "FunctionDeclaration":
        fn(n, scope);
        return;
      case "ClassDeclaration":
        cls(n, scope);
        return;
      case "BlockStatement":
        block(n.body, scope);
        return;
      case "StaticBlock":
        block(n.body, scope);
        return;
      case "IfStatement":
        expr(n.test, scope, n);
        stmt(n.consequent, scope);
        stmt(n.alternate, scope);
        return;
      case "ForStatement": {
        const s = newScope("block", scope, scope.fnNode);
        if (n.init?.type === "VariableDeclaration") {
          if (n.init.kind !== "var") declareBlock([n.init], s);
          stmt(n.init, s);
        } else if (n.init) expr(n.init, s, n);
        if (n.test) expr(n.test, s, n);
        if (n.update) expr(n.update, s, n);
        stmt(n.body, s);
        return;
      }
      case "ForInStatement":
      case "ForOfStatement": {
        const s = newScope("block", scope, scope.fnNode);
        if (n.left.type === "VariableDeclaration") {
          if (n.left.kind !== "var") {
            // for (const x of …) の x は、くり返しごとに入る
            for (const d of n.left.declarations) walkPattern(d.id, (id) => declare(s, id, n.left.kind === "const" ? "const" : "let", n.left.end, { keywordStart: n.left.start }));
          } else for (const d of n.left.declarations) walkPattern(d.id, (id) => refs.push({ name: id.name, start: id.start, end: id.end, write: true, typeofOnly: false, decl: lookup(s, id.name), fnNode: s.fnNode, isNew: false, isCall: false, parent: n }));
        } else if (n.left.type === "Identifier") addRef(s, n.left, { write: true, parent: n });
        else {
          walkPattern(n.left, (id) => addRef(s, id, { write: true, parent: n }));
          patternDefaults(n.left, (e) => expr(e, s, n));
        }
        expr(n.right, scope, n);
        stmt(n.body, s);
        return;
      }
      case "WhileStatement":
      case "DoWhileStatement":
        expr(n.test, scope, n);
        stmt(n.body, scope);
        return;
      case "ReturnStatement":
      case "ThrowStatement":
        if (n.argument) expr(n.argument, scope, n);
        return;
      case "SwitchStatement": {
        expr(n.discriminant, scope, n);
        const s = newScope("block", scope, scope.fnNode);
        const all = n.cases.flatMap((c: N) => c.consequent);
        declareBlock(all, s);
        for (const c of n.cases) {
          if (c.test) expr(c.test, s, c);
          for (const st of c.consequent) stmt(st, s);
        }
        return;
      }
      case "TryStatement": {
        block(n.block.body, scope);
        if (n.handler) {
          const s = newScope("catch", scope, scope.fnNode);
          if (n.handler.param) {
            walkPattern(n.handler.param, (id) => declare(s, id, "catch", -1));
            patternDefaults(n.handler.param, (e) => expr(e, s, n.handler));
          }
          block(n.handler.body.body, s);
        }
        if (n.finalizer) block(n.finalizer.body, scope);
        return;
      }
      case "LabeledStatement":
        stmt(n.body, scope);
        return;
      case "WithStatement":
        expr(n.object, scope, n);
        stmt(n.body, scope);
        return;
      case "ExportNamedDeclaration":
        if (n.declaration) stmt(n.declaration, scope);
        else if (!n.source) for (const sp of n.specifiers) if (sp.local.type === "Identifier") addRef(scope, sp.local, { parent: n });
        return;
      case "ExportDefaultDeclaration":
        if (n.declaration.type === "FunctionDeclaration" || n.declaration.type === "ClassDeclaration") stmt(n.declaration, scope);
        else expr(n.declaration, scope, n);
        return;
      case "ImportDeclaration":
      case "ExportAllDeclaration":
      case "EmptyStatement":
      case "DebuggerStatement":
      case "BreakStatement":
      case "ContinueStatement":
        return;
      default:
        expr(n, scope, null);
    }
  };

  const body = ast.body as N[];
  hoistVars(body, global);
  declareBlock(body, global);
  for (const st of body) stmt(st, global);
  return { refs, decls, names, props };
}

// ───────── 調べるための小さな道具

/** node の中を全部たどる（親もわかる） */
export function walk(node: N, enter: (n: N, parent: N | null) => void, parent: N | null = null) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const x of node) walk(x, enter, parent);
    return;
  }
  if (typeof node.type !== "string") return;
  enter(node, parent);
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "start" || key === "end" || key === "loc") continue;
    const v = node[key];
    if (v && typeof v === "object") walk(v, enter, node);
  }
}

/** 文字の位置 → 行（1 から）と列（0 から） */
export function lineColOf(text: string, pos: number): { line: number; col: number } {
  let line = 1;
  let last = 0;
  for (let i = 0; i < pos && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      last = i + 1;
    }
  }
  return { line, col: pos - last };
}
