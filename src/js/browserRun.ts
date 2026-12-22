// ブラウザで JavaScript を動かす：右のプレビューにページを出し、console の出力とエラーを下のコンソールに集める。
// - JS だけのファイルは、そのスクリプトを読みこむだけのページを作って動かす（p5.js のスケッチなら p5.js も読みこむ）
// - 同じフォルダの HTML がそのスクリプトを読みこんでいれば、その HTML ごと動かす
// - どちらでも、編集中の中身（保存前でも）をそのまま使う
import { analyzeScopes, parseJs } from "./analyze";
import { BROWSER_ONLY, NODE_ONLY } from "./globals";
import { CONSOLE_TEXT_SOURCE, FORMAT_SOURCE, PRINT_SOURCE } from "./runtime";

/** Node.js の組み込みモジュール（import・require していたら Node.js 用のコード） */
const NODE_MODULES = new Set("assert buffer child_process cluster crypto dgram dns events fs fs/promises http http2 https net os path perf_hooks process querystring readline readline/promises stream string_decoder timers tls tty url util v8 vm worker_threads zlib".split(" "));

export interface JsEnv {
  /** 使っているブラウザだけの名前（document・alert など） */
  browser: string[];
  /** 使っている Node.js だけの名前・モジュール（require・process・fs など） */
  node: string[];
  /** p5.js のスケッチ（setup・draw） */
  p5: boolean;
  /** import・export・いちばん上の await */
  module: boolean;
}

/** コードが、どこで動くことを前提にしているか */
export function jsEnvironment(text: string): JsEnv | null {
  const res = parseJs(text);
  if (!res.ok) return null;
  const { ast, module } = res.parsed;
  const scope = analyzeScopes(ast, module);
  const browser = new Set<string>();
  const node = new Set<string>();
  for (const r of scope.refs) {
    if (r.decl) continue;
    if (BROWSER_ONLY.has(r.name) || /^(HTML\w*Element|customElements|Image|Audio|CanvasRenderingContext2D)$/.test(r.name)) browser.add(r.name);
    else if (NODE_ONLY.has(r.name)) node.add(r.name);
  }
  for (const st of ast.body as { type: string; source?: { value?: unknown } }[]) {
    if (st.type !== "ImportDeclaration") continue;
    const src = String(st.source?.value ?? "");
    if (src.startsWith("node:") || NODE_MODULES.has(src)) node.add(src);
  }
  for (const m of text.matchAll(/\brequire\s*\(\s*["'`]([^"'`]+)["'`]/g)) node.add(m[1]);
  const p5 = (scope.names.has("setup") || scope.names.has("draw")) && /\b(createCanvas|background|ellipse|rect|noCanvas)\s*\(/.test(text);
  return { browser: [...browser], node: [...node], p5, module };
}

/**
 * 動かす場所を決める。
 * setting：auto（コードから決める）・node・browser。host：同じフォルダの HTML がこのスクリプトを読みこんでいる
 */
export function chooseJsTarget(env: JsEnv | null, setting: "auto" | "node" | "browser", nodeAvailable: boolean, host: boolean): "node" | "browser" {
  if (setting === "node" || setting === "browser") return setting;
  if (!env) return nodeAvailable ? "node" : "browser";
  if (env.node.length && !env.browser.length) return "node";
  if (env.browser.length || env.p5 || host) return "browser";
  return nodeAvailable ? "node" : "browser";
}

// ───────── ページに入れる小さなスクリプト（console・エラーを親の画面に送る。コンソールに書いた式を動かす）

/** ページの中で動く、console とエラーを集めるスクリプト（ページと同じフォルダの __aizome_capture.js として配る） */
export const CAPTURE_SOURCE = String.raw`(function () {
  if (window.__azCapture) return;
  window.__azCapture = true;
  var send = function (m) { try { parent.postMessage(m, "*"); } catch (e) {} };
  ${FORMAT_SOURCE}
  ${PRINT_SOURCE}
  ${CONSOLE_TEXT_SOURCE}
  var S = { counts: {}, times: {}, indent: "" };
  // 呼んだ場所（ファイルと行）。「値を見る」で動かしているときは、記録のほうから行を教えてもらう
  function where() {
    if (window.__azAtLine) { var l = window.__azAtLine; window.__azAtLine = 0; return { traced: true, line: l }; }
    var rows = String(new Error().stack || "").split("\n");
    var seen = false;
    for (var i = 0; i < rows.length; i++) {
      if (/__azConsoleWrap/.test(rows[i])) { seen = true; continue; }
      if (!seen) continue;
      var m = /((?:https?|aizpv|blob):[^\s()]+?):(\d+):(\d+)\)?\s*$/.exec(rows[i]);
      if (m) return { file: m[1], line: +m[2], col: +m[3] };
    }
    return null;
  }
  // console.table の中身（表にして見せる）
  function tableOf(v) {
    if (!v || typeof v !== "object") return null;
    var keys = Object.keys(v).slice(0, 100);
    var cols = [];
    var rows = keys.map(function (k) {
      var row = v[k];
      var cells = {};
      if (row && typeof row === "object") Object.keys(row).forEach(function (c) { if (cols.indexOf(c) < 0 && cols.length < 12) cols.push(c); cells[c] = __azFmt(row[c], 2); });
      else { if (cols.indexOf("値") < 0) cols.push("値"); cells["値"] = __azFmt(row, 2); }
      return { key: k, cells: cells };
    });
    return { cols: cols, rows: rows };
  }
  ["log", "info", "warn", "error", "debug", "table", "dir", "trace", "assert", "count", "countReset", "time", "timeLog", "timeEnd", "group", "groupCollapsed", "groupEnd", "clear"].forEach(function (m) {
    var orig = console[m];
    console[m] = function __azConsoleWrap() {
      var args = arguments;
      try {
        if (m === "clear") send({ aizome: "console", level: "clear" });
        else {
          var text = __azConText(m, args, S);
          if (text !== null) send({ aizome: "console", level: m === "assert" ? "error" : m === "trace" ? "info" : m, text: text, at: where(), table: m === "table" ? tableOf(args[0]) : null });
        }
      } catch (e) {}
      if (typeof orig === "function") return orig.apply(console, args);
    };
  });
  window.addEventListener("error", function (ev) {
    var t = ev.target;
    // 画像・スクリプトなどが読みこめなかった
    if (t && t !== window && t.tagName) { send({ aizome: "console", level: "error", text: "読みこめません：<" + t.tagName.toLowerCase() + "> " + (t.src || t.href || ""), at: null, missing: t.src || t.href || "" }); return; }
    var e = ev.error;
    send({ aizome: "error", type: e && e.name ? String(e.name) : "Error", message: e && e.message !== undefined ? String(e.message) : String(ev.message || "").replace(/^Uncaught\s+(\w+:\s*)?/, ""), file: ev.filename || "", line: ev.lineno || 0, col: ev.colno || 0, stack: e && e.stack ? String(e.stack) : "" });
  }, true);
  window.addEventListener("unhandledrejection", function (ev) {
    var e = ev.reason;
    var isErr = e && typeof e === "object" && "message" in e;
    var m = isErr ? /((?:https?|aizpv|blob):[^\s()]+?):(\d+):(\d+)\)?\s*$/m.exec(String(e.stack || "")) : null;
    send({ aizome: "error", type: isErr ? String(e.name || "Error") : "throw", message: isErr ? String(e.message) : __azFmt(e, 0), file: m ? m[1] : "", line: m ? +m[2] : 0, col: m ? +m[3] : 0, stack: isErr ? String(e.stack || "") : "", promise: true });
  });
  // コンソールに書いた式を、このページの中で動かす
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || typeof d !== "object" || d.aizomeEval === undefined || ev.source !== parent) return;
    var reply = function (v, ok) { send({ aizome: "result", id: d.id, ok: ok, text: ok ? __azFmt(v, 0) : v && v.name ? v.name + ": " + v.message : String(v) }); };
    var r;
    try { r = (0, eval)(String(d.aizomeEval)); } catch (e) { reply(e, false); return; }
    if (r && typeof r.then === "function") r.then(function (v) { reply(v, true); }, function (e) { reply(e, false); });
    else reply(r, true);
  });
  send({ aizome: "ready", href: String(location.href) });
})();`;

/** 配るときの名前（ページからの道すじ） */
export const CAPTURE_FILE = "__aizome_capture.js";

/**
 * ページの <head> に入れる <script>（ほかのスクリプトより先に動くように）。
 * 中身は別のファイルにして 1 行で入れる（HTML の行がずれると、エラーの行番号もずれるため）
 */
export const CAPTURE_TAG = `<script src="${CAPTURE_FILE}"></script>`;

/** HTML の頭のほう（<head> の直後）に入れる */
export function injectHead(html: string, add: string): string {
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + add + html.slice(head.index + head[0].length);
  const root = /<html\b[^>]*>/i.exec(html);
  if (root) return html.slice(0, root.index + root[0].length) + add + html.slice(root.index + root[0].length);
  const doctype = /<!doctype[^>]*>/i.exec(html);
  if (doctype) return html.slice(0, doctype.index + doctype[0].length) + add + html.slice(doctype.index + doctype[0].length);
  return add + html;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JS だけのファイルを動かすページ（script はページからの道すじ） */
export function runnerPage(opts: { script: string; title: string; module: boolean; p5: boolean; dark: boolean }): string {
  const bg = opts.dark ? "#161b26" : "#ffffff";
  const fg = opts.dark ? "#dfe5f0" : "#1f2430";
  const p5 = opts.p5 ? `<script src="https://cdn.jsdelivr.net/npm/p5@1.11.3/lib/p5.min.js"></script>` : "";
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>${CAPTURE_TAG}
<style>:root{color-scheme:${opts.dark ? "dark" : "light"}}body{margin:16px;font:15px/1.7 "Segoe UI","Hiragino Sans","Yu Gothic UI","Meiryo",system-ui,sans-serif;background:${bg};color:${fg}}canvas{max-width:100%}</style>
${p5}</head><body>
<script src="${esc(opts.script)}"${opts.module ? ' type="module"' : ""}></script>
</body></html>`;
}

/** HTML が読みこむスクリプトの src（外部の URL は除く） */
export function scriptSrcs(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const src = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (!src || /^(?:[a-z]+:)?\/\//i.test(src) || /^(data|blob):/i.test(src)) continue;
    out.push(src.split(/[?#]/)[0]);
  }
  return out;
}

/** ページの中の道すじ（./js/app.js・js/app.js）を、フォルダからの道すじ（js/app.js）にそろえる */
export function normalizeRel(p: string): string {
  const parts: string[] = [];
  for (const seg of p.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}
