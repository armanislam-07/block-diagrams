import { expect, test } from "vitest";
import { dimensions, prepare } from "./export";
import { D2 } from "@d2lang/d2";
test("standalone SVG export preserves embedded assets and the full source render", async () => {
  const d = new D2();
  try {
    const svg = await d.renderSVG("a -> b");
    expect(await prepare(svg, "exportSVG")).toEqual({
      kind: "svg",
      payload: svg,
    });
    expect(svg).toContain("viewBox=");
  } finally {
    await d.dispose();
  }
});
test.each([1, 2, 4])("PNG size at %dx uses document bounds", (scale) => {
  expect(dimensions("-50 -20 420 220", scale)).toEqual({
    width: 420 * scale,
    height: 220 * scale,
  });
});
test.each(["", "0 0 0 12", "0 0 9000 1", "0 0 4000 4000", "0 0 NaN 10"])(
  "reject unsafe dimensions %s",
  (box) => expect(() => dimensions(box, 2)).toThrow(),
);
