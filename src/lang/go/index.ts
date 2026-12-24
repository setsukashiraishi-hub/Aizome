// Go の言語の仕組み（色分け・字下げ・たたむ・候補）。文法は、新しい Go を読めるように直したもの（go.grammar）を使う。
// 字下げ・候補のしかたは @codemirror/lang-go（MIT License, Copyright (C) 2018-2021 by Marijn Haverbeke and others）と同じ
import { parser } from "./parser";
import {
  LRLanguage,
  LanguageSupport,
  continuedIndent,
  delimitedIndent,
  flatIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
  syntaxTree,
} from "@codemirror/language";
import { completeFromList, ifNotIn, snippetCompletion, type Completion, type CompletionSource } from "@codemirror/autocomplete";
import { IterMode, NodeWeakMap, type SyntaxNode, type SyntaxNodeRef } from "@lezer/common";
import type { Text } from "@codemirror/state";
import { t } from "../../core/i18n";

/** Go のひな形（説明は日本語） */
function snippets(): Completion[] {
  const s = (tpl: string, label: string, key: string) => snippetCompletion(tpl, { label, detail: t(`gosnip.${key}`), type: "keyword" });
  return [
    s("func ${name}(${params}) ${type} {\n\t${}\n}", "func", "func"),
    s("func (${receiver}) ${name}(${params}) ${type} {\n\t${}\n}", "func", "method"),
    s("var ${name} = ${value}", "var", "var"),
    s("type ${name} ${type}", "type", "type"),
    s("const ${name} = ${value}", "const", "const"),
    s("type ${name} = ${type}", "type", "alias"),
    s("for ${i} := 0; ${i} < ${n}; ${i}++ {\n\t${}\n}", "for", "loop"),
    s("for ${i} := range ${n} {\n\t${}\n}", "for", "rangeInt"),
    s("for ${i}, ${v} := range ${items} {\n\t${}\n}", "for", "range"),
    s("for range ${n} {\n\t${}\n}", "for", "times"),
    s("func ${Name}(${params}) iter.Seq[${T}] {\n\treturn func(yield func(${T}) bool) {\n\t\tfor _, ${v} := range ${items} {\n\t\t\tif !yield(${v}) {\n\t\t\t\treturn\n\t\t\t}\n\t\t}\n\t}\n}", "iter", "iter"),
    s("select {\n\t${}\n}", "select", "select"),
    s("case ${}:\n${}", "case", "case"),
    s("switch ${} {\n\t${}\n}", "switch", "switch"),
    s("switch ${v} := ${x}.(type) {\n\t${}\n}", "switch", "typeSwitch"),
    s("if ${} {\n\t${}\n}", "if", "if"),
    s("if ${} {\n\t${}\n} else {\n\t${}\n}", "if", "ifElse"),
    s("if err != nil {\n\t${return err}\n}", "iferr", "ifErr"),
    s('import ${name} "${module}"\n${}', "import", "import"),
  ];
}

const cache = new NodeWeakMap<readonly Completion[]>();
const ScopeNodes = new Set(["SourceFile", "Block", "FunctionDecl", "MethodDecl", "FunctionLiteral", "ForStatement", "SwitchStatement", "TypeSwitchStatement", "IfStatement"]);

function defIDs(type: string, spec?: string) {
  return (node: SyntaxNodeRef, def: (node: SyntaxNode, type: string) => void) => {
    outer: for (let cur = node.node.firstChild, depth = 0, parent: SyntaxNode | null = null; ; ) {
      while (!cur) {
        if (!depth) break outer;
        depth--;
        cur = parent!.nextSibling;
        parent = parent!.parent;
      }
      if ((spec && cur.name === spec) || cur.name === "SpecList") {
        depth++;
        parent = cur;
        cur = cur.firstChild;
      } else {
        if (cur.name === "DefName") def(cur, type);
        cur = cur.nextSibling;
      }
    }
    return true;
  };
}

const gatherCompletions: Record<string, (node: SyntaxNodeRef, def: (node: SyntaxNode, type: string) => void) => boolean> = {
  FunctionDecl: defIDs("function"),
  VarDecl: defIDs("var", "VarSpec"),
  ConstDecl: defIDs("constant", "ConstSpec"),
  TypeDecl: defIDs("type", "TypeSpec"),
  ImportDecl: defIDs("constant", "ImportSpec"),
  Parameter: defIDs("var"),
};

function getScope(doc: Text, node: SyntaxNode): readonly Completion[] {
  const cached = cache.get(node);
  if (cached) return cached;
  const completions: Completion[] = [];
  let top = true;
  const def = (n: SyntaxNode, type: string) => completions.push({ label: doc.sliceString(n.from, n.to), type });
  node.cursor(IterMode.IncludeAnonymous).iterate((n) => {
    if (top) {
      top = false;
    } else if (n.name) {
      const gather = gatherCompletions[n.name];
      if ((gather && gather(n, def)) || ScopeNodes.has(n.name)) return false;
    } else if (n.to - n.from > 8192) {
      // 大きなところは、中を別に覚えておく
      for (const c of getScope(doc, n.node)) completions.push(c);
      return false;
    }
    return undefined;
  });
  cache.set(node, completions);
  return completions;
}

const Identifier = /^[\w$\xa1-\uffff][\w$\d\xa1-\uffff]*$/;
const dontComplete = ["String", "LineComment", "BlockComment", "DefName", "LabelName", "FieldName", ".", "?."];

/** このファイルで作った名前の候補 */
export const localCompletionSource: CompletionSource = (context) => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (dontComplete.includes(inner.name)) return null;
  const isWord = inner.name === "VariableName" || (inner.to - inner.from < 20 && Identifier.test(context.state.sliceDoc(inner.from, inner.to)));
  if (!isWord && !context.explicit) return null;
  let options: Completion[] = [];
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
    if (ScopeNodes.has(pos.name)) options = options.concat(getScope(context.state.doc, pos));
  }
  return { options, from: isWord ? inner.from : context.pos, validFor: Identifier };
};

export const goLanguage = LRLanguage.define({
  name: "go",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        IfStatement: continuedIndent({ except: /^\s*({|else\b)/ }),
        LabeledStatement: flatIndent,
        "SwitchBlock SelectBlock": (context) => {
          const after = context.textAfter;
          const closed = /^\s*\}/.test(after);
          const isCase = /^\s*(case|default)\b/.test(after);
          return context.baseIndent + (closed || isCase ? 0 : context.unit);
        },
        Block: delimitedIndent({ closing: "}" }),
        BlockComment: () => null,
        Statement: continuedIndent({ except: /^{/ }),
      }),
      foldNodeProp.add({
        "Block SwitchBlock SelectBlock LiteralValue InterfaceType StructType SpecList": foldInside,
        BlockComment: (tree) => ({ from: tree.from + 2, to: tree.to - 2 }),
      }),
    ],
  }),
  languageData: {
    closeBrackets: { brackets: ["(", "[", "{", "'", '"', "`"] },
    commentTokens: { line: "//", block: { open: "/*", close: "*/" } },
    indentOnInput: /^\s*(?:case\b|default\b|\})$/,
  },
});

const keywords = "interface struct chan map package go return break continue goto fallthrough else defer range true false nil".split(" ").map((name) => ({ label: name, type: "keyword" }));

/** ひな形・キーワードの候補（言語を切りかえたときの表示の言葉に合わせて、そのたびに作る） */
const keywordSource: CompletionSource = (context) => completeFromList([...snippets(), ...keywords])(context);

export function go(): LanguageSupport {
  return new LanguageSupport(goLanguage, [goLanguage.data.of({ autocomplete: ifNotIn(dontComplete, keywordSource) }), goLanguage.data.of({ autocomplete: localCompletionSource })]);
}
