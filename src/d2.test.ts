import { expect, test } from "vitest";
import { EditorState, type Transaction } from "@codemirror/state";
import { history, undo, toggleLineComment } from "@codemirror/commands";
import {
  nextSnippetField,
  prevSnippetField,
  CompletionContext,
} from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { D2 } from "@d2lang/d2";
import { snippets, complete, language } from "./d2";
function editor(doc = "") {
  const v = {
    state: EditorState.create({ doc, extensions: [language, history()] }),
    dispatch(tr: Transaction) {
      v.state = tr.state;
    },
  };
  return v;
}
test("node IDs, scope and incomplete edits", () => {
  const text =
    'api: Gateway\ngroup: {\n "node.one": Label\n child.shape: cylinder\n child -> ';
  const ctx = new CompletionContext(editor(text).state, text.length, true);
  expect(complete(ctx, ["group.cached"])?.options.map((o) => o.label)).toEqual([
    "cached",
    "_.api",
    '"node.one"',
    "child",
  ]);
});
test("highlight and toggle selected lines", () => {
  const v = editor("a -> b\r\nb: {shape: diamond}\r\n# note");
  expect(syntaxTree(v.state).toString()).toMatch(/operator.*keyword.*comment/i);
  const before = v.state.doc.toString();
  v.dispatch(
    v.state.update({ selection: { anchor: 0, head: before.indexOf("#") } }),
  );
  toggleLineComment(v);
  expect(v.state.doc.toString()).toContain("# a -> b\n# b:");
  toggleLineComment(v);
  expect(v.state.doc.toString()).toBe(before);
});
test("all snippets render, navigate and undo", async () => {
  const d = new D2();
  try {
    for (const apply of Object.values(snippets)) {
      const v = editor();
      apply(v, null, 0, 0);
      const first = v.state.selection.main.from;
      expect(first).toBe(0);
      expect(await d.renderSVG(v.state.doc.toString())).toContain("<svg");
      expect(nextSnippetField(v)).toBe(true);
      expect(prevSnippetField(v)).toBe(true);
      expect(v.state.selection.main.from).toBe(first);
      undo(v);
      expect(v.state.doc.length).toBe(0);
    }
  } finally {
    await d.dispose();
  }
});
