// 自動判定：JavaScript のコードを裏（Web Worker）で安全に動かして、本当の値を記録する。
// - 記録のしかたは「値を見る（F6）」と同じ（instrument.ts の worker 用）
// - 通信・ファイル・画面（document など）は使えない。使ったら、そこで止める（それより前の値は使える）
// - prompt・readline・process.argv[2] など入力が要るところで止める（「入力しだい」と出す）
// - console.log の出力は記録だけして、画面には出さない。1 回 1.5 秒まで
// ねらいは「書いている途中のコードを、うっかり外に影響させずに試す」こと。わざと抜けようとするコードを完全に止めるものではない
import type { SandboxResult } from "../run/sandbox";
import type { TraceResult } from "../run/trace";
import { parseJs } from "./analyze";
import { instrumentJs } from "./instrument";
import { buildJsTrace, type JsLogEvent } from "./traceLog";

const cache = new Map<string, SandboxResult>();
let running: { text: string; promise: Promise<SandboxResult | null> } | null = null;
let unavailableUntil = 0;
const SECONDS = 1.5;

/** すでに動かした結果（なければ null） */
export function cachedJsSandbox(text: string): SandboxResult | null {
  return cache.get(text) ?? null;
}

type WorkerMsg =
  | { recs: JsLogEvent[] }
  | { az: "done" }
  | { az: "stop"; kind: string; what?: string; line: number | null }
  | { az: "error"; line: number | null; col: number | null; type: string; message: string };

/** 動かして結果を受け取る（Worker が使えない・読めないときは null） */
export async function runJsSandbox(text: string): Promise<SandboxResult | null> {
  const hit = cache.get(text);
  if (hit) return hit;
  if (Date.now() < unavailableUntil || text.length > 200_000 || typeof Worker === "undefined") return null;
  if (running && running.text === text) return running.promise;
  const promise = run(text);
  running = { text, promise };
  try {
    return await promise;
  } finally {
    if (running?.promise === promise) running = null;
  }
}

async function run(text: string): Promise<SandboxResult | null> {
  const parsed = parseJs(text);
  if (!parsed.ok) {
    const line = text.slice(0, parsed.error.pos).split("\n").length;
    return remember(text, { trace: null, stop: null, refused: { reason: "文法のまちがい", line } });
  }
  // ほかのファイルを import するコードは、裏では読みこめない
  const imp = parsed.parsed.ast.body.find((n: { type: string }) => n.type === "ImportDeclaration") as { start: number } | undefined;
  if (imp) return remember(text, { trace: null, stop: null, refused: { reason: "import を使っている", line: text.slice(0, imp.start).split("\n").length } });
  const inst = instrumentJs(text, { target: "worker", max: 20000 });
  if (!inst) return remember(text, { trace: null, stop: null });
  let worker: Worker;
  let url = "";
  try {
    url = URL.createObjectURL(new Blob([inst.code], { type: "text/javascript" }));
    worker = new Worker(url, { type: inst.module ? "module" : "classic", name: "aizome-js-values" });
  } catch {
    if (url) URL.revokeObjectURL(url);
    unavailableUntil = Date.now() + 60_000;
    return null;
  }
  const events: JsLogEvent[] = [];
  let lastLine: number | null = null;
  const outcome = await new Promise<{ kind: "done" } | { kind: "timeout" } | { kind: "stop"; stop: string; what?: string; line: number | null } | { kind: "error"; err: NonNullable<TraceResult["error"]> }>((resolve) => {
    const timer = window.setTimeout(() => resolve({ kind: "timeout" }), SECONDS * 1000);
    const finish = (v: Parameters<typeof resolve>[0]) => {
      window.clearTimeout(timer);
      resolve(v);
    };
    worker.onmessage = (ev: MessageEvent<WorkerMsg>) => {
      const m = ev.data;
      if (!m || typeof m !== "object") return;
      if ("recs" in m && Array.isArray(m.recs)) {
        for (const r of m.recs) {
          events.push(r);
          if (r.l) lastLine = r.l;
        }
        return;
      }
      if (!("az" in m)) return;
      if (m.az === "done") finish({ kind: "done" });
      else if (m.az === "stop") finish({ kind: "stop", stop: m.kind, what: m.what, line: m.line });
      else if (m.az === "error") {
        const type = m.type || "Error";
        const message = type === "throw" ? m.message : `${type}: ${m.message}`;
        finish({ kind: "error", err: { line: m.line, col: m.col, type, message, detail: message, lang: "js" } });
      }
    };
    // 読みこめなかった（文法など）
    worker.onerror = (ev) => {
      ev.preventDefault();
      finish({ kind: "error", err: { line: ev.lineno || null, col: null, type: "Error", message: ev.message || "Error", lang: "js" } });
    };
  });
  worker.terminate();
  URL.revokeObjectURL(url);
  const trace = buildJsTrace(events);
  let res: SandboxResult;
  switch (outcome.kind) {
    case "done":
      res = { trace, stop: null };
      break;
    case "timeout":
      res = { trace, stop: { kind: "timeout", line: lastLine } };
      break;
    case "stop":
      // process.exit() はそこで終わり（エラーではない）
      if (outcome.stop === "exit") res = { trace, stop: null };
      else res = { trace, stop: { kind: outcome.stop === "input" || outcome.stop === "argv" ? outcome.stop : "blocked", line: outcome.line, what: outcome.what } };
      break;
    case "error":
      trace.error = outcome.err;
      res = { trace, stop: { kind: "error", line: outcome.err.line } };
      break;
  }
  return remember(text, res);
}

function remember(text: string, res: SandboxResult): SandboxResult {
  cache.set(text, res);
  while (cache.size > 20) cache.delete(cache.keys().next().value as string);
  return res;
}
