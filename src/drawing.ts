import { fontClasses, type Appearance } from "./appearance";
import type { CompileResponse } from "@d2lang/d2";
import type { Region } from "./navigation";
import type { fit } from "./model";

export const shapes = {
  rect: "rectangle",
  diamond: "diamond",
  oval: "oval",
  databaseTool: "cylinder",
  textTool: "text",
} as const;
export const drawLabels: Record<string, string> = {
  select: "Select",
  rect: "Rectangle",
  diamond: "Diamond",
  oval: "Ellipse",
  databaseTool: "Database",
  textTool: "Text",
  connect: "Connect",
  rename: "Rename",
  remove: "Delete block",
  unpin: "Auto position",
  snap: "Snap to grid",
  browse: "Browse",
  undoEdit: "Undo",
  redoEdit: "Redo",
};
export const drawKeys: Record<string, string> = {
  select: "v",
  rect: "r",
  diamond: "d",
  oval: "o",
  databaseTool: "b",
  textTool: "t",
  connect: "c",
  rename: "Enter",
  remove: "Delete",
  unpin: "a",
  snap: "g",
  browse: "Escape",
  undoEdit: "Mod+z",
  redoEdit: "Mod+Shift+z",
};
export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
export type Edit =
  | Appearance
  | { kind: "create"; shape: string; id: string; label: string; box: Box }
  | { kind: "move" | "resize"; id: string; box: Box; anchor?: string }
  | { kind: "branch"; id: string; to: string; align: boolean }
  | { kind: "connect"; id: string; to: string }
  | { kind: "rename"; id: string; label: string }
  | { kind: "remove" | "unpin" | "translate"; id: string };
export type Sheet = {
  source: string;
  result: CompileResponse | null;
  box: string;
  regions: Region[];
};
// D2's indexed source selector distinguishes parallel connections.
export function midpoints(sheet: Sheet) {
  return (sheet.result?.diagram.connections ?? []).flatMap((edge) => {
    const [a, b] = edge.route ?? [];
    if (!edge.sourceID || edge.route.length !== 2 || !a || !b ||
        edge.srcIsConnection || edge.dstIsConnection || edge.opacity === 0 ||
        (a.x !== b.x && a.y !== b.y)) return [];
    return [{
      selector: edge.sourceID, src: edge.src, dst: edge.dst,
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      axis: a.y === b.y ? "x" as const : "y" as const,
    }];
  });
}

export function alignToEdge(box: Box, edge: ReturnType<typeof midpoints>[number]) {
  const axis = edge.axis;
  const size = axis === "x" ? box.width : box.height;
  return { ...box, [axis]: Math.round(edge[axis] - size / 2) };
}

export function pinned(result: CompileResponse) {
  return (
    result.graph.objects?.some(
      (o) =>
        o?.attributes.left?.value != null || o?.attributes.top?.value != null,
    ) ?? false
  );
}
export function nextId(shape: string, ids: string[]) {
  let n = 1;
  const base =
    shape === "rectangle" ? "block" : shape === "cylinder" ? "database" : shape;
  const taken = new Set(ids.map((x) => x.toLowerCase()));
  while (taken.has(base + n)) n++;
  return base + n;
}
export function projection(
  box: string,
  w: number,
  h: number,
  camera: typeof fit = { x: 0, y: 0, z: 1 },
) {
  const [x, y, width, height] = box.split(/[,\s]+/).map(Number);
  const scale = Math.min(w / width, h / height) * camera.z;
  return {
    scale,
    x: w / 2 + camera.x - (x + width / 2) * scale,
    y: h / 2 + camera.y - (y + height / 2) * scale,
  };
}
export function preserve(
  before: string,
  after: string,
  w: number,
  h: number,
  camera: typeof fit,
  shift: Point = { x: 0, y: 0 },
) {
  const a = projection(before, w, h, camera),
    b = projection(after, w, h);
  const z = a.scale / b.scale;
  return {
    z,
    x: a.x - shift.x * a.scale - (w / 2 + (b.x - w / 2) * z),
    y: a.y - shift.y * a.scale - (h / 2 + (b.y - h / 2) * z),
  };
}

type LabelValue = Partial<
  Record<
    "double_quoted_string" | "unquoted_string" | "single_quoted_string",
    { range: string }
  >
>;
type Entry = {
  primary?: LabelValue;
  range: string;
  key?: { range: string };
  edges?: { src?: { range: string }; dst?: { range: string } }[];
  value?: LabelValue & {
    map?: Ast;
    number?: { range: string };
    boolean?: { range: string };
  };
};
type Ast = { nodes?: { map_key?: Entry }[] };
const quote = (text: string) => JSON.stringify(text).replaceAll("$", "\\$");
const add = (source: string, lines: string[]) =>
  source +
  (source && !source.endsWith("\n") ? "\n" : "") +
  lines.join("\n") +
  "\n";
// TALA permits only nonnegative coordinates. Rebase absolute pins together.
export function rebase(edit: Edit) {
  const shift = { x: 0, y: 0 };
  if (edit.kind === "move" || edit.kind === "create") {
    for (const k of ["x", "y"] as const)
      if (edit.box[k] < 0) shift[k] = 1000 - edit.box[k];
    return {
      edit: {
        ...edit,
        box: { ...edit.box, x: edit.box.x + shift.x, y: edit.box.y + shift.y },
      },
      shift,
    };
  }
  return { edit, shift };
}
export function rewrite(
  sheet: Sheet,
  edit: Edit,
  shift: Point = { x: 0, y: 0 },
) {
  const { source, result } = sheet;
  const { id } = edit;
  if (edit.kind === "create" && (shift.x || shift.y) && result) {
    const moved = rewrite(sheet, { kind: "translate", id: "" }, shift);
    return rewrite({ ...sheet, source: moved }, edit);
  }
  if (edit.kind === "create") {
    const { x, y, width, height } = edit.box;
    return add(source, [
      id + ": " + quote(edit.label) + " {",
      "  shape: " + edit.shape,
      "  width: " + width,
      "  height: " + height,
      "  left: " + x,
      "  top: " + y,
      "}",
    ]);
  }
  if (!result) throw Error("Select a block first");
  if (edit.kind === "branch" || (edit.kind === "move" && edit.anchor)) {
    const selector = edit.kind === "branch" ? edit.to : edit.anchor;
    const edge = midpoints(sheet).find((e) => e.selector === selector);
    if (!edge || [edge.src, edge.dst].includes(id))
      throw Error("Choose a different connection.");
    const pins: string[] = [];
    // Otherwise TALA can move the target wire when the third block moves.
    for (const endpoint of [edge.src, edge.dst]) {
      const pos = result.diagram.shapes?.find((s) => s.id === endpoint)?.pos;
      const object = result.graph.objects?.find((o) => o?.id === endpoint);
      if (!pos || !object || endpoint.includes(".") || pos.x < 0 || pos.y < 0)
        throw Error("Choose a connection between top-level blocks.");
      if (!object.attributes.left)
        pins.push(endpoint + ".left: " + (Math.round(pos.x) + shift.x));
      if (!object.attributes.top)
        pins.push(endpoint + ".top: " + (Math.round(pos.y) + shift.y));
    }
    let next = source;
    if (edit.kind !== "branch") {
      next = rewrite(sheet, { ...edit, anchor: undefined }, shift);
    } else {
      const block = sheet.regions.find((r) => r.id === id);
      if (!block) throw Error("Select a block first.");
      const box = edit.align ? alignToEdge(block, edge) : block;
      if (box.x < 0 || box.y < 0) throw Error("Move the block onto the positive canvas first.");
      next = rewrite(sheet, { kind: "move", id, box });
      pins.push(id + " -> " + selector);
    }
    return pins.length ? add(next, pins) : next;
  }
  if (edit.kind === "connect") return add(source, [id + " -> " + edit.to]);
  let labelRange: string | undefined;
  const starts = [0];
  for (const m of source.matchAll(/\n/g)) starts.push(m.index + 1);
  function bounds(range: string) {
    const r = /^index,(\d+):(\d+):\d+-(\d+):(\d+):\d+$/.exec(range);
    if (!r) throw Error("Cannot safely edit this source range");
    const from = starts[+r[1]] + +r[2],
      to = starts[+r[3]] + +r[4];
    if (!(from >= 0 && to > from && to <= source.length))
      throw Error("Invalid source range");
    return { from, to };
  }
  function read(range: string) {
    const { from, to } = bounds(range);
    return source.slice(from, to);
  }
  if (edit.kind === "appearance") {
    const values = { ...edit.values };
    for (const [id, font] of Object.entries(edit.fonts ?? {})) {
      const shape = result.diagram.shapes?.find(s => s.id === id);
      const classes = fontClasses(shape?.classes ?? [], font);
      if (classes) values[id + ".class"] = classes;
    }
    const targets = new Map<string, ReturnType<typeof bounds>>();
    function scan(ast: Ast, prefix = "") {
      for (const { map_key: k } of ast.nodes ?? []) {
        if (!k?.key || k.edges?.length) continue;
        let key = prefix + read(k.key.range);
        if (key === "vars.d2-config.theme-id") key = "vars.d2-config.theme";
        if (k.value?.map) {
          scan(k.value.map, key + ".");
          continue;
        }
        if (!Object.hasOwn(values, key)) continue;
        const scalar = Object.values(k.value ?? {})[0];
        if (scalar && "range" in scalar && typeof scalar.range === "string")
        {
          const span = bounds(scalar.range);
          if (source[span.from] === "[" && source[span.to] === "]") span.to++;
          targets.set(key, span);
        }
      }
    }
    scan(result.graph.ast);
    let next = source;
    for (const [key, { from, to }] of [...targets].sort(
      (a, b) => b[1].from - a[1].from,
    )) {
      next = next.slice(0, from) + values[key] + next.slice(to);
    }
    const extra = Object.entries(values)
      .filter(([key]) => !targets.has(key))
      .map(([k, v]) => k + ": " + v);
    return extra.length ? add(next, extra) : next;
  }
  const neighbors = new Set<string>(),
    declared = new Set<string>();
  const changes: { from: number; to: number; insert: string }[] = [];
  const props: Record<string, number> =
    edit.kind === "move"
      ? { left: edit.box.x, top: edit.box.y }
      : edit.kind === "resize"
        ? { width: edit.box.width, height: edit.box.height }
        : {};
  const updated = new Set<string>();
  function remove(k: Entry) {
    let { from, to } = bounds(k.range);
    const start = source.lastIndexOf("\n", from - 1) + 1;
    if (
      !source.slice(start, from).trim() &&
      (source[to] === "\n" || to === source.length)
    ) {
      from = start;
      if (to < source.length) to++;
    } else if (source[to] === ";") to++;
    changes.push({ from, to, insert: "" });
  }
  const complex = () => {
    throw Error(
      "Edit this nested or chained declaration in D2 to preserve its other blocks.",
    );
  };
  if (
    edit.kind === "remove" &&
    result.diagram.shapes?.some((s) => s.id?.startsWith(id + "."))
  )
    complex();
  function walk(ast: Ast, prefix = "") {
    for (const { map_key: k } of ast.nodes ?? []) {
      if (!k) continue;
      const key = k.key ? prefix + read(k.key.range) : "";
      if (k.edges?.length) {
        if (
          edit.kind === "remove" &&
          k.edges.some((e) =>
            [e.src, e.dst].some((p) => p && prefix + read(p.range) === id),
          )
        ) {
          if (k.edges.length !== 1 || k.key) complex();
          for (const path of [k.edges[0].src, k.edges[0].dst])
            if (path) {
              const other = prefix + read(path.range);
              if (other !== id) neighbors.add(other);
            }
          remove(k);
        }
        continue;
      }
      if (edit.kind === "rename" && (key === id || key === id + ".label")) {
        const value = k.value?.map ? k.primary : k.value;
        const label =
          value?.double_quoted_string ??
          value?.single_quoted_string ??
          value?.unquoted_string;
        if (label) labelRange = label.range;
      }
      declared.add(key);
      if (edit.kind === "remove" && (key === id || key.startsWith(id + "."))) {
        if (k.value?.map?.nodes?.some((n) => n.map_key?.edges)) complex();
        remove(k);
        continue;
      }
      if (shift.x || shift.y) {
        const attr = key.split(".").at(-1);
        const delta = attr === "left" ? shift.x : attr === "top" ? shift.y : 0;
        if (
          delta &&
          key !== id + "." + attr &&
          result?.diagram.shapes?.some(
            (s) => s.id === key.slice(0, key.lastIndexOf(".")),
          )
        ) {
          const number = k.value?.number;
          if (!number)
            throw Error(
              "Cannot shift a computed position. Move within the positive canvas.",
            );
          changes.push({
            ...bounds(number.range),
            insert: String(Number(read(number.range)) + delta),
          });
        }
      }
      if (key.startsWith(id + ".")) {
        const prop = key.slice(id.length + 1);
        if (edit.kind === "unpin" && ["left", "top"].includes(prop)) remove(k);
        if (Object.hasOwn(props, prop) && k.value?.number) {
          changes.push({
            ...bounds(k.value.number.range),
            insert: String(props[prop]),
          });
          updated.add(prop);
        }
      }
      if (k.value?.map && key) walk(k.value.map, key + ".");
    }
  }
  walk(result.graph.ast);
  if (edit.kind === "rename") {
    if (!labelRange) return add(source, [id + ".label: " + quote(edit.label)]);
    const { from, to } = bounds(labelRange);
    return source.slice(0, from) + quote(edit.label) + source.slice(to);
  }
  let next = source;
  for (const c of changes.sort((a, b) => b.from - a.from))
    next = next.slice(0, c.from) + c.insert + next.slice(c.to);
  const missing = Object.keys(props)
    .filter((k) => !updated.has(k))
    .map((k) => id + "." + k + ": " + props[k]);
  for (const other of neighbors)
    if (
      !declared.has(other) &&
      result.diagram.shapes?.some((s) => s.id === other)
    )
      missing.push(other);
  if (missing.length) next = add(next, missing);
  if (next === source && edit.kind === "remove") complex();
  if (next === source && edit.kind === "unpin")
    throw Error("No explicit position found for this block");
  return next;
}
