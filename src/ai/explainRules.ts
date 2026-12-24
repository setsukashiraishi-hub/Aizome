// 1行のコードが何をするかを、日本語で短く説明する（AI を使わないルール。純粋関数）
// 対応：Python、JavaScript / TypeScript、よく使う C・C++・Java・Rust・Go の表示

import { asCondition, joinLambdas, describeExpr, describeStatement, importedMeaning, moduleMeaning, type ExprLang } from "./exprJa";
import { typeLabel, typeMeaning } from "./typeJa";

export type ExplainLang = "python" | "js" | "c" | "go" | "ruby" | "shell" | "other";

const exprLang = (l: ExplainLang): ExprLang | null => (l === "go" ? "c" : l === "python" || l === "js" || l === "c" || l === "ruby" ? l : null);

/** 式の意味（名詞）。分からなければ null */
function nounOf(expr: string, lang: ExplainLang): string | null {
  const el = exprLang(lang);
  return el ? describeExpr(expr, el)?.noun ?? null : null;
}

/** 条件式を「〜なら」の前の部分にする（分からなければ式のまま） */
function cond(expr: string, lang: ExplainLang): string {
  const n = nounOf(expr, lang);
  return n ? asCondition(n) : cut(expr, 30) + " ";
}

/** 条件式を「」の中に入れる形に（「s が数字だけでできている」「x > 0」） */
export function condPhrase(expr: string, lang: ExplainLang): string {
  return cond(expr, lang).trim();
}

/** 「もし 〜なら」の 〜 の部分（式のままなら後ろに空白） */
export function condIf(expr: string, lang: ExplainLang): string {
  return cond(expr, lang);
}

function stmt(line: string, lang: ExplainLang): string | null {
  const el = exprLang(lang);
  return el ? describeStatement(line, el) : null;
}

export function langFromFilename(name: string): ExplainLang {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["py", "pyw"].includes(ext)) return "python";
  if (["js", "mjs", "cjs", "jsx", "ts", "mts", "tsx", "vue", "svelte"].includes(ext)) return "js";
  if (ext === "go") return "go";
  if (["c", "h", "cpp", "cc", "cxx", "hpp", "java", "cs", "rs", "kt", "kts", "swift", "dart", "php", "scala", "groovy", "zig"].includes(ext)) return "c";
  if (["rb"].includes(ext)) return "ruby";
  if (["sh", "bash", "zsh", "ps1", "bat", "cmd"].includes(ext)) return "shell";
  return "other";
}

const cut = (s: string, n = 24) => {
  const t = s.trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

/** "abc" / 'abc' / `abc` なら中身を返す */
function stringLiteral(s: string): string | null {
  const m = /^\s*([rbuf]*)(["'`])((?:\\.|(?!\2).)*)\2\s*$/i.exec(s);
  if (!m) return null;
  return m[3].replace(/\\n/g, "（改行）").replace(/\\t/g, " ");
}

/** f"..." や `...${x}` のような、値を埋め込む文字列か */
function isTemplate(s: string): boolean {
  return /^\s*f["']/i.test(s) || (/^\s*`/.test(s) && s.includes("${"));
}

/** かっこの対応を見ながら、カンマで引数を分ける */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      cur += c;
      if (c === "\\") cur += s[++i] ?? "";
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return joinLambdas(out);
}

/** 表示する中身の説明：「こんにちは」/ x の中身 / 文字と値 */
function describeShown(args: string[], lang: ExplainLang = "other"): string {
  const parts = args.filter((a) => !/^(sep|end|file|flush)\s*=/.test(a));
  const opt = args.filter((a) => /^(sep|end|file|flush)\s*=/.test(a)).map((a) => {
    const [k, v] = a.split(/=(.*)/s).map((x) => x.trim());
    const lit = stringLiteral(v);
    if (k === "end") return lit === "" ? "改行しない" : lit === "\\n" || lit === "（改行）" ? "" : `最後に「${lit ?? v}」を付ける`;
    if (k === "sep") return `区切りは「${lit ?? v}」`;
    if (k === "file") return `${v} に書き出す`;
    if (k === "flush") return "すぐに書き出す";
    return "";
  }).filter(Boolean);
  if (opt.length) {
    const base = describeShown(parts, lang);
    return `${base}（${opt.join("・")}）`;
  }
  if (!parts.length) return "空の行を表示します";
  if (parts.length === 1) {
    const a = parts[0];
    const lit = stringLiteral(a);
    if (lit !== null && !isTemplate(a)) return lit ? `「${cut(lit, 30)}」と表示します` : "空の行を表示します";
    if (isTemplate(a)) {
      const inner = a.replace(/^\s*f?(["'`])/, "").replace(/(["'`])\s*$/, "").replace(/\$?\{([^}]*)\}/g, "〔$1〕");
      return `「${cut(inner, 30)}」と表示します（〔 〕の所に値が入ります）`;
    }
    if (/^-?\d+(\.\d+)?$/.test(a)) return `${a} を表示します`;
    if (/^\*\w[\w.]*$/.test(a)) return `${a.slice(1)} の中身をばらして並べて表示します`;
    const n = nounOf(a, lang);
    if (n) return `${n}${/か$/.test(n) ? "どうか" : ""}を表示します`;
    if (/^[A-Za-z_][\w.]*$/.test(a)) return `${a} の中身を表示します`;
    if (/^len\([^()]*\)$/.test(a)) return `${a.slice(4, -1)} の長さ（個数）を表示します`;
    return `${cut(a)} の結果を表示します`;
  }
  const lits = parts.map((p) => stringLiteral(p));
  if (lits.every((l) => l !== null)) return `「${cut(lits.join(" "), 30)}」と表示します`;
  const shown = parts.map((p, i) => {
    if (lits[i] !== null) return `「${cut(lits[i]!, 12)}」`;
    const n = nounOf(p, lang);
    return n && n.length <= 24 ? `『${n}』` : cut(p, 12);
  });
  return `${shown.join("・")} を並べて表示します`;
}

function describeValue(v: string): string | null {
  const t = v.trim().replace(/;$/, "");
  if (/^\[\s*\]$/.test(t)) return "空のリスト";
  if (/^\{\s*\}$/.test(t)) return "空の辞書（入れ物）";
  if (/^\(\s*\)$/.test(t)) return "空のタプル";
  if (/^(set|new Set)\(\s*\)$/.test(t)) return "空の集合";
  if (/^new Map\(\s*\)$/.test(t)) return "空の Map";
  if (/^-?\d+(\.\d+)?$/.test(t)) return t;
  if (/^(True|False|true|false)$/.test(t)) return /^t/i.test(t) ? "真（はい）" : "偽（いいえ）";
  if (/^(None|null|undefined)$/.test(t)) return "「何もない」という値";
  const lit = stringLiteral(t);
  if (lit !== null) return `文字「${cut(lit, 20)}」`;
  if (/^\[.*\]$/.test(t) && !/\sfor\s/.test(t)) return `リスト ${cut(t, 20)}`;
  return null;
}

function inputDescription(rhs: string): { prompt: string; asNumber: string | null } | null {
  let t = rhs.trim();
  let conv: string | null = null;
  // int(input("…")) のような変換を外す
  const wrap = /^(int|float|Number|parseInt|parseFloat)\((.*)\)$/.exec(t);
  if (wrap) {
    conv = /int/i.test(wrap[1]) ? "整数" : "数";
    t = wrap[2].trim();
  }
  const m = /^(input|prompt)\((.*)\)$/.exec(t);
  if (!m) return null;
  const lit = stringLiteral(splitArgs(m[2])[0] ?? "");
  return { prompt: lit ?? "", asNumber: conv };
}

function describeRange(args: string[]): string | null {
  const [a, b, c] = args;
  if (args.length === 1) return /^\d+$/.test(a) ? `0 から ${Number(a) - 1} まで` : `0 から ${a}−1 まで`;
  if (args.length >= 2) {
    const end = /^\d+$/.test(b) ? String(Number(b) - 1) : `${b}−1`;
    return `${a} から ${end} まで${c ? `（${c} ずつ）` : ""}`;
  }
  return null;
}

const DECORATORS: Record<string, string> = {
  property: "下の関数を、かっこなしで読める属性にします",
  staticmethod: "下の関数を、self を受け取らないメソッドにします",
  classmethod: "下の関数を、クラス（cls）を受け取るメソッドにします",
  dataclass: "下のクラスをデータ用のクラスにします（__init__ などを自動で作ります）",
  lru_cache: "下の関数の結果を覚えて、同じ引数なら計算を省きます",
  cache: "下の関数の結果を覚えて、同じ引数なら計算を省きます",
  wraps: "元の関数の名前や説明を引きつぎます",
  abstractmethod: "下の関数を、子クラスで必ず作るメソッドにします",
  override: "下の関数は親クラスのものを上書きします",
};

function decorator(name: string, args?: string): string {
  const base = name.split(".").pop()!;
  if (/\.setter$/.test(name)) return `下の関数を、属性 ${name.split(".")[0]} に代入したときの処理にします`;
  if (/^(app|router|bp)\.(route|get|post|put|delete)$/.test(name)) return `アドレス ${args ? cut(args, 20) : ""} に来たときに下の関数を動かします`;
  return DECORATORS[base] ?? `下の関数を ${name} で包みます（デコレーター）`;
}

const SPECIAL_DEFS: Record<string, string> = {
  __init__: "作るときに最初に動く処理", __str__: "print や str( ) したときの文字を決める処理", __repr__: "開発者向けの表し方（repr）を決める処理",
  __len__: "len( ) したときの長さを決める処理", __eq__: "== で比べたときの処理", __lt__: "< で比べたときの処理（並べかえにも使われる）",
  __add__: "+ で足したときの処理", __sub__: "- で引いたときの処理", __call__: "関数のように ( ) で呼んだときの処理",
  __iter__: "for で回したときの処理", __next__: "next( ) で次を取り出すときの処理", __getitem__: "[ ] で取り出すときの処理",
  __enter__: "with に入るときの処理", __exit__: "with から出るときの処理", __new__: "オブジェクトを作る前の処理",
};

/** def の行：引数の種類（省略時の値・*args・**kwargs・/ と *）と返すものの型まで説明する */
function pyDef(name: string, paramText: string, ret: string | undefined, isAsync: boolean, inlineBody?: string): string {
  const parts: string[] = [];
  const notes: string[] = [];
  for (const raw of splitArgs(paramText)) {
    const p = raw.trim();
    if (!p || p === "self" || p === "cls") continue;
    if (p === "/") {
      notes.push("/ より前は名前を付けずに順番で渡す");
      continue;
    }
    if (p === "*") {
      notes.push("* より後ろは名前を付けて渡す");
      continue;
    }
    const mm = /^(\*{0,2})(\w+)\s*(?::\s*([^=]+?))?\s*(?:=\s*(.+))?$/.exec(p);
    if (!mm) {
      parts.push(p);
      continue;
    }
    const [, star, pn, type, def] = mm;
    const info: string[] = [];
    if (star === "*") info.push("いくつでも・タプルで受け取る");
    if (star === "**") info.push("名前つきでいくつでも・辞書で受け取る");
    // 型は「a：int（整数）」の形で名前のすぐあとに書く
    if (def !== undefined) {
      info.push(`省略すると ${def.trim()}`);
      if (/^(\[\s*\]|\{\s*\}|list\(\)|dict\(\)|set\(\))$/.test(def.trim())) notes.push(`※ ${pn} の省略時の値 ${def.trim()} は呼ぶたびに同じものが使い回されます（None にして中で作るのが安全）`);
    }
    parts.push(type ? `${star}${pn}：${typeLabel(type.trim(), "python")}${info.length ? `・${info.join("・")}` : ""}` : `${star}${pn}${info.length ? `（${info.join("、")}）` : ""}`);
  }
  const special = SPECIAL_DEFS[name];
  const kind = special ? `${special}（${name}）を` : `${isAsync ? "非同期の" : ""}関数 ${name} を`;
  const extra = [parts.length ? `受け取るもの：${parts.join("、")}` : "", ret ? `返すもの：${typeLabel(ret.trim(), "python")}` : ""].filter(Boolean).join("／");
  let text = `${kind}定義します${extra ? `（${extra}）` : ""}`;
  if (notes.length) text += `　${notes.join("。")}`;
  if (inlineBody) text += `　中身：${python(inlineBody) ?? cut(inlineBody)}`;
  return text;
}

function returns(expr: string, lang: ExplainLang): string {
  if (/^None$/.test(expr.trim())) return "「何もない」という値（None）を返して関数を終わります";
  const many = splitArgs(expr);
  if (lang === "python" && many.length > 1 && !/^[[({]/.test(expr.trim())) {
    return `${many.map((x) => {
      const n = nounOf(x, lang);
      return n ? `『${n}』` : cut(x, 12);
    }).join(" と ")} をまとめて（タプルで）返します`;
  }
  const n = nounOf(expr, lang);
  return n ? `${n}を返します` : `${cut(expr)} を返します`;
}

function pyFromImport(mod: string, list: string): string {
  const names = list.replace(/[()]/g, "").split(",").map((x) => x.trim()).filter(Boolean);
  const modMean = moduleMeaning(mod, "python");
  if (names.length === 1 && names[0] === "*") return `${mod}${modMean ? `（${modMean}）` : ""} の中身を全部読み込みます`;
  const parts = names.map((n) => {
    const [name, alias] = n.split(/\s+as\s+/);
    const mean = importedMeaning(mod, name, "python");
    return `${name}${mean ? `（${mean}）` : ""}${alias ? ` を ${alias} という名前で` : ""}`;
  });
  const text = parts.join("・");
  if (text.length > 60) return `${mod} から ${cut(names.join("・"), 30)} を読み込みます`;
  return `${mod} から ${text} を読み込みます`;
}

// ───────── Python

function python(line: string): string | null {
  const s = line.trim();
  let m: RegExpExecArray | null;

  if (/^if\s+__name__\s*==\s*["']__main__["']\s*:/.test(s)) return "このファイルを直接実行したときだけ、下の処理を動かします";
  if ((m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(s))) return pyFromImport(m[1], m[2]);
  if ((m = /^import\s+([\w.]+)\s+as\s+(\w+)$/.exec(s))) {
    const mean = moduleMeaning(m[1], "python");
    return `${m[1]}${mean ? `（${mean}）` : ""} を ${m[2]} という名前で読み込みます`;
  }
  if ((m = /^import\s+(.+)$/.exec(s))) {
    const mods = m[1].split(",").map((x) => x.trim());
    const one = mods.length === 1 ? moduleMeaning(mods[0], "python") : null;
    return `${mods.join("・")}${one ? `（${one}）` : ""} を読み込みます`;
  }
  // def f[T](…)・class C[T]（型引数。Python 3.12〜）
  if ((m = /^(async\s+)?def\s+(\w+)\s*(?:\[([^\]]*)\])?\s*\((.*)\)\s*(?:->\s*([^:]+?))?\s*:\s*(\S.*)?$/.exec(s))) {
    const d = pyDef(m[2], m[4], m[5], !!m[1], m[6]);
    return m[3] && d ? `${d}（型 ${m[3]} を使う）` : d;
  }
  if ((m = /^class\s+(\w+)\s*(?:\[([^\]]*)\])?\s*(\((.*)\))?\s*:/.exec(s))) {
    const tp = m[2] ? `（型 ${m[2]} を使う）` : "";
    return m[4] ? `${m[4]} をもとにしたクラス ${m[1]} を定義します${tp}` : `クラス ${m[1]} を定義します${tp}`;
  }
  // msg = t"Hello {name}"（テンプレート文字列。Python 3.14〜）
  if ((m = /^(\w+)\s*=\s*(?:[tT][rR]?|[rR][tT])(["'])(.*)\2$/.exec(s))) return `${m[1]} に テンプレート文字列「${cut(m[3].replace(/\{([^{}]*)\}/g, "〔$1〕"), 30)}」を入れます（t 文字列）`;
  // type Point = tuple[float, float]（型の別名。Python 3.12〜）
  if ((m = /^type\s+(\w+)\s*(?:\[([^\]]*)\])?\s*=\s*(.+)$/.exec(s))) return `${cut(m[3], 30)} の別名 ${m[1]} を作ります${m[2] ? `（型 ${m[2]} を使う）` : ""}`;
  // if (n := len(a)) > 10:（:= で入れながら比べる）
  if ((m = /^(if|elif|while)\s+\(\s*(\w+)\s*:=/.exec(s)) && s.endsWith(":")) {
    const open = s.indexOf("(");
    const close = matchParen(s, open);
    const inner = close > 0 ? /^\s*\w+\s*:=\s*(.+)$/.exec(s.slice(open + 1, close)) : null;
    if (inner) {
      const rest = s.slice(close + 1, -1).trim();
      const head = m[1] === "elif" ? "そうでなく、" : "";
      const what = nounOf(inner[1], "python") ?? cut(inner[1], 20) + " ";
      const c = rest ? cond(`${m[2]} ${rest}`, "python") : `${m[2]} が空でない`;
      return m[1] === "while" ? `${m[2]} に ${what}を入れて、${c}あいだ繰り返します`.replace(/ あいだ/, " のあいだ") : `${head}${m[2]} に ${what}を入れて、もし ${c}なら`;
    }
  }
  if ((m = /^(if|elif|while)\s+(\w+)\s*:=\s*(.+?)\s*:\s*$/.exec(s))) {
    const what = nounOf(m[3], "python") ?? cut(m[3], 20);
    return m[1] === "while" ? `${m[2]} に ${what}を入れて、空でないあいだ繰り返します` : `${m[1] === "elif" ? "そうでなく、" : ""}${m[2]} に ${what}を入れて、それが空でなければ`;
  }
  if ((m = /^for\s+(.+?)\s+in\s+range\((.*)\)\s*:/.exec(s))) {
    const r = describeRange(splitArgs(m[2]));
    return r ? `${m[1]} を ${r}変えながら繰り返します` : `${m[1]} を数えながら繰り返します`;
  }
  if ((m = /^for\s+(.+?)\s+in\s+(.+?)\s*:/.exec(s)) && !/^enumerate\(/.test(m[2])) {
    const n = nounOf(m[2], "python");
    if (n) return `${n} の中身を 1 つずつ ${m[1]} に入れて繰り返します`;
  }
  if ((m = /^for\s+(.+?),\s*(.+?)\s+in\s+enumerate\((.+)\)\s*:/.exec(s))) return `${m[3]} の中身を、番号 ${m[1]} と一緒に 1 つずつ ${m[2]} に入れて繰り返します`;
  if ((m = /^for\s+(.+?)\s+in\s+(.+?)\s*:/.exec(s))) return `${cut(m[2])} の中身を 1 つずつ ${m[1]} に入れて繰り返します`;
  if (/^while\s+(True|1)\s*:/.test(s)) return "ずっと繰り返します（break で抜けます）";
  if ((m = /^while\s+(.+)\s*:\s*$/.exec(s)) || (m = /^while\s+(.+?)\s*:/.exec(s))) return `${durOf(cond(m[1], "python"))}繰り返します`;
  // 条件の中の x[1:3] の「:」で切らないように、行の終わりの「:」まで
  if ((m = /^if\s+(.+)\s*:\s*$/.exec(s)) || (m = /^if\s+(.+?)\s*:/.exec(s))) return `もし ${cond(m[1], "python")}なら`;
  if ((m = /^elif\s+(.+)\s*:\s*$/.exec(s)) || (m = /^elif\s+(.+?)\s*:/.exec(s))) return `そうでなく、もし ${cond(m[1], "python")}なら`;
  if (/^else\s*:/.test(s)) return "そうでなければ";
  if (/^try\s*:/.test(s)) return "エラーが起きるかもしれない処理を試します";
  // except* ValueError as eg:（エラーのグループ。Python 3.11〜）
  if ((m = /^except\s*\*\s*\(?([\w.,\s]+?)\)?(?:\s+as\s+(\w+))?\s*:/.exec(s))) {
    const kinds = m[1].split(",").map((x) => x.trim()).filter(Boolean);
    return `まとめて起きたエラー（グループ）の中に ${kinds.join(" か ")} があったら${m[2] ? `（${m[2]} に入ります）` : ""}`;
  }
  // except ValueError, TypeError:（かっこなしで並べる。Python 3.14〜）・except (A, B) as e:
  if ((m = /^except\s+\(?([\w.]+(?:\s*,\s*[\w.]+)*)\)?(?:\s+as\s+(\w+))?\s*:/.exec(s))) {
    const kinds = m[1].split(",").map((x) => x.trim()).filter(Boolean);
    return `${kinds.join(" か ")} のエラーが起きたら${m[2] ? `（エラーは ${m[2]} に入ります）` : ""}`;
  }
  if ((m = /^except\s+(\w+)/.exec(s))) return `${m[1]} のエラーが起きたら`;
  if (/^except\s*:/.test(s)) return "何かエラーが起きたら";
  if (/^finally\s*:/.test(s)) return "最後に必ず行う処理";
  if ((m = /^with\s+open\((.+?)\)\s+as\s+(\w+)\s*:/.exec(s))) {
    const args = splitArgs(m[1]);
    const mode = stringLiteral(args[1] ?? "") ?? "r";
    const what = mode.includes("w") ? "書き込み用" : mode.includes("a") ? "追記用" : "読み込み用";
    const name = stringLiteral(args[0] ?? "");
    return `ファイル${name !== null ? `「${cut(name, 20)}」` : ` ${cut(args[0], 20)} `}を${what}に開いて ${m[2]} として使います`;
  }
  if ((m = /^with\s+(.+?)\s+as\s+(\w+)\s*:/.exec(s))) {
    const n = nounOf(m[1], "python");
    return `${n ? n : cut(m[1], 20)} を ${m[2]} として使い、終わったら自動で片付けます`;
  }
  if ((m = /^with\s+(.+?)\s*:/.exec(s))) return `${cut(m[1], 20)} を使い、終わったら自動で片付けます`;
  if ((m = /^@([\w.]+)(\((.*)\))?\s*$/.exec(s))) return decorator(m[1], m[3]);
  if ((m = /^global\s+(.+)$/.exec(s))) return `${m[1]} は関数の外（全体）の変数を使います`;
  if ((m = /^nonlocal\s+(.+)$/.exec(s))) return `${m[1]} は 1 つ外側の関数の変数を使います`;
  if ((m = /^yield\s+from\s+(.+)$/.exec(s))) return `${cut(m[1])} の中身を 1 つずつ順に渡します`;
  if ((m = /^yield\s+(.+)$/.exec(s))) return `${nounOf(m[1], "python") ?? cut(m[1])} を 1 つ渡して、次に呼ばれるまで一時停止します`;
  if (/^yield$/.test(s)) return "ここで一時停止します";
  if ((m = /^raise\s+(\w+)(?:\((.*)\))?/.exec(s))) {
    const msg = m[2] ? stringLiteral(m[2]) : null;
    return `わざとエラー ${m[1]} を起こします${msg ? `（「${cut(msg, 20)}」）` : ""}`;
  }
  if (/^raise$/.test(s)) return "今のエラーをもう一度起こします";
  if ((m = /^del\s+(.+)$/.exec(s))) return `${cut(m[1])} を消します`;
  if ((m = /^assert\s+(.+?)(?:,\s*(.+))?$/.exec(s))) return `${condIf(m[1], "python")}であることを確かめます（違えばエラー）`;
  if ((m = /^match\s+(.+)\s*:\s*$/.exec(s)) || (m = /^match\s+(.+?)\s*:/.exec(s))) return `${cut(m[1])} の値によって分けます`;
  if (/^case\s+_\s*:/.test(s)) return "どれにも当てはまらないとき";
  if ((m = /^case\s+(.+)\s*:\s*$/.exec(s)) || (m = /^case\s+(.+?)\s*:/.exec(s))) return pyCase(m[1]);
  if (/^return\s*$/.test(s)) return "関数を終わります";
  if ((m = /^return\s+(.+)$/.exec(s))) return returns(m[1], "python");
  if (/^break$/.test(s)) return "繰り返しを抜けます";
  if (/^continue$/.test(s)) return "次の繰り返しへ進みます";
  if (/^pass$/.test(s)) return "何もしません";
  if ((m = /^print\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "python");
  if ((m = /^([\w.[\]]+)\.append\((.+)\)$/.exec(s))) return `${m[1]} の最後に ${cut(m[2], 16)} を追加します`;
  if ((m = /^([\w.[\]]+)\.extend\((.+)\)$/.exec(s))) return `${m[1]} の最後に ${cut(m[2], 16)} の中身をまとめて追加します`;
  if ((m = /^([\w.[\]]+)\.sort\((.*)\)$/.exec(s))) return /reverse\s*=\s*True/.test(m[2]) ? `${m[1]} を大きい順に並べ替えます` : `${m[1]} を小さい順に並べ替えます`;
  if ((m = /^([\w.[\]]+)\.remove\((.+)\)$/.exec(s))) return `${m[1]} から ${cut(m[2], 16)} を取り除きます`;
  if ((m = /^([\w.[\]]+)\.pop\((.*)\)$/.exec(s))) return m[2] ? `${m[1]} の ${m[2]} 番目を取り出します` : `${m[1]} の最後の 1 つを取り出します`;
  if ((m = /^([\w.]+)\.write\((.+)\)$/.exec(s))) return `${cut(m[2], 20)} をファイルに書き込みます`;
  if ((m = /^time\.sleep\((.+)\)$/.exec(s))) return `${m[1]} 秒待ちます`;
  return stmt(s, "python") ?? assignment(s, "python");
}

/** match の case のパターン：{"a": x} → 辞書の形、[x, *rest] → 並びの形、Point(x=0) → クラスの形、if で条件つき */
function pyCase(pattern: string): string {
  let p = pattern.trim();
  let guard = "";
  const g = /^(.+?)\s+if\s+(.+)$/.exec(p);
  if (g && !/^["']/.test(g[2])) {
    p = g[1];
    guard = /^\w+$/.test(g[2].trim()) ? `${g[2].trim()} が空でない` : cond(g[2], "python");
  }
  let as = "";
  const a = /^(.+)\s+as\s+(\w+)$/.exec(p);
  if (a) {
    p = a[1];
    as = `（${a[2]} として使う）`;
  }
  let what: string;
  if (/^\{/.test(p)) what = `${cut(p, 28)} の形の辞書`;
  else if (/^\[/.test(p) || /^\(.*,.*\)$/.test(p)) what = `${cut(p, 28)} の形の並び`;
  else if (/^[A-Z][\w.]*\(.*\)$/.test(p)) what = `${p.slice(0, p.indexOf("("))}${p.endsWith("()") ? "" : `（${cut(p.slice(p.indexOf("(") + 1, -1), 20)}）`}`;
  else if (/^\w+\(\)$/.test(p)) what = typeLabel(p.slice(0, -2), "python");
  else what = splitArgs(p.replace(/\s*\|\s*/g, ", ")).map((x) => cut(x, 20)).join(" か ");
  return guard ? `${what}で、${whenOf(guard)}${as}` : `${what} のとき${as}`;
}

/** 条件の言葉に「とき」をつける（式のまま・「〜が真」のときは「のとき」） */
function whenOf(c: string): string {
  return /(\s|真)$/.test(c) ? `${c}のとき` : `${c}とき`;
}

/** 条件の言葉に「あいだ」をつける（「x が 0 より大きいあいだ」「x > 0 のあいだ」） */
function durOf(c: string): string {
  return /(\s|真)$/.test(c) ? `${c}のあいだ` : `${c}あいだ`;
}

// ───────── JavaScript / TypeScript

/** s[open] の ( に対応する ) の位置（文字列の中のかっこは数えない。なければ -1） */
function matchParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = s.indexOf(ch, i + 1);
      if (end < 0) return -1;
      i = end;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }
  return -1;
}

function js(line: string): string | null {
  let s = line.trim().replace(/;$/, "");
  let m: RegExpExecArray | null;
  // import … with { type: "json" }（読み込むものの種類を書く。ES2025）
  let attr = "";
  if ((m = /^(import\s.+?|export\s.+?\sfrom\s+["'].+?["'])\s+(?:with|assert)\s*\{\s*type\s*:\s*["'](\w+)["']\s*\}$/.exec(s))) {
    s = m[1];
    attr = `（${m[2].toUpperCase()} として）`;
  }
  if ((m = /^import\s+(.+?)\s+from\s+["'](.+)["']$/.exec(s))) {
    const mean = moduleMeaning(m[2], "js");
    return `${m[2]}${mean ? `（${mean}）` : ""} から ${cut(m[1].replace(/[{}]/g, "").trim(), 24)} を読み込みます${attr}`;
  }
  if ((m = /^import\s+["'](.+)["']$/.exec(s))) return `${m[1]} を読み込みます${attr}`;
  if ((m = /^(?:const|let|var)\s+(\w+)\s*=\s*require\(["'](.+)["']\)$/.exec(s))) return `${m[2]} を ${m[1]} という名前で読み込みます`;
  if ((m = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w*)\s*\(([^)]*)\)\s*(?::\s*([^{]+?))?\s*\{?$/.exec(s))) {
    const params = splitArgs(m[2]).map(tsParam).filter(Boolean);
    const name = m[1] ? `関数 ${m[1]} を` : "名前のない関数を";
    const extra = [params.length ? `受け取るもの：${params.join("、")}` : "", m[3] && m[3].trim() !== "void" ? `返すもの：${typeLabel(m[3], "js")}` : ""].filter(Boolean).join("／");
    return `${name}定義します${extra ? `（${extra}）` : ""}`;
  }
  // const f = (a, b) => … ／ const f = x => …（arr.map((x) => …) のような呼び出しの中の => は関数を作る行ではない）
  if ((m = /^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*(?::\s*[^=]+)?=\s*(?:async\s+)?(?:\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*(?::\s*[^=]+?)?\s*=>/.exec(s))) {
    const params = splitArgs(m[2] ?? m[3] ?? "").map(tsParam).filter(Boolean);
    return params.length ? `関数 ${m[1]} を定義します（受け取るもの：${params.join("、")}）` : `関数 ${m[1]} を定義します`;
  }
  // const { readFileSync } = require("node:fs")
  if ((m = /^(?:const|let|var)\s+\{\s*([^}]+?)\s*\}\s*=\s*require\(["'](.+)["']\)$/.exec(s))) {
    const mean = moduleMeaning(m[2].replace(/^node:/, ""), "js");
    return `${m[2]}${mean ? `（${mean}）` : ""} から ${cut(m[1], 24)} を使えるようにします`;
  }
  // 次の行からが「あとで動かす処理」になる書き方（rl.question・rl.on・then・setTimeout・app.get など）
  if ((m = /^(?:\w+\.)*question\((.+?),\s*(?:async\s*)?\(?\s*(\w*)\s*\)?\s*=>\s*\{?$/.exec(s))) {
    const q = stringLiteral(m[1].trim());
    return `${q !== null ? `「${cut(q, 20)}」` : cut(m[1], 20)} と聞いて、入力されたら ${m[2] || "答え"} に入れて次の行からを動かします`;
  }
  if ((m = /^([\w.]+)\.on\(["'](line|data|close|end|error|connection|message)["'],\s*(?:async\s*)?(?:\(\s*([\w\s,]*)\)|(\w+))?\s*=>\s*\{?$/.exec(s))) {
    const what: Record<string, string> = { line: "1 行入力されるたびに", data: "データが届くたびに", close: "閉じたら", end: "終わったら", error: "エラーが起きたら", connection: "つながってきたら", message: "メッセージが届いたら" };
    const p = (m[3] ?? m[4] ?? "").trim();
    return `${m[1]} で ${what[m[2]]}${p ? ` ${p} を受け取って` : ""}、次の行からを動かします`;
  }
  if ((m = /^\}?\)?\s*\.then\(\s*(?:async\s*)?(?:\(\s*([\w\s,]*)\)|(\w+))?\s*=>\s*\{?$/.exec(s))) {
    const p = (m[1] ?? m[2] ?? "").trim();
    return `終わったら${p ? ` ${p} を受け取って` : ""}、次の行からを動かします`;
  }
  if ((m = /^\}?\)?\s*\.catch\(\s*(?:\(\s*(\w*)\s*\)|(\w+))?\s*=>\s*\{?$/.exec(s))) return `失敗したら${m[1] || m[2] ? ` ${m[1] || m[2]} を受け取って` : ""}、次の行からを動かします`;
  if ((m = /^setTimeout\(\s*(?:async\s*)?\(\s*\)\s*=>\s*\{?$/.exec(s))) return "少し待ってから、次の行からを動かします（待つ時間はこのかたまりの最後）";
  if ((m = /^(?:const\s+\w+\s*=\s*)?setInterval\(\s*(?:async\s*)?\(\s*\)\s*=>\s*\{?$/.exec(s))) return "一定の時間ごとに、次の行からをくり返し動かします（間の時間はこのかたまりの最後）";
  if ((m = /^(\w+)\.(get|post|put|patch|delete)\(["'`](.+?)["'`],\s*(?:async\s*)?\(\s*(\w+)\s*,\s*(\w+)[^)]*\)\s*=>\s*\{?$/.exec(s))) {
    return `${m[2].toUpperCase()} で「${m[3]}」にアクセスが来たら、${m[4]}（届いたもの）と ${m[5]}（返事）を受け取って、次の行からを動かします`;
  }
  if ((m = /^(?:(?:const|let|var)\s+(\w+)\s*=\s*)?([\w.[\]]+)\.(map|filter|find|some|every|reduce|forEach)\(\s*(?:async\s*)?(?:\(\s*([\w\s,]*)\)|(\w+))\s*=>\s*\{$/.exec(s))) {
    const p = (m[4] ?? m[5] ?? "").trim();
    const verb: Record<string, string> = { map: "それぞれ変えた結果を作る", filter: "条件に合うものだけを選ぶ", find: "条件に合う最初の 1 つを探す", some: "条件に合うものがあるか調べる", every: "全部が条件に合うか調べる", reduce: "1 つにまとめる", forEach: "1 つずつ処理する" };
    const body = `${m[2]} の中身を 1 つずつ ${p} に入れて${verb[m[3]]}（中身は次の行から）`;
    return m[1] ? `${m[1]} に、${body}結果を入れます` : body.replace(/（中身は次の行から）$/, "ために、次の行からを動かします");
  }
  // throw new Error("…") ／ throw x
  if ((m = /^throw\s+new\s+(\w*Error)\((.*)\)$/.exec(s))) {
    const msg = stringLiteral(m[2].trim());
    return `エラー（${m[1]}）${msg !== null ? `「${cut(msg, 24)}」` : m[2] ? ` ${cut(m[2], 20)}` : ""}を起こして止めます（catch があればそこへ）`;
  }
  if ((m = /^throw\s+(.+)$/.exec(s))) return `${cut(m[1], 24)} をエラーとして投げて止めます（catch があればそこへ）`;
  if ((m = /^(?:export\s+)?(?:default\s+)?class\s+(\w+)(?:\s+extends\s+(\w+))?/.exec(s))) return m[2] ? `${m[2]} をもとにしたクラス ${m[1]} を定義します` : `クラス ${m[1]} を定義します`;
  if ((m = /^for\s*\(\s*(?:let|var)?\s*(\w+)\s*=\s*(\S+?)\s*;\s*\1\s*(<=?)\s*(.+?)\s*;\s*\1(\+\+|\s*\+=\s*1)\s*\)/.exec(s))) {
    const end = m[3] === "<=" ? m[4] : /^\d+$/.test(m[4]) ? String(Number(m[4]) - 1) : `${m[4]}−1`;
    return `${m[1]} を ${m[2]} から ${cut(end, 16)} まで変えながら繰り返します`;
  }
  if ((m = /^for\s*\(\s*(?:const|let|var)\s+(.+?)\s+of\s+(.+?)\s*\)/.exec(s))) return `${cut(m[2])} の中身を 1 つずつ ${m[1]} に入れて繰り返します`;
  if ((m = /^for\s*\(\s*(?:const|let|var)\s+(.+?)\s+in\s+(.+?)\s*\)/.exec(s))) return `${cut(m[2])} の項目名を 1 つずつ ${m[1]} に入れて繰り返します`;
  if (/^while\s*\(\s*true\s*\)/.test(s)) return "ずっと繰り返します（break で抜けます）";
  if ((m = /^while\s*\((.+)\)\s*\{?$/.exec(s))) return `${durOf(cond(m[1], "js"))}繰り返します`;
  // if (…) のかっこの中と、同じ行のうしろ（if (x) return; のような 1 行の if）
  const ifp = /^(\}?\s*else\s+)?if\s*\(/.exec(s);
  if (ifp) {
    const open = ifp[0].length - 1;
    const close = matchParen(s, open);
    if (close > 0) {
      const c = s.slice(open + 1, close);
      const rest = s.slice(close + 1).trim().replace(/^\{$/, "");
      // !x は「x でない」
      const not = /^!\s*([\w$.]+(?:\(\))?)$/.exec(c.trim());
      const head = `${ifp[1] ? "そうでなく、" : ""}もし ${not ? `${not[1]} でない` : cond(c, "js")}なら`;
      if (!rest) return head;
      const then = js(rest.replace(/^\{\s*|\s*\}$/g, ""));
      return then ? `${head}、${then}` : head;
    }
  }
  if (/^\}?\s*else\s*\{?$/.test(s)) return "そうでなければ";
  if (/^try\s*\{?$/.test(s)) return "エラーが起きるかもしれない処理を試します";
  if (/^\}?\s*catch\s*(\(.*\))?\s*\{?$/.test(s)) return "エラーが起きたら";
  if (/^\}?\s*finally\s*\{?$/.test(s)) return "最後に必ず行う処理";
  if (/^return$/.test(s)) return "関数を終わります";
  if ((m = /^return\s+(.+)$/.exec(s))) return returns(m[1], "js");
  if (/^break$/.test(s)) return "繰り返しを抜けます";
  if (/^continue$/.test(s)) return "次の繰り返しへ進みます";
  if ((m = /^console\.(log|info|warn|error)\((.*)\)$/.exec(s))) {
    const d = describeShown(splitArgs(m[2]), "js");
    return m[1] === "error" ? d.replace("表示します", "エラーとして表示します") : m[1] === "warn" ? d.replace("表示します", "注意として表示します") : d;
  }
  if ((m = /^alert\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "js").replace("表示します", "画面に知らせます");
  if ((m = /^([\w.[\]]+)\.push\((.+)\)$/.exec(s))) return `${m[1]} の最後に ${cut(m[2], 16)} を追加します`;
  if ((m = /^([\w.[\]]+)\.forEach\(/.exec(s))) return `${m[1]} の中身を 1 つずつ処理します`;
  if ((m = /^document\.getElementById\(["'](.+)["']\)/.exec(s))) return `id が ${m[1]} の部品を探します`;
  if ((m = /^([\w.]+)\.addEventListener\(["'](\w+)["']/.exec(s))) return `${m[1]} で ${m[2]} が起きたときの処理を登録します`;
  if ((m = /^await\s+(.+)$/.exec(s))) return stmt(s, "js") ?? `${cut(m[1])} が終わるのを待ちます`;
  const st = stmt(s, "js");
  if (st) return st;
  return assignment(s.replace(/^(?:export\s+)?(?:const|let|var)\s+/, (k) => (k.includes("const") ? "const " : "let ")), "js");
}

// ───────── C・C++・Java・Rust・Go など（表示と、よくある制御だけ）

function cLike(line: string): string | null {
  const s = line.trim().replace(/;$/, "");
  let m: RegExpExecArray | null;
  // 1 行で書いた if (…) 文・for (…) 文：かっこの対応を見て、条件と中身に分けて説明する
  if ((m = /^(if|for|foreach|while)\s*\(/.exec(s))) {
    const open = s.indexOf("(");
    const close = matchParen(s, open);
    const rest = close > 0 ? s.slice(close + 1).trim() : "";
    if (rest && !rest.startsWith("{")) {
      const head = cLike(`${s.slice(0, close + 1)} {`);
      if (head) {
        const body = cLike(rest) ?? `${cut(rest, 24)} をします`;
        return m[1] === "if" ? `${head}、${body}` : `${head}（そのたびに：${body}）`;
      }
    }
  }
  if ((m = /^(?:printf|puts)\((.*)\)$/.exec(s))) {
    const args = splitArgs(m[1]);
    const lit = stringLiteral(args[0] ?? "");
    if (lit !== null) {
      const f = describeFormat(lit, args.slice(1), "c");
      return `「${cut(f.text, 60)}」と表示します${f.newline ? "" : "（改行しない）"}`;
    }
    return describeShown(args, "c");
  }
  if ((m = /^Debug\.Log(Warning|Error)?(?:Format)?\((.*)\)$/.exec(s))) {
    const d = describeShown(splitArgs(m[2]), "c");
    return d.replace("表示します", m[1] === "Error" ? "エラーとしてコンソールに表示します" : m[1] === "Warning" ? "注意としてコンソールに表示します" : "コンソールに表示します");
  }
  if ((m = /^(?:println|print)\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "c");
  // Java 25 の IO.println・IO.print
  if ((m = /^IO\.print(ln)?\((.*)\)$/.exec(s))) {
    const d = describeShown(splitArgs(m[2]), "c");
    return m[1] ? d : d.replace(/表示します$/, "表示します（改行しない）");
  }
  // C++23 の std::println・std::print（{} に値が入る）
  if ((m = /^std::print(ln)?\((.*)\)$/.exec(s))) {
    const args = splitArgs(m[2]);
    const lit = stringLiteral(args[0] ?? "");
    if (lit !== null) {
      const text = bracesFilled(lit, args.slice(1));
      return `「${cut(text.replace(/（改行）$/, ""), 60)}」と表示します${m[1] || /（改行）$/.test(text) ? "" : "（改行しない）"}`;
    }
  }
  if ((m = /^(?:std::)?cin\s*>>\s*(.+)$/.exec(s))) return `入力を読み取って ${m[1].split(">>").map((x) => x.trim()).join("・")} に入れます`;
  if ((m = /^System\.out\.print(?:ln)?\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "c");
  if ((m = /^Console\.Write(?:Line)?\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "c");
  if ((m = /^(?:println|print)!\((.*)\)$/.exec(s))) {
    const args = splitArgs(m[1]);
    const lit = stringLiteral(args[0] ?? "");
    return lit !== null ? `「${cut(bracesFilled(lit, args.slice(1)), 40)}」と表示します` : null;
  }
  // ── 中身を順に取り出す for
  // C++ の for (auto& [k, v] : m)（分けて受け取る。C++17）
  if ((m = /^for\s*\(\s*(?:const\s+)?auto\s*[&*]{0,2}\s*\[([\w\s,]+)\]\s*:\s*(.+)\)\s*\{?$/.exec(s))) return `${cut(m[2])} の中身を 1 つずつ取り出して、${m[1].split(",").map((x) => x.trim()).join("・")} に分けて入れて繰り返します`;
  // C++20 の for (int i = 0; auto x : v)（最初に 1 文書ける）
  if ((m = /^for\s*\(\s*([^;]+);\s*(?:const\s+)?[\w:<>]+\s*[&*]{0,2}\s*(\w+)\s*:\s*(.+)\)\s*\{?$/.exec(s))) return `${cut(m[1], 16)} をしてから、${cut(m[3])} の中身を 1 つずつ ${m[2]} に入れて繰り返します`;
  // Java・C++ の for (型 名前 : 並び)
  if ((m = /^for\s*\(\s*(?:final\s+|const\s+)*([\w.:<>,?[\]\s]+?)\s*[&*]{0,2}\s*\b(\w+)\s*:\s*([^:].*)\)\s*\{?$/.exec(s)) && !/[;=]/.test(m[1])) return `${cut(m[3])} の中身を 1 つずつ ${m[2]} に入れて繰り返します`;
  // C# の foreach
  if ((m = /^(?:await\s+)?foreach\s*\(\s*var\s*\(([\w\s,]+)\)\s+in\s+(.+)\)\s*\{?$/.exec(s))) return `${cut(m[2])} の中身を 1 つずつ取り出して、${m[1].split(",").map((x) => x.trim()).join("・")} に分けて入れて繰り返します`;
  if ((m = /^(?:await\s+)?foreach\s*\(\s*(?:[\w.<>,?[\]]+\s+)?(\w+)\s+in\s+(.+)\)\s*\{?$/.exec(s))) return `${cut(m[2])} の中身を 1 つずつ ${m[1]} に入れて繰り返します`;
  // Kotlin の for (x in …)・Swift の for x in …（0 until n・0..<n・0...n などの範囲も）
  if ((m = /^for\s*\(\s*(\w+)\s+in\s+(.+)\)\s*\{?$/.exec(s)) || (m = /^for\s+(\w+)\s+in\s+(.+?)\s*\{$/.exec(s))) {
    const r = rangeOf(m[2], s.startsWith("for ("));
    if (r) return /ながら$/.test(r) ? `${m[1]} を ${r}繰り返します` : `${m[1]} を ${r}変えながら繰り返します`;
    return `${cut(m[2])} の中身を 1 つずつ ${m[1]} に入れて繰り返します`;
  }
  // Kotlin の for ((k, v) in m)・Rust・Swift の for (i, x) in …
  if ((m = /^for\s*\(\s*\(([\w\s,]+)\)\s+in\s+(.+)\)\s*\{?$/.exec(s)) || (m = /^for\s+\(([\w\s,]+)\)\s+in\s+(.+?)\s*\{$/.exec(s))) {
    const names = m[1].split(",").map((x) => x.trim());
    const en = /^&?(.+?)(?:\.(?:iter|into_iter|iter_mut|chars)\(\))?\.enumerated?\(\)$/.exec(m[2]);
    if (en && names.length === 2) return `${cut(en[1])} の中身を、番号 ${names[0]} と一緒に 1 つずつ ${names[1]} に入れて繰り返します`;
    return `${cut(m[2].replace(/^&/, ""))} の中身を 1 つずつ取り出して、${names.join("・")} に分けて入れて繰り返します`;
  }
  // ── switch の「->」（Java 14〜。型や形で分ける・when で条件をつける Java 21〜）
  if ((m = /^case\s+null\s*,\s*default\s*->\s*(.*)$/.exec(s))) return `null か、どれにも当てはまらないとき${arrowTail(m[1])}`;
  if ((m = /^case\s+(.+?)\s+when\s+(.+?)\s*->\s*(.*)$/.exec(s))) {
    const pt = javaPattern(m[1]);
    return `${pt.what}で、${whenOf(cond(m[2], "c"))}${pt.use ? `（${pt.use}）` : ""}${arrowTail(m[3])}`;
  }
  if ((m = /^case\s+(.+?)\s*->\s*(.*)$/.exec(s))) {
    const parts = splitArgs(m[1]).map((x) => javaPattern(x));
    const uses = parts.map((x) => x.use).filter(Boolean);
    return `${parts.map((x) => x.what).join("・")} のとき${uses.length ? `（${uses.join("・")}）` : ""}${arrowTail(m[2])}`;
  }
  if ((m = /^default\s*->\s*(.*)$/.exec(s))) return `どれにも当てはまらないとき${arrowTail(m[1])}`;
  // break ラベル・continue ラベル（Java など）
  if ((m = /^(break|continue)\s+([A-Za-z_]\w*)$/.exec(s))) return m[1] === "break" ? `ラベル ${m[2]} の繰り返しを抜けます` : `ラベル ${m[2]} の繰り返しの次へ進みます`;
  // C++20 のコルーチン
  if ((m = /^co_yield\s+(.+)$/.exec(s))) return `${cut(m[1], 20)} を 1 つ渡して、次に呼ばれるまで一時停止します（co_yield）`;
  if ((m = /^co_return\s*(.*)$/.exec(s))) return m[1] ? `${cut(m[1], 20)} を返して、コルーチンを終わります` : "コルーチンを終わります";
  if ((m = /^co_await\s+(.+)$/.exec(s))) return `${cut(m[1], 24)} が終わるまで待ちます（co_await）`;
  // throw new X("…")（わざとエラーを起こす）
  if ((m = /^throw\s+new\s+([\w.]+)\((.*)\)$/.exec(s))) {
    const msg = stringLiteral(splitArgs(m[2])[0] ?? "");
    return `わざとエラー ${m[1]} を起こします${msg ? `（「${cut(msg, 20)}」）` : ""}`;
  }
  // switch の結果を決める yield（Java）。PHP の yield $x は、値を 1 つ渡して一時停止
  if ((m = /^yield\s+(?!return\b|break\b)(.+)$/.exec(s))) return m[1].startsWith("$") ? `${cut(m[1], 20)} を 1 つ渡して、次に呼ばれるまで一時停止します` : `switch の結果を ${cut(m[1], 20)} にします（yield）`;
  // instanceof のあとに名前・形（Java 16〜21）
  if ((m = /^if\s*\(\s*([\w.]+)\s+instanceof\s+([\w.]+)\s*\((.*)\)\s*\)\s*\{?$/.exec(s))) return `もし ${m[1]} が ${m[2]} なら（中の ${splitArgs(m[3]).map((x) => x.trim().split(/\s+/).pop()).join("・")} を取り出して使う）`;
  if ((m = /^if\s*\(\s*([\w.]+)\s+instanceof\s+([\w.<>?[\]]+)\s+(\w+)\s*(?:&&\s*(.+?))?\s*\)\s*\{?$/.exec(s))) return `もし ${m[1]} が ${typeLabel(m[2], "c")}なら（${m[3]} として使う）${m[4] ? `、かつ ${cond(m[4], "c")}なら` : ""}`;
  // record（Java 16〜・C# 9〜）・sealed（Java 17〜）
  if ((m = /^(?:(?:public|private|protected|internal|static|sealed|abstract|readonly|partial|final|value)\s+)*record\s+(?:struct\s+|class\s+)?(\w+)(?:<[^>]*>)?\s*\((.*)\)/.exec(s))) {
    const fields = splitArgs(m[2]).map((x) => x.trim().split(/\s+/).pop()).filter(Boolean);
    return `データをまとめた型（レコード）${m[1]} を定義します${fields.length ? `（${fields.join("・")} を持つ）` : ""}`;
  }
  if ((m = /^(?:(?:public|private|protected|internal|static|abstract|sealed|non-sealed)\s+)*interface\s+(\w+)(?:<[^>]*>)?(?:\s+extends\s+[\w.,\s<>]+?)?(?:\s+permits\s+([\w.,\s]+?))?\s*\{?\s*\}?$/.exec(s))) {
    return m[2] ? `${m[2].split(",").map((x) => x.trim()).join("・")} だけが実装できるインターフェース ${m[1]} を定義します` : `インターフェース ${m[1]}（持っていてほしいメソッドの決まり）を定義します`;
  }
  // C++ の std::vector<int> v{1, 2, 3}（{ } で最初の値を入れる）・auto [a, b] = p（分けて受け取る）
  if ((m = /^((?:const\s+)?[A-Za-z_][\w:]*(?:<.+>)?)\s+(\w+)\s*\{(.*)\}$/.exec(s)) && !/^(class|struct|enum|union|namespace|interface|record|return|else|do|try)\b/.test(s)) {
    return `${typeLabel(m[1], "c")}の変数 ${m[2]} を作り、${m[3].trim() ? `{${cut(m[3], 20)}} を入れます` : "中身は 0 や空にします"}`;
  }
  if ((m = /^(?:const\s+)?auto\s*[&]{0,2}\s*\[([\w\s,]+)\]\s*=\s*(.+)$/.exec(s))) return `${cut(m[2], 20)} の中身を ${m[1].split(",").map((x) => x.trim()).join("・")} に分けて入れます`;
  if ((m = /^fmt\.Print(?:ln|f)?\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "c");
  if ((m = /^(?:std::)?cout\s*<<\s*(.+)$/.exec(s))) {
    const parts = m[1].split("<<").map((p) => p.trim()).filter((p) => !/^(std::)?endl$/.test(p));
    return describeShown(parts, "c");
  }
  const withMean = (name: string) => {
    const mean = moduleMeaning(name, "c");
    return `${name}${mean ? `（${mean}）` : ""}`;
  };
  if ((m = /^#include\s*[<"](.+)[>"]/.exec(s))) return `${withMean(m[1])} を読み込みます`;
  if ((m = /^using\s+(?:static\s+)?([\w.]+)$/.exec(s))) return `${withMean(m[1])} を使えるようにします`;
  if ((m = /^using\s+namespace\s+(\w+)$/.exec(s))) return m[1] === "std" ? "std:: を書かずに標準の機能を使えるようにします" : `${m[1]} の名前を直接使えるようにします`;
  if ((m = /^use\s+(.+)$/.exec(s))) return `${withMean(m[1])} を使えるようにします`;
  if ((m = /^import\s+(.+)$/.exec(s))) return `${withMean(m[1].replace(/["'()]/g, "").replace(/^static\s+/, "").trim())} を読み込みます`;
  if ((m = /^(?:(?:public|private|protected|internal|abstract|sealed|static|partial|final|open|data)\s+)*class\s+(\w+)(?:<[^>]*>)?(?:\s*(?::|extends)\s*([\w.]+))?/.exec(s))) {
    if (m[2] === "MonoBehaviour") return `Unity のスクリプト（MonoBehaviour）としてクラス ${m[1]} を定義します`;
    if (m[2] === "ScriptableObject") return `Unity のデータ用の入れ物（ScriptableObject）としてクラス ${m[1]} を定義します`;
    return m[2] ? `${m[2]} をもとにしたクラス ${m[1]} を定義します` : `クラス ${m[1]} を定義します`;
  }
  if ((m = /^(?:(?:public|private|protected|internal|static|override|virtual|async|abstract|final|sealed|synchronized|inline|extern)\s+)*([\w.:]+(?:<[^()]*>)?(?:\[\])*\??\*?)\s+(\w+)\s*\(([^)]*)\)\s*(?:const\s*)?(?:throws\s+[\w,\s]+)?\{?$/.exec(s)) && !/^(return|new|else|if|while|for|switch|catch|using|await|throw|yield|case|delete|goto)\b/.test(s)) {
    const [, ret, fname, rawParams] = m;
    const life = UNITY_EVENTS[fname];
    if (life) return `${life}（${fname}）を定義します`;
    if (fname === "main" || fname === "Main") return "プログラムの入口（最初に動く関数）を定義します";
    // 引数：int a → a：int（整数）
    const params = splitArgs(rawParams)
      .map((p) => {
        const q = p.trim().replace(/\s*=.*$/, "").replace(/^(ref|out|in|params|final|const)\s+/, "");
        const pm = /^(.+?)\s*\b(\w+)$/.exec(q);
        return pm && pm[1].trim() ? `${pm[2]}：${typeLabel(pm[1].trim().replace(/\s*([<[*?&])/g, "$1"), "c")}` : q;
      })
      .filter(Boolean);
    const extra = [params.length ? `受け取るもの：${params.join("、")}` : "", ret !== "void" ? `返すもの：${typeLabel(ret, "c")}` : ""].filter(Boolean).join("／");
    return `関数 ${fname} を定義します${extra ? `（${extra}）` : ""}`;
  }
  if ((m = /^for\s*\(\s*(?:int|let|var|auto|size_t)?\s*(\w+)\s*=\s*(\S+?)\s*;\s*\1\s*(<=?)\s*(.+?)\s*;\s*(?:\1\+\+|\+\+\1)\s*\)/.exec(s))) {
    const end = m[3] === "<=" ? m[4] : /^\d+$/.test(m[4]) ? String(Number(m[4]) - 1) : `${m[4]}−1`;
    return `${m[1]} を ${m[2]} から ${cut(end, 16)} まで変えながら繰り返します`;
  }
  if ((m = /^for\s+(\w+)\s+in\s+(\d+)\.\.(=?)(\w+)\s*\{?$/.exec(s))) return `${m[1]} を ${m[2]} から ${m[3] ? m[4] : /^\d+$/.test(m[4]) ? Number(m[4]) - 1 : m[4] + "−1"} まで変えながら繰り返します`;
  if ((m = /^for\s+(\w+)\s*:=\s*(\S+?)\s*;\s*\1\s*(<=?)\s*(.+?)\s*;\s*\1\+\+\s*\{?$/.exec(s))) {
    const end = m[3] === "<=" ? m[4] : /^\d+$/.test(m[4]) ? String(Number(m[4]) - 1) : `${m[4]}−1`;
    return `${m[1]} を ${m[2]} から ${cut(end, 16)} まで変えながら繰り返します`;
  }
  if ((m = /^for\s+(\w+)\s*,\s*(\w+)\s*:=\s*range\s+(.+?)\s*\{?$/.exec(s))) return m[1] === "_" ? `${cut(m[3])} の中身を 1 つずつ ${m[2]} に入れて繰り返します` : `${cut(m[3])} の中身を、番号 ${m[1]} と一緒に 1 つずつ ${m[2]} に入れて繰り返します`;
  if ((m = /^for\s+(\w+)\s*:=\s*range\s+(.+?)\s*\{?$/.exec(s))) return `${cut(m[2])} の番号を 1 つずつ ${m[1]} に入れて繰り返します`;
  if (/^for\s*\{?$/.test(s)) return "ずっと繰り返します（break で抜けます）";
  if ((m = /^for\s+(.+?)\s*\{$/.exec(s)) && !s.includes(";")) return `${cut(m[1])} のあいだ繰り返します`;
  if ((m = /^package\s+(\w+)$/.exec(s))) return m[1] === "main" ? "実行できるプログラム（main パッケージ）です" : `${m[1]} パッケージです`;
  if ((m = /^(?:var\s+)?(\w+(?:\s*,\s*\w+)*)\s*:=\s*(.+)$/.exec(s))) return assignment(`${m[1]} = ${m[2]}`, "c");
  if ((m = /^let\s+(?:mut\s+)?(\w+)\s*(?::\s*[^=]+)?=\s*(.+)$/.exec(s))) return assignment(`${m[1]} = ${m[2]}`, "c");
  if ((m = /^\}?\s*else\s+if\s*\((.+)\)\s*\{?$/.exec(s)) || (m = /^\}?\s*else\s+if\s+(.+?)\s*\{?$/.exec(s))) return `そうでなく、もし ${cond(m[1], "c")}なら`;
  if ((m = /^if\s*\((.+)\)\s*\{?$/.exec(s)) || (m = /^if\s+(.+?)\s*\{?$/.exec(s))) return `もし ${cond(m[1], "c")}なら`;
  if (/^\}?\s*else\s*\{?$/.test(s)) return "そうでなければ";
  if (/^(while\s*\(\s*(true|1)\s*\)|loop)\s*\{?$/.test(s)) return "ずっと繰り返します（break で抜けます）";
  if ((m = /^while\s*\((.+)\)\s*\{?$/.exec(s)) || (m = /^while\s+(.+?)\s*\{?$/.exec(s))) return `${durOf(cond(m[1], "c"))}繰り返します`;
  if (/^return$/.test(s)) return "関数を終わります";
  if ((m = /^yield\s+return\s+(.+)$/.exec(s))) {
    const n = nounOf(m[1], "c");
    if (/^null$/.test(m[1])) return "次のフレームまで待ちます（コルーチン）";
    if (n && /待つ指示$/.test(n)) return n.replace(/待つ指示$/, "待ちます（コルーチン）");
    return n ? `${n}が終わるまで待ちます（コルーチン）` : `${cut(m[1])} を待ちます（コルーチン）`;
  }
  if ((m = /^return\s+(.+)$/.exec(s))) return returns(m[1], "c");
  if (/^break$/.test(s)) return "繰り返しを抜けます";
  if (/^continue$/.test(s)) return "次の繰り返しへ進みます";
  if ((m = /^(?:pub\s+)?fn\s+(\w+)\s*\(/.exec(s))) return m[1] === "main" ? "プログラムの入口（最初に動く関数）を定義します" : `関数 ${m[1]} を定義します`;
  if ((m = /^func\s+(\w+)\s*\(/.exec(s))) return m[1] === "main" ? "プログラムの入口（最初に動く関数）を定義します" : `関数 ${m[1]} を定義します`;
  if (/^(public\s+)?static\s+void\s+main\s*\(/.test(s) || /^int\s+main\s*\(/.test(s)) return "プログラムの入口（最初に動く関数）を定義します";
  const st = stmt(s, "c");
  if (st) return st;
  // 型つきの宣言：int x = 5 / float speed = Mathf.Sqrt(a) / var list = new List<int>() / val x = …
  if ((m = /^(?:(?:public|private|protected|internal|static|readonly|final|const|volatile|unsigned|signed|val|var|auto|let)\s+)*(?:[\w.]+(?:<[^=]*>)?(?:\[\])*\??\*?\s+)?\*?(\w+)\s*(?::\s*[\w<>?[\]., ]+)?\s*=\s*(?!=)(.+)$/.exec(s)) && !/^(return|if|while|for)\b/.test(s)) return assignment(`${m[1]} = ${m[2]}`, "c");
  return assignment(s, "c");
}

/** "{} と {}" の {} に、順に値を入れて見せる（C++ の std::format・Rust の println! など） */
function bracesFilled(lit: string, args: string[]): string {
  let k = 0;
  return lit.replace(/\{\{|\}\}|\{([^{}]*)\}/g, (all, inner: string | undefined) => {
    if (all === "{{") return "{";
    if (all === "}}") return "}";
    const name = (inner ?? "").split(":")[0].trim();
    const v = /^\d+$/.test(name) ? args[Number(name)] : name ? name : args[k++];
    return `〔${cut(v ?? "値", 12)}〕`;
  });
}

/** Kotlin・Swift の範囲：0 until n・0..<n → 0 から n−1 まで、0..n・0...n → 0 から n まで、n downTo 0 */
function rangeOf(r: string, kotlin: boolean): string | null {
  const minus1 = (x: string) => (/^\d+$/.test(x) ? String(Number(x) - 1) : `${x}−1`);
  let m: RegExpExecArray | null;
  if ((m = /^(\S+?)\s+until\s+(\S+)$/.exec(r)) || (m = /^(\S+?)\s*\.\.<\s*(\S+)$/.exec(r))) return `${m[1]} から ${minus1(m[2])} まで`;
  if ((m = /^(\S+?)\s+downTo\s+(\S+?)(?:\s+step\s+(\S+))?$/.exec(r))) return `${m[1]} から ${m[2]} まで${m[3] ? ` ${m[3]} ずつ` : " 1 ずつ"}減らしながら`;
  if ((m = /^(\S+?)\s*\.\.\.\s*(\S+)$/.exec(r))) return `${m[1]} から ${m[2]} まで`;
  if (kotlin && (m = /^(\S+?)\s*\.\.\s*(\S+?)(?:\s+step\s+(\S+))?$/.exec(r))) return `${m[1]} から ${m[2]} まで${m[3] ? ` ${m[3]} ずつ` : ""}`;
  // Rust：0..=n は n まで、0..n は n−1 まで
  if (!kotlin && (m = /^(\S+?)\s*\.\.=\s*(\S+)$/.exec(r))) return `${m[1]} から ${m[2]} まで`;
  if (!kotlin && (m = /^(\S+?)\s*\.\.\s*(\S+)$/.exec(r))) return `${m[1]} から ${minus1(m[2])} まで`;
  return null;
}

/** switch の「->」の右：値ならその値に、{ ならブロック、throw ならエラー */
function arrowTail(t: string): string {
  const x = t.trim().replace(/;$/, "");
  if (!x || x === "{") return "";
  if (/^throw\b/.test(x)) return "：エラーを起こします";
  return `：${cut(x, 24)}`;
}

/** Java の case のパターン：Integer i → Integer（整数）／i として使う、Point(var x, var y) → Point／中の x・y を取り出す */
function javaPattern(p: string): { what: string; use: string } {
  const x = p.trim();
  let m: RegExpExecArray | null;
  if ((m = /^([A-Z][\w.]*)\s*\((.*)\)$/.exec(x))) return { what: m[1], use: `中の ${splitArgs(m[2]).map((a) => a.trim().split(/\s+/).pop()).join("・")} を取り出す` };
  if ((m = /^([A-Za-z][\w.<>?[\]]*)\s+(\w+)$/.exec(x))) return { what: typeLabel(m[1], "c"), use: `${m[2]} として使う` };
  return { what: cut(x, 16), use: "" };
}

const UNITY_EVENTS: Record<string, string> = {
  Awake: "いちばん最初に 1 回だけ動く処理", Start: "最初のフレームの前に 1 回だけ動く処理", Update: "毎フレーム動く処理",
  FixedUpdate: "物理計算のたびに（一定間隔で）動く処理", LateUpdate: "毎フレーム、Update のあとに動く処理",
  OnEnable: "有効になったときに動く処理", OnDisable: "無効になったときに動く処理", OnDestroy: "消されるときに動く処理",
  OnCollisionEnter: "何かにぶつかったときの処理", OnCollisionStay: "何かにぶつかり続けているあいだの処理", OnCollisionExit: "ぶつかっていたものから離れたときの処理",
  OnTriggerEnter: "トリガーの範囲に入ったときの処理", OnTriggerStay: "トリガーの範囲にいるあいだの処理", OnTriggerExit: "トリガーの範囲から出たときの処理",
  OnCollisionEnter2D: "何かにぶつかったとき（2D）の処理", OnCollisionExit2D: "ぶつかっていたものから離れたとき（2D）の処理",
  OnTriggerEnter2D: "トリガーの範囲に入ったとき（2D）の処理", OnTriggerExit2D: "トリガーの範囲から出たとき（2D）の処理", OnTriggerStay2D: "トリガーの範囲にいるあいだ（2D）の処理",
  OnMouseDown: "このオブジェクトがクリックされたときの処理", OnMouseUp: "クリックが離されたときの処理", OnMouseEnter: "マウスが乗ったときの処理", OnMouseExit: "マウスが離れたときの処理",
  OnBecameVisible: "カメラに映ったときの処理", OnBecameInvisible: "カメラから見えなくなったときの処理", OnGUI: "画面に GUI を描く処理",
  OnApplicationQuit: "ゲームが終わるときの処理", OnValidate: "インスペクターで値が変わったときの処理", Reset: "コンポーネントを付けたとき（リセット時）の処理",
  OnDrawGizmos: "シーン画面に確認用の図形を描く処理",
};

// ───────── Ruby

function ruby(line: string): string | null {
  const s = line.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(puts|print|p)\s*\(?(.*?)\)?$/.exec(s)) && m[2]) return describeShown(splitArgs(m[2]), "ruby");
  if ((m = /^require(?:_relative)?\s+["'](.+)["']$/.exec(s))) return `${m[1]} を読み込みます`;
  if ((m = /^def\s+(\w+[?!]?)\s*(\((.*)\))?/.exec(s))) return m[3] ? `関数 ${m[1]} を定義します（受け取るもの：${cut(m[3], 30)}）` : `関数 ${m[1]} を定義します`;
  if ((m = /^class\s+(\w+)(?:\s*<\s*(\w+))?/.exec(s))) return m[2] ? `${m[2]} をもとにしたクラス ${m[1]} を定義します` : `クラス ${m[1]} を定義します`;
  if ((m = /^(.+?)\.each\s*(?:do|\{)\s*\|(\w+)\|/.exec(s))) return `${cut(m[1])} の中身を 1 つずつ ${m[2]} に入れて繰り返します`;
  if ((m = /^(\d+)\.times\s*(?:do|\{)/.exec(s))) return `${m[1]} 回繰り返します`;
  if ((m = /^if\s+(.+)$/.exec(s))) return `もし ${cut(m[1], 30)} なら`;
  if ((m = /^elsif\s+(.+)$/.exec(s))) return `そうでなく、もし ${cut(m[1], 30)} なら`;
  if (/^else$/.test(s)) return "そうでなければ";
  if (/^end$/.test(s)) return null;
  if ((m = /^(\w+)\s*=\s*gets(\.chomp)?(\.to_i)?$/.exec(s))) return m[3] ? `入力された整数を ${m[1]} に入れます` : `入力された文字を ${m[1]} に入れます`;
  return stmt(s, "ruby") ?? assignment(s, "ruby");
}

// ───────── シェル・バッチ

function shell(line: string): string | null {
  const s = line.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(?:echo|Write-Host|Write-Output)\s+(.*)$/i.exec(s))) {
    const lit = stringLiteral(m[1]);
    return `「${cut(lit ?? m[1], 30)}」と表示します`;
  }
  if ((m = /^cd\s+(.+)$/i.exec(s))) return `${cut(m[1])} に移動します`;
  if ((m = /^(?:mkdir|md)\s+(?:-p\s+)?(.+)$/i.exec(s))) return `フォルダ ${cut(m[1])} を作ります`;
  if ((m = /^(?:rm|del|Remove-Item)\s+(.+)$/i.exec(s))) return `${cut(m[1])} を削除します`;
  if ((m = /^(?:cp|copy|Copy-Item)\s+(.+)$/i.exec(s))) return `${cut(m[1])} をコピーします`;
  if ((m = /^(?:set\s+)?(\w+)=(.*)$/i.exec(s))) return `${m[1]} に ${cut(m[2] || "空", 16)} を入れます`;
  if ((m = /^if\s+(.+?)(?:;\s*then)?$/.exec(s))) return `もし ${cut(m[1], 30)} なら`;
  if ((m = /^for\s+(\w+)\s+in\s+(.+?)(?:;\s*do)?$/.exec(s))) return `${cut(m[2])} を 1 つずつ ${m[1]} に入れて繰り返します`;
  if (/^(fi|done|esac|end)$/.test(s)) return null;
  return null;
}

// ───────── 代入（言語共通）

function assignment(s: string, lang: ExplainLang): string | null {
  const r = assignmentRaw(s, lang);
  const t = /^(?:const |let )?([A-Za-z_]\w*(?:\s*,\s*\*?[A-Za-z_]\w*)+)\s*=(?!=)/.exec(s);
  if (r && t) return r.replace(`${t[1]} に `, `${t[1]} にそれぞれ（順に分けて）`);
  return r;
}

function assignmentRaw(s: string, lang: ExplainLang): string | null {
  let m: RegExpExecArray | null;
  const opnd = (e: string) => {
    const n = nounOf(e, lang);
    return n ? (n.includes("『") ? `${n} ` : `『${n}』`) : cut(e, 16);
  };
  if ((m = /^(?:const |let )?([\w.[\]]+)\s*\+=\s*(.+)$/.exec(s))) return /^\d+$/.test(m[2]) ? `${m[1]} を ${m[2]} 増やします` : `${m[1]} に ${opnd(m[2])}を足します`.replace("』を", "』を").replace(/ +を足します$/, "を足します");
  if ((m = /^(?:const |let )?([\w.[\]]+)\s*-=\s*(.+)$/.exec(s))) return `${m[1]} を ${opnd(m[2])} 減らします`;
  if ((m = /^(?:const |let )?([\w.[\]]+)\s*\*=\s*(.+)$/.exec(s))) return `${m[1]} を ${opnd(m[2])} 倍にします`;
  if ((m = /^(?:const |let )?([\w.[\]]+)\s*\/=\s*(.+)$/.exec(s))) return `${m[1]} を ${opnd(m[2])} で割ります`;
  if ((m = /^([\w.[\]]+)(\+\+|--)$/.exec(s))) return m[2] === "++" ? `${m[1]} を 1 増やします` : `${m[1]} を 1 減らします`;
  m = /^(const |let )?([A-Za-z_][\w.]*(?:\[[^\]]+\])?(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?::\s*[\w<>[\], ]+)?\s*=\s*(?!=)(.+)$/.exec(s);
  if (!m) return null;
  const target = m[2];
  const rhs = m[3].trim();
  const inp = inputDescription(rhs);
  if (inp) {
    const asked = inp.prompt ? `「${cut(inp.prompt, 20)}」と聞いて、` : "";
    return inp.asNumber ? `${asked}入力された${inp.asNumber}を ${target} に入れます` : `${asked}入力された文字を ${target} に入れます`;
  }
  const v = describeValue(rhs);
  if (v) return v.startsWith("空の") ? `${v} ${target} を作ります` : `${target} に ${v} を入れます`;
  const noun = nounOf(rhs, lang);
  if (noun) return /^空の/.test(noun) ? `${noun} ${target} を作ります` : `${target} に ${noun}を入れます`;
  let mm: RegExpExecArray | null;
  if ((mm = /^(.+)\.split\((.*)\)$/.exec(rhs))) {
    const sep = stringLiteral(mm[2] ?? "");
    return `${cut(mm[1], 14)} を${sep ? `「${sep}」` : "空白"}で区切って ${target} に入れます`;
  }
  if ((mm = /^len\(([^()]*)\)$/.exec(rhs))) return `${mm[1]} の長さ（個数）を ${target} に入れます`;
  if ((mm = /^(sum|max|min|sorted)\(([^()]*)\)$/.exec(rhs))) {
    const w = { sum: "合計", max: "いちばん大きい値", min: "いちばん小さい値", sorted: "小さい順に並べたもの" }[mm[1] as "sum"];
    return `${cut(mm[2], 14)} の${w}を ${target} に入れます`;
  }
  if ((mm = /^open\((.+)\)$/.exec(rhs))) return `ファイル ${cut(splitArgs(mm[1])[0], 20)} を開いて ${target} に入れます`;
  if ((mm = /^new\s+(\w+)\(/.exec(rhs))) return `新しい ${mm[1]} を作って ${target} に入れます`;
  if (lang === "python" && (mm = /^([A-Z]\w*)\(/.exec(rhs))) return `新しい ${mm[1]} を作って ${target} に入れます`;
  if ((mm = /^await\s+(.+)$/.exec(rhs))) return `${cut(mm[1], 18)} が終わるのを待って、結果を ${target} に入れます`;
  return `${target} に ${cut(rhs, 18)} の結果を入れます`;
}

/** 説明しない行（空行・コメント・かっこだけ・文字列の続き） */
export function isTrivial(line: string): boolean {
  const s = line.trim();
  return !s || /^(#(?!include|define|import|pragma|if|endif|region|endregion)|\/\/|\/\*|\*(?![\w(])|<!--|--)/.test(s) || /^[)\]}>;,]+$/.test(s) || /^("""|''')/.test(s) || s.length > 220;
}

export function explainLine(line: string, lang: ExplainLang): string | null {
  const r = explainLineRaw(line, lang);
  // 「x > 0なら」「-xを」のように英数字のすぐ後ろに日本語が続くときは空白を入れる
  return r ? r.replace(/([A-Za-z0-9_)\]"'])(?=[をなとがでにのは])/g, "$1 ") : r;
}

function explainLineRaw(line: string, lang: ExplainLang): string | null {
  if (isTrivial(line)) return null;
  // 行末のコメントは取り除いてから見る
  const code = line.replace(/\s+(#|\/\/)\s.*$/, "");
  // String text = """（Java のテキストブロック・C# の生の文字列・Python・Kotlin・Swift の何行もの文字列）
  {
    const mm = /^(?:[\w<>[\],.?]+\s+)?(?:val\s+|var\s+|let\s+|const\s+)?([A-Za-z_]\w*)\s*(?::\s*[\w<>?]+\s*)?=\s*(?:[$@]{0,3}|[rRbBfFtT]{0,2})("""+|\'\'\')\s*$/.exec(code.trim());
    if (mm) return `${mm[1]} に、下の行から ${mm[2]} までの何行もの文字列を入れます`;
  }
  if (lang === "c") {
    const s = code.trim().replace(/;$/, "");
    let m: RegExpExecArray | null;
    // String s = switch (day) {（Java の switch 式）・var d = p switch {（C# の switch 式）
    if ((m = /^(?:[\w<>[\],.?]+\s+)?(\w+)\s*=\s*switch\s*\((.+)\)\s*\{$/.exec(s))) return `${cut(m[2], 20)} の値によって分けて、その結果を ${m[1]} に入れます（下の case で決めます）`;
    if ((m = /^(?:[\w<>[\],.?]+\s+)?(\w+)\s*=\s*(.+?)\s+switch\s*\{?$/.exec(s))) return `${cut(m[2], 20)} の値や形によって分けて、その結果を ${m[1]} に入れます（下で決めます）`;
    // var q = p with { Age = 4 }（C# のレコードのコピー）
    if ((m = /^(?:[\w<>[\],.?]+\s+)?(\w+)\s*=\s*(\w+)\s+with\s*\{(.*)\}$/.exec(s))) return `${m[2]} をコピーして、${cut(m[3].trim(), 24)} にかえたものを ${m[1]} に入れます`;
  }
  // 型を書いて変数を作る行：「string（文字列）の変数 a を作り、文字「hello」を入れます」
  const typed = typedDecl(code, lang);
  if (typed) return typed;
  if (lang === "python") return python(code);
  if (lang === "js") return js(code);
  if (lang === "c") return cLike(code);
  if (lang === "go") return goLine(code) ?? cLike(code);
  if (lang === "ruby") return ruby(code);
  if (lang === "shell") return shell(code);
  return null;
}

/** TypeScript の引数：a: number → a：number（数）、型がなければ名前だけ */
function tsParam(p: string): string {
  const m = /^\s*(\.\.\.)?([\w$]+)\??\s*(?::\s*([^=]+?))?\s*(?:=.*)?$/.exec(p);
  if (!m) return p.trim();
  return m[3] ? `${m[1] ? "いくつでも：" : ""}${m[2]}：${typeLabel(m[3], "js")}` : `${m[1] ? "いくつでも：" : ""}${m[2]}`;
}

// ───────── 型を書いて変数を作る行（どの言語でも）

const NOT_TYPE = /^(return|new|else|case|goto|throw|delete|yield|await|using|namespace|import|package|typedef|print|echo|puts|raise|del|assert|not|and|or|in|is|if|elif|while|for|from|global|nonlocal|lambda|pass|break|continue|var|let|const|auto|val|def|class|struct|enum|func|fn|type|go|defer|select|default|static|public|private|protected|internal|final|readonly|volatile|unsigned|signed|extern|register|inline|virtual|override|abstract|sealed|async|ref|out|params|in)$/;
const MODIFIERS = /^(public|private|protected|internal|static|readonly|final|const|volatile|unsigned|signed|extern|register|mutable|constexpr|transient|override|new|required|unsafe|fixed|lateinit)$/;

/** 値の説明「a に 〇〇 を入れます」から「〇〇」を取り出す */
function valuePart(text: string | null, name: string): string | null {
  if (!text) return null;
  const esc = name.replace(/[$]/g, "\\$");
  const m = new RegExp(`^${esc}\\s*に\\s*(.+?)\\s*を入れます$`).exec(text) ?? new RegExp(`^(.+?)\\s*${esc}\\s*を作ります$`).exec(text);
  return m ? m[1] : null;
}

/** 「文字「a」」+「を」→「文字「a」を」、「5」+「を」→「5 を」 */
const wo = (v: string) => (/[\u3040-\u30ff\u4e00-\u9fff」）]$/.test(v) ? `${v}を` : `${v} を`);

/** 「int（整数）の変数 x を作り、5 を入れます」のような説明 */
function declText(type: string, names: string[], valueText: string | null, lang: ExplainLang, constant: boolean): string {
  const what = `${typeLabel(type, lang)}の${constant ? "定数（あとで変えられない）" : "変数"} ${names.join("・")} を作`;
  if (valueText === null) return `${what}ります`;
  const v = valuePart(valueText, names[0]);
  return v !== null ? `${what}り、${wo(v)}入れます` : `${what}ります（${valueText.replace(/。$/, "")}）`;
}

/** 型を書いて変数を作る行なら、その説明。そうでなければ null（ほかの説明にまかせる） */
function typedDecl(code: string, lang: ExplainLang): string | null {
  const s = code.trim().replace(/;\s*$/, "");
  let m: RegExpExecArray | null;
  if (lang === "python") {
    // a: str = "hello" / n: int
    if ((m = /^([A-Za-z_]\w*)\s*:\s*([^=]+?)\s*(?:=\s*(.+))?$/.exec(s)) && !/^(if|elif|else|for|while|def|class|with|try|except|finally|lambda|case|match)\b/.test(s)) {
      if (!/^[\w.[\], |]+$/.test(m[2])) return null;
      return declText(m[2], [m[1]], m[3] !== undefined ? python(`${m[1]} = ${m[3]}`) : null, lang, false);
    }
    return null;
  }
  if (lang === "js") {
    // let a: string = "x" / const n: number = 5（型を書いたときだけ）
    if ((m = /^(let|const|var)\s+([A-Za-z_$][\w$]*)\s*:\s*([^=]+?)\s*(?:=\s*(.+))?$/.exec(s))) {
      return declText(m[3], [m[2]], m[4] !== undefined ? js(`${m[1]} ${m[2]} = ${m[4]}`) : null, lang, m[1] === "const");
    }
    return null;
  }
  if (lang === "go") {
    // var a string / var n int = 5
    if ((m = /^var\s+([\w\s,]+?)\s+((?:\[\d*\]|\*|map\[[^\]]+\]|chan\s+)*[\w.]+(?:\{\})?)\s*(?:=\s*(.+))?$/.exec(s))) {
      const names = m[1].split(",").map((x) => x.trim());
      if (m[3] === undefined) return `${declText(m[2], names, null, lang, false)}（最初は ${goZero(m[2])}）`;
      return declText(m[2], names, goAssign(m[1], m[3]), lang, false);
    }
    return null;
  }
  if (lang !== "c") return null;
  // int x; / string a = "hello"; / static List<int> xs = new(); / int *p = &x; / int a, b;
  m = /^((?:[A-Za-z_]\w*\s+)*?)((?:[A-Za-z_][\w.:]*)(?:\s*<[^=;()]*>)?(?:\s*\[\s*\])*\s*\??\s*\**)\s*\b([A-Za-z_]\w*(?:\s*,\s*\*?[A-Za-z_]\w*)*)\s*(?:=\s*(.+))?$/.exec(s);
  if (!m) return null;
  const mods = m[1].trim() ? m[1].trim().split(/\s+/) : [];
  if (!mods.every((x) => MODIFIERS.test(x))) return null;
  let type = m[2].trim().replace(/\s*([<[*?])/g, "$1");
  const names = m[3].split(",").map((x) => x.trim().replace(/^\*/, ""));
  if (/^\*/.test(m[3].trim())) type += "*";
  if (mods.includes("unsigned") && /^(int|long|short|char)$/.test(type)) type = `unsigned ${type}`;
  // 型ではないもの（return x; など）や、型だけ書いて名前がないもの
  if (NOT_TYPE.test(type) || names.some((n) => NOT_TYPE.test(n))) return null;
  // 値の部分に別の = があるもの（a == b など）は、ここでは扱わない
  if (m[4] !== undefined && /^=/.test(m[4])) return null;
  // 型を表に持っていなくて、大文字で始まらない名前（foo bar; のような書きかけ）は扱わない
  if (!typeMeaning(type, "c") && !/^[A-Z]/.test(type)) return null;
  const constant = mods.some((x) => /^(const|final|readonly|constexpr)$/.test(x));
  if (m[4] === undefined) return declText(type, names, null, lang, constant);
  if (names.length > 1) return null;
  return declText(type, names, cLike(`${names[0]} = ${m[4]}`), lang, constant);
}

// ───────── Go（書式の %d・%T、var・const・type・チャネル・defer など）

/** printf 系の書式の 1 つ（%d・%.2f・%-5s・%T など）を、値の見せ方の説明に */
function verbJa(flags: string, width: string, prec: string, verb: string, arg: string): string {
  const a = arg ? cut(arg, 80) : "値";
  const w = width ? (flags.includes("0") ? `${width} けたになるよう前を 0 で埋めた` : flags.includes("-") ? `${width} けたに左寄せでそろえた` : `${width} けたにそろえた`) : "";
  switch (verb) {
    case "v":
      return flags.includes("+") ? `${a}（項目名つき）` : flags.includes("#") ? `${a}（Go の書き方で）` : a;
    case "T":
      return `${a} の型`;
    case "d":
    case "i":
      return `${a}（${w}整数）`;
    case "f":
    case "F":
      return prec ? `${a}（小数第 ${prec.slice(1) || 0} 位まで${w ? "・" + w.replace("た", "て") : ""}）` : `${a}（小数${w ? "・" + w.replace("た", "て") : ""}）`;
    case "e":
    case "E":
      return `${a}（1.2e+03 のような指数の形）`;
    case "g":
    case "G":
      return `${a}（短いほうの小数の形）`;
    case "s":
      return prec ? `${a}（先頭 ${prec.slice(1)} 文字）` : w ? `${a}（${w}文字）` : a;
    case "q":
      return `${a}（"" 付き）`;
    case "t":
      return `${a}（true か false）`;
    case "c":
      return `${a} の文字`;
    case "x":
    case "X":
      return `${a}（16 進数）`;
    case "o":
    case "O":
      return `${a}（8 進数）`;
    case "b":
      return `${a}（2 進数）`;
    case "p":
      return `${a} の場所（ポインタ）`;
    case "U":
      return `${a} の文字コード（U+…）`;
    case "u":
      return `${a}（0 以上の整数）`;
    case "l":
      return `${a}（整数）`;
    default:
      return a;
  }
}

/** Printf の書式文字と引数から「「〔x の型〕 です」と表示します」のような説明を作る */
export function describeFormat(format: string, args: string[], lang: ExplainLang = "go"): { text: string; newline: boolean } {
  let k = 0;
  const body = format.replace(/%([-+#0 ]*)(\d+|\*)?(\.\d*)?(?:hh|h|ll|l|L|z|j|t)?([a-zA-Z%])/g, (_m, flags: string, width: string | undefined, prec: string | undefined, verb: string) => {
    if (verb === "%") return "%";
    const arg = args[k++] ?? "";
    const n = arg ? nounOf(arg, lang) : null;
    return `〔${verbJa(flags, width ?? "", prec ?? "", verb, n && n.length <= 80 ? n : arg)}〕`;
  });
  // 文字の中の \n は、読み取るときに「（改行）」になっている
  const newline = /(\\n|（改行）)$/.test(body);
  const text = body.replace(/(\\n|（改行）)$/, "").replace(/\\n/g, "（改行）").replace(/\\t/g, "（タブ）");
  return { text, newline };
}

const GO_ZERO: Record<string, string> = {
  int: "0", int8: "0", int16: "0", int32: "0", int64: "0", uint: "0", uint8: "0", uint16: "0", uint32: "0", uint64: "0", byte: "0", rune: "0",
  float32: "0", float64: "0", complex64: "0", complex128: "0", string: "空の文字（\"\"）", bool: "false", error: "nil（エラーなし）",
};

function goZero(type: string): string {
  if (GO_ZERO[type]) return GO_ZERO[type];
  if (/^(\*|\[\]|map\[|chan\b|func\b|interface)/.test(type)) return "nil（何もない）";
  return "それぞれの項目が 0 や空の値";
}

/** Go の型を日本語で（[]int → int のスライス など） */
function goType(t: string): string {
  const s = t.trim();
  let m: RegExpExecArray | null;
  if ((m = /^\[\](.+)$/.exec(s))) return `${goType(m[1])} のスライス（伸び縮みする並び）`;
  if ((m = /^\[(\d+)\](.+)$/.exec(s))) return `${goType(m[2])} が ${m[1]} 個の配列`;
  if ((m = /^map\[(.+?)\](.+)$/.exec(s))) return `${goType(m[1])} をキー・${goType(m[2])} を値にするマップ`;
  if ((m = /^chan\s+(.+)$/.exec(s))) return `${goType(m[1])} を送り合うチャネル`;
  if ((m = /^\*(.+)$/.exec(s))) return `${goType(m[1])} の場所（ポインタ）`;
  // イテレーター（Go 1.23〜）
  if ((m = /^iter\.Seq\[(.+)\]$/.exec(s))) return `${goType(m[1])} を順に出すイテレーター`;
  if ((m = /^iter\.Seq2\[(.+)\]$/.exec(s))) {
    const [k, v] = splitArgs(m[1]);
    return `${goType(k ?? "")} と ${goType(v ?? "")} の組を順に出すイテレーター`;
  }
  return typeMeaning(s, "go") ? typeLabel(s, "go") : s;
}

/** 「(引数) 返すもの {」を、かっこの対応を見て分ける（func(T) U のような関数の型が入っていても） */
function goSignature(rest: string): { params: string; results: string } | null {
  if (!rest.startsWith("(")) return null;
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return { params: rest.slice(1, i), results: rest.slice(i + 1).replace(/\{\s*$/, "").trim() };
    }
  }
  return null;
}

/** Go の返すもの：int → int（整数）、(int, error) → int（整数）・error（エラー） */
function goResults(res: string): string {
  return splitArgs(res)
    .map((r) => {
      const m = /^(\w+)\s+(.+)$/.exec(r.trim());
      const label = (t: string) => (/^iter\.Seq2?\[/.test(t.trim()) ? goType(t) : typeLabel(t, "go"));
      return m ? `${m[1]}：${label(m[2])}` : label(r.trim());
    })
    .join("・");
}

function goParams(p: string): string {
  const parts = splitArgs(p);
  // a, b int のように型をまとめて書く書き方
  const out: string[] = [];
  let pending: string[] = [];
  for (const x of parts) {
    const m = /^([A-Za-z_]\w*)\s+(.+)$/.exec(x.trim());
    if (m) {
      for (const n of pending) out.push(`${n}：${typeLabel(m[2], "go")}`);
      pending = [];
      out.push(/^\.\.\./.test(m[2]) ? `${m[1]}：いくつでも ${typeLabel(m[2].slice(3), "go")}` : `${m[1]}：${typeLabel(m[2], "go")}`);
    } else if (/^[A-Za-z_]\w*$/.test(x.trim())) pending.push(x.trim());
    else out.push(x.trim());
  }
  out.push(...pending);
  return out.join("、");
}

function goLine(line: string): string | null {
  const s = line.trim().replace(/;$/, "");
  let m: RegExpExecArray | null;
  // ── 表示・書式
  if ((m = /^(?:fmt|log)\.(Printf|Fatalf|Panicf)\((.*)\)$/.exec(s))) {
    const args = splitArgs(m[2]);
    const lit = stringLiteral(args[0] ?? "");
    if (lit !== null) {
      const f = describeFormat(lit, args.slice(1));
      const tail = m[1] === "Fatalf" ? "表示して、プログラムを終わります" : m[1] === "Panicf" ? "表示して、プログラムを止めます（panic）" : "表示します";
      return `「${cut(f.text, 100)}」と${tail}${f.newline ? "" : "（改行しない）"}`;
    }
  }
  if ((m = /^fmt\.Fprintf\(\s*os\.(Stderr|Stdout)\s*,(.*)\)$/.exec(s))) {
    const args = splitArgs(m[2]);
    const lit = stringLiteral(args[0] ?? "");
    if (lit !== null) return `「${cut(describeFormat(lit, args.slice(1)).text, 60)}」を${m[1] === "Stderr" ? "エラーとして" : ""}表示します`;
  }
  if ((m = /^fmt\.Fprintln\(\s*os\.Stderr\s*,(.*)\)$/.exec(s))) return describeShown(splitArgs(m[1]), "c").replace("表示します", "エラーとして表示します");
  if ((m = /^fmt\.Print(ln)?\((.*)\)$/.exec(s))) {
    const d = describeShown(splitArgs(m[2]), "c");
    return m[1] ? d : d.replace(/表示します$/, "表示します（改行しない）");
  }
  if ((m = /^log\.(Println|Print|Fatal|Fatalln)\((.*)\)$/.exec(s))) return describeShown(splitArgs(m[2]), "c").replace("表示します", /Fatal/.test(m[1]) ? "日時つきで表示して、プログラムを終わります" : "日時つきで表示します");
  // ── パッケージ・import
  if (/^import\s*\($/.test(s)) return "下の（ ）の中のパッケージを読み込みます";
  if ((m = /^(?:import\s+)?(?:(\w+|\.|_)\s+)?"([\w./-]+)"$/.exec(s))) {
    const mean = moduleMeaning(m[2], "c") ?? GO_PKG[m[2]];
    const alias = m[1] === "_" ? "（中の初期化だけを使う）" : m[1] === "." ? "（パッケージ名なしで使えるように）" : m[1] ? `（${m[1]} という名前で）` : "";
    return `${m[2]}${mean ? `（${mean}）` : ""} を読み込みます${alias}`;
  }
  // ── 型・変数・定数
  if ((m = /^type\s+(\w+)(\[[^\]]+\])?\s+struct\s*\{\s*\}?$/.exec(s))) return `構造体（いくつかの値をまとめた型）${m[1]} を定義します${m[2] ? `（型 ${m[2].slice(1, -1)} を使う）` : ""}`;
  if ((m = /^type\s+(\w+)\s+interface\s*\{\s*\}?$/.exec(s))) return `インターフェース ${m[1]}（持っていてほしいメソッドの決まり）を定義します`;
  // type Set[T comparable] = map[T]struct{}（型引数つきの別名。Go 1.24〜）
  if ((m = /^type\s+(\w+)\[([^\]]+)\]\s*=\s*(.+)$/.exec(s))) return `型 ${m[2].trim()} を使って、${goType(m[3])} の別名 ${m[1]} を作ります`;
  if ((m = /^type\s+(\w+)\s*=\s*(.+)$/.exec(s))) return `${m[2]} の別名 ${m[1]} を作ります`;
  if ((m = /^type\s+(\w+)\s+(.+)$/.exec(s))) return `${goType(m[2])} をもとにした新しい型 ${m[1]} を定義します`;
  if (/^type\s*\($/.test(s)) return "型をまとめて定義します";
  if (/^var\s*\($/.test(s)) return "変数をまとめて作ります";
  if (/^const\s*\($/.test(s)) return "定数（変えられない値）をまとめて作ります";
  if ((m = /^(\w+)(?:\s+\w+)?\s*=\s*iota(.*)$/.exec(s))) return `${m[1]} から順に、0・1・2…と 1 ずつ増える番号（iota）${m[2].trim() ? `を ${m[2].trim()} した値` : ""}にします`;
  if ((m = /^var\s+([\w\s,]+?)\s+([\w.*[\]]+(?:\[[^\]]*\][\w.*]+)?|map\[.+?\][\w.*[\]]+|chan\s+\w+|func\(.*\).*)$/.exec(s)) && !s.includes("=")) {
    const names = m[1].split(",").map((x) => x.trim());
    return `${typeLabel(m[2], "go")}の変数 ${names.join("・")} を作ります（最初は ${goZero(m[2])}）`;
  }
  if ((m = /^var\s+([\w\s,]+?)(?:\s+([\w.*[\]]+))?\s*=\s*(.+)$/.exec(s))) return goAssign(m[1], m[3], m[2]);
  if ((m = /^const\s+(\w+)(?:\s+\w+)?\s*=\s*(.+)$/.exec(s))) return `変えられない値（定数）${m[1]} を ${cut(m[2], 20)} にします`;
  // ── 関数・メソッド
  // メソッド（型引数つきのメソッド func (s *Stack[T]) Map[U any](…) は Go 1.27〜）
  if ((m = /^func\s+\((\w+)\s+(\*?)(\w+)(?:\[[^\]]*\])?\)\s+(\w+)(\[[^\]]+\])?\s*(\(.*)$/.exec(s))) {
    const sig = goSignature(m[6]);
    const res = (sig?.results ?? "").replace(/^\(|\)$/g, "");
    const params = sig?.params ?? "";
    const extra = [params.trim() ? `受け取るもの：${goParams(params)}` : "", res ? `返すもの：${goResults(res)}` : ""].filter(Boolean).join("／");
    return `${typeLabel(m[3], "go")}の${m[5] ? `、型 ${m[5].slice(1, -1)} を使える` : ""}メソッド ${m[4]} を定義します（${m[1]} で自分を使う${m[2] ? "・* なので中身を書きかえられる" : ""}${extra ? "／" + extra : ""}）`;
  }
  if ((m = /^func\s+(\w+)(\[[^\]]+\])?\s*(\(.*)$/.exec(s))) {
    if (m[1] === "main") return "プログラムの入口（最初に動く関数）を定義します";
    if (m[1] === "init") return "main より先に、自動で 1 回だけ動く関数（init）を定義します";
    const sig = goSignature(m[3]);
    const res = (sig?.results ?? "").replace(/^\(|\)$/g, "");
    const params = sig?.params ?? "";
    const extra = [params.trim() ? `受け取るもの：${goParams(params)}` : "", res ? `返すもの：${goResults(res)}` : ""].filter(Boolean).join("／");
    return `${m[2] ? `型 ${m[2].slice(1, -1)} を使える` : ""}関数 ${m[1]} を定義します${extra ? `（${extra}）` : ""}`;
  }
  if ((m = /^(\w+)\s*:?=\s*func\s*\((.*?)\)\s*(.*?)\s*\{$/.exec(s))) {
    const res = m[3].trim().replace(/^\(|\)$/g, "");
    return `関数を作って ${m[1]} に入れます${m[2] || res ? `（${[m[2] ? `受け取るもの：${goParams(m[2])}` : "", res ? `返すもの：${res}` : ""].filter(Boolean).join("／")}）` : ""}`;
  }
  if (/^go\s+func\s*\(.*\)\s*\{$/.test(s)) return "下の関数を、別の流れ（ゴルーチン）で同時に動かします";
  if ((m = /^go\s+(.+)$/.exec(s))) return `${cut(m[1], 24)} を、別の流れ（ゴルーチン）で同時に動かします`;
  if (/^defer\s+func\s*\(.*\)\s*\{$/.test(s)) return "関数が終わるときに、下の処理を動かすよう予約します（defer）";
  if ((m = /^defer\s+(.+)$/.exec(s))) {
    return `関数が終わるときに ${cut(m[1], 24)} を動かすよう予約します（defer）`;
  }
  // ── チャネル
  if ((m = /^([\w.[\]]+)\s*<-\s*(.+)$/.exec(s)) && !/:=|=/.test(s.split("<-")[0])) return `チャネル ${m[1]} に ${cut(m[2], 16)} を送ります（受け取る側が受け取るまで待つことがあります）`;
  if ((m = /^<-\s*([\w.]+)$/.exec(s))) return `チャネル ${m[1]} から値が届くまで待ちます`;
  if (/^select\s*\{$/.test(s)) return "下の case のうち、先に準備ができたチャネルの処理を 1 つ動かします";
  if ((m = /^case\s+(\w+)(?:\s*,\s*(\w+))?\s*:?=\s*<-\s*([\w.]+)\s*:$/.exec(s))) return `チャネル ${m[3]} から受け取れたら（値は ${m[1]}${m[2] ? `、届いたかどうかは ${m[2]}` : ""}）`;
  if ((m = /^case\s+<-\s*([\w.()]+)\s*:$/.exec(s))) return /time\.After/.test(m[1]) ? `${cut(m[1], 24)} の時間がたったら` : `チャネル ${m[1]} から受け取れたら`;
  if ((m = /^case\s+([\w.]+)\s*<-\s*(.+):$/.exec(s))) return `チャネル ${m[1]} に ${cut(m[2], 14)} を送れたら`;
  // ── switch
  if ((m = /^switch\s+(\w+)\s*:=\s*(.+)\.\(type\)\s*\{$/.exec(s))) return `${m[2]} の型によって分けます（中身は ${m[1]} に入ります）`;
  if ((m = /^switch\s+(.+)\.\(type\)\s*\{$/.exec(s))) return `${m[1]} の型によって分けます`;
  if (/^switch\s*\{$/.test(s)) return "下の case の条件を上から順に調べて、最初に当てはまったものを動かします";
  if ((m = /^switch\s+(?:(.+?);\s*)?(.+?)\s*\{$/.exec(s))) return `${m[1] ? `${cut(m[1], 16)} をしてから、` : ""}${cut(m[2], 20)} の値によって分けます`;
  if (/^default\s*:$/.test(s)) return "どの case にも当てはまらないとき";
  if (/^fallthrough$/.test(s)) return "次の case の中身も続けて動かします（fallthrough）";
  if ((m = /^case\s+(.+):$/.exec(s))) {
    const vals = splitArgs(m[1]);
    if (vals.length === 1 && /[<>=!]=?|&&|\|\|/.test(vals[0])) return `もし ${condIf(vals[0], "go")}のとき`;
    if (vals.every((v) => /^(\*?[\w.]+|\[\]\w+|map\[\w+\]\w+|nil)$/.test(v) && /^(int\d*|uint\d*|float\d+|string|bool|byte|rune|error|nil|\*?[A-Z]\w*(\.\w+)?|\[\]\w+|map\[\w+\]\w+)$/.test(v) && !/^[A-Z_]+$/.test(v)))
      return `${vals.map((v) => typeLabel(v, "go")).join("・")} のとき`;
    return `${vals.map((v) => cut(v, 12)).join("・")} のとき`;
  }
  // ── イテレーター（Go 1.23〜：for … range で回せる関数）
  if ((m = /^return\s+func\s*\(\s*(\w+)\s+func\((.*?)\)\s*bool\s*\)\s*\{$/.exec(s))) return `値を 1 つずつ渡す関数（イテレーター）を作って返します（${m[1]}(値) で 1 つ渡す。for … range で回せます）`;
  if ((m = /^if\s+!\s*(yield)\((.*)\)\s*\{$/.exec(s))) return `${cut(m[2], 16)} を渡して、受け取る側がもう要らないと言ったら（${m[1]} が false なら）`;
  // ── if（エラーの確認など）
  if ((m = /^if\s+!\s*([\w.]+(?:\(.*\))?)\s*\{$/.exec(s))) return `もし ${cut(m[1], 24)} でないなら`;
  if (/^if\s+err\s*!=\s*nil\s*\{$/.test(s)) return "もしエラーがあったら（err が nil でなければ）";
  if (/^if\s+err\s*==\s*nil\s*\{$/.test(s)) return "もしエラーがなければ";
  if ((m = /^if\s+(\w+)\s*,\s*(\w+)\s*:=\s*(\w+)\[(.+)\]\s*;\s*!?\s*\2\s*\{$/.exec(s))) return s.includes("!" + m[2]) ? `もしマップ ${m[3]} に ${m[4]} がなければ` : `もしマップ ${m[3]} に ${m[4]} があれば（値は ${m[1]}）`;
  if ((m = /^if\s+(\w+)\s*,\s*(\w+)\s*:=\s*(.+)\.\((.+)\)\s*;\s*\2\s*\{$/.exec(s))) return `もし ${m[3]} が ${typeLabel(m[4], "go")}なら（中身は ${m[1]}）`;
  if ((m = /^if\s+(.+?)\s*:=\s*(.+?)\s*;\s*(.+?)\s*\{$/.exec(s))) {
    const what = nounOf(m[2], "go");
    if (m[3].trim() === "err != nil") return `${what ?? cut(m[2], 20)}をしてみて、エラーがあったら`;
    return `${what ? `${m[1]} に ${what}を入れて、` : `${cut(m[1], 10)} := ${cut(m[2], 16)} をしてから、`}もし ${condIf(m[3], "go")}なら`;
  }
  // ── for
  if ((m = /^for\s+(\w+)\s*:=\s*range\s+(\d+)\s*\{$/.exec(s))) return `${m[1]} を 0 から ${Number(m[2]) - 1} まで変えながら繰り返します`;
  if ((m = /^for\s+(\w+)\s*:=\s*range\s+(\w+)\s*\{$/.exec(s)) && /^[a-z]\w*$/.test(m[2]) && /^(n|num|count|size|times|max|limit|total)$/i.test(m[2])) return `${m[1]} を 0 から ${m[2]}−1 まで変えながら繰り返します`;
  if ((m = /^for\s+range\s+(\d+)\s*\{$/.exec(s))) return `${m[1]} 回繰り返します`;
  if ((m = /^for\s+(\w+)\.Scan\(\)\s*\{$/.exec(s))) return `${m[1]} で入力を 1 行ずつ読んで、読めるあいだ繰り返します`;
  if ((m = /^for\s+(?:(\w+)\s*(?:,\s*(\w+))?\s*:?=\s*)?range\s+(.+?)\s*\{$/.exec(s))) {
    const src = m[3];
    if (!m[1]) return /^<-|^ch\b|chan|^(done|quit|jobs|results)$|Chan$/.test(src) ? `チャネル ${cut(src, 16)} に値が届くたびに繰り返します（閉じられるまで。値は使わない）` : /^time\.Tick\(/.test(src) ? `${cut(src, 20)} の間かくで、ずっと繰り返します` : `${cut(src, 16)} の中身の数だけ繰り返します`;
    const kv = /^(map|m)\b/.test(src) || /Map$|map$/.test(src);
    if (m[1] === "_") return `${cut(src, 16)} の中身を 1 つずつ ${m[2]} に入れて繰り返します`;
    // イテレーター（slices.All・maps.Keys・strings.Lines など。Go 1.23〜）は、出す値をそのまま受け取る
    const it = /^(slices\.(All|Values|Backward|Chunk)|maps\.(All|Keys|Values)|strings\.(Lines|SplitSeq|SplitAfterSeq|FieldsSeq|FieldsFuncSeq)|bytes\.(Lines|SplitSeq|FieldsSeq))\(/.exec(src);
    if (it) {
      const pair = /^(slices\.(All|Backward)|maps\.All)\(/.test(src);
      if (!m[2]) return `${cut(src, 24)} が順に出す${/^maps\.Keys/.test(src) ? "キー" : /^slices\.Chunk/.test(src) ? "ひとかたまり" : /Lines/.test(src) ? "行" : "値"}を 1 つずつ ${m[1]} に入れて繰り返します`;
      if (pair) return `${cut(src, 24)} が順に出す${/^maps/.test(src) ? "キー" : "番号"}を ${m[1]}、中身を ${m[2]} に入れて繰り返します`;
    }
    if (!m[2] && /\(/.test(src) && !/^<-/.test(src)) return `${cut(src, 20)} の中身（スライスなら番号、イテレーターなら出す値）を 1 つずつ ${m[1]} に入れて繰り返します`;
    if (!m[2]) return /^<-|^ch\b|chan/.test(src) ? `チャネル ${src} から届く値を 1 つずつ ${m[1]} に入れて繰り返します（閉じられるまで）` : `${cut(src, 16)} の${kv ? "キー" : "番号"}を 1 つずつ ${m[1]} に入れて繰り返します`;
    return kv ? `${cut(src, 16)} のキーを ${m[1]}、値を ${m[2]} に入れて繰り返します` : `${cut(src, 16)} の番号（マップならキー）を ${m[1]}、中身を ${m[2]} に入れて 1 つずつ繰り返します`;
  }
  if ((m = /^(\w+):$/.exec(s))) return `ここに「${m[1]}」という名前（ラベル）を付けます（break ${m[1]} などで使う）`;
  if ((m = /^(break|continue)\s+(\w+)$/.exec(s))) return m[1] === "break" ? `ラベル ${m[2]} の繰り返しを抜けます` : `ラベル ${m[2]} の繰り返しの次へ進みます`;
  // ── return（いくつも返す）
  if ((m = /^return\s+(.+)$/.exec(s))) {
    const parts = splitArgs(m[1]);
    if (parts.length === 2 && parts[1] === "nil") return `${nounOf(parts[0], "go") ?? cut(parts[0], 16)} を返します（エラーなし）`;
    if (parts.length >= 2 && /^(nil|0|""|false)$/.test(parts[0]) && /err|errors\.New|fmt\.Errorf/.test(parts[parts.length - 1])) return `エラー ${cut(parts[parts.length - 1], 24)} を返します（結果はなし）`;
    if (parts.length >= 2) return `${parts.map((p) => cut(p, 12)).join("・")} をまとめて返します`;
  }
  // ── そのほかの文
  if ((m = /^\*(\w+)\s*=\s*(.+)$/.exec(s))) return `${m[1]} が指している先の値を ${cut(m[2], 16)} にします`;
  if ((m = /^(\w+)\s*=\s*append\(\s*\1\s*,\s*(.+)\)$/.exec(s))) {
    const more = splitArgs(m[2]);
    return more.length === 1 && /\.\.\.$/.test(more[0]) ? `${m[1]} の最後に ${more[0].replace(/\.\.\.$/, "")} の中身をまとめて追加します` : `${m[1]} の最後に ${more.map((x) => cut(x, 12)).join("・")} を追加します`;
  }
  if ((m = /^([\w\s,]+?)\s*:=\s*(.+)$/.exec(s)) && !/^(if|for|switch|select)\b/.test(s)) return goAssign(m[1], m[2]);
  if ((m = /^(\w+)\[(.+)\]\s*=\s*(.+)$/.exec(s))) return `${m[1]} の ${cut(m[2], 12)} に ${cut(m[3], 16)} を入れます`;
  return null;
}

const GO_PKG: Record<string, string> = {
  fmt: "表示と書式", os: "ファイル・引数など OS の機能", strings: "文字列の操作", strconv: "文字と数の変換", math: "数学の計算", "math/rand": "乱数",
  "math/rand/v2": "乱数", time: "時間", sort: "並べかえ", slices: "スライスの便利な関数", maps: "マップの便利な関数", bufio: "まとめて読み書き（1 行ずつの入力など）",
  errors: "エラーを作る・調べる", sync: "同時に動く流れの調整（WaitGroup・Mutex）", "net/http": "Web サーバー・通信", "encoding/json": "JSON の読み書き",
  io: "読み書きの基本", "io/ioutil": "読み書きの便利な関数（古い）", log: "日時つきの表示（ログ）", unicode: "文字の種類（数字・英字など）", "unicode/utf8": "UTF-8 の文字",
  bytes: "バイト列の操作", regexp: "正規表現", "path/filepath": "ファイルの場所（パス）", context: "処理の取り消し・時間切れ", flag: "コマンドの引数（-n など）",
  "crypto/rand": "安全な乱数", reflect: "型や値を調べる", testing: "テスト", "container/heap": "優先度つきキュー", "container/list": "連結リスト",
  cmp: "大小の比べ（Compare・Or）", iter: "イテレーター（for … range で回せる関数）", "log/slog": "形の決まったログ", unique: "同じ値を 1 つにまとめる",
  uuid: "UUID（重ならない ID）を作る（Go 1.27〜）", "encoding/json/v2": "JSON の読み書き（新しい版）", "sync/atomic": "同時に動いても安全な数の操作",
  "os/exec": "ほかのプログラムを動かす", "os/signal": "Ctrl+C などの合図を受け取る", "encoding/csv": "CSV の読み書き", "net/url": "URL の読み取り",
};

/** Go の代入（a := …・a, err := …・var a = …） */
function goAssign(targets: string, rhs: string, type?: string): string {
  const names = targets.split(",").map((x) => x.trim()).filter(Boolean);
  const r = rhs.trim();
  let m: RegExpExecArray | null;
  const one = names.length === 1 ? names[0] : null;
  const into = (what: string) => (one ? `${one} に ${what}を入れます` : `${names.join("・")} に ${what}を入れます`);
  if ((m = /^make\(\s*(\[\][^,]+|map\[.+?\][^,)]+|chan\s+[^,)]+)\s*(?:,\s*([^,)]+))?(?:\s*,\s*([^)]+))?\)$/.exec(r))) {
    const t = m[1].trim();
    if (t.startsWith("[]")) return into(`長さ ${m[2] ?? 0}${m[3] ? `・容量 ${m[3]}` : ""} の ${goType(t)}`);
    if (t.startsWith("map")) return into(`${goType(t)}（空）`);
    return into(`${goType(t)}${m[2] ? `（${m[2]} 個までためておける）` : "（ためておけない：受け取る側を待つ）"}`);
  }
  if ((m = /^(\[\d*\][\w.*]+|map\[.+?\][\w.*[\]]+)\{(.*)\}$/.exec(r))) return into(`${goType(m[1].replace(/^\[\d+\]/, (x) => (x === "[]" ? x : x)))}${m[2].trim() ? ` {${cut(m[2], 18)}}` : "（空）"}`);
  if ((m = /^&(\w+(?:\.\w+)?)\{(.*)\}$/.exec(r))) return into(`${m[1]} を作って、その場所（ポインタ）`);
  if ((m = /^([A-Z]\w*(?:\.[A-Z]\w*)?)\{(.*)\}$/.exec(r))) return into(`${typeLabel(m[1], "go")}の値${m[2].trim() ? ` {${cut(m[2], 18)}}` : "（中身は 0 や空）"}`);
  if ((m = /^&(\w+)$/.exec(r))) return into(`${m[1]} の場所（ポインタ）`);
  if ((m = /^\*(\w+)$/.exec(r))) return into(`${m[1]} が指している先の値`);
  if ((m = /^<-\s*([\w.]+)$/.exec(r))) return names.length === 2 ? `チャネル ${m[1]} から受け取った値を ${names[0]} に、受け取れたかどうか（閉じられていたら false）を ${names[1]} に入れます` : into(`チャネル ${m[1]} から受け取った値`);
  if ((m = /^(\w+)\[(.+)\]$/.exec(r)) && names.length === 2) return `${m[1]} の ${cut(m[2], 12)} の値を ${names[0]} に、あったかどうか（true/false）を ${names[1]} に入れます`;
  if ((m = /^(.+)\.\(([\w.*[\]]+)\)$/.exec(r))) return names.length === 2 ? `${cut(m[1], 12)} を ${typeLabel(m[2], "go")}として取り出した値を ${names[0]} に、取り出せたかどうかを ${names[1]} に入れます` : into(`${cut(m[1], 12)} を ${typeLabel(m[2], "go")}として取り出した値（ちがう型なら panic）`);
  if ((m = /^(\w+)\[(.*?):(.*?)\]$/.exec(r))) return into(`${m[1]} の ${m[2] || "最初"} 番目から ${m[3] ? `${m[3]} 番目の手前` : "最後"}まで`);
  if ((m = /^bufio\.NewScanner\(\s*os\.Stdin\s*\)$/.exec(r))) return into("キーボードの入力を 1 行ずつ読む道具（Scanner）");
  if ((m = /^bufio\.NewReader\(\s*os\.Stdin\s*\)$/.exec(r))) return into("キーボードの入力を読む道具（Reader）");
  // Sprintf：書式の説明
  if ((m = /^fmt\.Sprintf\((.*)\)$/.exec(r))) {
    const args = splitArgs(m[1]);
    const lit = stringLiteral(args[0] ?? "");
    if (lit !== null) return into(`「${cut(describeFormat(lit, args.slice(1)).text, 40)}」という文字`);
  }
  const noun = nounOf(r, "go");
  // a, err := 〜：結果とエラー
  if (names.length === 2 && /^err$/.test(names[1]) && noun) return `${names[0] === "_" ? "" : `${names[0]} に `}${noun.replace(/（とエラー）$/, "")}${names[0] === "_" ? "は使わず、" : "を、"}エラー（なければ nil）を err に入れます`;
  if (noun) return into(noun);
  if (type) return into(`${typeLabel(type, "go")}の ${cut(r, 16)}`);
  if (names.length > 1) return `${names.join("・")} にそれぞれ（順に分けて）${cut(r, 18)} の結果を入れます`;
  // 数や文字そのもの・計算などは、ふだんの代入の説明に任せる
  return assignment(`${names[0]} = ${r}`, "go") ?? `${names[0]} に ${cut(r, 18)} の結果を入れます`;
}
