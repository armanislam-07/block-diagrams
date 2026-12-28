import { D2 } from "@d2lang/d2";
import { afterAll, test, expect } from "vitest";
import {
  shapes,
  rewrite,
  nextId,
  pinned,
  projection,
  preserve,
  type Sheet,
} from "./drawing";
import { bindings } from "./model";
const d = new D2();
afterAll(() => d.dispose());
const empty: Sheet = {
  source: "",
  result: null,
  box: "0 0 640 480",
  regions: [],
};
async function sheet(source: string) {
  return {
    ...empty,
    source,
    result: await d.compile(source, { layout: "tala" }),
  };
}
const box = { x: 120, y: 160, width: 140, height: 80 };
test.each(Object.values(shapes))("create and pin %s", async (shape) => {
  const id = nextId(shape, []);
  const source = rewrite(empty, {
    kind: "create",
    id,
    shape,
    box,
    label: 'A "quoted" # name',
  });
  const { result } = await sheet(source);
  expect(pinned(result)).toBe(true);
  expect(result.diagram.shapes?.[0]).toMatchObject({
    pos: { x: 120, y: 160 },
    label: 'A "quoted" # name',
    width: 140,
    height: 80,
  });
});
test("move, resize, label, connect and release without losing code", async () => {
  const original = "# A note\na: First\nb: Second\n";
  let state = await sheet(original);
  expect(pinned(state.result)).toBe(false);
  state = await sheet(rewrite(state, { kind: "move", id: "a", box }));
  expect(state.result.diagram.shapes?.find((s) => s.id === "a")?.pos).toEqual({
    x: 120,
    y: 160,
  });
  state = await sheet(
    rewrite(state, { kind: "move", id: "a", box: { ...box, x: 300 } }),
  );
  expect(state.source.match(/left:/g)).toHaveLength(1);
  state = await sheet(rewrite(state, { kind: "resize", id: "a", box }));
  state = await sheet(
    rewrite(state, { kind: "rename", id: "a", label: "Node A" }),
  );
  state = await sheet(rewrite(state, { kind: "connect", id: "a", to: "b" }));
  expect(state.result.diagram.shapes?.find((s) => s.id === "a")).toMatchObject({
    width: 140,
    height: 80,
    label: "Node A",
  });
  expect(state.result.diagram.connections).toHaveLength(1);
  state = await sheet(rewrite(state, { kind: "unpin", id: "a" }));
  expect(state.source.startsWith('# A note\na: "Node A"\nb: Second\n')).toBe(
    true,
  );
  expect(pinned(state.result)).toBe(false);
  state = await sheet(rewrite(state, { kind: "remove", id: "a" }));
  expect(state.result.diagram.shapes?.map((s) => s.id)).toEqual(["b"]);
});
test("inline positions, implicit neighbors and unsafe deletes", async () => {
  const s = await sheet("a: {left: 40; top: 20; shape: diamond}\na -> b");
  expect(
    pinned((await sheet(rewrite(s, { kind: "unpin", id: "a" }))).result),
  ).toBe(false);
  expect(rewrite(s, { kind: "remove", id: "a" }).trim()).toBe("b");
  const chain = await sheet("a -> b -> c");
  expect(() => rewrite(chain, { kind: "remove", id: "b" })).toThrow();
});
test("camera remains stable when D2 changes the crop", () => {
  const old = "0 0 600 400",
    next = "900 800 325 270",
    camera = { x: 120, y: -40, z: 1.5 };
  const updated = preserve(old, next, 600, 400, camera);
  for (const key of ["x", "y", "scale"] as const)
    expect(projection(next, 600, 400, updated)[key]).toBeCloseTo(
      projection(old, 600, 400, camera)[key],
    );
});
test("drawing shortcuts can be reassigned and reject collisions", () => {
  expect(bindings('{"rect":"q"}').rect).toBe("q");
  expect(() => bindings('{"rect":"d"}')).toThrow();
  expect(nextId("rectangle", ["Block1", "block2"])).toBe("block3");
});
import { rebase } from "./drawing";
test("dragging past zero preserves relative coordinates and leaves source comments alone", async () => {
  const original = await sheet(
    "# test\na: {left: 10; top: 20}\nb: {left: 500; top: 40}",
  );
  const { edit, shift } = rebase({
    kind: "move",
    id: "a",
    box: { ...box, x: -100, y: 25 },
  });
  const next = await sheet(rewrite(original, edit, shift));
  const [a, b] = next.result.diagram.shapes!;
  expect(b.pos!.x - a.pos!.x).toBe(600);
  expect(next.source.startsWith("# test")).toBe(true);
});
test("renaming a drawn block edits the label in place", async () => {
  const original = await sheet('box1: "Old" {left: 20; top: 30}\nbox1 -> b');
  const next = rewrite(original, { kind: "rename", id: "box1", label: "New" });
  expect(next).toBe('box1: "New" {left: 20; top: 30}\nbox1 -> b');
});
