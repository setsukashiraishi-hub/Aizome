// プレビュー：HTML・Markdown・SVG を、中身（タグや # の文字）ではなく、出来上がったページとして見せる。
// 編集中の内容（保存前でも）をそのまま出す。style.css や画像などは、そのファイルのフォルダから読む（アプリの中の aizpv: で配る）。
// JavaScript を「ブラウザで実行」したときも、ここにページを出す。下のコンソールに console.log の出力とエラーが出る
import { invoke } from "@tauri-apps/api/core";
import { marked } from "marked";
import { clear, h } from "../core/dom";
import { t } from "../core/i18n";
import { icon } from "./icons";
import { CAPTURE_FILE, CAPTURE_SOURCE, CAPTURE_TAG, injectHead } from "../js/browserRun";

export type PreviewKind = "html" | "md" | "svg";

export function previewKind(path: string): PreviewKind | null {
  const ext = (/\.[^./\\]+$/.exec(path)?.[0] ?? "").toLowerCase();
  if (ext === ".html" || ext === ".htm" || ext === ".xhtml") return "html";
  if (ext === ".md" || ext === ".markdown" || ext === ".mdx") return "md";
  if (ext === ".svg") return "svg";
  return null;
}

/** ページの中に入れる小さなスクリプト：書きかえて読み直しても、スクロールの位置を保つ */
const KEEP_SCROLL =
  `<script>(function(){try{var y=+(location.hash.slice(1)||0);if(y){var go=function(){scrollTo(0,y)};addEventListener("DOMContentLoaded",go);addEventListener("load",go)}}catch(e){}` +
  `var t=0;addEventListener("scroll",function(){clearTimeout(t);t=setTimeout(function(){try{parent.postMessage({aizomeScroll:Math.round(scrollY)},"*")}catch(e){}},80)},{passive:true})})();</script>`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const MD_CSS = (dark: boolean) => `
:root{color-scheme:${dark ? "dark" : "light"}}
body{margin:0;padding:28px 36px 80px;font:15px/1.8 "Segoe UI","Hiragino Sans","Yu Gothic UI","Meiryo",system-ui,sans-serif;
  background:${dark ? "#161b26" : "#ffffff"};color:${dark ? "#dfe5f0" : "#1f2430"};max-width:900px}
h1,h2,h3,h4,h5,h6{line-height:1.35;margin:1.5em 0 .6em}
h1{font-size:1.9em;padding-bottom:.3em;border-bottom:1px solid ${dark ? "#2c3546" : "#e3e6ec"}}
h2{font-size:1.45em;padding-bottom:.25em;border-bottom:1px solid ${dark ? "#2c3546" : "#eceef2"}}
h3{font-size:1.2em}
body>:first-child{margin-top:0}
a{color:${dark ? "#7fb0ff" : "#2156c8"}}
code{font-family:Consolas,"Cascadia Code",Menlo,monospace;font-size:.9em;background:${dark ? "#222a38" : "#f2f4f8"};border-radius:4px;padding:1px 5px}
pre{background:${dark ? "#1d2431" : "#f6f8fb"};border:1px solid ${dark ? "#2c3546" : "#e3e6ec"};border-radius:8px;padding:12px 14px;overflow:auto;line-height:1.55}
pre code{background:none;padding:0}
blockquote{margin:1em 0;padding:2px 16px;border-left:4px solid ${dark ? "#3b4a66" : "#c9d3e6"};color:${dark ? "#a9b3c5" : "#5a6272"}}
table{border-collapse:collapse;margin:1em 0}
th,td{border:1px solid ${dark ? "#2c3546" : "#d9dde5"};padding:6px 12px}
th{background:${dark ? "#1d2431" : "#f6f8fb"}}
img{max-width:100%}
hr{border:0;border-top:1px solid ${dark ? "#2c3546" : "#e3e6ec"};margin:2em 0}
li{margin:.2em 0}
input[type=checkbox]{margin-right:.4em}
`;

/** iframe に出すページ全体を作る（HTML には console を集める仕組みも入れる） */
export function buildPage(kind: PreviewKind, text: string, title: string, dark: boolean): string {
  if (kind === "html") return injectHead(text, KEEP_SCROLL + CAPTURE_TAG);
  if (kind === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${KEEP_SCROLL}<style>html,body{margin:0;min-height:100%;background:${dark ? "#161b26" : "#fff"}}body{display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}svg{max-width:100%;height:auto}</style></head><body>${text}</body></html>`;
  }
  const body = marked.parse(text, { async: false, gfm: true }) as string;
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${esc(title)}</title>${KEEP_SCROLL}<base target="_blank"><style>${MD_CSS(dark)}</style></head><body>${body}</body></html>`;
}

/** Windows では http://aizpv.localhost/…、ほかは aizpv://localhost/… */
function frameUrl(id: string, version: number, scroll: number): string {
  const win = /Windows/i.test(navigator.userAgent);
  const base = win ? "http://aizpv.localhost" : "aizpv://localhost";
  return `${base}/${encodeURIComponent(id)}/index.html?v=${version}${scroll ? `#${scroll}` : ""}`;
}

/** ページの中の URL（aizpv://localhost/<id>/js/app.js）→ フォルダからの道すじ（js/app.js）。プレビューの外なら null */
export function previewRelPath(url: string, id: string): string | null {
  const m = /^(?:aizpv:\/\/localhost|https?:\/\/aizpv\.localhost)\/([^/?#]+)\/([^?#]*)/.exec(url);
  if (!m || decodeURIComponent(m[1]) !== id) return null;
  return decodeURIComponent(m[2]) || "index.html";
}

export interface PreviewTarget {
  docId: string;
  kind: PreviewKind;
  text: string;
  title: string;
  /** ファイルのフォルダ（まだ保存していなければ null） */
  dir: string | null;
  /** 開いているフォルダ */
  root: string | null;
  /** 保存してあるファイルの場所（ブラウザで開く用） */
  path: string | null;
  /** そのまま使うページ（JavaScript の実行用。あれば kind・text より優先） */
  html?: string;
  /** 保存していない中身（フォルダからの道すじ → 中身）。ディスクのファイルより先に使う */
  files?: Record<string, string>;
  /** 実行のたびに変える番号（同じ中身でも読み直す） */
  runId?: number;
}

/** コンソールの 1 行 */
export interface ConsoleEntry {
  level: "log" | "info" | "warn" | "error" | "debug" | "table" | "dir" | "group" | "groupCollapsed" | "count" | "timeEnd" | "timeLog" | "result" | "input" | "system";
  text: string;
  /** 出した場所（ファイルの URL と行）。traced は「値を見る」で動かしたスクリプトの行 */
  at?: { file?: string; line: number; col?: number; traced?: boolean } | null;
  table?: { cols: string[]; rows: { key: string; cells: Record<string, string> }[] } | null;
  /** 日本語の説明（エラーのとき） */
  hint?: string;
  count?: number;
}

/** ページで起きたエラー（console に出すまえに、アプリが説明をつける） */
export interface PageError {
  type: string;
  message: string;
  file: string;
  line: number;
  col: number;
  stack: string;
  promise?: boolean;
}

export interface PreviewDeps {
  onClose: () => void;
  openExternal: (path: string) => void;
  /** エラーの説明（日本語）。出したあとで行の右にも出す */
  onError?: (err: PageError, target: PreviewTarget) => { text: string; hint?: string } | null;
  /** 「値を見る」の記録が届いた */
  onTrace?: (recs: unknown[], target: PreviewTarget) => void;
  /** コンソールの場所（app.js:12）を押した */
  openLocation?: (at: NonNullable<ConsoleEntry["at"]>, target: PreviewTarget) => void;
  /** ページが新しく読みこまれた */
  onReady?: (target: PreviewTarget) => void;
}

const MAX_ENTRIES = 1500;

export class PagePreview {
  readonly el: HTMLElement;
  private frame: HTMLIFrameElement;
  private titleEl: HTMLElement;
  private browserBtn: HTMLButtonElement;
  private version = 0;
  private scroll = new Map<string, number>();
  private current: PreviewTarget | null = null;
  private lastHtml = "";
  private lastFiles = "";
  private lastRun = -1;
  // ── コンソール
  private consoleEl: HTMLElement;
  private listEl: HTMLElement;
  private badgeErr: HTMLElement;
  private badgeWarn: HTMLElement;
  private inputEl: HTMLInputElement;
  private filterBtn: HTMLButtonElement;
  private entries: ConsoleEntry[] = [];
  private onlyErrors = false;
  private history: string[] = [];
  private historyAt = -1;
  private evalSeq = 0;
  private consoleHeight = 200;

  constructor(private deps: PreviewDeps) {
    this.frame = h("iframe", {
      class: "page-preview-frame",
      title: t("pv.title"),
      // ページのスクリプトは動かす（ボタンなど）。アプリの中身には触れられない（別のオリジン）。localStorage は使えるように
      sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads",
    }) as HTMLIFrameElement;
    this.titleEl = h("span", { class: "page-preview-title" });
    this.browserBtn = h(
      "button",
      { class: "btn plain small", type: "button", title: t("pv.openBrowserHelp"), onclick: () => this.current?.path && this.deps.openExternal(this.current.path) },
      t("pv.openBrowser"),
    ) as HTMLButtonElement;
    const reload = h("button", { class: "icon-btn small", type: "button", title: t("pv.reload"), html: icon("refresh", 14), onclick: () => this.reload() });
    const close = h("button", { class: "icon-btn small", type: "button", title: t("pv.close"), html: icon("x", 14), onclick: () => this.deps.onClose() });
    const bar = h("div", { class: "page-preview-bar" }, h("span", { html: icon("eye", 13) }), this.titleEl, h("span", { class: "page-preview-gap" }), this.browserBtn, reload, close);

    // ── コンソール（ページの下）
    this.listEl = h("div", { class: "pp-console-list", role: "log", "aria-live": "polite" });
    this.badgeErr = h("span", { class: "pp-badge err", hidden: true });
    this.badgeWarn = h("span", { class: "pp-badge warn", hidden: true });
    this.filterBtn = h("button", { class: "pp-console-btn", type: "button", title: t("pv.onlyErrorsHelp"), onclick: () => this.toggleFilter() }, t("pv.onlyErrors")) as HTMLButtonElement;
    const clearBtn = h("button", { class: "icon-btn small", type: "button", title: t("pv.clearConsole"), html: icon("trash", 13), onclick: () => this.clearConsole() });
    const toggle = h(
      "button",
      { class: "pp-console-toggle", type: "button", title: t("pv.consoleToggle"), onclick: () => this.consoleEl.classList.toggle("collapsed") },
      h("span", { class: "pp-chev", html: icon("chevronDown", 12) }),
      h("span", {}, t("pv.console")),
    );
    this.inputEl = h("input", { class: "pp-console-input", type: "text", spellcheck: "false", placeholder: t("pv.evalPlaceholder"), "aria-label": t("pv.evalPlaceholder") }) as HTMLInputElement;
    this.inputEl.addEventListener("keydown", (e) => this.onInputKey(e));
    const resizer = h("div", { class: "pp-console-resizer", role: "separator", "aria-orientation": "horizontal" });
    this.consoleEl = h(
      "div",
      { class: "pp-console" },
      resizer,
      h("div", { class: "pp-console-bar" }, toggle, this.badgeErr, this.badgeWarn, h("span", { class: "page-preview-gap" }), this.filterBtn, clearBtn),
      this.listEl,
      h("div", { class: "pp-console-prompt" }, h("span", { class: "pp-prompt-mark" }, "›"), this.inputEl),
    );
    this.consoleEl.style.height = `${this.consoleHeight}px`;
    this.dragResize(resizer);

    this.el = h("div", { class: "md-preview page-preview", hidden: true, "aria-label": t("pv.title") }, bar, this.frame, this.consoleEl);
    window.addEventListener("message", (e) => this.onMessage(e));
  }

  /** 内容を出す（同じ内容なら何もしない。runId が変われば読み直す） */
  async show(target: PreviewTarget, dark: boolean): Promise<void> {
    const changedDoc = this.current?.docId !== target.docId;
    this.current = target;
    this.titleEl.textContent = t("pv.titleOf", { name: target.title });
    this.browserBtn.hidden = !(target.kind === "html" && target.path && !target.html);
    // Markdown・SVG にはスクリプトがないので、コンソールは出さない
    this.consoleEl.hidden = !(target.kind === "html" || target.html);
    const html = target.html ?? buildPage(target.kind, target.text, target.title, dark);
    const files = JSON.stringify(target.files ?? {});
    const rerun = target.runId !== undefined && target.runId !== this.lastRun;
    if (!changedDoc && !rerun && html === this.lastHtml && files === this.lastFiles) return;
    this.lastHtml = html;
    this.lastFiles = files;
    if (target.runId !== undefined) this.lastRun = target.runId;
    await this.load(html);
  }

  /** 今のページ */
  get target(): PreviewTarget | null {
    return this.current;
  }

  reload(): void {
    if (this.lastHtml) void this.load(this.lastHtml);
  }

  /** ページを止める（閉じたとき。動いているスクリプト・音を止める） */
  stop(): void {
    this.frame.removeAttribute("srcdoc");
    this.frame.src = "about:blank";
    this.lastHtml = "";
    this.lastFiles = "";
    this.current = null;
  }

  private async load(html: string): Promise<void> {
    const tg = this.current;
    if (!tg) return;
    const y = tg.html ? 0 : (this.scroll.get(tg.docId) ?? 0);
    try {
      await invoke("preview_set", { id: tg.docId, html, dir: tg.dir ?? "", root: tg.root, files: { [CAPTURE_FILE]: CAPTURE_SOURCE, ...(tg.files ?? {}) } });
      this.frame.removeAttribute("srcdoc");
      this.frame.src = frameUrl(tg.docId, ++this.version, y);
    } catch {
      // アプリの外（ブラウザでの確認用）では、となりのファイルは読めないが、ページだけは出す（配るはずのスクリプトは中に入れる）
      const files: Record<string, string> = { [CAPTURE_FILE]: CAPTURE_SOURCE, ...(tg.files ?? {}) };
      this.frame.srcdoc = html.replace(/<script\b([^>]*?)\bsrc="([^"]+)"([^>]*)><\/script>/g, (all, a: string, src: string, b: string) =>
        src in files ? `<script${a}${b}>${files[src].replace(/<\/script/gi, "<\\/script")}</script>` : all,
      );
    }
  }

  // ───────── ページからの知らせ

  private onMessage(e: MessageEvent) {
    if (e.source !== this.frame.contentWindow || !this.current) return;
    const d = e.data as Record<string, unknown> | null;
    if (!d || typeof d !== "object") return;
    if (typeof d.aizomeScroll === "number") {
      this.scroll.set(this.current.docId, d.aizomeScroll);
      return;
    }
    switch (d.aizome) {
      case "ready":
        this.deps.onReady?.(this.current);
        return;
      case "console": {
        const level = String(d.level ?? "log");
        if (level === "clear") {
          this.clearConsole();
          this.add({ level: "system", text: t("pv.cleared") });
          return;
        }
        this.add({
          level: (["log", "info", "warn", "error", "debug", "table", "dir", "group", "groupCollapsed", "count", "timeEnd", "timeLog"].includes(level) ? level : "log") as ConsoleEntry["level"],
          text: String(d.text ?? ""),
          at: (d.at as ConsoleEntry["at"]) ?? null,
          table: (d.table as ConsoleEntry["table"]) ?? null,
        });
        return;
      }
      case "error": {
        const err: PageError = {
          type: String(d.type ?? "Error"),
          message: String(d.message ?? ""),
          file: String(d.file ?? ""),
          line: Number(d.line ?? 0),
          col: Number(d.col ?? 0),
          stack: String(d.stack ?? ""),
          promise: !!d.promise,
        };
        const ex = this.deps.onError?.(err, this.current) ?? null;
        const head = err.type === "throw" ? `Uncaught ${err.message}` : `${err.promise ? "Uncaught (in promise) " : "Uncaught "}${err.type}: ${err.message}`;
        this.add({ level: "error", text: head, at: err.line ? { file: err.file, line: err.line, col: err.col } : null, hint: ex ? [ex.text, ex.hint].filter(Boolean).join("\n") : undefined });
        return;
      }
      case "result": {
        this.add({ level: d.ok ? "result" : "error", text: String(d.text ?? "") });
        return;
      }
      case "trace":
        if (Array.isArray(d.recs)) this.deps.onTrace?.(d.recs, this.current);
        return;
    }
  }

  // ───────── コンソール

  /** アプリからのお知らせを書く（▶ 実行しました など） */
  note(text: string) {
    this.add({ level: "system", text });
  }

  clearConsole() {
    this.entries = [];
    clear(this.listEl);
    this.updateBadges();
  }

  /** コンソールを開く（たたんでいれば広げる） */
  openConsole() {
    this.consoleEl.classList.remove("collapsed");
  }

  private add(entry: ConsoleEntry) {
    // 同じものが続いたら、まとめて数だけ増やす
    const last = this.entries[this.entries.length - 1];
    if (last && last.level === entry.level && last.text === entry.text && !entry.table && JSON.stringify(last.at) === JSON.stringify(entry.at) && last.hint === entry.hint) {
      last.count = (last.count ?? 1) + 1;
      const el = this.listEl.lastElementChild as HTMLElement | null;
      const badge = el?.querySelector(".pp-count") as HTMLElement | null;
      if (badge) {
        badge.textContent = String(last.count);
        badge.hidden = false;
      }
      this.updateBadges();
      return;
    }
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.shift();
      this.listEl.firstElementChild?.remove();
    }
    const stick = this.listEl.scrollTop + this.listEl.clientHeight >= this.listEl.scrollHeight - 30;
    this.listEl.append(this.renderEntry(entry));
    if (stick) this.listEl.scrollTop = this.listEl.scrollHeight;
    if (entry.level === "error") this.openConsole();
    this.updateBadges();
  }

  private renderEntry(e: ConsoleEntry): HTMLElement {
    const lv = e.level === "debug" ? "debug" : e.level === "warn" ? "warn" : e.level === "error" ? "error" : e.level === "info" ? "info" : e.level === "result" ? "result" : e.level === "input" ? "input" : e.level === "system" ? "system" : "log";
    const row = h("div", { class: `pp-entry lv-${lv}` + (this.onlyErrors && lv !== "error" && lv !== "warn" ? " filtered" : "") });
    const mark = lv === "error" ? "✖" : lv === "warn" ? "⚠" : lv === "result" ? "←" : lv === "input" ? "›" : lv === "info" ? "ⓘ" : "";
    if (mark) row.append(h("span", { class: "pp-mark", "aria-hidden": "true" }, mark));
    const body = h("div", { class: "pp-body" });
    body.append(h("span", { class: "pp-text" }, e.text));
    if (e.table && e.table.rows.length) body.append(this.renderTable(e.table));
    if (e.hint) body.append(h("div", { class: "pp-hint" }, e.hint));
    row.append(body);
    const count = h("span", { class: "pp-count", hidden: !e.count || e.count < 2 }, String(e.count ?? 1));
    row.append(count);
    if (e.at && e.at.line) {
      const at = e.at;
      const name = at.traced ? (this.current?.title ?? "") : (at.file ?? "").split(/[\\/]/).pop()?.split(/[?#]/)[0] ?? "";
      row.append(
        h(
          "button",
          {
            class: "pp-at",
            type: "button",
            title: t("pv.jumpTo"),
            onclick: () => this.current && this.deps.openLocation?.(at, this.current),
          },
          `${decodeURIComponent(name)}:${at.line}`,
        ),
      );
    }
    return row;
  }

  private renderTable(tb: NonNullable<ConsoleEntry["table"]>): HTMLElement {
    const head = h("tr", {}, h("th", {}, "(index)"), ...tb.cols.map((c) => h("th", {}, c)));
    const rows = tb.rows.map((r) => h("tr", {}, h("td", {}, r.key), ...tb.cols.map((c) => h("td", {}, r.cells[c] ?? ""))));
    return h("table", { class: "pp-table" }, h("thead", {}, head), h("tbody", {}, ...rows));
  }

  private updateBadges() {
    let err = 0;
    let warn = 0;
    for (const e of this.entries) {
      if (e.level === "error") err += e.count ?? 1;
      else if (e.level === "warn") warn += e.count ?? 1;
    }
    this.badgeErr.hidden = !err;
    this.badgeErr.textContent = `✖ ${err}`;
    this.badgeWarn.hidden = !warn;
    this.badgeWarn.textContent = `⚠ ${warn}`;
  }

  private toggleFilter() {
    this.onlyErrors = !this.onlyErrors;
    this.filterBtn.classList.toggle("active", this.onlyErrors);
    this.listEl.querySelectorAll(".pp-entry").forEach((el) => {
      const lv = /lv-(\w+)/.exec(el.className)?.[1];
      el.classList.toggle("filtered", this.onlyErrors && lv !== "error" && lv !== "warn");
    });
  }

  private onInputKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      const code = this.inputEl.value.trim();
      if (!code) return;
      this.history.push(code);
      if (this.history.length > 100) this.history.shift();
      this.historyAt = -1;
      this.inputEl.value = "";
      this.add({ level: "input", text: code });
      const win = this.frame.contentWindow;
      if (!win) return;
      win.postMessage({ aizomeEval: code, id: ++this.evalSeq }, "*");
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (!this.history.length) return;
      e.preventDefault();
      if (this.historyAt < 0) this.historyAt = this.history.length;
      this.historyAt = Math.max(0, Math.min(this.history.length, this.historyAt + (e.key === "ArrowUp" ? -1 : 1)));
      this.inputEl.value = this.history[this.historyAt] ?? "";
      return;
    }
    if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      this.clearConsole();
    }
  }

  /** コンソールの高さを、上のふちをドラッグして変える */
  private dragResize(handle: HTMLElement) {
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const start = this.consoleEl.getBoundingClientRect().height;
      const max = Math.max(120, this.el.getBoundingClientRect().height - 80);
      // ドラッグ中は iframe がマウスを取らないように
      this.frame.style.pointerEvents = "none";
      const move = (ev: PointerEvent) => {
        this.consoleHeight = Math.max(70, Math.min(max, start + (startY - ev.clientY)));
        this.consoleEl.style.height = `${this.consoleHeight}px`;
        this.consoleEl.classList.remove("collapsed");
      };
      const up = () => {
        this.frame.style.pointerEvents = "";
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
  }
}
