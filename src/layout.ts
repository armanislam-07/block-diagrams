import type { CompileResponse, D2 } from "@d2lang/d2";
import { pinned } from "./drawing";

export type Layout = "dagre" | "elk" | "tala";

// D2 stores container directions on graph objects, regardless of source syntax.
export function scopedDirection(result: CompileResponse) {
  return result.graph.objects?.some((object) =>
    Boolean(object?.attributes.direction?.value),
  ) ?? false;
}

export async function compileDiagram(d2: D2, source: string, layout?: Layout) {
  // Try TALA first for positions: other engines may reject positioned diagrams.
  const possiblePosition = /\b(?:left|top)\s*:/i.test(source);
  const firstLayout = possiblePosition ? "tala" : layout;
  const result = await d2.compile(source, firstLayout ? { layout: firstLayout } : {});
  const requiresTala = pinned(result) || scopedDirection(result);
  const targetLayout = requiresTala ? "tala" : layout;
  return targetLayout === firstLayout
    ? result
    : d2.compile(source, targetLayout ? { layout: targetLayout } : {});
}
