// 「値を見る」の JavaScript 版の記録（1 行に 1 つの JSON）を、行ごとの記録（TraceResult）にまとめる。
// 同じ行の「1 回の実行」にまとめる決まり：
// - p つきの記録（くり返しの変数・引数・if の条件など）は、その行の新しい 1 回を始める
// - 戻り値（v）・出力（o）は、その行の今の回に足す（なければ新しい回）
// - 文のあとの記録（c・r）は、その行の今の回をしめくくる（名前がかぶるなら新しい回）
import type { TraceRecord, TraceResult } from "../run/trace";

export interface JsLogEvent {
  l?: number;
  c?: Record<string, string>;
  r?: Record<string, string>;
  p?: 1;
  o?: string;
  v?: [string, string];
  e?: { line: number | null; col: number | null; type: string; message: string };
  t?: 1;
}

const PER_LINE = 300;

/** 記録のファイルの中身（JSON の行）を読む */
export function parseJsTraceLog(text: string): TraceResult {
  const events: JsLogEvent[] = [];
  for (const row of text.split("\n")) {
    if (!row.trim()) continue;
    try {
      events.push(JSON.parse(row) as JsLogEvent);
    } catch {
      // 書きかけの行（止めたときなど）は読まない
    }
  }
  return buildJsTrace(events);
}

interface Open {
  rec: TraceRecord;
  /** 文のあとの記録（c・r）を受け取った */
  stmt: boolean;
  /** p つきの記録で始まった */
  opened: boolean;
  /** 戻り値・出力を受け取った */
  extra: boolean;
  closed: boolean;
}

export function buildJsTrace(events: JsLogEvent[]): TraceResult {
  const result: TraceResult = { lines: {}, error: null, truncated: false };
  const open = new Map<number, Open>();
  let seq = 0;
  const create = (line: number, rec: TraceRecord): TraceRecord => {
    const entry = (result.lines[String(line)] ??= { n: 0, recs: [] });
    entry.n++;
    rec.s = ++seq;
    if (entry.recs.length < PER_LINE) entry.recs.push(rec);
    else entry.recs[entry.recs.length - 1] = rec;
    return rec;
  };
  const overlaps = (a: Record<string, string>, b: Record<string, string>) => Object.keys(b).some((k) => k in a);
  for (const ev of events) {
    if (ev.t) {
      result.truncated = true;
      continue;
    }
    if (ev.e) {
      if (!result.error) {
        const type = ev.e.type || "Error";
        const message = type === "throw" ? ev.e.message : `${type}: ${ev.e.message}`;
        result.error = { line: ev.e.line ?? null, message, type, detail: message, col: ev.e.col ?? null, lang: "js" };
      }
      continue;
    }
    const line = ev.l;
    if (!line) continue;
    const cur = open.get(line);
    if (ev.c || ev.r) {
      const kind: "c" | "r" = ev.c ? "c" : "r";
      const vals = (ev.c ?? ev.r)!;
      if (ev.p) {
        // 1 行の関数（function f(a) { return a * 2 }）：引数の記録のあとの「使った値」は同じ回
        if (cur && !cur.closed && cur.opened && !cur.extra && kind === "r" && !overlaps(cur.rec.r, vals)) {
          Object.assign(cur.rec.r, vals);
          continue;
        }
        const rec = create(line, { c: kind === "c" ? { ...vals } : {}, r: kind === "r" ? { ...vals } : {} });
        open.set(line, { rec, stmt: false, opened: true, extra: false, closed: false });
        continue;
      }
      if (cur && !cur.closed && !cur.stmt && !overlaps(cur.rec[kind], vals)) {
        Object.assign(cur.rec[kind], vals);
        cur.stmt = true;
        cur.closed = true;
        continue;
      }
      const rec = create(line, { c: kind === "c" ? { ...vals } : {}, r: kind === "r" ? { ...vals } : {} });
      open.set(line, { rec, stmt: true, opened: false, extra: false, closed: true });
      continue;
    }
    if (ev.o !== undefined || ev.v) {
      let st = cur;
      if (!st || st.closed) {
        const rec = create(line, { c: {}, r: {} });
        st = { rec, stmt: false, opened: false, extra: false, closed: false };
        open.set(line, st);
      }
      st.extra = true;
      if (ev.o !== undefined) {
        const o = (st.rec.o ?? "") + ev.o;
        st.rec.o = o.length > 4000 ? o.slice(0, 4000) : o;
      } else if (ev.v) {
        const [label, val] = ev.v;
        const list = (st.rec.v ??= []);
        const same = list.find((x) => x[0] === label);
        if (same) {
          same[1] = val;
          same[2]++;
        } else if (list.length < 8) list.push([label, val, 1]);
      }
    }
  }
  return result;
}
