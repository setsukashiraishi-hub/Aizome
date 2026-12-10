// C# を「プロジェクト」として動かすための小さな .csproj を作る。
// dotnet run ファイル.cs は .NET 10 より前の SDK では「実行するプロジェクトが見つかりません」になり、
// Windows フォーム（System.Windows.Forms）や WPF は、そのままでは部品が見つからない。
// そこで ~/.aizome/cs-run/ に、そのファイルだけを入れたプロジェクトを作って dotnet run --project で動かす。
// ファイルは元の場所のまま読ませるので、エラーの場所（ファイル名・行番号）は自分のファイルのまま出る。

export interface CsKind {
  winforms: boolean;
  wpf: boolean;
}

/** 画面を出すプログラム（Windows フォーム・WPF）かどうか */
export function csKind(src: string): CsKind {
  const winforms = /\bSystem\.Windows\.Forms\b/.test(src);
  const wpf = !winforms && /\busing\s+System\.Windows\s*;|\bSystem\.Windows\.(Controls|Media|Shapes|Markup)\b/.test(src);
  return { winforms, wpf };
}

/** .NET 10 のファイルのままの書き方（#:package など）を使っているときは、プロジェクトにしない */
export function usesFileDirectives(src: string): boolean {
  return /^#:/m.test(src);
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** そのファイルだけを入れた .csproj の中身 */
export function csProjectXml(file: string, name: string, kind: CsKind): string {
  const gui = kind.winforms || kind.wpf;
  // 入っている SDK に合った版（net8.0・net9.0・net10.0 …）を自動で使う
  const tfm = `net$(BundledNETCoreAppTargetFrameworkVersion)${gui ? "-windows" : ""}`;
  const asm = name.replace(/[^\w]/g, "_") || "App";
  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>${gui ? "WinExe" : "Exe"}</OutputType>
    <TargetFramework>${tfm}</TargetFramework>
${kind.winforms ? "    <UseWindowsForms>true</UseWindowsForms>\n" : ""}${kind.wpf ? "    <UseWPF>true</UseWPF>\n" : ""}    <!-- 画面のプログラムは自分で using を書くことが多いので、自動の using はつけない（Timer などの名前がぶつかるため） -->
    <ImplicitUsings>${gui ? "disable" : "enable"}</ImplicitUsings>
    <Nullable>disable</Nullable>
    <EnableDefaultItems>false</EnableDefaultItems>
    <AssemblyName>${xml(asm)}</AssemblyName>
    <RootNamespace>${xml(asm)}</RootNamespace>
    <SatelliteResourceLanguages>ja</SatelliteResourceLanguages>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include="${xml(file)}" />
  </ItemGroup>
</Project>
`;
}

/** ファイルの場所から、いつも同じフォルダ名を作る（2 回目からはビルドが速い） */
export function csProjectDirName(file: string, stem: string): string {
  let h = 5381;
  for (let i = 0; i < file.length; i++) h = ((h * 33) ^ file.charCodeAt(i)) >>> 0;
  return `${stem.replace(/[^\w.-]/g, "_") || "app"}-${h.toString(36)}`;
}
