# 開発の引き継ぎメモ

Aizome（藍染）の開発を続ける人向けのメモです。使い方は [README.md](README.md)、拡張機能の作り方は [docs/EXTENSIONS.md](docs/EXTENSIONS.md) にあります。

## いまの置き場所

- 本体：https://github.com/setsukashiraishi-hub/Aizome
- ダウンロードページ：https://setsukashiraishi-hub.github.io/Aizome/
- 0.47.0 までは `zjybttvmpr-ux/aizome` で開発していました。0.48.0 でコミットの記録ごとこちらへ移しています。
- 0.47.0 以前のアプリは古いリポジトリの更新を見に行きます。そのため、0.48.0 以降が出ても自動では更新されません。使っている人には、新しいダウンロードページから一度入れ直してもらう必要があります。

## ブランチ

| ブランチ | 中身 |
|---|---|
| `main` | 本体。リリースはここから作る |
| `debug/ghost` | AI 補完（薄い文字）の画面テスト。`tests/ui/` と `.github/workflows/ghost-debug.yml` がある |
| `debug/ghost-out` | 上のテストの結果（スクリーンショットと `shots/out.txt`） |

`debug/ghost` に push すると「Ghost debug」ワークフローが動き、`debug/ghost-out` を新しい結果で **強制的に上書き** します。前の結果を残したいときは、先に別の名前のブランチにしておいてください。

## 開発の準備

必要なもの：Node.js 20 以上、Rust（stable）、[Tauri の OS 別の準備](https://v2.tauri.app/start/prerequisites/)。AI 補完を試すなら Ollama も入れます。

```bash
npm install
npm run app          # アプリとして起動（tauri dev）
npm run dev          # 画面だけブラウザで（Tauri の機能は動かない）
```

Windows でビルドするときは、先に PowerShell で `./scripts/fetch-conpty.ps1` を実行します。ConPTY を取ってくるスクリプトで、新しい ConPTY がないと Windows 10 で日本語が 2 回ずつ表示されます。

## どこに何があるか

- `src/` 画面側（TypeScript・CodeMirror 6・xterm.js）。くわしくは README の「フォルダ構成」
- `src/core/i18n.ts` 画面の文字。`ja` と `en` の両方にキーを足す（片方だけでも型チェックは通ってしまうので、足し忘れに注意）
- `src-tauri/src/` アプリ本体（Rust）。更新は `updater.rs`、ターミナルは `pty.rs`、AI との通信は `ai.rs`・`local_ai.rs`
- `public/extensions/` 組み込みの拡張機能
- `site/` ダウンロードページ（GitHub Pages で公開）
- `.github/workflows/`
  - `check.yml`：型チェックと `cargo check`（手動で実行）
  - `release.yml`：インストーラーを作ってリリースに載せる
  - `pages.yml`：ダウンロードページの公開

## 自動判定の値（マウスを乗せたとき）の仕組み

| ファイル | 役目 |
|---|---|
| `src/editor/hoverValue.ts` | 出す値を決める順番（前の実行 → 実際に計算 → simulate → AI → 見当）。CodeMirror に頼らないので node から試せる |
| `src/editor/realValues.ts` | F6 の記録をタブごとに覚える・書きかえていない行の対応・記録から「その行の時点の値」を探す |
| `src/run/sandbox.ts` | Python を裏で安全に動かす（`TRACER_PY` を使う）。危ない import・open などは動かさず、input() で止める |
| `src/js/sandbox.ts` | JavaScript を裏（Web Worker）で動かす。通信・画面は使わせず、prompt・readline で止める |
| `src/editor/knownValues.ts` | AI に聞く前にわかっている値を集める（AI へのヒントと、食いちがう答えの直しに使う） |

裏で動かす部分は「自分のコードで、うっかりファイルを消したり書いたりしない」ためのものです。わざと抜けようとするコードを完全に止めるものではありません。

## 文字コード（src-tauri/src/encoding.rs・src/core/encodings.ts）

- 読み書きは Rust の `encoding.rs`。encoding_rs が知っている文字コードに加えて、UTF-16（BOM なしも）・UTF-32 を自分で読み書きします
- `"ansi"` は Windows の標準の文字コード（`GetACP()`。日本語の Windows では Shift_JIS）。Mac・Linux では Shift_JIS にしています
- 自動の判定の順番：BOM → BOM のない UTF-16 → JIS（ESC $ B）→ UTF-8 → Shift_JIS と EUC-JP の日本語らしいほう → ANSI
- 改行は `"crlf"`・`"lf"`・`"cr"`
- 画面の一覧は `encodings.ts` の `ENCODINGS`。一覧にないものは「その他の文字コード…」で名前を入れ、`encoding_check` で確かめます
- テスト：`encoding.rs` の下に `#[cfg(test)]` があります（Tauri ごとのビルドには GTK などが要るので、ファイルだけ別のクレートにコピーして `cargo test` すると速いです）

UTF-8 ではないファイルを ▶ 実行するときは、`src/run/sourceEncoding.ts` で同じフォルダに UTF-8 のコピー（`名前.aizome-run.拡張子`）を作って動かします。Python・Ruby の `coding:` の指定も utf-8 に書き換えます。.ps1・.bat は元のままです。

## C・C++ の実行（src/run/cBuild.ts・src/run/cPlan.ts）

- `void main`：`-Dmain=aiz_user_main` で自分の main の名前を変え、`aizome_main.c(pp)`（ちゃんとした int main から呼ぶだけのファイル）と一緒にコンパイルします。行番号は変わりません
- 分割コンパイル：`#include "x.h"` をたどり、同じ場所の `x.c`（C++ は `x.cpp` など）で main のないものを一緒にコンパイルします
- `stdafx.h`・`pch.h`・`targetver.h`：なければ代わりを `~/.aizome/c-run/…/include` に置きます
- UTF-8 ではないヘッダー・ソースがあれば、UTF-8 にしたコピーを `~/.aizome/c-run/…/src` に置き、先頭に `#line 1 "元の場所"` を書くので、エラーは元のファイル・行番号で出ます
- オプション：C++ は `-std=gnu++17`（`-std=c++17` だと Windows の math.h で M_PI が使えない）、C は GCC 14 から `-fpermissive`、Windows では `-static`
- gcc がなく Visual Studio があれば、`vswhere.exe` で探した `vcvars64.bat` を呼ぶ `build.bat` を作って `cl /utf-8` でコンパイルします（設定の「C・C++ のコンパイラー」）
- できた .exe は `~/.aizome/c-run/<ファイル名>-<印>/` に置きます
- ビルド（Ctrl+Shift+B）でも同じ準備をします

## C# の実行（src/run/csProject.ts）

C# は `dotnet run ファイル.cs` ではなく、`~/.aizome/cs-run/<ファイル名>-<印>/run.csproj` に「そのファイルだけを入れたプロジェクト」を作り、`dotnet run --project` で動かします。

- .NET 8・9 の SDK でも動きます（`dotnet run ファイル.cs` は .NET 10 から）。版は `$(BundledNETCoreAppTargetFrameworkVersion)` で、入っている SDK に合わせます
- `System.Windows.Forms` を使うと Windows フォーム、`System.Windows.Controls` などを使うと WPF のプロジェクトにします
- ファイルは元の場所のまま読ませるので、エラーのファイル名・行番号はそのままです
- `#:package` などの .NET 10 のファイルの書き方を使っているときは、今までどおり `dotnet run ファイル.cs` で動かします
- .NET の SDK がない（ランタイムだけ、または何もない）ときは、Windows に入っている `csc.exe`（.NET Framework 4 の C# コンパイラー。C# 5 まで）でコンパイルして `.exe` を動かします。設定の「C# の動かし方」で、自動・dotnet・csc を選べます

## Go を Windows で動かすときの入力（src/run/goStdin.ts）

Windows のターミナルでは Enter の改行が「\r\n」で届くため、Go の `fmt.Scanf` などで 2 つ目の入力が飛ばされます（0 や空のまま進む）。そこで Windows の Go の実行（▶ と「値を見る」）では、ファイルの最後に「入力から \r を取りのぞく init()」を足したコピーを `~/.aizome/go-run/` に作って動かし、終わったら消します。足すのは最後と import の行の中だけなので、エラーの行番号は変わりません。標準ライブラリ以外を import しているプログラムは、別の場所では動かないので直しません。

## コマンドで実行（src/run/customCommand.ts・src/run/customRunStore.ts・src/ui/customRunDialog.ts）

ファイルの上の「コマンドで実行」（Ctrl+F5）で、自分で書いたコマンド（`cl mouse.cpp user32.lib`・`python test.py` など）をファイルのフォルダで動かし、コンパイルしてできたものも続けて動かします。どの言語のファイルでも使えます。

- `customCommand.ts`：コマンドを読み取ります。ファイルの読み書きはしないので、node だけで試せます
  - `analyze`：どの道具か（`CmdTool`）・コンパイルするファイル・できるもの（`CmdOutput`：exe・Java のクラス・jar・Kotlin のクラス・node で動かす .js）・ファイルをそのまま動かすコマンドか（`runsFile`）
  - 読み取れるコンパイラー：cl・clang-cl・gcc の仲間（g++・clang・gfortran・tcc・mingw など）・csc・vbc・javac・kotlinc・tsc（npx tsc も）・go build・rustc・swiftc・ghc・fpc・nim c・zig build-exe・dmd・ldc2・dart compile exe・cobc -x・crystal build・ocamlopt
  - `/c`・`-c`・`/t:library` などのコンパイルだけのときや、`&&`・`|`・`>` で自分で続きを書いたときは、できたものを動かしません
  - `defaultCommand`：拡張子ごとの、はじめのコマンド。`toolchainFor`：プログラムの名前ごとの道具（見つからないときの入れ方。winget の ID は確かなものだけ）
- Windows では、コマンドを環境変数 `AIZOME_CMD` に入れて `cmd /d /s /c "%AIZOME_CMD%"` で動かします。PowerShell の書き方とのちがいを気にしなくてよく、日本語のファイル名もそのまま渡せます。`cmd /c` なので、Ctrl+C で「バッチ ジョブを終了しますか」も出ません。`%USERPROFILE%` などは、PowerShell の `[Environment]::ExpandEnvironmentVariables` で先に中身にします（環境変数の中の `%` は、cmd がもう一度は読まないため）
- ターミナルの「> 〇〇」には、書いたとおりのコマンド（足したオプションは入れる）を出します。Python の場所やコピーの名前に置きかえたものは出しません（`shown`）
- 道具：python・python3 は ▶ と同じ `pythonCall`（本物の Python を探す）で置きかえます。それ以外は `toolchainFor` の道具を `ensureTools(…, true)` で確かめ（「そのまま実行」も選べる）、知らないプログラムでも PATH の外で見つかれば、そのときだけ PATH に足します
- cl：PATH になければ、`vswhere.exe` で探した `vcvars64.bat` を `AIZOME_PRE` で先に呼びます。Visual Studio がなければ、`clToGcc` で g++・gcc のコマンドに直します（▶ と同じ `planC` で、void main・Shift_JIS も直す）
- 文字コード（ダイアログのチェックで止められる）
  - cl には `/source-charset:utf-8`（BOM のない UTF-8 のとき）。`/utf-8` にしないのは、できたプログラムの文字を Visual Studio と同じ ANSI（日本語なら Shift_JIS）にして、MessageBoxA などに渡す日本語が化けないようにするため
  - csc・vbc には `/codepage:65001`（BOM のない UTF-8）、javac には `-encoding`、java には `-Dfile.encoding=UTF-8` など
  - できたプログラムが ANSI（日本語なら CP932）で文字を出すとき（cl・Shift_JIS のファイルを gcc などでコンパイルしたとき）は、そのあいだだけ `chcp 932` にします（`outputCodePage`）。ANSI で保存したバッチファイルも、そのあいだだけその文字コードにします（`batchCodePage`）
  - ファイルをそのまま動かすコマンド（python・ruby・node・go run・java X.java など）で、UTF-8 ではないソース（`SOURCE_EXTS`）を指しているときは、▶ と同じ `prepareRunFile` で UTF-8 のコピーを作って置きかえ、終わったら消します（データのファイルは置きかえない）
  - Windows の `go run 〇〇.go`（ファイル 1 つ）は、▶ と同じ `goRunCopy`（入力の \r を取りのぞく）のコピーで動かします
- `\\サーバー\共有` のような場所では、`cd /d` の代わりに `pushd` で移ります
- 使ったコマンドは localStorage の `aizome.customRun.v1` に、ファイルごと・拡張子ごと（`{file}`・`{stem}` のひな形）・最近の 12 個を覚えます
- Windows の実機で確かめていないこと：Visual Studio（cl）・csc・vbc・バッチファイルのコードページの切りかえ・go run の直し。Linux では Python・Node・Ruby・PHP・Perl・Go（run・build）・Rust・Java（javac・java X.java）・tsc・bun・gcc を、このしくみで実際に動かして確かめています

## JavaScript（src/js）

JavaScript（.js・.mjs・.cjs）は、正規表現ではなく本物の文法（acorn）で読んで調べます。TypeScript・JSX は今までどおり（acorn では読めないため）。

| ファイル | 役目 |
|---|---|
| `analyze.ts` | `parseJs`（スクリプトとして読めなければモジュールとしても読む）・`analyzeScopes`（名前を作った場所と使った場所。var の巻き上げ・ブロック・TDZ も） |
| `check.ts` | 書きながらのチェック（`jsProblems`）。文法のまちがいの日本語化と直し方、まだない名前・つづり・const の書きかえ・await の付け忘れ・よくあるまちがいの形。`liveCheck.ts` から呼ぶ |
| `globals.ts`・`projectGlobals.ts` | 書かずに使える名前（ブラウザ・Node.js・p5.js など）と、同じフォルダの HTML・ほかの .js で作った名前 |
| `apiData.ts`・`types.ts` | メソッド・プロパティの表（日本語の説明・戻り値の型）と、式の型の見当（`typeOf`） |
| `complete.ts` | 「.」のあとの候補（`memberCompletions`）と、名前の説明（`apiDocAt`）。打ちかけは仮の名前で読み、読めなければその行をのぞいて読む |
| `instrument.ts`・`runtime.ts` | 「値を見る」の記録を足したコードを作る。行は変えない（足すものは同じ行に、記録する関数は最後に）。target は node（ファイルに記録）・worker（裏で動かす）・page（右のプレビュー） |
| `traceLog.ts` | 記録（1 行に 1 つの JSON）を行ごとの `TraceResult` にまとめる。p つきの記録が「その行の 1 回」の始まり |
| `sandbox.ts` | 自動判定の本当の値：Web Worker で動かす。通信・画面は止め、prompt・readline・process.argv[2] で止める（`SandboxStop` の what） |
| `browserRun.ts` | どこで動かすか（`chooseJsTarget`）・ページに入れる `__aizome_capture.js`（console・エラーを親に送る、コンソールの式を動かす）・実行用のページ |
| `errors.ts` | 実行時のエラーの日本語の説明と直し方（`explainJsRuntime`）。`pyErrors.ts` の `explainRuntime` も、`lang: "js"` ならこちらを使う |

- ブラウザで動かすときは、`preview_set` の `files`（保存前の中身・記録を足したスクリプト・`__aizome_capture.js`）を、ディスクのファイルより先に配ります（`src-tauri/src/preview.rs`）。HTML に足すのは 1 行の `<script src="__aizome_capture.js">` だけなので、エラーの行番号はずれません
- プレビューの iframe は `allow-same-origin` つき（localStorage を使えるように）。アプリとは別のオリジン（aizpv）なので、アプリの中身には触れられません
- Node.js の「値を見る」は、記録を足したコピーを元のファイルの隣に `名前.aizome-run.js` で置いて動かし、終わったら消します（require・import の道すじと node_modules を同じにするため）。エラーの表示では、ファイル名と列を元のものに直します
- 整える（Shift+Alt+F）は `src/editor/prettier.ts`（Prettier を使うときにだけ読みこむ）。JSON は今までの整え方
- 関数の説明・引数の説明は `src/editor/jsHelp.ts`、ひな形は `src/editor/jsSnippets.ts`
- node で試す：`npx esbuild テスト.ts --bundle --platform=node --format=esm --outfile=x.mjs && node x.mjs`（`instrument.ts`・`check.ts`・`complete.ts` などは画面なしで試せます）

## 言語の文法（src/lang）

エディタの色分けと「書き方がおかしい」のチェックは、CodeMirror の言語パック（`@codemirror/lang-〇〇`）が使う Lezer の文法で読みます。もとの文法（`@lezer/〇〇`）が新しい書き方を読めなかったり、新しい版でまちがいが入ったりしたので、いくつかの言語は文法を写して直したものを使っています。

| 言語 | もと | 直したところ（`// Aizome:` の行） |
|---|---|---|
| `go` | @lezer/go 1.0.3 | `for range n`（変数なし）・型引数つきの別名 |
| `java` | @lezer/java 1.2.4 | `Map<String, List<Integer>>` の `>>`（1.2.0 から）・`new int[3][4]` と 3 次元以上（1.2.3 から）・ファイルにいきなり書く `void main()`（Java 25） |
| `python` | @lezer/python 1.1.22 | `t"…"`・`except A, B:`（3.14）・型引数の初期値（3.13）・`*args: *Ts`・`a[*b]`・`case str():`・値のない `yield` |
| `cpp` | @lezer/cpp 1.1.6 | `T v{1, 2, 3}`（3 つ以上で関数と読みちがえていた）・C23 の `typeof`・`if consteval`・`this` の引数・型引数つきのラムダ |
| `php` | @lezer/php 1.0.6 | `readonly class`・`private(set)`（8.4）・`|>`・`clone($a, [...])`（8.5） |
| `javascript` | @lezer/javascript 1.5.8 | `import … with { type: "json" }`・`import("…", { with: … })`・タプルの `b?: number`・`typeof import("…")`・`<in out T>` |
| `css` | @lezer/css 1.3.9 | `if(media(width >= 600px): …)` |

- `src/lang/〇〇/` に、文法（`〇〇.grammar`）・自分で読むトークン（`tokens.ts`）・色分け（`highlight.ts`）と、作ったもの（`parser.ts`・`parser.terms.ts`）があります。文法を変えたら `npm run grammar`（1 つだけなら `npm run grammar -- java`）で作り直して、`parser.ts` もコミットします
- `vite.config.ts` の `resolve.alias` で、`@lezer/〇〇` の代わりにこの `parser.ts` を使います。`@codemirror/lang-〇〇` も、HTML の中の `<script>`・`<style>` も、PHP の中の HTML も、みな直した文法で読みます
- Go と Python は、ひな形の説明を日本語にするため、言語の仕組みも写しています（`src/lang/go/index.ts`・`src/lang/python/index.ts`）。`src/editor/languageList.ts` で、`@codemirror/language-data` の一覧のその言語だけを取りかえます
- もとの文法が新しくなったら：https://code.haverbeke.berlin/lezer/〇〇 （GitHub から移りました）の変更を見て、同じように写します。もとのテスト（`test/*.txt`）は、`@lezer/generator/dist/test.js` の `fileTests` で、写した文法でも全部通ることを確かめています
- node で試すとき（esbuild）は、同じように `--alias:@lezer/java=./src/lang/java/parser.ts` などをつけます
- C#・Kotlin・Swift・Ruby などは古い仕組み（StreamLanguage）の言語パックで、文法のまちがいは出しません。これらの「かっこ・引用符の閉じ忘れ」などは、自前のチェック（`src/editor/codeCheck.ts` の `lex`）が見ます。`"""` の文字列（Java・C#・Kotlin・Swift・Dart・Python）、Rust の `r#"…"#`、Swift の `#"…"#`、C# の `$"…{…}…"`、Python の `f"…{…}…"`（中に同じ引用符を書いてよい）もここで読みます

## ブロックでつくる（src/blocks）

| ファイル | 役目 |
|---|---|
| `defs.ts` | ブロックの定義（日本語）と、Python・JavaScript への変え方（Blockly の仕組みを使う） |
| `types.ts` | Go・C++・C# のために、ブロックから型を決める（何回か見直して固める） |
| `typedGen.ts` | Go・C++・C# のコードを書く（型・main の外の関数とクラス・使う道具の関数） |
| `toolbox.ts` | 左のブロックの一覧 |
| `blocksPage.ts` | 画面（Blockly は大きいので、開くときに読み込む） |

ブロックを足したら、`defs.ts`（ブロックと Python・JavaScript）、`types.ts`（型）、`typedGen.ts`（Go・C++・C#）、`toolbox.ts`（一覧）の 4 か所に書きます。Blockly 13 では、関数の引数は `getVars()` ではなく `arguments_` で読みます。

## コード辞書（src/dict）

| ファイル | 役目 |
|---|---|
| `python.ts`・`javascript.ts`・`csharp.ts`・`others.ts` | はじめからある項目（TypeScript の配列） |
| `data/*.txt` | 追加分。ふつうの文字のファイルで、項目をどんどん足せる |
| `parse.ts` | `data/*.txt` を読む。見出しが同じものは、先に書いたほうを残す |
| `index.ts` | 言語の一覧・探し方。`data/*.txt` は `?raw` で読み込む |

`data/*.txt` の書き方：

```
@ 分類
## 見出し | 探すための言葉（空白区切り） | ひとこと説明（なくてもよい）
コード（字下げはスペース 4 つ。⟨名前⟩ は Tab で順に書き換えられる場所、⟨⟩ は最後にカーソルが来る場所）
```

「;; 」で始まる行はメモで、辞書には入りません。新しい言語を足すときは、`index.ts` の `DICT_LANGUAGES` に足します。

## 変えたら確かめること

```bash
npm run typecheck
cd src-tauri && cargo check
```

手元に Rust の環境がなければ、Actions の「Check」→ Run workflow で同じ確認ができます（3〜4 分）。

## 新しい版を出す手順

1. バージョンを 3 か所で上げる：`package.json`・`src-tauri/tauri.conf.json`・`src-tauri/Cargo.toml`
2. README の「### 0.47.0：…」が並んでいる所の **いちばん上** に、新しい版の見出しと変更点を足す
3. コミットのメッセージは、いままでどおり `0.49.0: 日本語の要約` の形にする
4. main に push し、Actions の「Check」が通るのを確かめる
5. 次のどちらかでリリースを作る（Windows・Mac・Linux あわせて 10〜30 分）
   - `git tag v0.49.0 && git push origin v0.49.0`
   - Actions の「Release」→ Run workflow（タグはリリースのときに自動で作られる）
6. リリースに次のファイルがそろっているか確かめる。アプリ内の更新はこの名前で探すので、名前が変わると更新できなくなる
   - `Aizome_<版>_x64-setup.exe`（Windows）
   - `Aizome_universal.app.tar.gz`（Mac）
   - `Aizome_<版>_amd64.AppImage`（Linux）

ダウンロードページは最新のリリースを自動で読むので、作り直す必要はありません。

## リポジトリの場所や名前を変えるとき

次の 3 か所を書きかえます。

- `src-tauri/src/updater.rs` の `REPO`
- `src/ui/settingsPage.ts` のダウンロードページの URL
- `site/index.html` の `<meta name="aizome-repo">`

あわせて README の先頭にあるリンクも直します。

## 気をつけること・残っていること

- 配布版には電子署名が入っていないため、初回は Windows や Mac で確認画面が出ます。
- `src/lang` の文法は写したものなので、`@lezer/〇〇` が新しくなっても自動では入りません。ときどき、もとの変更を見てください（「言語の文法」）。
- `package-lock.json` と `Cargo.lock` をコミットしていません。ビルドのたびに依存パッケージの最新版が入るので、急に壊れたらまずここを疑ってください。
- Actions に「Node.js 20 は非推奨」「ubuntu-latest が Ubuntu 26 に移る」という注意が出ています。いまは動いていますが、いつか `actions/checkout` などの版を上げる必要があります。
