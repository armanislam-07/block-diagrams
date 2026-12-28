import type { CompileResponse } from "@d2lang/d2";
type Path = { path?: Record<string, { range?: string }>[] };
type MapNode = {
  nodes?: {
    map_key?: {
      key?: Path;
      edges?: { src?: Path; dst?: Path }[];
      value?: { map?: MapNode };
    };
  }[];
};
export type Target = { from: number; to: number };
export type Region = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  target?: Target;
};
export type Overlay = { box: string; regions: Region[] };

// D2 encodes HTML-escaped qualified names as URL-safe base64 group classes.
export function groupID(token: string) {
  try {
    const raw = atob(token.replaceAll("-", "+").replaceAll("_", "/"));
    const decoded = new TextDecoder("utf8", { fatal: true }).decode(
      Uint8Array.from(raw, (c) => c.charCodeAt(0)),
    );
    return decoded
      .replaceAll("&#34;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
  } catch {
    return "";
  }
}

export function sourceIndex(source: string, result: CompileResponse) {
  const ids = new Set(result.diagram.shapes?.map((s) => s.id));
  const explicit = new Map<string, Target>(),
    implicit = new Map<string, Target>();
  const lines = [0];
  for (const m of source.matchAll(/\n/g)) lines.push(m.index + 1);
  function visit(
    path: Path | undefined,
    scope: string[],
    declaration: boolean,
  ) {
    const parts = path?.path ?? [];
    const prefix = [...scope];
    for (const [i, part] of parts.entries()) {
      const range = Object.values(part)[0]?.range?.match(
        /^index,(\d+):(\d+):\d+-(\d+):(\d+):\d+$/,
      );
      if (!range) return;
      const from = lines[+range[1]] + +range[2],
        to = lines[+range[3]] + +range[4];
      if (!(from >= 0 && from < to && to <= source.length)) return;
      const raw = source.slice(from, to);
      if (raw === "_") {
        if (!prefix.length) return;
        prefix.pop();
        continue;
      }
      if (raw.includes("*") || raw.includes("${")) return;
      const quoted = /^(["']).*\1$/s.test(raw);
      const plain = quoted ? raw.slice(1, -1) : raw;
      const candidates = new Set(
        [raw, ...(quoted && !plain.includes(".") ? [plain] : [])]
          .map((p) => [...prefix, p].join("."))
          .filter((id) => ids.has(id)),
      );
      if (candidates.size !== 1) return;
      const id = [...candidates][0];
      prefix.push(id.slice(prefix.length ? prefix.join(".").length + 1 : 0));
      const map = declaration && i === parts.length - 1 ? explicit : implicit;
      if (!map.has(id)) map.set(id, { from, to });
    }
    return prefix;
  }
  function walk(map: MapNode, scope: string[]) {
    for (const { map_key: k } of map.nodes ?? []) {
      if (!k) continue;
      const nested = visit(k.key, scope, !k.edges?.length);
      for (const edge of k.edges ?? []) {
        visit(edge.src, scope, false);
        visit(edge.dst, scope, false);
      }
      if (nested && k.value?.map) walk(k.value.map, nested);
    }
  }
  walk(result.graph.ast ?? {}, []);
  return new Map([...implicit, ...explicit]);
}
export function overlay(
  source: string,
  result: CompileResponse,
  image: string,
): Overlay | null {
  try {
    const xml = new DOMParser().parseFromString(image, "image/svg+xml");
    const box = xml.querySelector("svg.d2-svg")?.getAttribute("viewBox");
    if (!box) return null;
    const groups = new Map(
      Array.from(
        xml.querySelectorAll("g[class]"),
        (g) => [groupID(g.classList[0]), g] as const,
      ),
    );
    const index = sourceIndex(source, result);
    const regions: Region[] = [];
    for (const shape of result.diagram.shapes ?? []) {
      const { id, pos, width, height, labelPosition, labelWidth, labelHeight } =
        shape as typeof shape & { labelWidth?: number; labelHeight?: number };
      if (!id || !pos || !width || !height || !groups.has(id)) continue;
      regions.push({
        id,
        x: pos.x,
        y: pos.y,
        width,
        height,
        target: index.get(id),
      });
      if (labelPosition?.startsWith("OUTSIDE") && labelWidth && labelHeight) {
        const text = groups.get(id)?.querySelector("text");
        if (text?.hasAttribute("x") && text.hasAttribute("y")) {
          const x = Number(text.getAttribute("x")),
            y = Number(text.getAttribute("y"));
          if (Number.isFinite(x) && Number.isFinite(y))
            regions.push({
              id,
              x: x - labelWidth / 2,
              y: y - labelHeight * 0.8,
              width: labelWidth,
              height: labelHeight,
              target: index.get(id),
            });
        }
      }
    }
    regions.sort((a, b) => b.width * b.height - a.width * a.height);
    return { box, regions };
  } catch {
    return null;
  } // Unknown compiler metadata must never break rendering.
}
export const moved = (dx: number, dy: number) => Math.hypot(dx, dy) > 4;

import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
export const highlight = StateEffect.define<Target | null>();
export const navigationMark = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(highlight)) {
        const t = effect.value;
        return t
          ? Decoration.set([
              Decoration.mark({ class: "jump-target" }).range(t.from, t.to),
            ])
          : Decoration.none;
      }
    return tr.docChanged ? Decoration.none : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function hit(
  frame: Overlay | null,
  bounds: Pick<DOMRect, "left" | "top" | "width" | "height">,
  clientX: number,
  clientY: number,
) {
  if (!frame) return;
  const [left, top, width, height] = frame.box.split(/[,\s]+/).map(Number);
  const scale = Math.min(bounds.width / width, bounds.height / height);
  const x =
    (clientX - bounds.left - bounds.width / 2) / scale + left + width / 2;
  const y =
    (clientY - bounds.top - bounds.height / 2) / scale + top + height / 2;
  for (let i = frame.regions.length - 1; i >= 0; i--) {
    const r = frame.regions[i];
    if (
      x >= r.x - 1 &&
      x <= r.x + r.width + 1 &&
      y >= r.y - 1 &&
      y <= r.y + r.height + 1
    )
      return r;
  }
}
