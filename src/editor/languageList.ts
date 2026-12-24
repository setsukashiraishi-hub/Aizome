// エディタが使う言語の一覧（@codemirror/language-data）。
// いくつかの言語は、新しい書き方を読めるように直した自前の文法（src/lang/〇〇）に置きかえる。
//   Go：for range 6・型引数つきの別名 など
//   Java：Map<String, List<Integer>> の「>>」・new int[3][4]・ファイルにいきなり書く void main()（Java 25）など
//   Python：t"…"（3.14）・except A, B:（3.14）・class C[T = int]（3.13）など
import { LanguageDescription, type LanguageSupport } from "@codemirror/language";
import { languages as base } from "@codemirror/language-data";

const OWN: Partial<Record<string, () => Promise<LanguageSupport>>> = {
  Go: () => import("../lang/go").then((m) => m.go()),
  Python: () => import("../lang/python").then((m) => m.python()),
};

export const languages: LanguageDescription[] = base.map((l) => {
  const load = OWN[l.name];
  // 名前・拡張子・別名はもとのまま。読み込むものだけ取りかえる
  return load ? LanguageDescription.of({ name: l.name, alias: l.alias, extensions: l.extensions, filename: l.filename, load }) : l;
});
