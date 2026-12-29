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
import { compileDiagram, scopedDirection } from "./layout";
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
test("state loop follows a clockwise rectangle in every layout", async () => {
  const v = editor();
  snippets.loop(v, null, 0, 0);
  for (const label of ["Calibrate", "Takeoff", "Land", "Hover"]) {
    expect(nextSnippetField(v)).toBe(true);
    const { from, to } = v.state.selection.main;
    expect(v.state.sliceDoc(from, to)).toBe(label);
  }
  const d = new D2();
  try {
    for (const layout of ["dagre", "elk", "tala"] as const) {
      const svg = await d.renderSVG(v.state.doc.toString(), { layout });
      expect(svg).not.toMatch(/>loop</);
      expect(svg).toMatch(
        /<rect [^>]*rx="12"[^>]*stroke="transparent"[^>]*fill="transparent"[^>]*stroke-width:2;/,
      );
      for (const label of ["Calibrate", "Takeoff", "Land", "Hover"])
        expect(svg).toContain(`>${label}<`);
      const arrows = [...svg.matchAll(/<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+)"/g)];
      expect(arrows.map(([, x, y, endX, endY]) => [
        Math.sign(Number(endX) - Number(x)),
        Math.sign(Number(endY) - Number(y)),
      ])).toEqual([[1, 0], [0, 1], [-1, 0], [0, -1]]);
    }
  } finally {
    await d.dispose();
  }
});

test("directional sections render vertically while the diagram flows right", async () => {
  const v = editor();
  snippets.directionalSection(v, null, 0, 0);
  const source = `direction: right\n${v.state.doc.toString()}\nsection.B -> C`;
  const d = new D2();
  try {
    for (const layout of [undefined, "dagre", "elk", "tala"] as const) {
      const result = await compileDiagram(d, source, layout);
      expect(scopedDirection(result)).toBe(true);
      const shape = (id: string) => result.diagram.shapes!.find((s) => s.id === id)!;
      const a = shape("section.A"), b = shape("section.B"), c = shape("C");
      expect(b.pos.y).toBeGreaterThan(a.pos.y + a.height);
      expect(c.pos.x).toBeGreaterThan(b.pos.x + b.width);
      expect(Math.abs((a.pos.x + a.width / 2) - (b.pos.x + b.width / 2))).toBeLessThan(2);
      expect(Math.abs((b.pos.y + b.height / 2) - (c.pos.y + c.height / 2))).toBeLessThan(2);
    }
    const rootOnly = await compileDiagram(d, 'direction: down\nA -> B\nnote: "direction: right"');
    expect(scopedDirection(rootOnly)).toBe(false);
  } finally {
    await d.dispose();
  }
});
