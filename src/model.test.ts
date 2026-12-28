import { test, expect } from "vitest";
import { serialize, bindings } from "./model";
import { D2 } from "@d2lang/d2";
test("preserve newlines", () =>
  expect(serialize("a\nb", "a\r\n")).toBe("a\r\nb"));
test("reject duplicate shortcuts", () =>
  expect(() => bindings('{"save":"Mod+O"}')).toThrow());
test("worker smoke", async () => {
  const d = new D2();
  try {
    for (const layout of ["dagre", "elk", "tala"] as const)
      expect(await d.renderSVG("a -> b", { layout })).toContain("<svg");
    expect((await d.validate("a\nb: {")).error_count).toBeTruthy();
  } finally {
    await d.dispose();
  }
}, 20000);
import { fit, zoom, score } from "./model";
test("zoom preserves anchor and clamps", () => {
  expect(zoom(fit, 2, 80, 20)).toEqual({ x: -80, y: -20, z: 2 });
  expect(zoom(fit, 100).z).toBe(12);
});
test("palette filters subsequences", () => {
  expect(score("Cycle Layout", "cyl")).toBeLessThan(Infinity);
  expect(score("Fit", "xy")).toBe(Infinity);
});
test("shortcuts merge defaults", () =>
  expect(bindings('{"fit":"Mod+8"}').palette).toBe("Mod+k"));
test("diagram rename shortcut can be rebound", () => {
  expect(bindings("{}").renameDiagram).toBe("F2");
  expect(bindings('{"renameDiagram":"Mod+r"}').renameDiagram).toBe("Mod+r");
  expect(() => bindings('{"save":"F2"}')).toThrow();
});
test("diagram deletion stays distinct from deleting a block", () => {
  expect(bindings("{}").deleteDiagram).toBe("Mod+Shift+Delete");
  expect(bindings('{"deleteDiagram":"mod+delete"}').deleteDiagram).toBe("Mod+Delete");
  expect(bindings("{}").remove).toBe("Delete");
});
