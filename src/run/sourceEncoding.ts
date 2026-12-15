// UTF-8 ではない（Shift_JIS・ANSI・UTF-16 など）ファイルを実行するときの直し。
// Python・Go・Java・gcc などは、ソースを UTF-8 として読む。そこで実行するときだけ、
// 同じフォルダに UTF-8 のコピー（名前.aizome-run.拡張子）を作って動かす（終わったら消す）。
// 行の数は変えないので、エラーの行番号はそのまま。
import { isUtf8 } from "../core/encodings";

/** Windows のもので、ANSI（Shift_JIS）のままのほうが正しく動くもの */
const NATIVE_ANSI = new Set([".ps1", ".bat", ".cmd", ".vbs"]);
/** UTF-8 の BOM があるとエラーになるもの（Java は「﻿ は不正な文字です」、シェルは 1 行目の #! が効かない、PHP は BOM が出力される） */
const BOM_BREAKS = new Set([".java", ".php", ".sh", ".bash", ".zsh", ".kt", ".kts"]);

/** 実行のときに UTF-8 のコピーを作るか */
export function needsUtf8Copy(ext: string, encoding: string, bom: boolean): boolean {
  const e = ext.toLowerCase();
  if (NATIVE_ANSI.has(e)) return false;
  if (!isUtf8(encoding)) return true;
  return bom && BOM_BREAKS.has(e);
}

/** コピーを書くときの文字コード（Windows のものは元のまま、それ以外は BOM なしの UTF-8） */
export function copyEncoding(ext: string, encoding: string, bom: boolean): { encoding: string; bom: boolean } {
  return NATIVE_ANSI.has(ext.toLowerCase()) ? { encoding, bom } : { encoding: "utf-8", bom: false };
}

/**
 * ファイルの中の文字コードの指定を utf-8 に書き換える（1・2 行目だけ。行の数は変えない）
 * - Python：# -*- coding: cp932 -*-（PEP 263）
 * - Ruby：# encoding: Shift_JIS ／ # coding: euc-jp
 */
export function fixCodingDeclaration(text: string, ext: string): string {
  if (![".py", ".pyw", ".rb"].includes(ext.toLowerCase())) return text;
  const lines = text.split("\n");
  for (let i = 0; i < Math.min(2, lines.length); i++) {
    lines[i] = lines[i].replace(/^([ \t\f]*#.*?(?:en)?coding[:=][ \t]*)([-\w.]+)/, (_m, head: string) => head + "utf-8");
  }
  return lines.join("\n");
}
