// Python の言語の仕組み（色分け・字下げ・たたむ・候補）。文法は、新しい Python を読めるように直したもの（python.grammar）を使う。
// 字下げ・候補のしかたは @codemirror/lang-python 6.2.1（MIT License, Copyright (C) 2018-2021 by Marijn Haverbeke and others）と同じ
import { parser } from "./parser";
import {
  LRLanguage,
  LanguageSupport,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
  syntaxTree,
  type TreeIndentContext,
} from "@codemirror/language";
import { completeFromList, ifNotIn, snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { IterMode, NodeWeakMap, type SyntaxNode, type SyntaxNodeRef } from "@lezer/common";
import type { Text } from "@codemirror/state";
import { t } from "../../core/i18n";

const cache = new NodeWeakMap<readonly Completion[]>();
const ScopeNodes = new Set(["Script", "Body", "FunctionDefinition", "ClassDefinition", "LambdaExpression", "ForStatement", "MatchClause"]);

type Def = (node: SyntaxNode, type: string) => void;

function defID(type: string) {
  return (node: SyntaxNodeRef, def: Def, outer: boolean) => {
    if (outer) return false;
    const id = node.node.getChild("VariableName");
    if (id) def(id, type);
    return true;
  };
}

const gatherCompletions: Record<string, (node: SyntaxNodeRef, def: Def, outer: boolean) => void | boolean> = {
  FunctionDefinition: defID("function"),
  ClassDefinition: defID("class"),
  ForStatement(node, def, outer) {
    if (outer)
      for (let child = node.node.firstChild; child; child = child.nextSibling) {
        if (child.name == "VariableName") def(child, "variable");
        else if (child.name == "in") break;
      }
  },
  ImportStatement(_node, def) {
    const { node } = _node;
    const isFrom = node.firstChild?.name == "from";
    for (let ch = node.getChild("import"); ch; ch = ch.nextSibling) {
      if (ch.name == "VariableName" && ch.nextSibling?.name != "as") def(ch, isFrom ? "variable" : "namespace");
    }
  },
  AssignStatement(node, def) {
    for (let child = node.node.firstChild; child; child = child.nextSibling) {
      if (child.name == "VariableName") def(child, "variable");
      else if (child.name == ":" || child.name == "AssignOp") break;
    }
  },
  ParamList(node, def) {
    for (let prev: SyntaxNode | null = null, child = node.node.firstChild; child; child = child.nextSibling) {
      if (child.name == "VariableName" && (!prev || !/\*|AssignOp/.test(prev.name))) def(child, "variable");
      prev = child;
    }
  },
  CapturePattern: defID("variable"),
  AsPattern: defID("variable"),
};

function getScope(doc: Text, node: SyntaxNode): readonly Completion[] {
  const cached = cache.get(node);
  if (cached) return cached;
  const completions: Completion[] = [];
  let top = true;
  const def: Def = (n, type) => completions.push({ label: doc.sliceString(n.from, n.to), type });
  node.cursor(IterMode.IncludeAnonymous).iterate((n) => {
    if (n.name) {
      const gather = Object.prototype.hasOwnProperty.call(gatherCompletions, n.name) ? gatherCompletions[n.name] : undefined;
      if ((gather && gather(n, def, top)) || (!top && ScopeNodes.has(n.name))) return false;
      top = false;
    } else if (n.to - n.from > 8192) {
      // 大きいところは、まとめて覚えておく
      for (const c of getScope(doc, n.node)) completions.push(c);
      return false;
    }
  });
  cache.set(node, completions);
  return completions;
}

const Identifier = /^[\w\xa1-\uffff][\w\d\xa1-\uffff]*$/;
const dontComplete = ["String", "FormatString", "Comment", "PropertyName"];

/** その場所から見える名前（自分で作った変数・関数・クラス・import）の候補 */
export function localCompletionSource(context: CompletionContext): CompletionResult | null {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (dontComplete.indexOf(inner.name) > -1) return null;
  const isWord = inner.name == "VariableName" || (inner.to - inner.from < 20 && Identifier.test(context.state.sliceDoc(inner.from, inner.to)));
  if (!isWord && !context.explicit) return null;
  let options: Completion[] = [];
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
    if (ScopeNodes.has(pos.name)) options = options.concat(getScope(context.state.doc, pos));
  }
  return { options, from: isWord ? inner.from : context.pos, validFor: Identifier };
}

const globals: Completion[] = ["__annotations__", "__builtins__", "__debug__", "__doc__", "__import__", "__name__", "__loader__", "__package__", "__spec__", "False", "None", "True"]
  .map((n) => ({ label: n, type: "constant" }))
  .concat(
    [
      "ArithmeticError", "AssertionError", "AttributeError", "BaseException", "BaseExceptionGroup", "BlockingIOError",
      "BrokenPipeError", "BufferError", "BytesWarning", "ChildProcessError", "ConnectionAbortedError",
      "ConnectionError", "ConnectionRefusedError", "ConnectionResetError", "DeprecationWarning",
      "EOFError", "Ellipsis", "EncodingWarning", "EnvironmentError", "Exception", "ExceptionGroup", "FileExistsError",
      "FileNotFoundError", "FloatingPointError", "FutureWarning", "GeneratorExit", "IOError",
      "ImportError", "ImportWarning", "IndentationError", "IndexError", "InterruptedError",
      "IsADirectoryError", "KeyError", "KeyboardInterrupt", "LookupError", "MemoryError",
      "ModuleNotFoundError", "NameError", "NotADirectoryError", "NotImplemented", "NotImplementedError",
      "OSError", "OverflowError", "PendingDeprecationWarning", "PermissionError", "ProcessLookupError", "PythonFinalizationError",
      "RecursionError", "ReferenceError", "ResourceWarning", "RuntimeError", "RuntimeWarning",
      "StopAsyncIteration", "StopIteration", "SyntaxError", "SyntaxWarning", "SystemError",
      "SystemExit", "TabError", "TimeoutError", "TypeError", "UnboundLocalError", "UnicodeDecodeError",
      "UnicodeEncodeError", "UnicodeError", "UnicodeTranslateError", "UnicodeWarning", "UserWarning",
      "ValueError", "Warning", "ZeroDivisionError",
    ].map((n) => ({ label: n, type: "type" })),
  )
  .concat(
    ["bool", "bytearray", "bytes", "classmethod", "complex", "float", "frozenset", "int", "list", "map", "memoryview", "object", "range", "set", "staticmethod", "str", "super", "tuple", "type"].map(
      (n) => ({ label: n, type: "class" }),
    ),
  )
  .concat(
    [
      "abs", "aiter", "all", "anext", "any", "ascii", "bin", "breakpoint", "callable", "chr",
      "compile", "delattr", "dict", "dir", "divmod", "enumerate", "eval", "exec", "exit", "filter",
      "format", "getattr", "globals", "hasattr", "hash", "help", "hex", "id", "input", "isinstance",
      "issubclass", "iter", "len", "license", "locals", "max", "min", "next", "oct", "open",
      "ord", "pow", "print", "property", "quit", "repr", "reversed", "round", "setattr", "slice",
      "sorted", "sum", "vars", "zip",
    ].map((n) => ({ label: n, type: "function" })),
  );

/** Python のひな形（説明は日本語） */
function snippets(): Completion[] {
  const s = (tpl: string, label: string, key: string) => snippetCompletion(tpl, { label, detail: t(`pysnip.${key}`), type: "keyword" });
  return [
    s("def ${name}(${params}):\n\t${}", "def", "def"),
    s("for ${name} in ${collection}:\n\t${}", "for", "for"),
    s("while ${}:\n\t${}", "while", "while"),
    s("try:\n\t${}\nexcept ${error}:\n\t${}", "try", "try"),
    s("if ${}:\n\t\n", "if", "if"),
    s("if ${}:\n\t${}\nelse:\n\t${}", "if", "ifElse"),
    s("class ${name}:\n\tdef __init__(self, ${params}):\n\t\t\t${}", "class", "class"),
    s("import ${module}", "import", "import"),
    s("from ${module} import ${names}", "from", "from"),
    s("match ${subject}:\n\tcase ${pattern}:\n\t\t${}\n\tcase _:\n\t\t${}", "match", "match"),
  ];
}

/** 組みこみの名前とひな形の候補 */
export const globalCompletion = ifNotIn(dontComplete, (context) => completeFromList(globals.concat(snippets()))(context));

function innerBody(context: TreeIndentContext) {
  let { node, pos } = context;
  const lineIndent = context.lineIndent(pos, -1);
  let found: SyntaxNode | null = null;
  for (;;) {
    const before = node.childBefore(pos);
    if (!before) break;
    else if (before.name == "Comment") pos = before.from;
    else if (before.name == "Body" || before.name == "MatchBody") {
      if (context.baseIndentFor(before) + context.unit <= lineIndent) found = before;
      node = before;
    } else if (before.name == "MatchClause") node = before;
    else if (before.type.is("Statement")) node = before;
    else break;
  }
  return found;
}

function indentBody(context: TreeIndentContext, node: SyntaxNode) {
  const base = context.baseIndentFor(node);
  const line = context.lineAt(context.pos, -1);
  const to = line.from + line.text.length;
  // ブロックの終わりの、字下げを戻した空の行は数えない
  if (/^\s*($|#)/.test(line.text) && context.node.to < to + 100 && !/\S/.test(context.state.sliceDoc(to, context.node.to)) && context.lineIndent(context.pos, -1) <= base) return null;
  // else: などが、ブロックより深いところにあるときは、ひとつ外にまかせる
  if (/^\s*(else:|elif |except |finally:|case\s+[^=:]+:)/.test(context.textAfter) && context.lineIndent(context.pos, -1) > base) return null;
  return base + context.unit;
}

export const pythonLanguage = LRLanguage.define({
  name: "python",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        Body: (context) => {
          const body = (/^\s*(#|$)/.test(context.textAfter) && innerBody(context)) || context.node;
          return indentBody(context, body) ?? context.continue();
        },
        MatchBody: (context) => {
          const inner = innerBody(context);
          return indentBody(context, inner || context.node) ?? context.continue();
        },
        IfStatement: (cx) => (/^\s*(else:|elif )/.test(cx.textAfter) ? cx.baseIndent : cx.continue()),
        "ForStatement WhileStatement": (cx) => (/^\s*else:/.test(cx.textAfter) ? cx.baseIndent : cx.continue()),
        TryStatement: (cx) => (/^\s*(except[ :*]|finally:|else:)/.test(cx.textAfter) ? cx.baseIndent : cx.continue()),
        MatchStatement: (cx) => (/^\s*case /.test(cx.textAfter) ? cx.baseIndent + cx.unit : cx.continue()),
        "TupleExpression ComprehensionExpression ParamList ArgList ParenthesizedExpression": delimitedIndent({ closing: ")" }),
        "DictionaryExpression DictionaryComprehensionExpression SetExpression SetComprehensionExpression": delimitedIndent({ closing: "}" }),
        "ArrayExpression ArrayComprehensionExpression": delimitedIndent({ closing: "]" }),
        MemberExpression: (cx) => cx.baseIndent + cx.unit,
        "String FormatString": () => null,
        Script: (context) => {
          const inner = innerBody(context);
          return (inner && indentBody(context, inner)) ?? context.continue();
        },
      }),
      foldNodeProp.add({
        "ArrayExpression DictionaryExpression SetExpression TupleExpression": foldInside,
        Body: (node, state) => ({ from: node.from + 1, to: node.to - (node.to == state.doc.length ? 0 : 1) }),
        "String FormatString": (node, state) => ({ from: state.doc.lineAt(node.from).to, to: node.to }),
      }),
    ],
  }),
  languageData: {
    closeBrackets: {
      brackets: ["(", "[", "{", "'", '"', "'''", '"""'],
      // t"…"（Python 3.14 のテンプレート文字列）も
      stringPrefixes: ["f", "fr", "rf", "r", "u", "b", "br", "rb", "t", "tr", "rt", "F", "FR", "RF", "R", "U", "B", "BR", "RB", "T", "TR", "RT"],
    },
    commentTokens: { line: "#" },
    // この入力で字下げを直す
    indentOnInput: /^\s*([\}\]\)]|else:|elif |except |finally:|case\s+[^:]*:?)$/,
  },
});

export function python(): LanguageSupport {
  return new LanguageSupport(pythonLanguage, [pythonLanguage.data.of({ autocomplete: localCompletionSource }), pythonLanguage.data.of({ autocomplete: globalCompletion })]);
}
