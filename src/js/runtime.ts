// 「値を見る」で JavaScript に足す小さな関数（記録・値の見せ方・出力の記録）。
// Node.js で動かすとき（ファイルに記録）と、裏の Web Worker で動かすとき（postMessage で送る）の 2 通り。
// ファイルの最後に足すので、関数は function 文で書く（上の行から使えるように）。
// 記録は 1 行に 1 つの JSON：
//   {l, c:{名前:値}}　その行で変わった値（p:1 は「その行の始まり」の記録＝くり返しの変数・引数・if の条件など）
//   {l, r:{名前:値}}　その行で使った値
//   {l, o:"文字"}　その行が出した文字（console.log など）
//   {l, v:["呼び出し", 値]}　その行で呼んだ関数の戻り値
//   {e:{line, col, type, message}}　止まったエラー
//   {t:1}　記録の数の上限で止めた

/** 値を、読みやすい 1 行の文字にする（JavaScript のコード。Node.js・Worker・ブラウザで同じ見た目にする） */
export const FORMAT_SOURCE = String.raw`function __azFmt(v, d, seen) {
  d = d || 0;
  try {
    var t = typeof v;
    if (v === null) return "null";
    if (t === "undefined") return "undefined";
    if (t === "string") { var s = JSON.stringify(v.length > 300 ? v.slice(0, 300) : v); return v.length > 300 ? s.slice(0, -1) + "…\"" : s; }
    if (t === "number") return Object.is(v, -0) ? "-0" : String(v);
    if (t === "bigint") return String(v) + "n";
    if (t === "boolean") return String(v);
    if (t === "symbol") return v.toString();
    if (t === "function") { var src = ""; try { src = Function.prototype.toString.call(v); } catch (e) {} return /^class\b/.test(src) ? "class " + (v.name || "") : "ƒ " + (v.name || "") + "()"; }
    seen = seen || [];
    if (seen.indexOf(v) >= 0) return "[循環]";
    if (d > 2) return Array.isArray(v) ? "[…]" : "{…}";
    seen = seen.concat([v]);
    var tag = Object.prototype.toString.call(v);
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length && i < 30; i++) a.push(i in v ? __azFmt(v[i], d + 1, seen) : "(空)"); if (v.length > 30) a.push("…ほか " + (v.length - 30) + " 個"); return "[" + a.join(", ") + "]"; }
    if (typeof Map !== "undefined" && v instanceof Map) { var m = []; var k = 0; v.forEach(function (val, key) { if (k++ < 12) m.push(__azFmt(key, d + 1, seen) + " => " + __azFmt(val, d + 1, seen)); }); return "Map(" + v.size + ") {" + m.join(", ") + (v.size > 12 ? ", …" : "") + "}"; }
    if (typeof Set !== "undefined" && v instanceof Set) { var e = []; var j = 0; v.forEach(function (val) { if (j++ < 20) e.push(__azFmt(val, d + 1, seen)); }); return "Set(" + v.size + ") {" + e.join(", ") + (v.size > 20 ? ", …" : "") + "}"; }
    if (v instanceof Date) return isNaN(v.getTime()) ? "Invalid Date" : "Date(" + v.toLocaleString("ja-JP") + ")";
    if (v instanceof RegExp) return String(v);
    if (v instanceof Error) return (v.name || "Error") + ": " + v.message;
    if (typeof Promise !== "undefined" && v instanceof Promise) return "Promise {…}";
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(v) && !(v instanceof DataView)) { var ta = Array.prototype.slice.call(v, 0, 30).map(function (x) { return String(x); }); return (v.constructor && v.constructor.name || "TypedArray") + "(" + v.length + ") [" + ta.join(", ") + (v.length > 30 ? ", …" : "") + "]"; }
    if (typeof Element !== "undefined" && v instanceof Element) { var id = v.id ? "#" + v.id : ""; var cls = v.className && typeof v.className === "string" && v.className.trim() ? "." + v.className.trim().split(/\s+/).join(".") : ""; return "<" + v.tagName.toLowerCase() + id + cls + ">"; }
    if (tag === "[object Arguments]") return __azFmt(Array.prototype.slice.call(v), d, seen);
    var proto = Object.getPrototypeOf(v);
    var name = proto && proto !== Object.prototype && proto.constructor && proto.constructor.name ? proto.constructor.name + " " : "";
    if (name === "Timeout " || name === "Immediate " || name === "Socket " || name === "Interface ") return name + "{…}";
    var keys = Object.keys(v);
    // ジェネレーター・イテレーターなど（中身を持たないもの）
    if (!keys.length && tag !== "[object Object]") return tag.slice(8, -1) + " {…}";
    var parts = [];
    for (var n = 0; n < keys.length && n < 8; n++) {
      var desc = Object.getOwnPropertyDescriptor(v, keys[n]);
      var key = /^[A-Za-z_$][\w$]*$/.test(keys[n]) ? keys[n] : JSON.stringify(keys[n]);
      parts.push(key + ": " + (desc && (desc.get || desc.set) ? "[getter]" : __azFmt(desc ? desc.value : undefined, d + 1, seen)));
    }
    if (keys.length > 8) parts.push("…ほか " + (keys.length - 8) + " 個");
    return name + "{" + parts.join(", ") + "}";
  } catch (err) {
    return "?";
  }
}`;

/** console.log などに渡したものを、出力される文字にする（Worker・ブラウザ用。文字はそのまま、ほかは __azFmt） */
export const PRINT_SOURCE = String.raw`function __azPrint(args) {
  var out = [];
  var start = 0;
  var s = "";
  if (typeof args[0] === "string" && /%[sdifoOjc]/.test(args[0])) {
    var k = 1;
    s = args[0].replace(/%[sdifoOjc%]/g, function (m) { if (m === "%%") return "%"; if (k >= args.length) return m; var a = args[k++]; return m === "%c" ? "" : m === "%d" || m === "%i" ? String(parseInt(a)) : m === "%f" ? String(parseFloat(a)) : typeof a === "string" && m === "%s" ? a : __azFmt(a, 0); });
    out.push(s);
    start = k;
  }
  for (var i = start; i < args.length; i++) out.push(typeof args[i] === "string" ? args[i] : __azFmt(args[i], 0));
  return out.join(" ");
}`;

/** console のメソッドごとに、出る文字（出ないものは null）。S はメソッドをまたいで覚えること（count・time・group） */
export const CONSOLE_TEXT_SOURCE = String.raw`function __azConText(m, args, S) {
  var label = args.length && args[0] !== undefined ? String(args[0]) : "default";
  if (m === "clear") return null;
  if (m === "countReset") { S.counts[label] = 0; return null; }
  if (m === "groupEnd") { S.indent = S.indent.slice(2); return null; }
  if (m === "time") { S.times[label] = Date.now(); return null; }
  var text;
  if (m === "count") { S.counts[label] = (S.counts[label] || 0) + 1; text = label + ": " + S.counts[label]; }
  else if (m === "timeEnd" || m === "timeLog") { text = label + ": " + (S.times[label] !== undefined ? Date.now() - S.times[label] : 0) + "ms"; if (m === "timeEnd") delete S.times[label]; }
  else if (m === "assert") { if (args[0]) return null; text = "Assertion failed" + (args.length > 1 ? ": " + __azPrint(Array.prototype.slice.call(args, 1)) : ""); }
  else if (m === "table" || m === "dir") text = __azFmt(args[0], 0);
  else if (m === "trace") text = "Trace: " + __azPrint(args);
  else if (m === "write") text = String(args[0]);
  else text = __azPrint(args);
  if (m === "group" || m === "groupCollapsed") { text = S.indent + (args.length ? __azPrint(args) : "console.group"); S.indent += "  "; return text; }
  return S.indent && m !== "write" ? S.indent + text : text;
}`;

const CON_METHODS = ["log", "info", "warn", "error", "debug", "table", "dir", "trace", "group", "groupCollapsed", "groupEnd", "time", "timeEnd", "timeLog", "count", "countReset", "assert", "clear"];

/** 共通：記録・呼び出しの戻り値・console の置きかえ */
const COMMON_SOURCE = String.raw`function __az(l, k, names, get, p) {
  var st = __azS();
  if (st.n >= st.max) { if (!st.full) { st.full = true; st.emit({ t: 1 }); } return; }
  st.n++;
  var vals;
  try { vals = get(); } catch (e) { return; }
  var o = {};
  var any = false;
  for (var i = 0; i < names.length; i++) {
    // 引数の関数（コールバック）は値として見ても意味がないので記録しない
    if (p && typeof vals[i] === "function") continue;
    o[names[i]] = __azFmt(vals[i], 0);
    any = true;
  }
  if (!any) return;
  var rec = { l: l };
  rec[k] = o;
  if (p) rec.p = 1;
  st.emit(rec);
}
function __azK(v, l, names, get) {
  __az(l, "c", names, get);
  return v;
}
function __azC(l, label, v) {
  if (v === undefined || (typeof Promise !== "undefined" && v instanceof Promise)) return v;
  var st = __azS();
  if (st.n >= st.max) return v;
  st.n++;
  st.emit({ l: l, v: [label, __azFmt(v, 0)] });
  return v;
}
function __azCon(l) {
  var st = __azS();
  var c = st.cons[l];
  if (c) return c;
  c = st.cons[l] = {};
  ${JSON.stringify(CON_METHODS)}.forEach(function (m) {
    c[m] = function () { return st.out(l, m, arguments); };
  });
  return c;
}`;

const ANSI = String.raw`/\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g`;

export interface RuntimeOptions {
  /** 記録の数の上限 */
  max: number;
  /** 元のコードの行の数（これより後ろは足した関数） */
  lines: number;
  /** 行ごとの、足した文字（元の列, 長さ）。エラーの列を元に戻すのに使う */
  colMap: Record<number, [number, number][]>;
}

/** 列を元に戻す関数（動かしたコードの列 → 元のコードの列。どちらも 1 から） */
function colSource(colMap: Record<number, [number, number][]>): string {
  // var にすると、途中のエラーのときにまだ値が入っていないので、関数の中に置く
  return `function __azCol(line, col) {
  var map = __azCol.m || (__azCol.m = ${JSON.stringify(colMap)});
  var ins = map[line];
  if (!ins) return col;
  var c = col - 1, added = 0;
  for (var i = 0; i < ins.length; i++) {
    var s = ins[i][0] + added;
    if (c < s) break;
    if (c < s + ins[i][1]) return ins[i][0] + 1;
    added += ins[i][1];
  }
  return Math.max(1, c - added + 1);
}`;
}

/** Node.js で動かすとき（ファイルに記録を書く） */
export function nodeRuntime(logPath: string, o: RuntimeOptions): string {
  const P = JSON.stringify(logPath);
  return `
${FORMAT_SOURCE}
${COMMON_SOURCE}
${colSource(o.colMap)}
function __azOut(l) {
  var st = __azS();
  return { write: function (chunk) { if (st.n < st.max) { st.n++; st.emit({ l: l, o: String(chunk).replace(${ANSI}, "").slice(0, 2000) }); } return process.stdout.write.apply(process.stdout, arguments); } };
}
function __azStack(e) {
  var s = e && e.stack ? String(e.stack) : e && e.name ? e.name + ": " + e.message : "Uncaught " + (typeof e === "string" ? e : __azFmt(e, 0));
  return s.split("\\n").filter(function (x) { return !/node:internal\\//.test(x); }).map(function (x) {
    return x.replace(/\\.aizome-run(\\.[cm]?js)?:(\\d+):(\\d+)/g, function (all, ext, l, c) { return (ext || "") + ":" + l + ":" + (+l <= ${o.lines} ? __azCol(+l, +c) : c); });
  }).join("\\n");
}
function __azS() {
  var g = globalThis;
  if (g.__azState) return g.__azState;
  var req = null;
  try { req = g.process && g.process.getBuiltinModule ? g.process.getBuiltinModule.bind(g.process) : typeof require === "function" ? require : null; } catch (e) {}
  var fs = null;
  try { fs = req ? req("fs") : typeof __azFsM !== "undefined" ? __azFsM : null; } catch (e) {}
  if (!fs && typeof __azFsM !== "undefined") fs = __azFsM;
  var buf = [];
  var st = { n: 0, max: ${o.max}, full: false, cons: {}, done: false };
  st.flush = function () { if (!buf.length || !fs) return; try { fs.appendFileSync(${P}, buf.join("\\n") + "\\n"); } catch (e) {} buf = []; };
  st.emit = function (rec) { try { buf.push(JSON.stringify(rec)); } catch (e) {} if (buf.length >= 300) st.flush(); };
  var real = g.console;
  st.out = function (l, m, args) {
    if (st.n >= st.max || !real || typeof real[m] !== "function") return real && typeof real[m] === "function" ? real[m].apply(real, args) : undefined;
    st.n++;
    var text = "";
    var so = process.stdout, se = process.stderr;
    var ow = so.write, ew = se.write;
    so.write = function (chunk) { text += String(chunk); return ow.apply(so, arguments); };
    se.write = function (chunk) { text += String(chunk); return ew.apply(se, arguments); };
    try { return real[m].apply(real, args); }
    finally {
      so.write = ow;
      se.write = ew;
      text = text.replace(${ANSI}, "");
      if (text) st.emit({ l: l, o: text.slice(0, 2000) });
    }
  };
  g.__azState = st;
  var stop = function (e) {
    if (st.done) return;
    st.done = true;
    var line = null, col = null;
    var stack = e && e.stack ? String(e.stack) : "";
    var rows = stack.split("\\n");
    for (var i = 0; i < rows.length; i++) {
      var m = /\\.aizome-run(?:\\.[cm]?js)?:(\\d+):(\\d+)/.exec(rows[i]);
      if (m && +m[1] <= ${o.lines}) { line = +m[1]; col = __azCol(line, +m[2]) - 1; break; }
    }
    var isErr = e && typeof e === "object" && "message" in e;
    st.emit({ e: { line: line, col: col, type: isErr ? e.name || "Error" : "throw", message: isErr ? String(e.message) : typeof e === "string" ? e : __azFmt(e, 0) } });
    st.flush();
    var text = __azStack(e) + "\\n";
    try { fs ? fs.writeSync(2, text) : process.stderr.write(text); } catch (x) {}
    process.exit(1);
  };
  try {
    process.on("exit", function () { st.flush(); });
    process.on("uncaughtException", stop);
    process.on("unhandledRejection", stop);
    process.on("SIGINT", function () { st.flush(); process.exit(130); });
    var timer = setInterval(st.flush, 400);
    if (timer && timer.unref) timer.unref();
  } catch (e) {}
  return st;
}
`;
}

/**
 * 裏の Web Worker で動かすときの守り（いちばん最初に呼ぶ）：
 * - 通信・ほかのスクリプトの読み込み・Worker は使えなくする（使ったらそこで止める）
 * - prompt・readline・process.stdin・process.argv[2] など入力が要るところで止める（それより前の値は使える）
 * - document・window など画面のものはないので、使ったらそこで止める（エラーとは言わない）
 * - タイマーの数を数えて、全部終わったら「終わった」と知らせる
 */
const guardSource = (lines: number) => String.raw`function __azGuard() {
  var G = self;
  if (G.__azGuarded) return;
  G.__azGuarded = true;
  var post = G.postMessage.bind(G);
  G.__azPost = post;
  function Stop(kind, what) { var e = new Error(String(what || kind)); e.__azStop = kind; e.__azWhat = String(what || kind); return e; }
  G.__azStopErr = Stop;
  function deny(names, kind) {
    names.forEach(function (n) {
      var p = Object.getPrototypeOf(G);
      while (p && p !== Object.prototype) { try { delete p[n]; } catch (e) {} p = Object.getPrototypeOf(p); }
      try { Object.defineProperty(G, n, { get: function () { throw Stop(kind, n); }, set: function () {}, configurable: false }); } catch (e) {}
    });
  }
  deny(["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "SharedWorker", "WebTransport", "BroadcastChannel", "indexedDB", "caches", "RTCPeerConnection"], "blocked");
  deny(["document", "window", "localStorage", "sessionStorage", "requestAnimationFrame", "Image", "Audio", "customElements", "HTMLElement", "getComputedStyle", "matchMedia"], "blocked");
  var need = function (what) { return function () { throw Stop("input", what); }; };
  G.prompt = need("prompt()");
  G.confirm = need("confirm()");
  G.alert = function () {};
  // タイマー（全部終わったかを数える）
  var st0 = G.setTimeout.bind(G), ct0 = G.clearTimeout.bind(G), si0 = G.setInterval.bind(G), ci0 = G.clearInterval.bind(G);
  var live = {};
  G.__azTimers = { n: 0, st: st0 };
  G.setTimeout = function (fn, ms) {
    var args = Array.prototype.slice.call(arguments, 2);
    var id = st0(function () { if (live[id]) { delete live[id]; G.__azTimers.n--; } if (typeof fn === "function") fn.apply(null, args); }, ms);
    live[id] = 1; G.__azTimers.n++;
    return id;
  };
  G.clearTimeout = function (id) { if (live[id]) { delete live[id]; G.__azTimers.n--; } ct0(id); };
  G.setInterval = function () { var id = si0.apply(null, arguments); live[id] = 1; G.__azTimers.n++; return id; };
  G.clearInterval = function (id) { if (live[id]) { delete live[id]; G.__azTimers.n--; } ci0(id); };
  G.setImmediate = function (fn) { var a = Array.prototype.slice.call(arguments, 1); return G.setTimeout(function () { fn.apply(null, a); }, 0); };
  // Node.js の代わり（入力・ファイルを使うところで止める）
  var argv = new Proxy(["node", "/aizome/main.js"], { get: function (t, k) {
    if (k === "slice") return function (s, e) { if ((s | 0) >= 2) throw Stop("argv", "process.argv.slice(" + s + ")"); return t.slice(s, e); };
    if (typeof k === "string" && /^\d+$/.test(k) && +k >= 2) throw Stop("argv", "process.argv[" + k + "]");
    return t[k];
  } });
  var stdin = new Proxy({}, { get: function (t, k) { if (k === "isTTY") return true; if (k === "setEncoding" || k === "resume" || k === "pause") return function () { return stdin; }; return function () { throw Stop("input", "process.stdin"); }; } });
  G.process = {
    argv: argv, env: {}, platform: "aizome", version: "v0", versions: {}, exitCode: 0, stdin: stdin,
    stdout: { write: function () { return true; }, isTTY: false, columns: 80 }, stderr: { write: function () { return true; } },
    exit: function () { throw Stop("exit", "process.exit()"); },
    cwd: function () { return "/aizome"; }, on: function () { return G.process; }, once: function () { return G.process; },
    nextTick: function (f) { var a = Array.prototype.slice.call(arguments, 1); Promise.resolve().then(function () { f.apply(null, a); }); },
    hrtime: Object.assign(function () { var t = performance.now(); return [Math.floor(t / 1000), Math.floor((t % 1000) * 1e6)]; }, { bigint: function () { return BigInt(Math.floor(performance.now() * 1e6)); } }),
    memoryUsage: function () { return { rss: 0, heapUsed: 0, heapTotal: 0 }; }, uptime: function () { return performance.now() / 1000; },
  };
  function Interface() {}
  var rl = Object.assign(new Interface(), {
    question: function () { throw Stop("input", "rl.question()"); },
    on: function (ev) { if (ev === "line") throw Stop("input", 'rl.on("line")'); return rl; },
    once: function (ev) { if (ev === "line") throw Stop("input", 'rl.once("line")'); return rl; },
    close: function () {}, prompt: function () {}, setPrompt: function () {}, write: function () {}, pause: function () { return rl; }, resume: function () { return rl; },
  });
  rl[Symbol.asyncIterator] = function () { throw Stop("input", "for await (const line of rl)"); };
  var fsMod = new Proxy({}, { get: function (t, k) {
    if (k === "readFileSync") return function (p) { if (p === 0 || p === "/dev/stdin") throw Stop("input", "標準入力（stdin）"); throw Stop("blocked", "fs.readFileSync"); };
    return function () { throw Stop("blocked", "fs." + String(k)); };
  } });
  G.module = { exports: {} };
  G.exports = G.module.exports;
  G.__dirname = "/aizome";
  G.__filename = "/aizome/main.js";
  G.global = G;
  G.require = function (name) {
    name = String(name).replace(/^node:/, "");
    if (name === "readline" || name === "readline/promises") return { createInterface: function () { return rl; }, Interface: function () { return rl; } };
    if (name === "fs" || name === "fs/promises") return fsMod;
    if (name === "util") return { format: function () { return __azPrint(arguments); }, inspect: function (v) { return __azFmt(v, 0); }, isDeepStrictEqual: function (a, b) { return JSON.stringify(a) === JSON.stringify(b); } };
    throw Stop("blocked", 'require("' + name + '")');
  };
  // 止まったとき（エラー・入力待ち）
  G.addEventListener("error", function (ev) { ev.preventDefault(); __azReport(ev.error !== undefined ? ev.error : ev.message, ev.lineno, ev.colno); });
  G.addEventListener("unhandledrejection", function (ev) { ev.preventDefault(); __azReport(ev.reason, 0, 0); });
}
function __azReport(err, lineno, colno) {
  var st = __azS();
  st.flush();
  var line = null, col = null;
  var rows = String((err && err.stack) || "").split("\n");
  for (var i = 0; i < rows.length; i++) {
    var m = /(?:blob:|data:)[^\s)]*:(\d+):(\d+)\)?\s*$/.exec(rows[i]) || /@[^\s]*:(\d+):(\d+)\s*$/.exec(rows[i]);
    if (m && +m[1] <= ${lines}) { line = +m[1]; col = __azCol(line, +m[2]) - 1; break; }
  }
  if (line === null && lineno && lineno <= ${lines}) { line = lineno; col = __azCol(lineno, colno || 1) - 1; }
  if (err && err.__azStop) { __azPost({ az: "stop", kind: err.__azStop, what: err.__azWhat, line: line }); return; }
  var isErr = err && typeof err === "object" && "message" in err;
  __azPost({ az: "error", line: line, col: col, type: isErr ? err.name || "Error" : "throw", message: isErr ? String(err.message) : typeof err === "string" ? err : __azFmt(err, 0) });
}
function __azDone() {
  var T = self.__azTimers;
  var check = function () { if (!T || T.n <= 0) { __azS().flush(); __azPost({ az: "done" }); } else T.st(check, 20); };
  Promise.resolve().then(function () { (T ? T.st : setTimeout)(check, 0); });
}`;

/** 裏の Web Worker で動かすとき（記録は postMessage で送る） */
export function workerRuntime(o: RuntimeOptions): string {
  return `
${FORMAT_SOURCE}
${PRINT_SOURCE}
${CONSOLE_TEXT_SOURCE}
${COMMON_SOURCE}
${colSource(o.colMap)}
${guardSource(o.lines)}
function __azOut(l) {
  var st = __azS();
  return { write: function (s) { st.out(l, "write", [String(s)]); return true; } };
}
function __azS() {
  var g = globalThis;
  if (g.__azState) return g.__azState;
  var buf = [];
  var S = { counts: {}, times: {}, indent: "" };
  var st = { n: 0, max: ${o.max}, full: false, cons: {} };
  var post = g.__azPost || g.postMessage.bind(g);
  var timer = 0;
  st.flush = function () { if (!buf.length) return; try { post({ recs: buf }); } catch (e) {} buf = []; };
  st.emit = function (rec) {
    buf.push(rec);
    if (buf.length >= 200) st.flush();
    else if (!timer && g.__azTimers) timer = g.__azTimers.st(function () { timer = 0; st.flush(); }, 30);
  };
  st.out = function (l, m, args) {
    if (st.n >= st.max) return;
    var text = __azConText(m, args, S);
    if (text === null) return;
    st.n++;
    st.emit({ l: l, o: (m === "write" ? text : text + "\\n").slice(0, 2000) });
  };
  g.__azState = st;
  return st;
}
`;
}

/**
 * ブラウザ（右のプレビュー）で動かすとき：記録は親の画面に postMessage で送る。
 * console の出力は記録しつつ、本当の console にも出す（下のコンソールに出る）。エラーはページの仕組み（CAPTURE）が送る
 */
export function pageRuntime(o: RuntimeOptions): string {
  return `
${FORMAT_SOURCE}
${PRINT_SOURCE}
${CONSOLE_TEXT_SOURCE}
${COMMON_SOURCE}
${colSource(o.colMap)}
function __azOut(l) {
  var st = __azS();
  return { write: function (s) { st.out(l, "log", [String(s)]); return true; } };
}
function __azS() {
  var g = window;
  if (g.__azState) return g.__azState;
  var buf = [];
  var timer = 0;
  var S = { counts: {}, times: {}, indent: "" };
  var st = { n: 0, max: ${o.max}, full: false, cons: {} };
  st.flush = function () { if (!buf.length) return; try { parent.postMessage({ aizome: "trace", recs: buf }, "*"); } catch (e) {} buf = []; };
  st.emit = function (rec) {
    buf.push(rec);
    if (buf.length >= 200) st.flush();
    else if (!timer) timer = setTimeout(function () { timer = 0; st.flush(); }, 60);
  };
  st.out = function (l, m, args) {
    if (st.n < st.max) {
      var text = __azConText(m, args, S);
      if (text !== null) { st.n++; st.emit({ l: l, o: (text + "\\n").slice(0, 2000) }); }
    }
    var c = g.console;
    if (c && typeof c[m] === "function") { g.__azAtLine = l; try { return c[m].apply(c, args); } finally { g.__azAtLine = 0; } }
  };
  g.__azState = st;
  return st;
}
`;
}
