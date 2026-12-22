// 実行して出た JavaScript のエラー（Node.js・ブラウザ・裏の計算）を、日本語の説明と「いちばんありそうな直し方」にする
import { t } from "../core/i18n";
import type { RuntimeError, RuntimeExplain } from "../run/pyErrors";
import { closestName } from "./check";
import { BROWSER_GLOBALS, BROWSER_ONLY, ES_GLOBALS, NODE_GLOBALS, NODE_ONLY } from "./globals";
import { KNOWN_MEMBERS } from "./apiData";

/** 配列のメソッド（これが「関数ではない」なら、配列ではないものに使っている） */
const ARRAY_METHODS = new Set("map forEach filter reduce reduceRight find findIndex findLast findLastIndex some every includes indexOf join push pop shift unshift slice splice sort reverse concat flat flatMap at fill entries keys values toSorted toReversed".split(" "));

/** ファイルの中の名前（「もしかして」の候補） */
function namesIn(source?: string): Set<string> {
  const pool = new Set<string>([...ES_GLOBALS, ...NODE_GLOBALS, ...BROWSER_GLOBALS]);
  if (source) for (const m of source.matchAll(/[A-Za-z_$][\w$]*/g)) pool.add(m[0]);
  return pool;
}

/**
 * エラーの行で使っている変数の中身が、getElementById・querySelector の結果なら、その id・セレクター
 * （const box = document.getElementById("box"); … box.textContent = … のようなとき）
 */
function elementFrom(text: string, source: string | undefined, line: number | null): string | null {
  const direct = /(?:getElementById|querySelector)\(\s*["'`]([^"'`]+)["'`]\s*\)/.exec(text);
  if (direct) return direct[1];
  if (!source || !line) return null;
  const before = source.split("\n").slice(0, line - 1).join("\n");
  for (const m of text.matchAll(/([A-Za-z_$][\w$]*)\s*\??\./g)) {
    const name = m[1].replace(/\$/g, "\\$");
    const re = new RegExp(`\\b${name}\\s*=\\s*document\\.(?:getElementById|querySelector)\\(\\s*["'\`]([^"'\`]+)["'\`]\\s*\\)`, "g");
    let last: RegExpExecArray | null = null;
    for (let x = re.exec(before); x; x = re.exec(before)) last = x;
    if (last) return last[1];
  }
  return null;
}

/** その行の文字（なければ ""） */
function lineOf(source: string | undefined, line: number | null): string {
  if (!source || !line) return "";
  return source.split("\n")[line - 1] ?? "";
}

export function explainJsRuntime(err: RuntimeError, source?: string): RuntimeExplain {
  const type = err.type ?? /^(\w+):/.exec(err.message)?.[1] ?? "Error";
  return explainJsError(err, source) ?? { text: t("jsrt.generic", { type, message: err.message.replace(/^\w+:\s*/, "").trim() }) };
}

/** よく出るエラーなら説明と直し方（知らないエラーなら null） */
export function explainJsError(err: RuntimeError, source?: string): RuntimeExplain | null {
  const type = err.type ?? /^(\w+):/.exec(err.message)?.[1] ?? "Error";
  const msg = err.message.replace(/^\w+:\s*/, "").trim();
  const text = lineOf(source, err.line);
  const r = (key: string, args: Record<string, string> = {}, extra: Partial<RuntimeExplain> = {}): RuntimeExplain => ({ text: t(key, args), ...extra });
  let m: RegExpExecArray | null;

  // ── 名前がない
  if ((m = /^(\S+) is not defined$/.exec(msg))) {
    const name = m[1];
    if (name === "require" || name === "module" || name === "exports") return r("jsrt.requireInModule", { name }, { hint: t("jsrt.requireInModuleHint") });
    if (name === "__dirname" || name === "__filename") return r("jsrt.dirnameInModule", { name }, { hint: t("jsrt.dirnameInModuleHint") });
    if (BROWSER_ONLY.has(name) || /^(HTML\w*Element|Image|Audio|requestAnimationFrame|cancelAnimationFrame)$/.test(name)) {
      return r("jsrt.browserOnly", { name }, { hint: t(name === "prompt" || name === "alert" || name === "confirm" ? "jsrt.promptHint" : "jsrt.browserOnlyHint") });
    }
    if (NODE_ONLY.has(name)) return r("jsrt.nodeOnly", { name }, { hint: t("jsrt.nodeOnlyHint") });
    const pool = namesIn(source);
    pool.delete(name);
    const near = closestName(name, pool, { prefix: true });
    if (near) return r("jsrt.notDefinedNear", { name, near }, { fix: { find: name, to: near }, hint: t("jsrt.notDefinedNearHint", { near }) });
    return r("jsrt.notDefined", { name }, { hint: t("jsrt.notDefinedHint", { name }) });
  }
  if ((m = /^Cannot access '([^']+)' before initialization$/.exec(msg))) return r("jsrt.tdz", { name: m[1] }, { hint: t("jsrt.tdzHint") });

  // ── undefined・null の中を見た
  if ((m = /^Cannot read propert(?:y|ies) of (undefined|null)(?: \(reading '([^']*)'\))?/.exec(msg))) {
    const what = m[1];
    const prop = m[2] ?? "";
    // getElementById・querySelector の結果が null
    const sel = what === "null" ? elementFrom(text, source, err.line) : null;
    if (sel) return r("jsrt.readNullElement", { prop, sel }, { hint: t("jsrt.readNullElementHint", { sel }) });
    if (/\[[^\]]+\]/.test(text) && /\b(for|while)\b|\[\s*\w+\s*[-+]\s*1\s*\]|\[\s*\w+\.length\s*\]/.test(text + (source ?? "").split("\n").slice(Math.max(0, (err.line ?? 1) - 4), err.line ?? 1).join("\n"))) {
      return r("jsrt.readUndefined", { what, prop }, { hint: t("jsrt.readIndexHint") });
    }
    return r("jsrt.readUndefined", { what, prop }, { hint: t("jsrt.readUndefinedHint") });
  }
  if ((m = /^Cannot set propert(?:y|ies) of (undefined|null)(?: \(setting '([^']*)'\))?/.exec(msg))) {
    const sel = m[1] === "null" ? elementFrom(text, source, err.line) : null;
    if (sel) return r("jsrt.readNullElement", { prop: m[2] ?? "", sel }, { hint: t("jsrt.readNullElementHint", { sel }) });
    return r("jsrt.setUndefined", { what: m[1], prop: m[2] ?? "" }, { hint: t("jsrt.readUndefinedHint") });
  }
  if ((m = /^Cannot destructure property '([^']+)' of '([^']+)' as it is (undefined|null)/.exec(msg))) return r("jsrt.destructure", { prop: m[1], what: m[3] }, { hint: t("jsrt.readUndefinedHint") });
  if ((m = /^Cannot destructure '([^']+)' as it is (undefined|null)/.exec(msg))) return r("jsrt.destructure", { prop: m[1], what: m[2] }, { hint: t("jsrt.readUndefinedHint") });

  // ── 関数ではない
  if ((m = /^(.+?) is not a function(?: or its return value is not iterable)?$/.exec(msg))) {
    const name = m[1].replace(/^\(intermediate value\)\.?/, "");
    const member = /\.([\w$]+)$/.exec(name)?.[1];
    if (/or its return value is not iterable/.test(msg)) return r("jsrt.notIterable", { name }, { hint: t("jsrt.notIterableHint") });
    if (member) {
      // つづりのまちがい（arr.pus・document.getElementByID）
      if (!KNOWN_MEMBERS.has(member)) {
        const near = closestName(member, KNOWN_MEMBERS);
        if (near) return r("jsrt.notFunctionNear", { name, near }, { fix: { find: member, to: near, attr: true }, hint: t("jsrt.notFunctionNearHint", { near }) });
      }
      if (ARRAY_METHODS.has(member)) {
        const coll = /getElementsBy(?:ClassName|TagName|Name)|\.children\b/.test(text);
        return r("jsrt.notArray", { name: name.replace(/\.[\w$]+$/, ""), method: member }, { hint: t(coll ? "jsrt.notArrayCollHint" : "jsrt.notArrayHint") });
      }
    }
    return r("jsrt.notFunction", { name }, { hint: t("jsrt.notFunctionHint") });
  }
  if ((m = /^(.+?) is not iterable/.exec(msg)) || /^Spread syntax requires/.test(msg)) return r("jsrt.notIterable", { name: m?.[1]?.replace(/ \(cannot read property.*$/, "") ?? "" }, { hint: t("jsrt.notIterableHint") });
  if (/^Assignment to constant variable/.test(msg)) return r("jsrt.constAssign", {}, { hint: t("jsrt.constAssignHint") });
  if ((m = /^Class constructor (\w+) cannot be invoked without 'new'/.exec(msg))) return r("jsrt.classNoNew", { name: m[1] }, { fix: { find: m[1], to: `new ${m[1]}` } });
  if ((m = /^(.+?) is not a constructor/.exec(msg))) return r("jsrt.notConstructor", { name: m[1] }, { hint: t("jsrt.notConstructorHint") });
  if (/^Converting circular structure to JSON/.test(msg)) return r("jsrt.circularJson", {}, { hint: t("jsrt.circularJsonHint") });
  if (/^Do not know how to serialize a BigInt/.test(msg)) return r("jsrt.bigintJson");
  if (/^Cannot mix BigInt and other types/.test(msg)) return r("jsrt.bigintMix", {}, { hint: t("jsrt.bigintMixHint") });
  if (/^Cannot convert undefined or null to object/.test(msg)) return r("jsrt.nullToObject", {}, { hint: t("jsrt.readUndefinedHint") });
  if (/^Reduce of empty array with no initial value/.test(msg)) return r("jsrt.reduceEmpty", {}, { hint: t("jsrt.reduceEmptyHint") });
  if ((m = /^Cannot assign to read only property '([^']+)'/.exec(msg))) return r("jsrt.readOnly", { prop: m[1] });
  if ((m = /^Cannot add property ([^,]+), object is not extensible/.exec(msg))) return r("jsrt.notExtensible", { prop: m[1] });

  // ── 範囲
  if (/^Maximum call stack size exceeded/.test(msg)) return r("jsrt.stack", {}, { hint: t("jsrt.stackHint") });
  if (/^Invalid array length/.test(msg)) return r("jsrt.arrayLength");
  if (/^Invalid string length/.test(msg)) return r("jsrt.stringLength");
  if ((m = /^Invalid count value: (.+)$/.exec(msg))) return r("jsrt.repeatCount", { n: m[1] });
  if ((m = /^(toFixed|toPrecision|toString)\(\) (?:digits|radix) argument must be between/.exec(msg))) return r("jsrt.digits", { method: m[1] });
  if (/^Invalid time value/.test(msg)) return r("jsrt.invalidDate", {}, { hint: t("jsrt.invalidDateHint") });

  // ── JSON・正規表現
  if (/JSON|Unexpected token .* in JSON|is not valid JSON|Unexpected end of JSON input/.test(msg) && (type === "SyntaxError" || /JSON\.parse/.test(text))) {
    return r("jsrt.json", {}, { hint: t(/Unexpected end of JSON input/.test(msg) ? "jsrt.jsonEmptyHint" : "jsrt.jsonHint") });
  }
  if (/^Invalid regular expression/.test(msg)) return r("jsrt.regex", { detail: msg.replace(/^Invalid regular expression:\s*/, "") });

  // ── Node.js のファイル・通信・モジュール
  if ((m = /^Cannot find module '([^']+)'/.exec(msg)) || (m = /^Cannot find package '([^']+)'/.exec(msg))) {
    const name = m[1];
    if (/^[./]|^[A-Za-z]:[\\/]/.test(name)) return r("jsrt.moduleFile", { name }, { hint: t("jsrt.moduleFileHint") });
    const pkg = name.startsWith("@") ? name.split("/").slice(0, 2).join("/") : name.split("/")[0];
    return r("jsrt.modulePkg", { name: pkg }, { hint: t("jsrt.modulePkgHint", { name: pkg }), install: `npm:${pkg}` });
  }
  if ((m = /ENOENT: no such file or directory, \w+ '([^']+)'/.exec(msg))) return r("jsrt.enoent", { file: m[1] }, { hint: t("jsrt.enoentHint") });
  if ((m = /EACCES: permission denied, \w+ '([^']+)'/.exec(msg))) return r("jsrt.eacces", { file: m[1] });
  if ((m = /EISDIR: illegal operation on a directory/.exec(msg))) return r("jsrt.eisdir");
  if ((m = /listen EADDRINUSE: address already in use (?:.*:)?(\d+)/.exec(msg))) return r("jsrt.eaddrinuse", { port: m[1] }, { hint: t("jsrt.eaddrinuseHint") });
  if ((m = /connect ECONNREFUSED (.+)$/.exec(msg))) return r("jsrt.econnrefused", { addr: m[1] }, { hint: t("jsrt.econnrefusedHint") });
  if (/^fetch failed|^Failed to fetch|NetworkError/.test(msg)) return r("jsrt.fetchFailed", {}, { hint: t("jsrt.fetchFailedHint") });

  // ── 自分で throw したもの
  if (type === "throw") return r("jsrt.thrownValue", { value: msg });
  if (type === "Error" || /^[A-Z]\w*Error$/.test(type) && !/^(Type|Reference|Range|Syntax|Eval|URI)Error$/.test(type)) {
    return r("jsrt.thrown", { type, message: msg }, { hint: t("jsrt.thrownHint") });
  }
  return null;
}
