import type { Sheet } from "./drawing";

export const themes: Record<number, string> = {
  0: "Neutral Default",
  1: "Neutral Grey",
  4: "Cool Classics",
  6: "Grape Soda",
  8: "Colorblind Clear",
  200: "Dark Mauve",
  201: "Dark Flagship",
  300: "Terminal",
};
export const palettes = [
  ["Sky", "#dbeafe", "#2563eb", "#172554"],
  ["Mint", "#d1fae5", "#059669", "#064e3b"],
  ["Honey", "#fef3c7", "#d97706", "#78350f"],
  ["Rose", "#ffe4e6", "#e11d48", "#881337"],
  ["Iris", "#ede9fe", "#7c3aed", "#4c1d95"],
  ["Slate", "#26394e", "#7694b3", "#f8fafc"],
] as const;
export type Style = {
  fill: string;
  stroke: string;
  "font-color": string;
  "font-size": number;
  font: string;
  "stroke-width": number;
  "border-radius": number;
  opacity: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  shadow: boolean;
};
export type Appearance = {
  kind: "appearance";
  id: string;
  fonts?: Record<string, string>;
  values: Record<string, string>;
};
export function styleEdit(ids: string[], patch: Partial<Style>): Appearance {
  const values: Record<string, string> = {};
  const fonts: Record<string, string> = {};
  for (const id of ids)
    for (const [key, value] of Object.entries(patch)) {
      if (key === "font") {
        fonts[id] = String(value);
        values[id + ".style.font"] = value === "mono" ? "mono" : "default";
        continue;
      }
      values[id + ".style." + key] =
        typeof value === "string"
          ? JSON.stringify(value)
          : String(value);
    }
  return { kind: "appearance", id: ids[0], values, fonts };
}
export function themeEdit(theme: number): Appearance {
  return {
    kind: "appearance",
    id: "",
    values: { "vars.d2-config.theme": String(theme) },
  };
}
export function readStyle(sheet: Sheet, id: string): Style | undefined {
  const result = sheet.result;
  const shape = result?.diagram.shapes?.find((s) => s.id === id);
  if (!shape || !result) return;
  const tag = shape.classes?.find(c => marker.test(c));
  const colors = result.graph.theme?.colors;
  function color(token: string | undefined, fallback: string): string {
    if (!token) return fallback;
    const lower = token.toLowerCase();
    return colors?.neutrals?.[lower] ?? colors?.[lower] ?? token;
  }
  const text = shape as typeof shape & {
    color?: string;
    fontFamily?: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
  };
  return {
    fill: color(shape.fill, "#ffffff"),
    stroke: color(shape.stroke, "#000000"),
    "font-color": color(text.color, "#000000"),
    "font-size": text.fontSize || 16,
    font: tag ? family(tag) : text.fontFamily?.toLowerCase() === "mono" ? "mono" : "default",
    "stroke-width": shape.strokeWidth,
    "border-radius": shape.borderRadius,
    opacity: shape.opacity,
    bold: !!text.bold,
    italic: !!text.italic,
    underline: !!text.underline,
    shadow: !!shape.shadow,
  };
}

// D2 only accepts default and mono. A CSS-safe class keeps local fonts
// portable as ordinary D2, even for viewers that ignore our SVG styles.
const marker = /^bdfont-(?:[0-9a-f]{2})+$/;
function family(tag: string) {
  const bytes = tag.slice(7).match(/../g) ?? [];
  return new TextDecoder().decode(Uint8Array.from(bytes, b => parseInt(b, 16)));
}

export function fontClasses(classes: string[], font: string) {
  const tags = classes.filter(c => !marker.test(c));
  if (font !== "default" && font !== "mono") {
    const bytes = new TextEncoder().encode(font);
    tags.push("bdfont-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""));
  } else if (tags.length === classes.length) return;
  return "[" + tags.map(c => JSON.stringify(c).replaceAll("$", "\\$")).join("; ") + "]";
}

export function applyFonts(svg: string, shapes: { classes?: string[] }[]) {
  const tags = new Set(shapes.flatMap(s => s.classes ?? []).filter(c => marker.test(c)));
  if (!tags.size) return svg;
  const rules = Array.from(tags, tag => {
    // Escape every code point so source-controlled names cannot inject CSS/XML.
    const name = Array.from(family(tag), c => "\\" + c.codePointAt(0)!.toString(16) + " ").join("");
    const label = `g.${tag} > text`;
    return `${label} {font-family:"${name}",sans-serif !important}
      ${label}[class*="bold"] {font-weight:700 !important}
      ${label}[class*="italic"] {font-style:italic !important}`;
  });
  return svg.replace(/<\/svg>\s*$/, "<style>" + rules.join("\n") + "</style></svg>");
}
