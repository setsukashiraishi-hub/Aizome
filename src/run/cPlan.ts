// C・C++ をコンパイルする前の準備（どのファイルを一緒にコンパイルするか・直したコピー・代わりのヘッダー）。
// ファイルの読み書きは io で受け取るので、node でも試せる。くわしくは cBuild.ts
import { isUtf8 } from "../core/encodings";
import { basename, dirname, extname, join, resolveIn, stripExt } from "../core/paths";
import { SOURCE_EXTS, definesMain, isHeaderName, lineDirective, mainWrapper, quotedIncludes, voidMainParams, vsHeaderStub, type CLang } from "./cBuild";

export interface CIo {
  /** 文字コードを判定して読む。読めなければ null */
  read(path: string): Promise<{ text: string; encoding: string } | null>;
  exists(path: string): Promise<boolean>;
  /** UTF-8 で書く */
  write(path: string, text: string): Promise<void>;
  mkdir(path: string): Promise<void>;
}

export interface CPlanInput {
  lang: CLang;
  /** コンパイルするファイル（実行用のコピーや「値を見る」のファイルのこともある） */
  main: string;
  /** そのファイルが本当にある場所（#include "..." を探す場所） */
  srcDir: string;
  /** 作業用のフォルダ（コピー・代わりのヘッダー・できた .exe を置く） */
  workDir: string;
  isWindows: boolean;
  /** void main を包むか（Visual Studio の cl は void main をそのまま動かせるので false） */
  wrapVoidMain: boolean;
}

export interface CPlan {
  /** コンパイルするファイル（最初が main のあるファイル） */
  sources: string[];
  /** void main を包んだか */
  voidMain: boolean;
  /** #include "..." を探す場所（gcc の -iquote）と、代わりのヘッダーの場所（-I） */
  quoteDirs: string[];
  includeDirs: string[];
  /** UTF-8 に直して使ったファイルの名前 */
  converted: string[];
  /** 代わりを置いたヘッダー（stdafx.h など） */
  stubs: string[];
  /** 一緒にコンパイルするほかのファイル（分割コンパイル） */
  extras: string[];
}

const MAX_FILES = 40;

export async function planC(input: CPlanInput, io: CIo): Promise<CPlan> {
  const { lang, main, srcDir, workDir, isWindows } = input;
  const srcCopyDir = join(workDir, "src");
  const stubDir = join(workDir, "include");
  const mainText = (await io.read(main))?.text ?? "";
  await io.mkdir(workDir);

  // 1. #include "..." をたどって、ヘッダーと、同じ名前のソース（keisan.h → keisan.c）を集める
  const headers = new Map<string, { text: string; encoding: string }>();
  const extras = new Map<string, { text: string; encoding: string }>();
  const missing = new Set<string>();
  const queue: { text: string; dir: string }[] = [{ text: mainText, dir: srcDir }];
  const mainBase = basename(main).replace(/\.aizome-run(?=\.)/, "").toLowerCase();
  while (queue.length && headers.size + extras.size < MAX_FILES) {
    const { text, dir } = queue.shift()!;
    for (const inc of quotedIncludes(text)) {
      const path = resolveIn(dir, inc);
      if (headers.has(path)) continue;
      const read = (await io.exists(path)) ? await io.read(path) : null;
      if (!read) {
        missing.add(inc);
        continue;
      }
      headers.set(path, read);
      queue.push({ text: read.text, dir: dirname(path) });
      if (!isHeaderName(inc)) continue;
      // 同じ名前のソース（main のないもの）を一緒にコンパイルする
      for (const ext of SOURCE_EXTS[lang]) {
        const src = stripExt(path) + ext;
        if (extras.has(src) || basename(src).toLowerCase() === mainBase || src === main) continue;
        if (!(await io.exists(src))) continue;
        const r = await io.read(src);
        if (!r || definesMain(r.text)) continue;
        extras.set(src, r);
        queue.push({ text: r.text, dir: dirname(src) });
        break;
      }
    }
  }

  // #include "keisan.c" のように直接読み込んでいるものは、一緒にコンパイルしない（2 回になってしまう）
  for (const path of [...extras.keys()]) if (headers.has(path)) extras.delete(path);

  // 2. Visual Studio のヘッダー（stdafx.h・pch.h など）がなければ、代わりを置く
  const stubs: string[] = [];
  for (const name of missing) {
    const body = vsHeaderStub(basename(name), lang, isWindows);
    if (body === null) continue;
    await io.mkdir(stubDir);
    await io.write(join(stubDir, basename(name)), body);
    stubs.push(basename(name));
  }

  // 3. UTF-8 ではないヘッダー・ソースがあれば、UTF-8 のコピーを作業用のフォルダに置く（main も一緒に）
  const notUtf8 = [...headers, ...extras].filter(([, r]) => !isUtf8(r.encoding));
  const converted: string[] = [];
  let sources = [main, ...extras.keys()];
  const quoteDirs: string[] = [];
  if (notUtf8.length) {
    await io.mkdir(srcCopyDir);
    const copied = new Map<string, string>();
    const copyOf = async (path: string, text: string) => {
      // srcDir の中のファイルは同じ相対パスで置く（#include "sub/x.h" も見つかるように）
      const norm = (x: string) => x.replace(/\\/g, "/");
      const rel = norm(path).startsWith(norm(srcDir) + "/") ? path.slice(srcDir.length + 1) : basename(path);
      const dest = join(srcCopyDir, rel);
      if (/[\\/]/.test(rel)) await io.mkdir(dirname(dest));
      await io.write(dest, `${lineDirective(path)}\n${text}`);
      copied.set(path, dest);
      return dest;
    };
    for (const [path, r] of notUtf8) {
      await copyOf(path, r.text);
      converted.push(basename(path));
    }
    // main も同じ場所に置く（同じ場所の、UTF-8 にしたヘッダーがいちばん先に使われるように）
    const mainCopy = join(srcCopyDir, basename(main));
    await io.write(mainCopy, `${lineDirective(main)}\n${mainText}`);
    sources = [mainCopy, ...[...extras.keys()].map((p) => copied.get(p) ?? p)];
    quoteDirs.push(srcDir);
  } else if (dirname(main) !== srcDir) {
    // 「値を見る」のコピーなど、別の場所のファイルでも、元の場所のヘッダーが見つかるように
    quoteDirs.push(srcDir);
  }

  // 4. void main を包む
  let voidMain = false;
  if (input.wrapVoidMain) {
    const params = voidMainParams(mainText);
    if (params !== null) {
      voidMain = true;
      const wrapper = join(workDir, lang === "cpp" ? "aizome_main.cpp" : "aizome_main.c");
      await io.mkdir(workDir);
      await io.write(wrapper, mainWrapper(params, isWindows));
      sources.push(wrapper);
    }
  }

  return {
    sources,
    voidMain,
    quoteDirs,
    includeDirs: stubs.length ? [stubDir] : [],
    converted,
    stubs,
    extras: [...extras.keys()].map((p) => basename(p)),
  };
}

/** 実行ファイルの名前 */
export function exeName(main: string, isWindows: boolean): string {
  const stem = stripExt(basename(main)).replace(/\.aizome-run$/, "").replace(/[^\w.-]/g, "_") || "app";
  return isWindows ? `${stem}.exe` : stem;
}

/** 拡張子から C か C++ か */
export function cLangOf(path: string): CLang | null {
  const e = extname(path);
  if (e === ".c") return "c";
  if ([".cpp", ".cc", ".cxx", ".c++"].includes(e)) return "cpp";
  return null;
}
