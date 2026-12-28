import { useRef, useState, type PointerEvent, type RefObject } from "react";
import {
  projection,
  midpoints,
  alignToEdge,
  nextId,
  shapes,
  type Point,
  type Box,
  type Sheet,
  type Edit,
} from "./drawing";
import { fit } from "./model";
import type { Region } from "./navigation";

type Gesture = { start: Point; screen: Point; mode: string; block?: Region; anchor?: string };
type Draft =
  | { kind: "rename"; id: string; label: string }
  | Extract<Edit, { kind: "create" }>;
export function Draw({
  sheet,
  camera,
  tool,
  selected,
  ids,
  snap,
  panel,
  choose,
  select,
  submit,
  pan,
  rename,
  finish,
  disabled,
}: {
  sheet: Sheet;
  camera: typeof fit;
  tool: string;
  selected: string;
  ids: string[];
  snap: boolean;
  panel: RefObject<HTMLDivElement | null>;
  choose: (id: string) => void;
  select: (id: string, extend?: boolean) => void;
  submit: (edit: Edit) => void;
  pan: (dx: number, dy: number) => void;
  rename: boolean;
  finish: () => void;
  disabled: boolean;
}) {
  const gesture = useRef<Gesture | null>(null);
  const [ghost, show] = useState<Box | null>(null);
  const [guides, guide] = useState<Point[]>([]);
  const [line, wire] = useState<Point | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const selectedBox = sheet.regions.find((r) => r.id === selected);
  const shape = sheet.result?.diagram.shapes?.find((s) => s.id === selected);
  const pending: Draft | null =
    draft ??
    (rename && selectedBox
      ? {
          kind: "rename",
          id: selected,
          label: shape && "label" in shape ? shape.label : selected,
        }
      : null);
  const frame = () =>
    projection(
      sheet.box,
      panel.current!.clientWidth,
      panel.current!.clientHeight,
      camera,
    );
  function point(e: PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect(),
      p = frame();
    return {
      x: (e.clientX - r.left - p.x) / p.scale,
      y: (e.clientY - r.top - p.y) / p.scale,
    };
  }
  function find(p: Point) {
    return sheet.regions
      .slice()
      .reverse()
      .find(
        (r) =>
          p.x >= r.x &&
          p.x <= r.x + r.width &&
          p.y >= r.y &&
          p.y <= r.y + r.height,
      );
  }
  const targets = midpoints(sheet);
  function nearby(p: Point, from?: string) {
    const radius = 13 / frame().scale;
    return targets.find((t) => t.src !== from && t.dst !== from &&
      Math.hypot(t.x - p.x, t.y - p.y) <= radius);
  }
  function box(g: Gesture, p: Point, free: boolean) {
    const step = snap && !free ? 10 : 1;
    const grid = (n: number) => Math.round(n / step) * step;
    const dx = p.x - g.start.x,
      dy = p.y - g.start.y,
      b = g.block;
    const rect =
      g.mode === "move" && b
        ? {
            x: grid(b.x + dx),
            y: grid(b.y + dy),
            width: b.width,
            height: b.height,
          }
        : g.mode === "resize" && b
          ? {
              x: b.x,
              y: b.y,
              width: Math.max(32, grid(b.width + dx)),
              height: Math.max(28, grid(b.height + dy)),
            }
          : {
              x: grid(Math.min(p.x, g.start.x)),
              y: grid(Math.min(p.y, g.start.y)),
              width: Math.max(32, grid(Math.abs(dx))),
              height: Math.max(28, grid(Math.abs(dy))),
            };
    const marks: Point[] = [];
    g.anchor = undefined;
    if (g.mode === "move" && snap && !free) {
      for (const edge of targets) {
        if (!b || [edge.src, edge.dst].includes(b.id)) continue;
        const aligned = alignToEdge(rect, edge);
        const key = edge.axis;
        if (Math.abs(aligned[key] - rect[key]) <= 8) {
          rect[key] = aligned[key];
          g.anchor = edge.selector;
          marks.push(key === "x" ? { x: edge.x, y: NaN } : { x: NaN, y: edge.y });
          break;
        }
      }
      for (const key of ["x", "y"] as const) {
        if (marks.some((mark) => Number.isFinite(mark[key]))) continue;
        const size = key === "x" ? "width" : "height";
        outer: for (const other of sheet.regions) {
          if (other.id === b?.id) continue;
          for (const f of [0, 0.5, 1]) {
            const line = other[key] + other[size] * f;
            if (Math.abs(rect[key] + rect[size] * f - line) <= 5) {
              rect[key] = Math.round(line - rect[size] * f);
              marks.push(
                key === "x" ? { x: line, y: NaN } : { x: NaN, y: line },
              );
              break outer;
            }
          }
        }
      }
    }
    guide(marks);
    return rect;
  }
  function reset() {
    gesture.current = null;
    show(null);
    wire(null);
    guide([]);
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || pending || e.button > 1) return;
    panel.current?.focus();
    const p = point(e),
      b = find(p);
    if (e.shiftKey && tool === "select" && b) {
      select(b.id, true);
      return;
    }
    const resize = (e.target as Element).hasAttribute("data-grip");
    const mode =
      e.button === 1
        ? "pan"
        : tool === "select"
          ? resize
            ? "resize"
            : b
              ? "move"
              : "pan"
          : tool;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "select" && !resize && e.button === 0) select(b?.id ?? "");
    gesture.current = {
      start: p,
      screen: { x: e.clientX, y: e.clientY },
      mode,
      block: resize ? selectedBox : b,
    };
  }
  function update(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    const g = gesture.current;
    if (!g) return;
    if (g.mode === "pan") {
      pan(e.clientX - g.screen.x, e.clientY - g.screen.y);
      g.screen = { x: e.clientX, y: e.clientY };
      return;
    }
    if (g.mode === "connect") {
      const p = point(e);
      wire(nearby(p, g.block?.id ?? selected) ?? p);
      return;
    }
    show(box(g, point(e), e.altKey));
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    const g = gesture.current;
    if (!g) return;
    const p = point(e),
      b = g.block,
      dragged = Math.hypot(e.clientX - g.screen.x, e.clientY - g.screen.y) > 4;
    reset();
    if (disabled || g.mode === "pan") return;
    if (g.mode === "connect") {
      const to = find(p)?.id,
        from = dragged ? b?.id : selected;
      const edge = from && !to && nearby(p, from);
      if (from && edge) {
        submit({ kind: "branch", id: from, to: edge.selector, align: snap && !e.altKey });
        choose("select");
        select(from);
      } else if (from && to && from !== to) {
        submit({ kind: "connect", id: from, to });
        choose("select");
        select(to);
      } else select(to ?? "");
      return;
    }
    const rect = box(g, p, e.altKey);
    guide([]);
    if (g.mode === "move" || g.mode === "resize") {
      if (dragged && b) submit({ kind: g.mode, id: b.id, box: rect, anchor: g.anchor });
      return;
    }
    const type = shapes[g.mode as keyof typeof shapes];
    if (!type) return;
    if (!dragged) {
      rect.width = 140;
      rect.height = 64;
    }
    const id = nextId(
      type,
      sheet.result?.diagram.shapes?.flatMap((s) => (s.id ? [s.id] : [])) ?? [],
    );
    setDraft({ kind: "create", id, shape: type, label: id, box: rect });
  }
  const outline = ghost ?? (draft?.kind === "create" ? draft.box : selectedBox);
  const origin = gesture.current?.block ?? selectedBox;
  function close() {
    setDraft(null);
    finish();
    choose("select");
    panel.current?.focus();
  }
  return (
    <div
      className={"drawing " + tool}
      onPointerDown={start}
      onPointerMove={update}
      onPointerUp={end}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
      onDoubleClick={(e) => {
        if (tool === "select" && selectedBox && !pending) {
          e.stopPropagation();
          choose("rename");
        }
      }}
    >
      <svg
        viewBox={sheet.box}
        style={{
          transform:
            "translate(" +
            camera.x +
            "px," +
            camera.y +
            "px) scale(" +
            camera.z +
            ")",
        }}
      >
        {tool === "connect" && targets.map((t) => (
          <circle key={t.selector} cx={t.x} cy={t.y}
            r={6 / (panel.current ? frame().scale : 1)}
            fill={line?.x === t.x && line.y === t.y ? "#087c70" : "white"}
            stroke="#087c70" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        ))}
        {ids.length > 1 &&
          sheet.regions
            .filter((r) => ids.includes(r.id) && r.id !== selected)
            .map((r) => (
              <rect
                key={r.id}
                className="outline"
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
              />
            ))}
        {outline && (
          <>
            <rect
              className="outline"
              x={outline.x}
              y={outline.y}
              width={outline.width}
              height={outline.height}
            />
            {tool === "select" && ids.length === 1 && !pending && (
              <rect
                data-grip=""
                x={outline.x + outline.width - 7}
                y={outline.y + outline.height - 7}
                width={14}
                height={14}
              />
            )}
          </>
        )}
        {guides.map((p, i) => (
          <line
            key={i}
            x1={isNaN(p.x) ? -1e6 : p.x}
            x2={isNaN(p.x) ? 1e6 : p.x}
            y1={isNaN(p.y) ? -1e6 : p.y}
            y2={isNaN(p.y) ? 1e6 : p.y}
          />
        ))}
        {line && origin && (
          <line
            x1={origin.x + origin.width / 2}
            y1={origin.y + origin.height / 2}
            x2={line.x}
            y2={line.y}
          />
        )}
      </svg>
      {pending && (
        <form
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            submit({
              ...pending,
              label: String(
                new FormData(e.currentTarget).get("label") || pending.id,
              ),
            });
            select(pending.id);
            close();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") close();
          }}
        >
          <input
            name="label"
            aria-label="Block label"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            defaultValue={pending.label}
          />
          <button type="submit">{draft ? "Create" : "Rename"}</button>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
