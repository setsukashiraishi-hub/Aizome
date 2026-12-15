// 「コマンドで実行」：自分で書いたコマンド（cl mouse.cpp user32.lib など）を読み取る。
// どの道具か・どのファイルをコンパイルするか・できるプログラムは何か・文字化けを防ぐために足すものは何か、を決める。
// ファイルの読み書きはしないので、node だけで試せる。

export type CmdTool = "msvc" | "gcc" | "csc" | "javac" | "go" | "rustc" | "other";

export type CmdOutput = { kind: "exe"; path: string } | { kind: "java"; classDir: string; mainClass: string };

export interface CmdAnalysis {
  tool: CmdTool;
  /** 1 つ目の言葉（cl・gcc など。小文字・.exe なし） */
  program: string;
  /** 2 つ目からの言葉（" " は外したもの） */
  args: string[];
  /** && | > などで、自分で続きを書いている（そのときは、できたプログラムを勝手に実行しない） */
  chained: boolean;
  /** コンパイルするファイル */
  sources: string[];
  /** できるプログラム（コンパイルだけ・ライブラリを作るときは null） */
  output: CmdOutput | null;
  /** 画面のプログラム（Windows フォーム・/SUBSYSTEM:WINDOWS など） */
  gui: boolean;
}

const C_SOURCE = /\.(c|cc|cpp|cxx|c\+\+)$/i;

/** cmd と同じように言葉に分ける（" " の中の空白は分けない。" は外す） */
export function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  let has = false;
  for (const ch of line) {
    if (ch === '"') {
      inQuote = !inQuote;
      has = true;
    } else if (!inQuote && /\s/.test(ch)) {
      if (has) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += ch;
      has = true;
    }
  }
  if (has) out.push(cur);
  return out;
}

/** " " の外に && | & > < があるか */
export function isChained(line: string): boolean {
  return /[&|<>]/.test(line.replace(/"[^"]*"/g, ""));
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const stemOf = (p: string) => baseName(p).replace(/\.[^.]*$/, "");
const hasExt = (p: string) => /\.[^.\\/]+$/.test(baseName(p));
/** / か - で始まるオプション（/home/a.c のような Mac・Linux の場所は除く） */
const isOption = (a: string) => a.length > 1 && /^[/-]/.test(a) && !(a.startsWith("/") && C_SOURCE.test(a) && a.indexOf("/", 1) > 0);

function toolOf(program: string, args: string[]): CmdTool {
  if (program === "cl") return "msvc";
  if (/^(gcc|g\+\+|cc|c\+\+|clang|clang\+\+)$/.test(program) || /-(gcc|g\+\+)(-[\d.]+)?$/.test(program)) return "gcc";
  if (program === "csc" || program === "mcs") return "csc";
  if (program === "javac") return "javac";
  if (program === "go" && args[0] === "build") return "go";
  if (program === "rustc") return "rustc";
  return "other";
}

/** コマンドを読み取る（cwdName：実行するフォルダの名前。go build で使う） */
export function analyze(line: string, o: { isWindows: boolean; cwdName?: string }): CmdAnalysis {
  const tokens = tokenize(line.trim());
  const program = baseName(tokens[0] ?? "").toLowerCase().replace(/\.exe$/, "");
  const args = tokens.slice(1);
  const tool = toolOf(program, args);
  const chained = isChained(line);
  const exe = (p: string) => (o.isWindows && !hasExt(p) ? `${p}.exe` : p);
  const result: CmdAnalysis = { tool, program, args, chained, sources: [], output: null, gui: false };

  if (tool === "msvc") {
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
        if (/^[/-]subsystem:windows/i.test(a)) result.gui = true;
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
      if (C_SOURCE.test(a)) result.sources.push(a);
      if (!firstInput && (C_SOURCE.test(a) || /\.obj$/i.test(a))) firstInput = a;
    }
    if (!noRun && firstInput) {
      let out = linkOut ?? fe;
      if (out && /[\\/]$/.test(out)) out = out + stemOf(firstInput) + ".exe";
      result.output = { kind: "exe", path: exe(out ?? stemOf(firstInput)) };
    }
    return result;
  }

  if (tool === "gcc") {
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
      if (/^-(c|S|E|shared|fsyntax-only|M|MM)$/.test(a)) noRun = true;
      if (a === "-mwindows") result.gui = true;
      if (!a.startsWith("-") && C_SOURCE.test(a)) result.sources.push(a);
    }
    if (!noRun && result.sources.length) result.output = { kind: "exe", path: exe(out ?? (o.isWindows ? "a.exe" : "a.out")) };
    return result;
  }

  if (tool === "csc") {
    let out: string | null = null;
    let noRun = false;
    for (const a of args) {
      const m = /^[/-]out:(.+)$/i.exec(a);
      if (m) out = m[1];
      const tgt = /^[/-](?:t|target):(\w+)$/i.exec(a);
      if (tgt && /^(library|module)$/i.test(tgt[1])) noRun = true;
      if (tgt && /^winexe$/i.test(tgt[1])) result.gui = true;
      if (!isOption(a) && /\.cs$/i.test(a)) result.sources.push(a);
    }
    if (!noRun && result.sources.length) result.output = { kind: "exe", path: exe(out ?? stemOf(result.sources[0])) };
    return result;
  }

  if (tool === "javac") {
    let dir = ".";
    let noRun = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-d" && args[i + 1]) {
        dir = args[++i];
        continue;
      }
      if (/^-(version|help|-version|-help)$/.test(a)) noRun = true;
      if (!a.startsWith("-") && /\.java$/i.test(a)) result.sources.push(a);
    }
    if (!noRun && result.sources.length) result.output = { kind: "java", classDir: dir, mainClass: stemOf(result.sources[0]) };
    return result;
  }

  if (tool === "go") {
    let out: string | null = null;
    for (let i = 1; i < args.length; i++) {
      const a = args[i];
      if (a === "-o" && args[i + 1]) {
        out = args[++i];
        continue;
      }
      if (!a.startsWith("-") && /\.go$/i.test(a)) result.sources.push(a);
    }
    const name = result.sources.length ? stemOf(result.sources[0]) : (o.cwdName ?? "main");
    result.output = { kind: "exe", path: exe(out ?? name) };
    return result;
  }

  if (tool === "rustc") {
    let out: string | null = null;
    let noRun = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-o" && args[i + 1]) {
        out = args[++i];
        continue;
      }
      if (a === "--crate-type" && /lib/.test(args[i + 1] ?? "")) noRun = true;
      if (!a.startsWith("-") && /\.rs$/i.test(a)) result.sources.push(a);
    }
    if (!noRun && result.sources.length) result.output = { kind: "exe", path: exe(out ?? stemOf(result.sources[0])) };
    return result;
  }

  return result;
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

/**
 * 文字化けを防ぐために足すもの（足す場所は、1 つ目の言葉のすぐ後ろ）
 * - cl：UTF-8 のファイルには /utf-8（ないと日本語の文字列でエラー C2001 や文字化けになる）
 * - csc：BOM のない UTF-8 には /codepage:65001
 * - javac：ファイルの文字コードに合わせて -encoding（JDK の版で決まりが変わるため、いつも付ける）
 */
export function charsetArgs(a: CmdAnalysis, encoding: string, bom: boolean): { args: string[]; note: string | null } {
  const utf8 = /^utf-?8$/i.test(encoding);
  const has = (re: RegExp) => a.args.some((x) => re.test(x));
  if (a.tool === "msvc" && utf8 && !has(/^[/-](utf-8|source-charset:|execution-charset:)/i)) {
    return { args: ["/utf-8"], note: "/utf-8" };
  }
  if (a.tool === "csc" && utf8 && !bom && !has(/^[/-]codepage:/i)) {
    return { args: ["/codepage:65001"], note: "/codepage:65001" };
  }
  if (a.tool === "javac" && !has(/^-encoding$/)) {
    const cs = javaCharset(encoding);
    return { args: ["-encoding", cs], note: `-encoding ${cs}` };
  }
  return { args: [], note: null };
}

/** できたプログラムが出す日本語の文字コード（コードページ）。65001 は UTF-8（あいぞめのターミナルのまま） */
export function outputCodePage(a: CmdAnalysis, extraArgs: string[], encoding: string, bom: boolean, ansiCp: number): number {
  const all = [...a.args, ...extraArgs];
  const utf8 = /^utf-?8$/i.test(encoding);
  if (a.tool === "msvc") {
    if (all.some((x) => /^[/-](utf-8|execution-charset:utf-?8)$/i.test(x))) return 65001;
    const exec = all.map((x) => /^[/-]execution-charset:(.+)$/i.exec(x)?.[1]).find(Boolean);
    if (exec) return codePageOf(exec) ?? ansiCp;
    // BOM のない UTF-8 は、cl が ANSI として読んでそのまま出すので、結果は UTF-8 のまま
    return utf8 && !bom ? 65001 : ansiCp;
  }
  if (a.tool === "gcc") {
    const exec = all.map((x) => /^-fexec-charset=(.+)$/.exec(x)?.[1]).find(Boolean);
    if (exec) return codePageOf(exec) ?? 65001;
    if (all.some((x) => x.startsWith("-finput-charset="))) return 65001;
    return utf8 ? 65001 : (codePageOf(encoding) ?? ansiCp);
  }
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

/** 1 つ目の言葉のすぐ後ろに足す（cl /utf-8 a.cpp のように） */
export function insertAfterProgram(line: string, extra: string[]): string {
  if (!extra.length) return line;
  const m = /^\s*("[^"]*"|\S+)/.exec(line);
  if (!m) return line;
  return `${m[0]} ${extra.map(quoteArg).join(" ")}${line.slice(m[0].length)}`;
}

export function quoteArg(a: string): string {
  return /[\s&|<>^()]/.test(a) ? `"${a}"` : a;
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
  /** cmd でコマンドの前にすること（Visual Studio の準備など） */
  pre: string;
  /** PowerShell で先にすること（PATH を足すなど） */
  prefix: string;
  notes: string[];
  cwd: string;
  /** 続けて動かすプログラム（動かさないなら null） */
  output: CmdOutput | null;
  /** できたプログラムが出す文字のコードページ（65001 以外なら、そのあいだだけ chcp で切りかえる） */
  codePage: number;
  runningLabel: (name: string) => string;
}): string {
  const out = o.output;
  const label = out ? (out.kind === "exe" ? out.path.split(/[\\/]/).pop()! : `java ${out.mainClass}`) : "";
  if (o.isWindows) {
    const psq = (x: string) => `'${x.replace(/'/g, "''")}'`;
    const dq = (x: string) => `"${x.replace(/[`$"]/g, (c) => "`" + c)}"`;
    let cmd = `${o.prefix}Write-Host ${psq("> " + o.line)} -ForegroundColor DarkCyan; `;
    for (const n of o.notes) cmd += `Write-Host ${psq(n)} -ForegroundColor DarkGray; `;
    if (o.pre) cmd += `$env:AIZOME_PRE = ${psq(o.pre)}; `;
    // %USERPROFILE% などは、コマンドプロンプトと同じように先に中身にしておく（環境変数の中の % は、cmd がもう一度は読まないため）
    cmd += `$env:AIZOME_CMD = [Environment]::ExpandEnvironmentVariables(${psq(o.line)}); & cmd /d /s /c "${o.pre ? "%AIZOME_PRE%" : ""}%AIZOME_CMD%"`;
    if (out) {
      const runPart =
        out.kind === "exe"
          ? `& ${dq(isAbsPath(out.path) ? out.path : joinPath(o.cwd, out.path))}`
          : `& java "-Dfile.encoding=UTF-8" "-Dstdout.encoding=UTF-8" "-Dstderr.encoding=UTF-8" -cp ${dq(isAbsPath(out.classDir) ? out.classDir : joinPath(o.cwd, out.classDir))} ${out.mainClass}`;
      const cp = o.codePage !== 65001 ? o.codePage : 0;
      cmd += `; if ($LASTEXITCODE -eq 0) { Write-Host ${psq(o.runningLabel(label))} -ForegroundColor DarkGray; ${cp ? `chcp ${cp} > $null; ` : ""}${runPart}${cp ? "; $aizomeRunCode = $LASTEXITCODE; chcp 65001 > $null; $global:LASTEXITCODE = $aizomeRunCode" : ""} }`;
    }
    return cmd;
  }
  const shq = (x: string) => `'${x.replace(/'/g, "'\\''")}'`;
  let cmd = `${o.prefix}printf '%s\\n' ${shq("> " + o.line)}; ( ${o.line} )`;
  if (out) {
    const runPart = out.kind === "exe" ? shq(isAbsPath(out.path) ? out.path : joinPath(o.cwd, out.path)) : `java -cp ${shq(isAbsPath(out.classDir) ? out.classDir : joinPath(o.cwd, out.classDir))} ${out.mainClass}`;
    cmd += ` && printf '%s\\n' ${shq(o.runningLabel(label))} && ${runPart}`;
  }
  return cmd;
}
