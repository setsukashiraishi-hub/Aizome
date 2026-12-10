// Go を Windows で動かすときの入力の直し。
// Windows のターミナルで Enter を押すと、改行は「\r\n」の 2 文字で届く。
// Go の fmt.Scanf・fmt.Scan のあとの bufio.ReadString などは「\r」までしか読まないので、
// 残った「\n」が次の入力として使われ、入力が飛ばされる（数なら 0、文字なら空のまま進む）。
// そこで、実行するコピーの最後に「入力から \r を取りのぞく」小さな init() を足す。
// 行を足すのはファイルの最後と import の行の中だけなので、エラーの行番号は変わらない。

/** すでに足してあるかの印 */
const MARK = "__aizStdinCR";

const HELPER = `

// Aizome：Windows の改行（\\r\\n）で入力が飛ばされないように、入力から \\r を取りのぞく
func init() {
	${MARK}()
}

func ${MARK}() {
	r, w, err := __aizos.Pipe()
	if err != nil {
		return
	}
	in := __aizos.Stdin
	__aizos.Stdin = r
	go func() {
		buf := make([]byte, 4096)
		for {
			n, err := in.Read(buf)
			if n > 0 {
				out := buf[:0]
				for _, b := range buf[:n] {
					if b != '\\r' {
						out = append(out, b)
					}
				}
				if len(out) > 0 {
					if _, werr := w.Write(out); werr != nil {
						return
					}
				}
			}
			if err != nil {
				w.Close()
				return
			}
		}
	}()
}
`;

/** import の行に 1 つ足す（行の数は変えない）。足せなければ false */
function addImport(lines: string[], spec: string): boolean {
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*import\s*\(\s*$/.test(lines[i])) {
      lines[i] = lines[i].replace(/\(\s*$/, `(${spec};`);
      return true;
    }
    if (/^\s*import\s+(\w+\s+|_\s+|\.\s+)?"[^"]+"\s*$/.test(lines[i])) {
      lines[i] = lines[i].replace(/^\s*import\s+/, `import (${spec}; `) + ")";
      return true;
    }
  }
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*package\s+main\s*$/.test(lines[i])) {
      lines[i] += `; import (${spec})`;
      return true;
    }
  }
  return false;
}

/**
 * 入力を読む Go のプログラム（package main）なら、\r を取りのぞく仕組みを足したコードを返す。
 * 入力を読まない・main でない・もう足してある・足せないときは null（そのまま動かす）
 */
export function withGoStdinFix(src: string): string | null {
  if (src.includes(MARK)) return null;
  if (!/^\s*package\s+main\b/m.test(src)) return null;
  // 入力を読みそうなときだけ（fmt.Scan…・bufio・os.Stdin）
  if (!/\bfmt\.(Scan|Scanf|Scanln)\b|\bos\.Stdin\b|\bbufio\./.test(src)) return null;
  // 標準ライブラリ以外（github.com/… や自分のモジュール）を使うときは、別の場所に置くと動かないので直さない
  const importBlock = /\bimport\s*(\([^)]*\)|(\w+\s+)?"[^"]+")/g;
  const paths = [...src.matchAll(importBlock)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  if (paths.some((p) => p.split("/")[0].includes("."))) return null;
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  if (!addImport(lines, `__aizos "os"`)) return null;
  return lines.join("\n").replace(/\s*$/, "") + HELPER;
}
