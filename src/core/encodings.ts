// 文字コードの一覧（表示名と、保存するときの指定）と改行コード

/** 改行コード：Windows（CRLF）・Mac と Linux（LF）・昔の Mac（CR） */
export type Eol = "crlf" | "lf" | "cr";

export interface EncodingChoice {
  /** 設定などで使う ID */
  id: string;
  label: string;
  /** Rust 側に渡す文字コード名 */
  encoding: string;
  bom: boolean;
  note: string;
}

export const ENCODINGS: EncodingChoice[] = [
  { id: "utf-8", label: "UTF-8", encoding: "utf-8", bom: false, note: "ふつうはこれ（Python・Web・Mac・Linux の標準）" },
  { id: "utf-8-bom", label: "UTF-8（BOM 付き）", encoding: "utf-8", bom: true, note: "Excel や古いメモ帳で文字化けするとき" },
  { id: "ansi", label: "ANSI", encoding: "ansi", bom: false, note: "メモ帳の「ANSI」。Windows の標準の文字コード（日本語の Windows では Shift_JIS）" },
  { id: "shift_jis", label: "Shift_JIS", encoding: "shift_jis", bom: false, note: "Windows の古い日本語ファイル（CP932・MS932）" },
  { id: "euc-jp", label: "EUC-JP", encoding: "euc-jp", bom: false, note: "古い Linux・Web の日本語ファイル" },
  { id: "iso-2022-jp", label: "JIS（ISO-2022-JP）", encoding: "iso-2022-jp", bom: false, note: "メールで使われる日本語" },
  { id: "utf-16le", label: "UTF-16 LE（BOM 付き）", encoding: "utf-16le", bom: true, note: "メモ帳の「UTF-16 LE」（昔の「Unicode」）" },
  { id: "utf-16le-nobom", label: "UTF-16 LE（BOM なし）", encoding: "utf-16le", bom: false, note: "" },
  { id: "utf-16be", label: "UTF-16 BE（BOM 付き）", encoding: "utf-16be", bom: true, note: "メモ帳の「UTF-16 BE」（昔の「Unicode big endian」）" },
  { id: "utf-16be-nobom", label: "UTF-16 BE（BOM なし）", encoding: "utf-16be", bom: false, note: "" },
  { id: "utf-32le", label: "UTF-32 LE（BOM 付き）", encoding: "utf-32le", bom: true, note: "1 文字を 4 バイトで書く" },
  { id: "utf-32be", label: "UTF-32 BE（BOM 付き）", encoding: "utf-32be", bom: true, note: "" },
  { id: "gbk", label: "GBK（中国語 簡体字）", encoding: "gbk", bom: false, note: "中国の Windows の ANSI（CP936）" },
  { id: "gb18030", label: "GB18030（中国語 簡体字）", encoding: "gb18030", bom: false, note: "" },
  { id: "big5", label: "Big5（中国語 繁体字）", encoding: "big5", bom: false, note: "台湾・香港の Windows の ANSI（CP950）" },
  { id: "euc-kr", label: "EUC-KR（韓国語）", encoding: "euc-kr", bom: false, note: "韓国の Windows の ANSI（CP949）" },
  { id: "windows-1252", label: "Windows-1252（西ヨーロッパ）", encoding: "windows-1252", bom: false, note: "英語・フランス語などの Windows の ANSI（Latin-1）" },
  { id: "windows-1250", label: "Windows-1250（中央ヨーロッパ）", encoding: "windows-1250", bom: false, note: "" },
  { id: "windows-1251", label: "Windows-1251（キリル文字）", encoding: "windows-1251", bom: false, note: "ロシア語など" },
  { id: "koi8-r", label: "KOI8-R（キリル文字）", encoding: "koi8-r", bom: false, note: "" },
  { id: "iso-8859-15", label: "ISO-8859-15（西ヨーロッパ）", encoding: "iso-8859-15", bom: false, note: "" },
];

export const EOLS: { id: Eol; label: string; note: string }[] = [
  { id: "crlf", label: "CRLF（\\r\\n）", note: "Windows のメモ帳など" },
  { id: "lf", label: "LF（\\n）", note: "Mac・Linux・Web" },
  { id: "cr", label: "CR（\\r）", note: "昔の Mac（Mac OS 9 まで）" },
];

export function eolLabel(eol: string): string {
  return eol === "crlf" ? "CRLF" : eol === "cr" ? "CR" : "LF";
}

/** この Windows の「ANSI」の中身（"shift_jis" など）。起動したときに入れる */
let ansiEncoding = "shift_jis";
let showAnsi = false;
export function setAnsiEncoding(label: string | undefined, isWindows: boolean) {
  if (label) ansiEncoding = label.toLowerCase();
  showAnsi = isWindows;
}

/** BOM の有無で名前が変わる文字コード */
const BOM_MATTERS = new Set(["utf-8", "utf-16le", "utf-16be", "utf-32le", "utf-32be"]);

export function encodingLabel(encoding: string, bom: boolean): string {
  const enc = encoding.toLowerCase();
  if (enc === "ansi") return `ANSI（${encodingLabel(ansiEncoding, false)}）`;
  const e = ENCODINGS.find((x) => x.encoding === enc && x.id !== "ansi" && (!BOM_MATTERS.has(enc) || x.bom === bom));
  const name = e?.label ?? encoding.toUpperCase();
  // Windows では、メモ帳と同じ「ANSI」の名前も出す（日本語の Windows の Shift_JIS など）
  return showAnsi && enc === ansiEncoding && enc !== "utf-8" ? `${name}（ANSI）` : name;
}

export function encodingById(id: string): EncodingChoice {
  return ENCODINGS.find((e) => e.id === id) ?? ENCODINGS[0];
}

/** UTF-8 か（BOM の有無は問わない） */
export function isUtf8(encoding: string): boolean {
  return /^utf-?8$/i.test(encoding);
}
