import { test, expect } from "vitest";
import { D2 } from "@d2lang/d2";
import { groupID, sourceIndex, moved } from "./navigation";
test("resolve qualified declarations and implicit references across engines", async () => {
  const d = new D2();
  try {
    const source =
      'one: {\r\n x: Same\r\n}\r\ntwo: { x: Same }\r\n🔥 -> café -> "a.b"\r\ncafé: Label\r\n"my block": Hello\r\n';
    for (const layout of ["dagre", "elk", "tala"] as const) {
      const result = await d.compile(source, { layout });
      const svg = await d.render(result.diagram, result.renderOptions);
      const groups = Array.from(svg.matchAll(/<g class="([^"]+)"/g), (m) =>
        groupID(m[1]),
      );
      const index = sourceIndex(source, result);
      for (const [id, key, offset] of [
        ["one.x", "x", source.indexOf("x")],
        ["two.x", "x", source.lastIndexOf("x")],
        ["🔥", "🔥", source.indexOf("🔥")],
        ["café", "café", source.lastIndexOf("café")],
        ['"a.b"', '"a.b"', source.indexOf('"a.b"')],
        ["my block", '"my block"', source.indexOf('"my block"')],
      ] as const) {
        expect(groups).toContain(id);
        expect(index.get(id)).toEqual({
          from: offset,
          to: offset + key.length,
        });
      }
    }
  } finally {
    await d.dispose();
  }
});
test("distinguish pointer jitter from drag", () => {
  expect(moved(2, 2)).toBe(false);
  expect(moved(3, 4)).toBe(true);
});
import { hit } from "./navigation";
test("hit testing accounts for pan, zoom, letterboxing and nested blocks", () => {
  const bounds = { left: 50, top: 20, width: 400, height: 200 };
  const parent = { id: "a", x: 0, y: 0, width: 80, height: 80 };
  const child = { id: "a.x", x: 10, y: 10, width: 10, height: 10 };
  const frame = { box: "-10 -10 100 100", regions: [parent, child] };
  expect(hit(frame, bounds, 200, 70)).toBe(child);
  expect(hit(frame, bounds, 250, 120)).toBe(parent);
  expect(hit(null, bounds, 200, 70)).toBeUndefined();
  expect(hit(frame, bounds, 55, 100)).toBeUndefined();
});
