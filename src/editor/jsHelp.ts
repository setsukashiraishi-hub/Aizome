// JavaScript を書くときの手助け（日本語）：
// - 関数・メソッドの名前にマウスを乗せると、使い方の説明（push(...items) → 数：配列の最後に足す など）
// - ( の中を書いているあいだ、その関数の引数の説明をカーソルの上に出す（今どの引数かを太字で）
import { StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, hoverTooltip, showTooltip, type Tooltip } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { settings } from "../core/settings";
import { t } from "../core/i18n";
import { apiDocAt, type ApiDoc } from "../js/complete";
import { acornFile } from "./liveCheck";

function docBox(doc: ApiDoc, argIndex = -1): HTMLElement {
  const el = document.createElement("div");
  el.className = "cm-js-doc";
  const title = document.createElement("div");
  title.className = "cm-js-doc-title";
  // 引数の中の「今の引数」を太字に
  const m = /^([\w$]+)\((.*)\)(.*)$/.exec(doc.title);
  if (m && argIndex >= 0) {
    title.append(document.createTextNode(`${m[1]}(`));
    const args = splitArgs(m[2]);
    // 今の引数（...items のような残り全部の引数なら、それより後ろもそれ）
    const bold = argIndex < args.length ? argIndex : args[args.length - 1]?.startsWith("...") ? args.length - 1 : -1;
    args.forEach((a, i) => {
      if (i) title.append(document.createTextNode(", "));
      const span = document.createElement(i === bold ? "b" : "span");
      span.textContent = a;
      title.append(span);
    });
    title.append(document.createTextNode(`)${m[3]}`));
  } else title.textContent = doc.title;
  const body = document.createElement("div");
  body.className = "cm-js-doc-body";
  body.textContent = doc.doc;
  const owner = document.createElement("div");
  owner.className = "cm-js-doc-owner";
  owner.textContent = t("jshelp.owner", { owner: doc.owner });
  el.append(title, body, owner);
  return el;
}

/** "a, b = 1, ...rest" → ["a", "b = 1", "...rest"]（かっこの中の , は分けない） */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function inCodeAt(state: EditorState, pos: number): boolean {
  const name = syntaxTree(state).resolveInner(pos, -1).name;
  return !/String|Comment|RegExp|Template/.test(name);
}

/** マウスを乗せたときの説明 */
const apiHover = hoverTooltip(
  (view, pos) => {
    if (!acornFile(view.state) || settings.get("editor.apiHelp") === false || !inCodeAt(view.state, pos)) return null;
    const res = apiDocAt(view.state.doc.toString(), pos);
    if (!res) return null;
    return { pos: res.from, end: res.to, above: true, create: () => ({ dom: docBox(res.doc) }) };
  },
  { hoverTime: 400 },
);

// ───────── ( の中の引数の説明

/** カーソルを囲んでいる、まだ閉じていない ( と、その前の名前の始まり・今の引数の番号 */
function openCall(state: EditorState, pos: number): { nameAt: number; arg: number } | null {
  const text = state.doc.sliceString(Math.max(0, pos - 600), pos);
  const offset = pos - text.length;
  let depth = 0;
  let arg = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === "\n" && depth === 0 && i < text.length - 300) return null;
    if (ch === '"' || ch === "'" || ch === "`") {
      const open = text.lastIndexOf(ch, i - 1);
      if (open < 0) return null;
      i = open;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") depth++;
    else if (ch === "[" || ch === "{") {
      if (depth === 0) return null;
      depth--;
    } else if (ch === "(") {
      if (depth === 0) {
        // ( の前の名前
        let e = i;
        while (e > 0 && /\s/.test(text[e - 1])) e--;
        let s = e;
        while (s > 0 && /[\w$]/.test(text[s - 1])) s--;
        if (s === e) return null;
        const word = text.slice(s, e);
        if (/^(if|for|while|switch|catch|function|return|typeof|await|new)$/.test(word)) return null;
        return { nameAt: offset + s, arg };
      }
      depth--;
    } else if (ch === "," && depth === 0) arg++;
    else if (ch === ";" && depth === 0) return null;
  }
  return null;
}

function signatureTooltip(state: EditorState): Tooltip | null {
  if (!acornFile(state) || settings.get("editor.apiHelp") === false) return null;
  const sel = state.selection.main;
  if (!sel.empty || !inCodeAt(state, sel.head)) return null;
  const call = openCall(state, sel.head);
  if (!call) return null;
  const res = apiDocAt(state.doc.toString(), call.nameAt);
  if (!res || !/\(/.test(res.doc.title)) return null;
  return { pos: sel.head, above: true, strictSide: false, arrow: false, create: () => ({ dom: docBox(res.doc, call.arg) }) };
}

const signatureField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    // 書いている途中に出す。出ているときにカーソルを動かしたら、ついていく（( の外に出たら消す）
    if (tr.docChanged && (tr.isUserEvent("input") || tr.isUserEvent("delete"))) return signatureTooltip(tr.state);
    if (tr.docChanged || tr.selection) return value ? signatureTooltip(tr.state) : null;
    return value;
  },
  provide: (f) => showTooltip.from(f),
});

export function jsHelp(): Extension {
  return [apiHover, signatureField, EditorView.domEventHandlers({ blur: () => false })];
}
