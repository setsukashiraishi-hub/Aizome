// Prettier（いちばんよく使われる整形の道具）で、JavaScript・TypeScript・HTML・CSS・JSON・Markdown・YAML を整える。
// アプリの中に入っているので、Node.js や npm がなくても使える。使うときにだけ読みこむ（起動を重くしない）
import type { Plugin } from "prettier";

const LANGS: Record<string, { parser: string; plugins: string[] }> = {
  ".js": { parser: "babel", plugins: ["babel", "estree"] },
  ".mjs": { parser: "babel", plugins: ["babel", "estree"] },
  ".cjs": { parser: "babel", plugins: ["babel", "estree"] },
  ".jsx": { parser: "babel", plugins: ["babel", "estree"] },
  ".ts": { parser: "typescript", plugins: ["typescript", "estree"] },
  ".mts": { parser: "typescript", plugins: ["typescript", "estree"] },
  ".cts": { parser: "typescript", plugins: ["typescript", "estree"] },
  ".tsx": { parser: "typescript", plugins: ["typescript", "estree"] },
  ".jsonc": { parser: "jsonc", plugins: ["babel", "estree"] },
  ".html": { parser: "html", plugins: ["html", "postcss", "babel", "estree"] },
  ".htm": { parser: "html", plugins: ["html", "postcss", "babel", "estree"] },
  ".vue": { parser: "vue", plugins: ["html", "postcss", "babel", "estree", "typescript"] },
  ".css": { parser: "css", plugins: ["postcss"] },
  ".scss": { parser: "scss", plugins: ["postcss"] },
  ".less": { parser: "less", plugins: ["postcss"] },
  ".md": { parser: "markdown", plugins: ["markdown"] },
  ".markdown": { parser: "markdown", plugins: ["markdown"] },
  ".yaml": { parser: "yaml", plugins: ["yaml"] },
  ".yml": { parser: "yaml", plugins: ["yaml"] },
};

/** Prettier で整えられる拡張子か */
export function prettierCan(ext: string): boolean {
  return ext.toLowerCase() in LANGS;
}

async function plugin(name: string): Promise<Plugin> {
  switch (name) {
    case "babel":
      return (await import("prettier/plugins/babel")) as unknown as Plugin;
    case "estree":
      return (await import("prettier/plugins/estree")) as unknown as Plugin;
    case "typescript":
      return (await import("prettier/plugins/typescript")) as unknown as Plugin;
    case "html":
      return (await import("prettier/plugins/html")) as unknown as Plugin;
    case "postcss":
      return (await import("prettier/plugins/postcss")) as unknown as Plugin;
    case "markdown":
      return (await import("prettier/plugins/markdown")) as unknown as Plugin;
    default:
      return (await import("prettier/plugins/yaml")) as unknown as Plugin;
  }
}

export class PrettierError extends Error {
  constructor(
    message: string,
    /** まちがいの行（わかれば） */
    readonly line: number | null,
  ) {
    super(message);
  }
}

/** 整えた文字（整えられない拡張子なら null。文法のまちがいがあれば PrettierError） */
export async function prettierFormat(text: string, ext: string, tabWidth: number, useTabs = false): Promise<string | null> {
  const lang = LANGS[ext.toLowerCase()];
  if (!lang) return null;
  const prettier = await import("prettier/standalone");
  const plugins = await Promise.all(lang.plugins.map(plugin));
  try {
    return await prettier.format(text, {
      parser: lang.parser,
      plugins,
      tabWidth,
      useTabs,
      printWidth: 100,
      endOfLine: "lf",
      // 日本語の文章（Markdown）は、勝手に折り返さない
      proseWrap: "preserve",
    });
  } catch (e) {
    const err = e as { message?: string; loc?: { start?: { line?: number } } };
    const first = String(err.message ?? e).split("\n")[0].replace(/\s*\(\d+:\d+\)\s*$/, "");
    throw new PrettierError(first, err.loc?.start?.line ?? null);
  }
}
