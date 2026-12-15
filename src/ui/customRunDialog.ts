// 「コマンドで実行」のダイアログ：コマンドを書いて Enter。下に、何が起きるか（準備・足すもの・続けて実行するもの）を出す
import { h } from "../core/dom";
import { t } from "../core/i18n";
import { modal } from "./dialog";

export interface CustomRunChoice {
  line: string;
  autoRun: boolean;
  autoFix: boolean;
}

export interface CustomRunDialogOpts {
  fileName: string;
  folder: string;
  initial: string;
  recent: string[];
  autoRun: boolean;
  autoFix: boolean;
  /** 入力に合わせて、下に出す説明（1 行ずつ。道具を探すので、あとから届いてもよい） */
  describe: (line: string, autoRun: boolean, autoFix: boolean) => string[] | Promise<string[]>;
}

export function customRunDialog(o: CustomRunDialogOpts): Promise<CustomRunChoice | null> {
  return modal<CustomRunChoice | null>((close) => {
    const listId = `customrun-list-${Date.now()}`;
    const input = h("input", {
      class: "text-input mono customrun-input",
      type: "text",
      value: o.initial,
      placeholder: t("customRun.placeholder"),
      spellcheck: "false",
      autocomplete: "off",
      list: listId,
      "aria-label": t("customRun.title"),
    }) as HTMLInputElement;
    const list = h("datalist", { id: listId }, ...o.recent.map((r) => h("option", { value: r })));
    const check = (label: string, on: boolean) => {
      const box = h("input", { type: "checkbox" }) as HTMLInputElement;
      box.checked = on;
      return { box, row: h("label", { class: "customrun-check" }, box, h("span", {}, label)) };
    };
    const run = check(t("customRun.autoRun"), o.autoRun);
    const fix = check(t("customRun.autoFix"), o.autoFix);
    const preview = h("ul", { class: "customrun-preview", "aria-live": "polite" });
    // 説明は道具を探してから届くので、いちばん新しい入力の分だけ出す
    let seq = 0;
    const update = () => {
      const mine = ++seq;
      void Promise.resolve(o.describe(input.value, run.box.checked, fix.box.checked))
        .then((lines) => {
          if (mine === seq) preview.replaceChildren(...lines.map((line) => h("li", {}, line)));
        })
        .catch(() => {});
    };
    input.addEventListener("input", update);
    run.box.addEventListener("change", update);
    fix.box.addEventListener("change", update);
    const submit = () => {
      const line = input.value.trim();
      if (!line) return;
      close({ line, autoRun: run.box.checked, autoFix: fix.box.checked });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    update();
    requestAnimationFrame(() => input.select());
    return {
      body: [
        h("h2", { class: "modal-title" }, t("customRun.title")),
        h("p", { class: "modal-text customrun-where" }, t("customRun.where", { folder: o.folder, file: o.fileName })),
        input,
        list,
        preview,
        h("div", { class: "customrun-checks" }, run.row, fix.row),
        h("p", { class: "customrun-hint" }, t("customRun.hint")),
        h(
          "div",
          { class: "modal-actions" },
          h("button", { class: "btn plain", onclick: () => close(null) }, t("common.cancel")),
          h("button", { class: "btn primary", onclick: submit }, t("customRun.run")),
        ),
      ],
      initialFocus: input,
    };
  }, null);
}
