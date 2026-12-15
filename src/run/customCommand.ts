// 「コマンドで実行」：自分で書いたコマンド（cl mouse.cpp user32.lib・python test.py・javac Main.java など）を読み取る。
// どの道具か・どのファイルをコンパイルするか・できるプログラムは何か・文字化けを防ぐために足すものは何か、を決める。
// ファイルの読み書きはしないので、node だけで試せる。
import { JAVAC_TOOL, RUN_TOOLS, type Toolchain } from "./build";

/** 読み取り方を知っている道具（それ以外は "other"：書いたとおりに動かすだけ） */
export type CmdTool =
  | "msvc" // cl・clang-cl
  | "gcc" // gcc・g++・clang・gfortran・tcc など
  | "csc" // csc・vbc・mcs
  | "javac"
  | "java"
  | "kotlinc"
  | "tsc"
  | "go"
  | "rustc"
  | "swiftc"
  | "ghc"
  | "fpc"
  | "nim"
  | "zig"
  | "dmd"
  | "dart"
  | "cobc"
  | "crystal"
  | "ocaml"
  | "other";

/** コンパイルしてできるもの（続けて動かすため） */
export type CmdOutput =
  | { kind: "exe"; path: string }
  | { kind: "java"; classDir: string; mainClass: string; classPath: string[] }
  /** kotlin が true：Kotlin の部品（-include-runtime）が入っていないので、kotlin コマンドで動かす */
  | { kind: "jar"; path: string; kotlin: boolean }
  | { kind: "kotlin"; classDir: string; mainClass: string }
  | { kind: "node"; path: string };

export interface CmdAnalysis {
  tool: CmdTool;
  /** 1 つ目の言葉（cl・gcc・python など。小文字・.exe なし） */
  program: string;
  /** 2 つ目からの言葉（" " は外したもの） */
  args: string[];
  /** && | > などで、自分で続きを書いている（そのときは、できたプログラムを勝手に実行しない） */
  chained: boolean;
  /** コンパイルするファイル */
  sources: string[];
  /** できるプログラム（コンパイルだけ・ライブラリを作るとき・自分で動かすコマンドは null） */
  output: CmdOutput | null;
  /** 画面のプログラム（Windows フォーム・/SUBSYSTEM:WINDOWS など） */
  gui: boolean;
  /** ファイルをそのまま動かすコマンド（python test.py・go run・node など）。そのファイルを UTF-8 のコピーに置きかえてもよい */
  runsFile: boolean;
}

export interface Token {
  value: string;
  start: number;
  end: number;
}

/** cmd と同じように言葉に分ける（" " の中の空白は分けない。" は外す）。元の文字の場所も返す */
export function tokenSpans(line: string): Token[] {
  const out: Token[] = [];
  let cur = "";
  let inQuote = false;
  let has = false;
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (!has) start = i;
      inQuote = !inQuote;
      has = true;
    } else if (!inQuote && /\s/.test(ch)) {
      if (has) out.push({ value: cur, start, end: i });
      cur = "";
      has = false;
    } else {
      if (!has) start = i;
      cur += ch;
      has = true;
    }
  }
  if (has) out.push({ value: cur, start, end: line.length });
  return out;
}

/** cmd と同じように言葉に分ける（" " の中の空白は分けない。" は外す） */
export function tokenize(line: string): string[] {
  return tokenSpans(line).map((t) => t.value);
}

/** " " の外に && | & > < があるか */
export function isChained(line: string): boolean {
  return /[&|<>]/.test(line.replace(/"[^"]*"/g, ""));
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const stemOf = (p: string) => baseName(p).replace(/\.[^.]*$/, "");
const hasExt = (p: string) => /\.[^.\\/]+$/.test(baseName(p));
/** ファイルのあるフォルダ（最後の区切りまで。なければ ""） */
const dirOf = (p: string) => {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(0, i + 1) : "";
};
const joinRel = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, "")}${dir.includes("\\") ? "\\" : "/"}${name}`;
const isUtf8Name = (e: string) => /^utf-?8$/i.test(e);

const C_SOURCE = /\.(c|cc|cpp|cxx|c\+\+)$/i;
const GCC_SOURCE = /\.(c|cc|cp|cpp|cxx|c\+\+|m|mm|f|for|ftn|fpp|f77|f90|f95|f03|f08|d|s|sx)$/i;
const GCC_NAMES = /^(gcc|g\+\+|cc|c\+\+|clang|clang\+\+|gfortran|tcc|gdc|icx|icpx|icc)$/;
/** gcc-13・x86_64-w64-mingw32-gcc のような名前 */
const GCC_OTHER = /(^|-)(gcc|g\+\+|gfortran|clang|clang\+\+)(-[\d.]+)?$/;
/** / か - で始まるオプション（/home/a.c のような Mac・Linux の場所は除く） */
const isOption = (a: string) => a.length > 1 && /^[/-]/.test(a) && !(a.startsWith("/") && C_SOURCE.test(a) && a.indexOf("/", 1) > 0);

/** ファイルをそのまま動かすもの（ファイルを UTF-8 のコピーに置きかえても、できるものの名前が変わらない） */
const RUNNERS = new Set([
  "py",
  "pythonw",
  "ruby",
  "php",
  "perl",
  "node",
  "deno",
  "bun",
  "lua",
  "lua54",
  "luajit",
  "rscript",
  "julia",
  "elixir",
  "escript",
  "groovy",
  "racket",
  "ocaml",
  "tclsh",
  "wish",
  "bash",
  "sh",
  "zsh",
  "fish",
  "runghc",
  "runhaskell",
  "rdmd",
  "scala",
  "scala-cli",
  "kotlin",
  "awk",
  "gawk",
  "tsx",
  "ts-node",
  "cscript",
  "wscript",
  "powershell",
  "pwsh",
  "octave",
  "octave-cli",
  "clojure",
  "clj",
  "jshell",
]);

/** python・python3・python3.12 */
export const isPythonProgram = (p: string) => /^python(3(\.\d+)?)?$/i.test(p);

interface Ctx {
  isWindows: boolean;
  cwdName?: string;
  /** Windows なら .exe を付ける */
  exe: (p: string) => string;
}

/** コマンドを読み取る（cwdName：実行するフォルダの名前。go build で使う） */
export function analyze(line: string, o: { isWindows: boolean; cwdName?: string }): CmdAnalysis {
  const tokens = tokenize(line.trim());
  const program = baseName(tokens[0] ?? "").toLowerCase().replace(/\.exe$/, "");
  const args = tokens.slice(1);
  const c: Ctx = { isWindows: o.isWindows, cwdName: o.cwdName, exe: (p) => (o.isWindows && !hasExt(p) ? `${p}.exe` : p) };
  const r: CmdAnalysis = { tool: "other", program, args, chained: isChained(line), sources: [], output: null, gui: false, runsFile: false };

  // npx tsc a.ts・npx tsx a.ts のように npx から使うときは、その中のコマンドで決める
  let t = program;
  let a = args;
  if (program === "npx" || program === "pnpx" || program === "bunx") {
    let i = 0;
    while (i < args.length && args[i].startsWith("-")) {
      if (/^(-p|--package)$/.test(args[i])) i++;
      i++;
    }
    if (i < args.length) {
      t = baseName(args[i]).toLowerCase().replace(/\.(cmd|exe)$/, "");
      a = args.slice(i + 1);
    }
  }

  if (t === "cl" || t === "clang-cl") return msvc(r, a, c);
  if (GCC_NAMES.test(t) || GCC_OTHER.test(t)) return gccLike(r, a, c);
  if (t === "csc" || t === "mcs" || t === "vbc") return csLike(r, a, c, t === "vbc" ? /\.vb$/i : /\.cs$/i);
  if (t === "javac") return javacLike(r, a, c);
  if (t === "java" || t === "javaw") {
    r.tool = "java";
    r.runsFile = a.some((x) => !x.startsWith("-") && /\.java$/i.test(x));
    return r;
  }
  if (t === "kotlinc" || t === "kotlinc-jvm") return kotlincLike(r, a);
  if (t === "tsc") return tscLike(r, a);
  if (t === "go") {
    if (a[0] === "run") {
      r.tool = "go";
      r.runsFile = true;
      return r;
    }
    return a[0] === "build" ? goBuild(r, a, c) : r;
  }
  if (t === "rustc") return rustcLike(r, a, c);
  if (t === "swiftc") return swiftcLike(r, a, c);
  if (t === "swift") {
    r.runsFile = a.some((x) => /\.swift$/i.test(x));
    return r;
  }
  if (t === "ghc") return ghcLike(r, a, c);
  if (t === "fpc" || t === "ppcx64" || t === "ppc386") return fpcLike(r, a, c);
  if (t === "nim") return nimLike(r, a, c);
  if (t === "zig") {
    if (a[0] === "run") {
      r.runsFile = true;
      return r;
    }
    if (a[0] === "cc" || a[0] === "c++") return gccLike(r, a.slice(1), c);
    return a[0] === "build-exe" ? zigBuild(r, a, c) : r;
  }
  if (t === "dmd" || t === "ldc2" || t === "ldmd2") return dmdLike(r, a, c);
  if (t === "dart") {
    if (a[0] === "run" || (a[0] && /\.dart$/i.test(a[0]))) {
      r.runsFile = true;
      return r;
    }
    return a[0] === "compile" ? dartCompile(r, a) : r;
  }
  if (t === "cobc") return cobcLike(r, a, c);
  if (t === "crystal") {
    if (a[0] === "run" || (a[0] && /\.cr$/i.test(a[0]))) {
      r.runsFile = true;
      return r;
    }
    return a[0] === "build" ? crystalBuild(r, a, c) : r;
  }
  if (/^ocaml(opt|c)(\.opt)?$/.test(t)) return ocamlLike(r, a, c);
  if (t === "dotnet") {
    // dotnet run ファイル.cs（.NET 10）・dotnet fsi ファイル.fsx
    r.runsFile = (a[0] === "run" || a[0] === "fsi") && a.some((x) => /\.(cs|fsx)$/i.test(x));
    return r;
  }
  r.runsFile = isPythonProgram(t) || RUNNERS.has(t);
  return r;
}

function msvc(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "msvc";
  let fe: string | null = null;
  let linkOut: string | null = null;
  let noRun = false;
  let inLink = false;
  let firstInput: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (inLink) {
      const out = /^[/-]out:(.+)$/i.exec(a);
      if (out) linkOut = out[1];
      if (/^[/-]dll$/i.test(a)) noRun = true;
      if (/^[/-]subsystem:windows/i.test(a)) r.gui = true;
      continue;
    }
    if (/^[/-]link$/i.test(a)) {
      inLink = true;
      continue;
    }
    if (/^[/-]fe:?$/i.test(a) && args[i + 1]) {
      fe = args[++i];
      continue;
    }
    const m = /^[/-]fe:?(.+)$/i.exec(a);
    if (m) {
      fe = m[1];
      continue;
    }
    if (/^[/-](c|ld|ldd|p|e|ep|zs)$/i.test(a)) noRun = true;
    if (isOption(a)) continue;
    if (C_SOURCE.test(a)) r.sources.push(a);
    if (!firstInput && (C_SOURCE.test(a) || /\.obj$/i.test(a))) firstInput = a;
  }
  if (!noRun && firstInput) {
    let out = linkOut ?? fe;
    if (out && /[\\/]$/.test(out)) out = out + stemOf(firstInput) + ".exe";
    r.output = { kind: "exe", path: c.exe(out ?? stemOf(firstInput)) };
  }
  return r;
}

function gccLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "gcc";
  let out: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (/^-o.+/.test(a)) {
      out = a.slice(2);
      continue;
    }
    // -I dir・-D NAME のように、後ろの言葉がファイルではないもの
    if (/^-(I|L|D|U|include|isystem|iquote|x|MF|MT|MQ)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (/^-(c|S|E|shared|fsyntax-only|M|MM)$/.test(a)) noRun = true;
    if (a === "-run") {
      // tcc -run a.c：tcc が自分で動かす
      noRun = true;
      r.runsFile = true;
    }
    if (a === "-mwindows") r.gui = true;
    if (!a.startsWith("-") && GCC_SOURCE.test(a)) r.sources.push(a);
  }
  if (!noRun && r.sources.length) r.output = { kind: "exe", path: c.exe(out ?? (c.isWindows ? "a.exe" : "a.out")) };
  return r;
}

function csLike(r: CmdAnalysis, args: string[], c: Ctx, source: RegExp): CmdAnalysis {
  r.tool = "csc";
  let out: string | null = null;
  let noRun = false;
  for (const a of args) {
    const m = /^[/-]out:(.+)$/i.exec(a);
    if (m) out = m[1];
    const tgt = /^[/-](?:t|target):(\w+)$/i.exec(a);
    if (tgt && /^(library|module|winmdobj)$/i.test(tgt[1])) noRun = true;
    if (tgt && /^winexe$/i.test(tgt[1])) r.gui = true;
    if (!isOption(a) && source.test(a)) r.sources.push(a);
  }
  if (!noRun && r.sources.length) r.output = { kind: "exe", path: c.exe(out ?? stemOf(r.sources[0])) };
  return r;
}

function javacLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "javac";
  let dir = ".";
  let classPath: string[] = [];
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-d" && args[i + 1]) {
      dir = args[++i];
      continue;
    }
    if (/^(-cp|-classpath|--class-path)$/.test(a) && args[i + 1]) {
      classPath = args[++i].split(c.isWindows ? ";" : ":").filter(Boolean);
      continue;
    }
    if (/^(-encoding|-source|-target|--release|-sourcepath|--source-path|-s|-h|-processorpath|--module-path|-p|--add-modules)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (/^-(version|help|-version|-help)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.java$/i.test(a)) r.sources.push(a);
  }
  if (!noRun && r.sources.length) r.output = { kind: "java", classDir: dir, mainClass: stemOf(r.sources[0]), classPath };
  return r;
}

/** Kotlin のファイルからできるクラスの名前（hello.kt → HelloKt） */
export function kotlinClassName(stem: string): string {
  const id = stem.replace(/[^\p{L}\p{N}_$]/gu, "_");
  return id.charAt(0).toUpperCase() + id.slice(1) + "Kt";
}

/** Kotlin の main があるクラスの名前（package・@file:JvmName があれば合わせる） */
export function kotlinMainClass(text: string, stem: string): string {
  const pkg = /^\s*package\s+([\w.]+)/m.exec(text)?.[1];
  const jvmName = /@file\s*:\s*JvmName\s*\(\s*"([^"]+)"\s*\)/.exec(text)?.[1];
  const name = jvmName ?? kotlinClassName(stem);
  return pkg ? `${pkg}.${name}` : name;
}

function kotlincLike(r: CmdAnalysis, args: string[]): CmdAnalysis {
  r.tool = "kotlinc";
  let dest: string | null = null;
  let runtime = false;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-d" && args[i + 1]) {
      dest = args[++i];
      continue;
    }
    if (/^(-cp|-classpath|-jdk-home|-kotlin-home|-module-name|-jvm-target|-language-version|-api-version|-opt-in)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (a === "-include-runtime") runtime = true;
    else if (a === "-script") {
      // kotlinc -script a.kts：kotlinc が自分で動かす
      r.runsFile = true;
      noRun = true;
    } else if (/^-(e|expression|version|help)$/.test(a)) noRun = true;
    else if (!a.startsWith("-") && /\.kt$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output =
    dest && /\.jar$/i.test(dest)
      ? { kind: "jar", path: dest, kotlin: !runtime }
      : { kind: "kotlin", classDir: dest ?? ".", mainClass: kotlinClassName(stemOf(r.sources[0])) };
  return r;
}

function tscLike(r: CmdAnalysis, args: string[]): CmdAnalysis {
  r.tool = "tsc";
  let outDir: string | null = null;
  let outFile: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = /^--(outDir|outFile|out)=(.+)$/.exec(a);
    if (eq) {
      if (eq[1] === "outDir") outDir = eq[2];
      else outFile = eq[2];
      continue;
    }
    if (a === "--outDir" && args[i + 1]) {
      outDir = args[++i];
      continue;
    }
    if ((a === "--outFile" || a === "--out") && args[i + 1]) {
      outFile = args[++i];
      continue;
    }
    if (/^(--noEmit|-w|--watch|-p|--project|-b|--build|--init|-v|--version|-h|--help|--all|--showConfig|--listFilesOnly)$/.test(a)) noRun = true;
    // --target es2020 のように、後ろの言葉がファイルではないもの
    if (/^(-t|--target|-m|--module|--lib|--jsx|--moduleResolution|--rootDir|--declarationDir|--baseUrl|--types|--typeRoots)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (!a.startsWith("-") && /\.(ts|mts|cts|tsx)$/i.test(a) && !/\.d\.[mc]?ts$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  const src = r.sources[0];
  const ext = /\.mts$/i.test(src) ? ".mjs" : /\.cts$/i.test(src) ? ".cjs" : ".js";
  // 何も指定しなければ、.js は .ts と同じフォルダにできる
  r.output = { kind: "node", path: outFile ?? (outDir ? joinRel(outDir, stemOf(src) + ext) : dirOf(src) + stemOf(src) + ext) };
  return r;
}

function goBuild(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "go";
  let out: string | null = null;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (!a.startsWith("-") && /\.go$/i.test(a)) r.sources.push(a);
  }
  const name = r.sources.length ? stemOf(r.sources[0]) : (c.cwdName ?? "main");
  r.output = { kind: "exe", path: c.exe(out ?? name) };
  return r;
}

function rustcLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "rustc";
  let out: string | null = null;
  let outDir: string | null = null;
  let name: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (a === "--out-dir" && args[i + 1]) {
      outDir = args[++i];
      continue;
    }
    if (a.startsWith("--out-dir=")) {
      outDir = a.slice(10);
      continue;
    }
    if (a === "--crate-name" && args[i + 1]) {
      name = args[++i];
      continue;
    }
    if (a === "--crate-type" && args[i + 1]) {
      if (args[i + 1] !== "bin") noRun = true;
      i++;
      continue;
    }
    if (a.startsWith("--crate-type=") && a !== "--crate-type=bin") noRun = true;
    if (/^(-C|--cfg|-L|-l|--edition|--target|-A|-W|-D|-F|--extern|--emit|--print|--explain|--cap-lints|--codegen)$/.test(a) && args[i + 1]) {
      if ((a === "--emit" && !/link/.test(args[i + 1])) || a === "--print" || a === "--explain") noRun = true;
      i++;
      continue;
    }
    if (a.startsWith("--emit=") && !/link/.test(a)) noRun = true;
    if (/^(-V|--version|-h|--help)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.rs$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  // できるものの名前は、ファイルの名前（--crate-name があればそれ）
  const base = c.exe(name ?? stemOf(r.sources[0]));
  r.output = { kind: "exe", path: out ? c.exe(out) : outDir ? joinRel(outDir, base) : base };
  return r;
}

function swiftcLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "swiftc";
  let out: string | null = null;
  let mod: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (a === "-module-name" && args[i + 1]) {
      mod = args[++i];
      continue;
    }
    if (/^(-I|-L|-l|-F|-D|-target|-sdk|-j|-swift-version|-Xlinker|-Xcc|-Xswiftc)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (/^-(c|S|emit-library|emit-object|emit-module|emit-assembly|emit-ir|emit-bc|emit-sil|emit-silgen|typecheck|parse|dump-parse|dump-ast|version|help)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.swift$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output = { kind: "exe", path: c.exe(out ?? mod ?? (r.sources.length === 1 ? stemOf(r.sources[0]) : "main")) };
  return r;
}

function ghcLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "ghc";
  let out: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (/^(-outputdir|-odir|-hidir|-package|-main-is)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (/^(-c|-no-link|-E|-C|-S|-M|--interactive|-e|--version|--help|--numeric-version)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.l?hs$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  // 何も指定しなければ、ファイルと同じ場所に同じ名前でできる
  r.output = { kind: "exe", path: c.exe(out ?? dirOf(r.sources[0]) + stemOf(r.sources[0])) };
  return r;
}

function fpcLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "fpc";
  let out: string | null = null;
  let outDir: string | null = null;
  let noRun = false;
  for (const a of args) {
    if (/^-o.+/.test(a)) out = a.slice(2);
    else if (/^-FE.+/.test(a)) outDir = a.slice(3);
    else if (/^-(Cn|s|i|h|\?)$/.test(a)) noRun = true;
    else if (a === "-WG") r.gui = true;
    else if (!a.startsWith("-") && /\.(pas|pp|p|lpr|dpr)$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  const src = r.sources[0];
  const name = out ?? stemOf(src);
  // 何も指定しなければ、ファイルと同じ場所にできる（-FE で場所を変えられる）
  r.output = { kind: "exe", path: c.exe(/[\\/]/.test(name) ? name : outDir ? joinRel(outDir, name) : dirOf(src) + name) };
  return r;
}

function nimLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  // nim c [オプション] main.nim [プログラムに渡すもの]
  if (!/^(c|compile|cpp|compileToCpp|cc|objc)$/i.test(args[0] ?? "")) return r;
  r.tool = "nim";
  let out: string | null = null;
  let outDir: string | null = null;
  let noRun = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("-")) {
      r.sources.push(a);
      break;
    }
    const o = /^--?(out|o):(.+)$/i.exec(a);
    if (o) {
      out = o[2];
      continue;
    }
    const d = /^--outdir:(.+)$/i.exec(a);
    if (d) {
      outDir = d[1];
      continue;
    }
    // -r は nim が自分で動かす
    if (/^(-r|--run)$/.test(a) || /^--app:(lib|staticlib)$/i.test(a) || /^(-c|--compileOnly|--noLinking)(:on)?$/i.test(a)) noRun = true;
    if (/^--app:gui$/i.test(a)) r.gui = true;
  }
  if (noRun || !r.sources.length) return r;
  const src = /\.nim$/i.test(r.sources[0]) ? r.sources[0] : `${r.sources[0]}.nim`;
  const name = out ?? stemOf(src);
  r.output = { kind: "exe", path: c.exe(/[\\/]/.test(name) ? name : outDir ? joinRel(outDir, name) : dirOf(src) + name) };
  return r;
}

function zigBuild(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "zig";
  let out: string | null = null;
  let name: string | null = null;
  let noRun = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("-femit-bin=")) {
      out = a.slice(11);
      continue;
    }
    if (a === "-fno-emit-bin") noRun = true;
    if (a === "--name" && args[i + 1]) {
      name = args[++i];
      continue;
    }
    if (/^(-O|-target|-mcpu|-I|-L|-l|--mod|--dep|-M)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (!a.startsWith("-") && /\.(zig|c|cc|cpp)$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output = { kind: "exe", path: c.exe(out ?? name ?? stemOf(r.sources[0])) };
  return r;
}

function dmdLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "dmd";
  let out: string | null = null;
  let noRun = false;
  for (const a of args) {
    const of = /^--?of=?(.+)$/.exec(a);
    if (of) {
      out = of[1];
      continue;
    }
    if (a === "-run") {
      // dmd -run a.d：dmd が自分で動かす
      noRun = true;
      r.runsFile = true;
      break;
    }
    if (/^-(c|lib|shared|o-|v|version|-version|h|help)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.d$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output = { kind: "exe", path: c.exe(out ?? stemOf(r.sources[0])) };
  return r;
}

function dartCompile(r: CmdAnalysis, args: string[]): CmdAnalysis {
  r.tool = "dart";
  // dart compile js・aot-snapshot などは作るだけ
  if (args[1] !== "exe") return r;
  let out: string | null = null;
  for (let i = 2; i < args.length; i++) {
    const a = args[i];
    if ((a === "-o" || a === "--output") && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (a.startsWith("--output=")) {
      out = a.slice(9);
      continue;
    }
    if (/^(-D|--define|--target-os|--packages|-S|--save-debugging-info)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (!a.startsWith("-") && /\.dart$/i.test(a)) r.sources.push(a);
  }
  if (!r.sources.length) return r;
  const src = r.sources[0];
  // 何も指定しなければ、ファイルと同じ場所に「名前.exe」ができる（Mac・Linux でも .exe）
  r.output = { kind: "exe", path: out ?? `${dirOf(src)}${stemOf(src)}.exe` };
  return r;
}

function cobcLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "cobc";
  let out: string | null = null;
  let exe = false;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (/^-o.+/.test(a)) {
      out = a.slice(2);
      continue;
    }
    if (/^(-I|-L|-l)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (a === "-x") exe = true;
    // -j は cobc が自分で動かす
    if (/^(-j|--job)(=.*)?$/.test(a) || /^-(c|S|E|C|m|b|fsyntax-only|-help|-version|h|V)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.(cob|cbl|cobol)$/i.test(a)) r.sources.push(a);
  }
  // -x がないときは、プログラムではなく部品（モジュール）ができる
  if (noRun || !exe || !r.sources.length) return r;
  r.output = { kind: "exe", path: c.exe(out ?? stemOf(r.sources[0])) };
  return r;
}

function crystalBuild(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "crystal";
  let out: string | null = null;
  let noRun = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if ((a === "-o" || a === "--output") && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (a.startsWith("--output=")) {
      out = a.slice(9);
      continue;
    }
    if (a === "--no-codegen" || a === "--cross-compile") noRun = true;
    if (/^(-D|--define|--target|--emit|--mcpu|--mattr|--link-flags)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (!a.startsWith("-") && /\.cr$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output = { kind: "exe", path: c.exe(out ?? stemOf(r.sources[0])) };
  return r;
}

function ocamlLike(r: CmdAnalysis, args: string[], c: Ctx): CmdAnalysis {
  r.tool = "ocaml";
  let out: string | null = null;
  let noRun = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" && args[i + 1]) {
      out = args[++i];
      continue;
    }
    if (/^(-I|-pp|-ppx|-open)$/.test(a) && args[i + 1]) {
      i++;
      continue;
    }
    if (/^-(c|a|i|output-obj|output-complete-obj|shared|version|v|help|-help)$/.test(a)) noRun = true;
    if (!a.startsWith("-") && /\.ml$/i.test(a)) r.sources.push(a);
  }
  if (noRun || !r.sources.length) return r;
  r.output = { kind: "exe", path: out ? c.exe(out) : c.isWindows ? "camlprog.exe" : "a.out" };
  return r;
}

/** Java の文字コードの名前 */
function javaCharset(encoding: string): string {
  const e = encoding.toLowerCase();
  if (/^utf-?8$/.test(e)) return "UTF-8";
  if (e === "shift_jis" || e === "ansi") return "MS932";
  if (e === "euc-jp") return "EUC-JP";
  if (e === "iso-2022-jp") return "ISO-2022-JP";
  if (e === "utf-16le") return "UTF-16LE";
  if (e === "utf-16be") return "UTF-16BE";
  return encoding.toUpperCase();
}

/** java で文字化けしないように足すもの（▶ 実行と同じ） */
const JAVA_UTF8 = ["-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8"];

/**
 * 文字化けを防ぐために足すもの（足す場所は、1 つ目の言葉のすぐ後ろ）
 * - cl：BOM のない UTF-8 のファイルには /source-charset:utf-8（ないと日本語の文字列でエラー C2001 や文字化けになる）。
 *   /utf-8 にしないのは、できたプログラムの文字を Visual Studio と同じ ANSI（日本語なら Shift_JIS）にして、
 *   MessageBox など Windows の機能に渡す日本語が化けないようにするため
 * - csc・vbc：BOM のない UTF-8 には /codepage:65001
 * - javac：ファイルの文字コードに合わせて -encoding（JDK の版で決まりが変わるため、いつも付ける）
 * - java：-Dfile.encoding=UTF-8 など（古い JDK でも、日本語の出力が化けないように）
 */
export function charsetArgs(a: CmdAnalysis, encoding: string, bom: boolean): { args: string[]; note: string | null } {
  const utf8 = isUtf8Name(encoding);
  const has = (re: RegExp) => a.args.some((x) => re.test(x));
  if (a.tool === "msvc" && utf8 && !bom && !has(/^[/-](utf-8|source-charset:|execution-charset:)/i)) {
    return { args: ["/source-charset:utf-8"], note: "/source-charset:utf-8" };
  }
  if (a.tool === "csc" && utf8 && !bom && !has(/^[/-]codepage:/i)) {
    return { args: ["/codepage:65001"], note: "/codepage:65001" };
  }
  if (a.tool === "javac" && !has(/^-encoding$/)) {
    const cs = javaCharset(encoding);
    return { args: ["-encoding", cs], note: `-encoding ${cs}` };
  }
  if (a.tool === "java" && !has(/^-D(file|stdout|stderr)\.encoding=/)) {
    return { args: JAVA_UTF8, note: "-Dfile.encoding=UTF-8" };
  }
  return { args: [], note: null };
}

/** 文字をそのまま（バイトのまま）出すもの。UTF-8 ではないファイルなら、そのファイルの文字コードで出る */
const RAW_BYTES: CmdTool[] = ["gcc", "fpc", "nim", "zig", "dmd", "cobc", "crystal"];

/** できたプログラムが出す日本語の文字コード（コードページ）。65001 は UTF-8（あいぞめのターミナルのまま） */
export function outputCodePage(a: CmdAnalysis, extraArgs: string[], encoding: string, bom: boolean, ansiCp: number): number {
  const all = [...a.args, ...extraArgs];
  const utf8 = isUtf8Name(encoding);
  if (a.tool === "msvc") {
    if (all.some((x) => /^[/-](utf-8|execution-charset:utf-?8)$/i.test(x))) return 65001;
    const exec = all.map((x) => /^[/-]execution-charset:(.+)$/i.exec(x)?.[1]).find(Boolean);
    if (exec) return codePageOf(exec.replace(/^\./, "")) ?? ansiCp;
    // BOM のない UTF-8 を何も付けずにコンパイルすると、ANSI として読んでそのまま出すので、結果は UTF-8 のまま
    if (utf8 && !bom && !all.some((x) => /^[/-]source-charset:/i.test(x))) return 65001;
    // それ以外は、Visual Studio と同じ ANSI（日本語なら Shift_JIS）で出す
    return ansiCp;
  }
  if (a.tool === "gcc") {
    const exec = all.map((x) => /^-fexec-charset=(.+)$/.exec(x)?.[1]).find(Boolean);
    if (exec) return codePageOf(exec) ?? 65001;
    if (all.some((x) => x.startsWith("-finput-charset="))) return 65001;
    return utf8 ? 65001 : (codePageOf(encoding) ?? ansiCp);
  }
  if (RAW_BYTES.includes(a.tool)) return utf8 ? 65001 : (codePageOf(encoding) ?? ansiCp);
  // .NET・Java・Go・Rust などは、ターミナルの文字コードに合わせて出すのでそのまま
  return 65001;
}

/** 文字コードの名前からコードページの番号 */
export function codePageOf(name: string): number | null {
  const n = name.toLowerCase().replace(/^(cp|windows-|ibm)/, "");
  if (/^\d+$/.test(n)) return Number(n);
  const map: Record<string, number> = {
    "utf-8": 65001,
    utf8: 65001,
    shift_jis: 932,
    sjis: 932,
    ms932: 932,
    "shift-jis": 932,
    "windows-31j": 932,
    "euc-jp": 20932,
    gbk: 936,
    gb2312: 936,
    gb18030: 54936,
    big5: 950,
    "euc-kr": 949,
    "ks_c_5601-1987": 949,
    "iso-8859-1": 1252,
    latin1: 1252,
  };
  return map[name.toLowerCase()] ?? null;
}

/** 1 つ目の言葉のすぐ後ろに足す（cl /source-charset:utf-8 a.cpp のように） */
export function insertAfterProgram(line: string, extra: string[]): string {
  if (!extra.length) return line;
  const m = /^\s*("[^"]*"|\S+)/.exec(line);
  if (!m) return line;
  return `${m[0]} ${extra.map(quoteArg).join(" ")}${line.slice(m[0].length)}`;
}

export function quoteArg(a: string): string {
  return /[\s&|<>^()]/.test(a) ? `"${a}"` : a;
}

/** 1 つ目の言葉（プログラム）を置きかえる（python → "C:\…\python.exe" など。program はそのまま入れる） */
export function replaceProgram(line: string, program: string): string {
  const first = tokenSpans(line)[0];
  if (!first) return line;
  return line.slice(0, first.start) + program + line.slice(first.end);
}

/** 2 つ目からの言葉のうち、match に合うもの（ファイル名）を置きかえる */
export function replaceArgs(line: string, match: (value: string) => boolean, replacement: string): string {
  const spans = tokenSpans(line)
    .slice(1)
    .filter((t) => match(t.value));
  let out = line;
  for (const t of spans.reverse()) out = out.slice(0, t.start) + quoteArg(replacement) + out.slice(t.end);
  return out;
}

/** コマンドの中の言葉（test.py・.\test.py・フルパスなど）が、そのファイルを指しているか */
export function refersTo(value: string, cwd: string, filePath: string, isWindows: boolean): boolean {
  if (!value) return false;
  const norm = (p: string) => {
    const parts: string[] = [];
    p.split(/[\\/]+/).forEach((seg, i) => {
      if (seg === "" && i === 0) parts.push("");
      else if (seg === "..") parts.pop();
      else if (seg !== "." && seg !== "") parts.push(seg);
    });
    const s = parts.join("/");
    return isWindows ? s.toLowerCase() : s;
  };
  const abs = isAbsPath(value) ? value : `${cwd}/${value}`;
  return norm(abs) === norm(filePath);
}

/** go run で動かすファイル（1 つだけのとき。いくつもあるときや go run . は null） */
export function goRunFile(line: string): string | null {
  const t = tokenize(line);
  if (baseName(t[0] ?? "").toLowerCase().replace(/\.exe$/, "") !== "go" || t[1] !== "run") return null;
  const files = t.slice(2).filter((v) => !v.startsWith("-") && /\.go$/i.test(v));
  return files.length === 1 ? files[0] : null;
}

/** UTF-8 のコピーで動かしてよいソースの拡張子（データのファイルは置きかえない） */
export const SOURCE_EXTS = new Set([
  ".py",
  ".pyw",
  ".rb",
  ".php",
  ".pl",
  ".pm",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".mts",
  ".cts",
  ".tsx",
  ".lua",
  ".r",
  ".jl",
  ".ex",
  ".exs",
  ".erl",
  ".groovy",
  ".rkt",
  ".ml",
  ".tcl",
  ".sh",
  ".bash",
  ".zsh",
  ".swift",
  ".hs",
  ".lhs",
  ".d",
  ".scala",
  ".sc",
  ".kts",
  ".go",
  ".java",
  ".dart",
  ".cr",
  ".zig",
  ".clj",
  ".awk",
  ".cs",
  ".fsx",
  ".c",
]);

/**
 * このファイルに合った、はじめのコマンド
 * msvc：cl（Visual Studio）が使える、csc：Windows の C# コンパイラーがある
 */
export function defaultCommand(fileName: string, e: { isWindows: boolean; msvc: boolean; csc: boolean }): string {
  const f = quoteArg(fileName);
  const stem = stemOf(fileName);
  const exe = quoteArg(e.isWindows ? `${stem}.exe` : stem);
  const ext = (/\.[^.]*$/.exec(fileName)?.[0] ?? "").toLowerCase();
  switch (ext) {
    case ".c":
      return e.isWindows && e.msvc ? `cl ${f}` : `gcc ${f} -o ${exe}`;
    case ".cpp":
    case ".cc":
    case ".cxx":
    case ".c++":
      return e.isWindows && e.msvc ? `cl /EHsc ${f}` : `g++ ${f} -o ${exe}`;
    case ".cs":
      return e.isWindows && e.csc ? `csc ${f}` : `dotnet run ${f}`;
    case ".vb":
      return `vbc ${f}`;
    case ".java":
      return `javac ${f}`;
    case ".kt":
      return `kotlinc ${f} -include-runtime -d ${quoteArg(`${stem}.jar`)}`;
    case ".kts":
      return `kotlinc -script ${f}`;
    case ".go":
      return `go run ${f}`;
    case ".rs":
      return `rustc ${f}`;
    case ".py":
    case ".pyw":
      return `${e.isWindows ? "python" : "python3"} ${f}`;
    case ".js":
    case ".mjs":
    case ".cjs":
      return `node ${f}`;
    case ".ts":
    case ".mts":
    case ".cts":
      return `npx --yes tsx ${f}`;
    case ".tsx":
      return `deno run ${f}`;
    case ".rb":
      return `ruby ${f}`;
    case ".php":
      return `php ${f}`;
    case ".pl":
    case ".pm":
      return `perl ${f}`;
    case ".lua":
      return `lua ${f}`;
    case ".r":
      return `Rscript ${f}`;
    case ".jl":
      return `julia ${f}`;
    case ".dart":
      return `dart run ${f}`;
    case ".swift":
      return `swiftc ${f}`;
    case ".hs":
    case ".lhs":
      return `runghc ${f}`;
    case ".f":
    case ".for":
    case ".f90":
    case ".f95":
    case ".f03":
    case ".f08":
      return `gfortran ${f} -o ${exe}`;
    case ".pas":
    case ".pp":
    case ".lpr":
    case ".dpr":
      return `fpc ${f}`;
    case ".nim":
      return `nim c ${f}`;
    case ".zig":
      return `zig run ${f}`;
    case ".d":
      return `dmd ${f}`;
    case ".cob":
    case ".cbl":
    case ".cobol":
      return `cobc -x ${f}`;
    case ".cr":
      return `crystal run ${f}`;
    case ".ex":
    case ".exs":
      return `elixir ${f}`;
    case ".erl":
      return `escript ${f}`;
    case ".scala":
    case ".sc":
      return `scala ${f}`;
    case ".groovy":
      return `groovy ${f}`;
    case ".clj":
      return `clojure -M ${f}`;
    case ".ml":
      return `ocaml ${f}`;
    case ".rkt":
      return `racket ${f}`;
    case ".tcl":
      return `tclsh ${f}`;
    case ".fs":
    case ".fsx":
      return `dotnet fsi ${f}`;
    case ".ps1":
      return e.isWindows ? `powershell -NoProfile -ExecutionPolicy Bypass -File ${f}` : `pwsh -File ${f}`;
    case ".vbs":
      return `cscript //nologo ${f}`;
    case ".sh":
    case ".bash":
      return `bash ${f}`;
    case ".zsh":
      return `zsh ${f}`;
    case ".awk":
      return `awk -f ${f}`;
    default:
      return f;
  }
}

const tc = (label: string, names: string[], url: string, winget?: string, note?: string): Toolchain => ({
  label,
  names,
  url,
  ...(winget ? { winget } : {}),
  ...(note ? { note } : {}),
});

/**
 * 1 つ目の言葉（プログラム）に合う道具。見つからないときに入れ方を案内するのに使う。
 * winget の ID は、まちがいのないものだけ（ないものは、ダウンロードのページを開く）
 */
export function toolchainFor(program: string): Toolchain | null {
  const p = program.toLowerCase();
  if (p === "gcc" || p === "cc") return RUN_TOOLS.c;
  if (p === "g++" || p === "c++") return RUN_TOOLS.cpp;
  if (p === "gfortran") return { ...RUN_TOOLS.c, label: "Fortran（gfortran）", names: ["gfortran"] };
  if (p === "clang" || p === "clang++" || p === "clang-cl") return tc("clang（LLVM）", [p], "https://releases.llvm.org/", "LLVM.LLVM");
  if (p === "go") return RUN_TOOLS.go;
  if (p === "rustc" || p === "cargo") return { ...RUN_TOOLS.rust, names: [p] };
  if (p === "javac" || p === "jar") return { ...JAVAC_TOOL, names: [p] };
  if (p === "java" || p === "javaw") return RUN_TOOLS.java;
  if (p === "dotnet") return RUN_TOOLS.csharp;
  if (p === "csc" || p === "vbc") return tc(p === "csc" ? "C# のコンパイラー（csc）" : "VB.NET のコンパイラー（vbc）", [p], "https://dotnet.microsoft.com/download/dotnet-framework");
  if (p === "node" || p === "npm" || p === "npx") return { ...RUN_TOOLS.node, names: ["node"] };
  if (p === "tsc") return tc("TypeScript（tsc）", ["tsc"], "https://www.typescriptlang.org/download/", undefined, "npm install -g typescript で入ります（npx tsc でも使えます）。");
  if (p === "deno") return tc("Deno", ["deno"], "https://deno.com/", "DenoLand.Deno");
  if (p === "bun") return tc("Bun", ["bun"], "https://bun.sh/");
  if (p === "ruby") return RUN_TOOLS.ruby;
  if (p === "php") return RUN_TOOLS.php;
  if (p === "perl") return tc("Perl", ["perl"], "https://strawberryperl.com/", "StrawberryPerl.StrawberryPerl");
  if (p === "lua" || p === "lua54" || p === "luajit") return { ...RUN_TOOLS.lua, names: [p] };
  if (p === "dart") return RUN_TOOLS.dart;
  if (p === "kotlinc" || p === "kotlin" || p === "kotlinc-jvm") return { ...RUN_TOOLS.kotlin, names: [p] };
  if (p === "swift" || p === "swiftc") return { ...RUN_TOOLS.swift, names: [p], winget: "Swift.Toolchain" };
  if (p === "rscript" || p === "r") return tc("R", [p === "r" ? "R" : "Rscript"], "https://cran.r-project.org/");
  if (p === "julia") return tc("Julia", ["julia"], "https://julialang.org/downloads/");
  if (p === "ghc" || p === "ghci" || p === "runghc" || p === "runhaskell") return tc("Haskell（GHC）", [p], "https://www.haskell.org/ghcup/");
  if (p === "fpc") return tc("Free Pascal", ["fpc"], "https://www.freepascal.org/download.html");
  if (p === "nim") return tc("Nim", ["nim"], "https://nim-lang.org/install.html");
  if (p === "zig") return tc("Zig", ["zig"], "https://ziglang.org/download/", "zig.zig");
  if (p === "dmd" || p === "rdmd" || p === "ldc2" || p === "ldmd2") return tc("D", [p], "https://dlang.org/download.html");
  if (p === "cobc") return tc("GnuCOBOL", ["cobc"], "https://gnucobol.sourceforge.io/");
  if (p === "crystal") return tc("Crystal", ["crystal"], "https://crystal-lang.org/install/");
  if (p === "elixir" || p === "elixirc" || p === "iex" || p === "mix") return tc("Elixir", [p], "https://elixir-lang.org/install.html");
  if (p === "escript" || p === "erl" || p === "erlc") return tc("Erlang", [p], "https://www.erlang.org/downloads");
  if (p === "scala" || p === "scalac" || p === "scala-cli") return tc("Scala", [p], "https://www.scala-lang.org/download/");
  if (p === "groovy" || p === "groovyc") return tc("Groovy", [p], "https://groovy.apache.org/download.html");
  if (/^ocaml(c|opt|find)?(\.opt)?$/.test(p) || p === "dune") return tc("OCaml", [p], "https://ocaml.org/install");
  if (p === "racket" || p === "raco") return tc("Racket", [p], "https://download.racket-lang.org/");
  if (p === "clojure" || p === "clj") return tc("Clojure", [p], "https://clojure.org/guides/install_clojure");
  if (p === "tcc") return tc("Tiny C Compiler（tcc）", ["tcc"], "https://bellard.org/tcc/");
  return null;
}

/**
 * Visual Studio がないときに、cl のコマンドを g++・gcc のコマンドに直す（よく使うオプションだけ）
 * 例：cl /EHsc /W4 mouse.cpp user32.lib /Fe:mouse.exe → g++ -Wall mouse.cpp -luser32 -o mouse.exe
 */
export function clToGcc(args: string[]): { compiler: "gcc" | "g++"; flags: string[]; sources: string[]; libs: string[]; output: string | null; ignored: string[] } {
  const out: string[] = [];
  const libs: string[] = [];
  const sources: string[] = [];
  const ignored: string[] = [];
  let output: string | null = null;
  let cpp = false;
  let forceCpp = false;
  let forceC = false;
  let inLink = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const lower = a.toLowerCase();
    if (inLink) {
      const outM = /^[/-]out:(.+)$/i.exec(a);
      if (outM) output = outM[1];
      else if (/^[/-]subsystem:windows/i.test(a)) out.push("-mwindows");
      else if (/^[/-]subsystem:console/i.test(a)) out.push("-mconsole");
      else if (/^[/-]libpath:(.+)$/i.test(a)) out.push("-L", a.replace(/^[/-]libpath:/i, ""));
      else if (/\.lib$/i.test(a)) libs.push(`-l${stemOf(a)}`);
      else ignored.push(a);
      continue;
    }
    if (/^[/-]link$/i.test(a)) {
      inLink = true;
      continue;
    }
    if (!isOption(a)) {
      if (C_SOURCE.test(a)) {
        sources.push(a);
        if (!/\.c$/i.test(a)) cpp = true;
      } else if (/\.lib$/i.test(a)) libs.push(`-l${stemOf(a)}`);
      else if (/\.(obj|o)$/i.test(a)) out.push(a);
      else ignored.push(a);
      continue;
    }
    if (/^[/-]fe:?$/i.test(a) && args[i + 1]) {
      output = args[++i];
      continue;
    }
    const fe = /^[/-]fe:?(.+)$/i.exec(a);
    if (fe) output = fe[1];
    else if (/^[/-]d$/i.test(a) && args[i + 1]) out.push(`-D${args[++i]}`);
    else if (/^[/-]d.+/i.test(a)) out.push(`-D${a.slice(2)}`);
    else if (/^[/-]i$/i.test(a) && args[i + 1]) out.push("-I", args[++i]);
    else if (/^[/-]i.+/i.test(a)) out.push("-I", a.slice(2));
    else if (/^[/-](o1|o2|ox|ot)$/i.test(a)) out.push("-O2");
    else if (/^[/-]od$/i.test(a)) out.push("-O0");
    else if (/^[/-](zi|z7)$/i.test(a)) out.push("-g");
    else if (/^[/-]wall$/i.test(a)) out.push("-Wall", "-Wextra");
    else if (/^[/-]w[34]$/i.test(a)) out.push("-Wall");
    else if (/^[/-]wx$/i.test(a)) out.push("-Werror");
    else if (/^[/-]c$/i.test(a)) out.push("-c");
    else if (/^[/-]ld$/i.test(a)) out.push("-shared");
    else if (/^[/-]tp$/i.test(a)) forceCpp = true;
    else if (/^[/-]tc$/i.test(a)) forceC = true;
    else if (/^[/-]std:c\+\+(\d+|latest)$/i.test(a)) out.push(`-std=gnu++${lower.endsWith("latest") ? "2b" : lower.replace(/^.*c\+\+/, "")}`);
    else if (/^[/-]std:c(\d+)$/i.test(a)) out.push(`-std=gnu${lower.replace(/^.*:c/, "")}`);
    // /EHsc・/nologo・/utf-8・/MD などは gcc にはいらない
    else if (/^[/-](eh\w*|nologo|utf-8|source-charset:.*|execution-charset:.*|m[dt]d?|permissive-?|sdl-?|fo.*|fd.*|fa.*|gs-?|analyze.*)$/i.test(a)) continue;
    else ignored.push(a);
  }
  const compiler = forceC ? "gcc" : forceCpp || cpp ? "g++" : "gcc";
  // ライブラリ（-luser32 など）は、ファイルより後ろに置く（gcc は前から順に探すため）
  return { compiler, flags: [...(forceCpp ? ["-x", "c++"] : []), ...out], sources, libs, output, ignored };
}

const isAbsPath = (p: string) => /^([a-zA-Z]:[\\/]|[\\/])/.test(p);
const joinPath = (dir: string, name: string) => {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.endsWith(sep) ? dir + name : dir + sep + name;
};

/** できたものを動かすコマンド（1 つ目がプログラム。場所はフルパスにする） */
export function runArgv(out: CmdOutput, cwd: string, isWindows: boolean): string[] {
  const abs = (p: string) => (isAbsPath(p) ? p : joinPath(cwd, p));
  switch (out.kind) {
    case "exe":
      return [abs(out.path)];
    case "java":
      return ["java", ...JAVA_UTF8, "-cp", [abs(out.classDir), ...out.classPath.map(abs)].join(isWindows ? ";" : ":"), out.mainClass];
    case "jar":
      return out.kotlin ? ["kotlin", abs(out.path)] : ["java", ...JAVA_UTF8, "-jar", abs(out.path)];
    case "kotlin":
      return ["kotlin", "-cp", abs(out.classDir), out.mainClass];
    case "node":
      return ["node", abs(out.path)];
  }
}

/** できたものの短い名前（「--- ▶ 〇〇 ---」に出す） */
export function outputLabel(out: CmdOutput): string {
  switch (out.kind) {
    case "exe":
      return baseName(out.path);
    case "java":
      return `java ${out.mainClass}`;
    case "jar":
      return `${out.kotlin ? "kotlin" : "java -jar"} ${baseName(out.path)}`;
    case "kotlin":
      return `kotlin ${out.mainClass}`;
    case "node":
      return `node ${baseName(out.path)}`;
  }
}

/**
 * ターミナルで動かすコマンドを組み立てる
 * - Windows：コマンドは「コマンドプロンプト」（cmd）で動かす（授業と同じ書き方。&& も使える）。
 *   文字（日本語のファイル名など）をそのまま渡せるように、環境変数に入れて cmd に読ませる。
 *   できたプログラムは PowerShell から動かす（■ で止めても、cmd の「バッチ ジョブを終了しますか」が出ない）
 * - Mac・Linux：そのままシェルで動かす
 */
export function buildCustomRunCommand(o: {
  isWindows: boolean;
  line: string;
  /** ターミナルに「> 〇〇」と出すコマンド（なければ line。Python の場所やコピーの名前に置きかえる前の、書いたとおりのもの） */
  shown?: string;
  /** cmd でコマンドの前にすること（Visual Studio の準備など） */
  pre: string;
  /** PowerShell で先にすること（PATH を足すなど） */
  prefix: string;
  notes: string[];
  cwd: string;
  /** 続けて動かすもの（動かさないなら null） */
  output: CmdOutput | null;
  /** できたプログラムが出す文字のコードページ（65001 以外なら、そのあいだだけ chcp で切りかえる） */
  codePage: number;
  /** コマンドそのもの（バッチファイルなど）を動かすあいだのコードページ（65001 以外なら切りかえる） */
  cmdCodePage?: number;
  runningLabel: (name: string) => string;
}): string {
  const out = o.output;
  if (o.isWindows) {
    const psq = (x: string) => `'${x.replace(/'/g, "''")}'`;
    const dq = (x: string) => `"${x.replace(/[`$"]/g, (c) => "`" + c)}"`;
    let cmd = `${o.prefix}Write-Host ${psq("> " + (o.shown ?? o.line))} -ForegroundColor DarkCyan; `;
    for (const n of o.notes) cmd += `Write-Host ${psq(n)} -ForegroundColor DarkGray; `;
    if (o.pre) cmd += `$env:AIZOME_PRE = ${psq(o.pre)}; `;
    // %USERPROFILE% などは、コマンドプロンプトと同じように先に中身にしておく（環境変数の中の % は、cmd がもう一度は読まないため）
    cmd += `$env:AIZOME_CMD = [Environment]::ExpandEnvironmentVariables(${psq(o.line)}); `;
    const run = `& cmd /d /s /c "${o.pre ? "%AIZOME_PRE%" : ""}%AIZOME_CMD%"`;
    const ccp = o.cmdCodePage && o.cmdCodePage !== 65001 ? o.cmdCodePage : 0;
    cmd += ccp ? `chcp ${ccp} > $null; ${run}; $aizomeCmdCode = $LASTEXITCODE; chcp 65001 > $null; $global:LASTEXITCODE = $aizomeCmdCode` : run;
    if (out) {
      const runPart = `& ${runArgv(out, o.cwd, true).map(dq).join(" ")}`;
      const cp = o.codePage !== 65001 ? o.codePage : 0;
      cmd += `; if ($LASTEXITCODE -eq 0) { Write-Host ${psq(o.runningLabel(outputLabel(out)))} -ForegroundColor DarkGray; ${cp ? `chcp ${cp} > $null; ` : ""}${runPart}${cp ? "; $aizomeRunCode = $LASTEXITCODE; chcp 65001 > $null; $global:LASTEXITCODE = $aizomeRunCode" : ""} }`;
    }
    return cmd;
  }
  const shq = (x: string) => `'${x.replace(/'/g, "'\\''")}'`;
  let cmd = `${o.prefix}printf '%s\\n' ${shq("> " + (o.shown ?? o.line))}; `;
  for (const n of o.notes) cmd += `printf '%s\\n' ${shq(n)}; `;
  cmd += `( ${o.line} )`;
  if (out) {
    cmd += ` && printf '%s\\n' ${shq(o.runningLabel(outputLabel(out)))} && ${runArgv(out, o.cwd, false).map(shq).join(" ")}`;
  }
  return cmd;
}
