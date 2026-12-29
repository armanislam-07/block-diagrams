import { D2 } from "@d2lang/d2";
import { test, expect, afterAll } from "vitest";
import { applyFonts, readStyle, styleEdit, themeEdit, themes } from "./appearance";
import { rewrite, type Sheet } from "./drawing";
const d = new D2();
afterAll(() => d.dispose());
async function compile(source: string): Promise<Sheet> {
  return {
    source,
    box: "",
    regions: [],
    result: await d.compile(source, { layout: "tala" }),
  };
}
test("apply multi-selection to nested blocks, preserve comments, edges and pins", async () => {
  const input = await compile(
    "# keep\na: {x: X {style.fill: red}}\nb: {x: X}\na.x -> b.x\nc: C {left: 20; top: 40}",
  );
  const patch = {
    fill: "#aabbcc",
    stroke: "#111111",
    "font-color": "#222222",
    "font-size": 22,
    font: "mono",
    italic: true,
    shadow: true,
    underline: true,
    bold: false,
    "stroke-width": 3,
    "border-radius": 8,
    opacity: 0.7,
  };
  const updated = await compile(
    rewrite(input, styleEdit(["a.x", "b.x"], patch)),
  );
  for (const id of ["a.x", "b.x"])
    expect(readStyle(updated, id)).toEqual(patch);
  expect(updated.source).toContain("# keep");
  expect(updated.source).toContain("a.x -> b.x");
  expect(updated.source).toContain("left: 20; top: 40");
  expect(updated.source).not.toContain("a.x.style.fill:");
  expect(rewrite(updated, styleEdit(["a.x", "b.x"], patch))).toEqual(
    updated.source,
  );
});
test("copy resolved theme colors and typography without changing size or label", async () => {
  const s = await compile("box: First\ntarget1: Second {width: 200}");
  const style = readStyle(s, "box")!;
  expect(style.fill).toMatch(/^#/);
  const output = await compile(rewrite(s, styleEdit(["target1"], style)));
  expect(readStyle(output, "target1")).toEqual(style);
  expect(
    output.result?.diagram.shapes?.find((b) => b.id === "target1"),
  ).toMatchObject({ label: "Second", width: 200 });
});
test("theme selection updates nested source and persists through SVG rendering", async () => {
  const original = await compile("vars: {d2-config: {theme: 0}}\na -> b");
  for (const id of Object.keys(themes).map(Number)) {
    const s = await compile(rewrite(original, themeEdit(id)));
    expect(s.result?.renderOptions.themeID).toBe(id);
    expect(s.source).toBe("vars: {d2-config: {theme: " + id + "}}\na -> b");
    expect(
      await d.render(s.result!.diagram, s.result!.renderOptions),
    ).toContain("<svg");
  }
});
test("installed fonts survive recompilation and preserve existing classes", async () => {
  let sheet = await compile("a.class: [blue; big]\na -> b");
  for (const font of ["Times New Roman", "游明朝", "mono", "Arial", "default"]) {
    sheet = await compile(rewrite(sheet, styleEdit(["a", "b"], {font})));
    for (const id of ["a","b"]) expect(readStyle(sheet,id)?.font).toBe(font);
    const {diagram, renderOptions} = sheet.result!;
    expect(diagram.shapes?.find(s => s.id === "a")?.classes?.slice(0,2)).toEqual(["blue","big"]);
    const svg = applyFonts(await d.render(diagram,renderOptions), diagram.shapes ?? []);
    expect(svg.includes("g.bdfont-")).toBe(!["default","mono"].includes(font));
  }
});
