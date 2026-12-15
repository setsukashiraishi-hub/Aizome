// 「コマンドで実行」で使ったコマンドを覚えておく（ファイルごと・拡張子ごと・最近のもの）
const KEY = "aizome.customRun.v1";

interface Store {
  byFile: Record<string, string>;
  /** 拡張子ごとのひな形（ファイル名は {file}、拡張子なしの名前は {stem}） */
  byExt: Record<string, string>;
  recent: string[];
  autoRun: boolean;
  autoFix: boolean;
}

function load(): Store {
  const empty: Store = { byFile: {}, byExt: {}, recent: [], autoRun: true, autoFix: true };
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Store>) } : empty;
  } catch {
    return empty;
  }
}

function save(s: Store) {
  try {
    // ファイルごとの記録は、新しいほうから 300 まで
    const files = Object.entries(s.byFile);
    if (files.length > 300) s.byFile = Object.fromEntries(files.slice(files.length - 300));
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // 保存できなくても動く
  }
}

const quote = (a: string) => (/[\s&|<>^()]/.test(a) ? `"${a}"` : a);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function customRunSettings(): { recent: string[]; autoRun: boolean; autoFix: boolean } {
  const s = load();
  return { recent: s.recent, autoRun: s.autoRun, autoFix: s.autoFix };
}

/** はじめに入れておくコマンド：このファイルで前に使ったもの → 同じ拡張子で前に使ったもの → ふつうのもの */
export function suggestCustomRun(path: string, fileName: string, ext: string, fallback: string): string {
  const s = load();
  if (s.byFile[path]) return s.byFile[path];
  const tpl = s.byExt[ext.toLowerCase()];
  if (tpl) {
    const stem = fileName.replace(/\.[^.]*$/, "");
    return tpl.replace(/\{file\}/g, quote(fileName)).replace(/\{stem\}/g, stem);
  }
  return fallback;
}

export function rememberCustomRun(path: string, fileName: string, ext: string, line: string, autoRun: boolean, autoFix: boolean) {
  const s = load();
  delete s.byFile[path];
  s.byFile[path] = line;
  const stem = fileName.replace(/\.[^.]*$/, "");
  // ファイル名を {file} に、拡張子なしの名前を {stem} にして、ほかのファイルでも使えるようにする
  let tpl = line.replace(new RegExp(`"?${escapeRe(fileName)}"?`, "g"), "{file}");
  if (stem.length >= 2) tpl = tpl.replace(new RegExp(escapeRe(stem), "g"), "{stem}");
  if (tpl.includes("{file}")) s.byExt[ext.toLowerCase()] = tpl;
  s.recent = [line, ...s.recent.filter((r) => r !== line)].slice(0, 12);
  s.autoRun = autoRun;
  s.autoFix = autoFix;
  save(s);
}
