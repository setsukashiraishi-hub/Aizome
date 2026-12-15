// C・C++ を動かすための下ごしらえ（ファイルを読み書きしない部分。node だけで試せる）
//
// - void main：教科書によく出てくるが、C++ ではエラー（'::main' must return 'int'）、C でも終了コードがでたらめになる。
//   そこで -Dmain=aiz_user_main で自分の main を別の名前にして、ちゃんとした int main から呼ぶ（行番号は変わらない）
// - 分割コンパイル：#include "keisan.h" があって、同じ場所に keisan.c があれば一緒にコンパイルする
// - Visual Studio が作る stdafx.h・pch.h：なければ代わりを置く
// - UTF-8 ではないヘッダー（Shift_JIS など）：UTF-8 にしたコピーを使う（#line で元の場所と行番号のまま）

export type CLang = "c" | "cpp";

/** void main を呼ぶときの、自分の main の新しい名前 */
export const USER_MAIN = "aiz_user_main";

const HEADER_EXT = /\.(h|hpp|hh|hxx|h\+\+|inl|ipp)$/i;
export const SOURCE_EXTS: Record<CLang, string[]> = { c: [".c"], cpp: [".cpp", ".cc", ".cxx", ".c++"] };

/** コメント・文字列・文字を空白にする（位置と改行はそのまま。かっこを数えるため） */
export function maskCode(src: string): string {
  const out = src.split("");
  let i = 0;
  const blank = (from: number, to: number) => {
    for (let k = from; k < to && k < out.length; k++) if (out[k] !== "\n") out[k] = " ";
  };
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      let j = i + 2;
      // 行の終わりの \ は次の行に続く
      while (j < src.length && !(src[j] === "\n" && src[j - 1] !== "\\")) j++;
      blank(i, j);
      i = j;
    } else if (c === "/" && n === "*") {
      const j = src.indexOf("*/", i + 2);
      const end = j < 0 ? src.length : j + 2;
      blank(i, end);
      i = end;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
    } else {
      i++;
    }
  }
  return out.join("");
}

/** その位置の { } の深さ */
function depthAt(masked: string, index: number): number {
  let d = 0;
  for (let k = 0; k < index; k++) {
    if (masked[k] === "{") d++;
    else if (masked[k] === "}") d--;
  }
  return d;
}

/** ( の位置から、対応する ) の位置 */
function closeParen(masked: string, open: number): number {
  let d = 0;
  for (let k = open; k < masked.length; k++) {
    if (masked[k] === "(") d++;
    else if (masked[k] === ")" && --d === 0) return k;
  }
  return -1;
}

/** いちばん外側（{ } の外）にある void main(...) の、( ) の中の文字。なければ null */
export function voidMainParams(src: string): string | null {
  const masked = maskCode(src);
  const re = /(^|[\s;}])void\s+main\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked))) {
    const start = m.index + m[1].length;
    if (depthAt(masked, start) !== 0) continue;
    const open = masked.indexOf("(", start);
    const close = closeParen(masked, open);
    if (close < 0) continue;
    // 定義（{ が続く）のときだけ。void main(void); の宣言だけなら次を探す
    const after = masked.slice(close + 1).match(/^\s*(\{|;)/);
    if (after?.[1] !== "{") continue;
    return src.slice(open + 1, close).trim();
  }
  return null;
}

/** 引数の数（void・空は 0） */
export function paramCount(params: string): number {
  const p = params.trim();
  if (!p || p === "void") return 0;
  let depth = 0;
  let n = 1;
  for (const ch of maskCode(p)) {
    if (ch === "(" || ch === "[" || ch === "<") depth++;
    else if (ch === ")" || ch === "]" || ch === ">") depth--;
    else if (ch === "," && depth === 0) n++;
  }
  return n;
}

/** main を定義しているか（ほかのファイルを一緒にコンパイルしてよいか調べるため） */
export function definesMain(src: string): boolean {
  const masked = maskCode(src);
  const re = /\b(?:w?main|_tmain|WinMain|wWinMain)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked))) {
    if (depthAt(masked, m.index) !== 0) continue;
    const close = closeParen(masked, masked.indexOf("(", m.index));
    if (close >= 0 && /^\s*\{/.test(masked.slice(close + 1))) return true;
  }
  return false;
}

/** #include "..." の名前（コメントの中は数えない） */
export function quotedIncludes(src: string): string[] {
  const masked = maskCode(src).split("\n");
  const out: string[] = [];
  src.split("\n").forEach((line, i) => {
    const m = /^\s*#\s*include\s*"([^"]+)"/.exec(line);
    if (m && /^\s*#/.test(masked[i] ?? "") && !out.includes(m[1])) out.push(m[1]);
  });
  return out;
}

export function isHeaderName(name: string): boolean {
  return HEADER_EXT.test(name);
}

/** void main を動かすための、ちゃんとした int main（自分の main は -Dmain=aiz_user_main で名前が変わっている） */
export function mainWrapper(params: string, isWindows: boolean): string {
  const n = paramCount(params);
  const proto = params.trim() === "" ? "" : params.trim();
  const lines = [
    "/* Aizome：void main を動かすための入り口（void main は C++ ではエラーになり、C でも終了コードが決まらないため） */",
    "#undef main",
  ];
  if (isWindows && /\b_?T(CHAR|STR)\b/.test(params)) lines.push("#include <tchar.h>");
  lines.push(`void ${USER_MAIN}(${proto});`);
  if (n === 0) {
    lines.push(`int main(void) { ${USER_MAIN}(); return 0; }`);
  } else if (n === 1) {
    lines.push(`int main(int argc, char **argv) { (void)argv; ${USER_MAIN}(argc); return 0; }`);
  } else if (n === 2) {
    lines.push(`int main(int argc, char **argv) { ${USER_MAIN}(argc, argv); return 0; }`);
  } else {
    lines.push(`int main(int argc, char **argv, char **envp) { ${USER_MAIN}(argc, argv, envp); return 0; }`);
  }
  return lines.join("\n") + "\n";
}

/** Visual Studio が作るヘッダー。ないときに置く代わりの中身 */
export function vsHeaderStub(name: string, lang: CLang, isWindows: boolean): string | null {
  const base = name.toLowerCase();
  const tchar = isWindows ? "#include <tchar.h>\n" : "";
  if (base === "stdafx.h" || base === "pch.h") {
    return lang === "cpp"
      ? `#pragma once\n// Aizome：Visual Studio の ${name} の代わり\n#include <cstdio>\n#include <cstdlib>\n#include <cstring>\n#include <iostream>\n#include <string>\n${tchar}`
      : `#pragma once\n/* Aizome：Visual Studio の ${name} の代わり */\n#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n${tchar}`;
  }
  if (base === "targetver.h" || base === "framework.h") return `#pragma once\n`;
  return null;
}

/** #line で使う、元のファイルの場所（\ は / にする） */
export function lineDirective(originalPath: string): string {
  return `#line 1 "${originalPath.replace(/\\/g, "/").replace(/"/g, '\\"')}"`;
}

/** gcc の版（"14.2.0" → 14） */
export function majorVersion(v: string): number {
  const m = /(\d+)/.exec(v);
  return m ? Number(m[1]) : 0;
}

/**
 * gcc・g++（clang）に渡すオプション
 * - C++：GNU 拡張つきの C++17（M_PI などが使える。-std=c++17 だと Windows の math.h で M_PI がなくなる）
 * - C（GCC 14 から）：宣言のない関数などがエラーになったので、昔の書き方も動くように警告に戻す
 */
export function gccFlags(o: { lang: CLang; version: number; clang: boolean; isWindows: boolean; voidMain: boolean }): string[] {
  const f: string[] = [];
  if (o.lang === "cpp" && (o.clang || o.version === 0 || o.version >= 8)) f.push("-std=gnu++17");
  if (o.lang === "c" && !o.clang && o.version >= 14) f.push("-fpermissive");
  if (o.voidMain) f.push(`-Dmain=${USER_MAIN}`);
  return f;
}
