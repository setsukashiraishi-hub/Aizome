// 同じフォルダのほかの .js や HTML の <script> で作っている名前を覚えておく。
// ブラウザでは、ページに読み込んだスクリプトどうしで名前を使い合えるので、
// それを「まだ作っていない名前」として知らせないようにする
import { Parser } from "acorn";
import { LIBRARY_GLOBALS, P5_GLOBALS } from "./globals";

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

const byDoc = new Map<string, Set<string>>();
const listeners = new Set<() => void>();

/** タブごとの、ほかのファイルで作っている名前 */
export function jsExtraGlobals(docId: string): Set<string> | undefined {
  return byDoc.get(docId);
}

export function setJsExtraGlobals(docId: string, names: Set<string>) {
  const old = byDoc.get(docId);
  if (old && old.size === names.size && [...names].every((n) => old.has(n))) return;
  byDoc.set(docId, names);
  for (const f of listeners) f();
}

/** 名前が変わったら知らせる（チェックをやり直す） */
export function onJsGlobalsChanged(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** スクリプトの、いちばん外で作っている名前（function・var・let・const・class と、let なしの x = …） */
export function topLevelNames(text: string): string[] {
  let ast: N;
  try {
    ast = Parser.parse(text, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true });
  } catch {
    // 読めないときは、それらしい書き方だけ拾う
    return [...text.matchAll(/^(?:function\s+([\w$]+)|(?:var|let|const|class)\s+([\w$]+))/gm)].map((m) => m[1] ?? m[2]);
  }
  const out = new Set<string>();
  const pattern = (p: N) => {
    if (!p) return;
    if (p.type === "Identifier") out.add(p.name);
    else if (p.type === "ObjectPattern") p.properties.forEach((x: N) => pattern(x.type === "RestElement" ? x.argument : x.value));
    else if (p.type === "ArrayPattern") p.elements.forEach(pattern);
    else if (p.type === "AssignmentPattern") pattern(p.left);
    else if (p.type === "RestElement") pattern(p.argument);
  };
  for (const st of ast.body as N[]) {
    if (st.type === "FunctionDeclaration" || st.type === "ClassDeclaration") {
      if (st.id) out.add(st.id.name);
    } else if (st.type === "VariableDeclaration") st.declarations.forEach((d: N) => pattern(d.id));
    else if (st.type === "ExpressionStatement" && st.expression.type === "AssignmentExpression") {
      const l = st.expression.left;
      if (l.type === "Identifier") out.add(l.name);
      // window.x = … も、ほかのスクリプトから x で使える
      if (l.type === "MemberExpression" && !l.computed && l.object.type === "Identifier" && (l.object.name === "window" || l.object.name === "globalThis")) out.add(l.property.name);
    }
  }
  return [...out];
}

/** import / export を使っているモジュール（ほかのスクリプトに名前を出さない） */
export function isModuleScript(text: string): boolean {
  return /(^|[\n;])\s*(import\s*[\w*{"'$]|export\s)/.test(text);
}

/** HTML の中の <script> の中身と、読み込んでいる src */
export function htmlScripts(html: string): { inline: string[]; srcs: string[] } {
  const inline: string[] = [];
  const srcs: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = m[1];
    const src = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1];
    if (src) srcs.push(src);
    else if (!/type\s*=\s*["']?module/i.test(attrs) && m[2].trim()) inline.push(m[2]);
  }
  return { inline, srcs };
}

/** CDN の src からわかるライブラリの名前（p5 なら p5.js の名前を全部） */
export function libraryNamesFromSrc(src: string): string[] {
  const s = src.toLowerCase();
  if (/\bp5(\.min)?\.js|\/p5@|\/p5\//.test(s)) return [...P5_GLOBALS, "p5"];
  if (/jquery/.test(s)) return ["$", "jQuery"];
  return [...LIBRARY_GLOBALS].filter((n) => n.length > 2 && s.includes(n.toLowerCase()));
}
