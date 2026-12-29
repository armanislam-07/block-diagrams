import { StreamLanguage } from "@codemirror/language";
import { snippet, type CompletionContext } from "@codemirror/autocomplete";

export const templates: Record<string, string> = {
  block: "${node}: ${Label}${}",
  connection: "${source} -> ${target}: ${Label}${}",
  container: "${group}: {\n\t${child}\n}${}",
  directionalSection: [
    '${section}: "" {',
    "\tstyle.stroke: transparent",
    "\tstyle.fill: transparent",
    "\tdirection: ${down}",
    "\t${A} -> ${B}",
    "}${}",
  ].join("\n"),
  decision: "${decision}: ${Question} {shape: diamond}${}",
  loop: [
    '${loop}: "" {',
    "\tstyle.stroke: transparent",
    "\tstyle.fill: transparent",
    "\tstyle.stroke-width: 2",
    "\tstyle.border-radius: 12",
    "",
    "\tgrid-rows: 2",
    "\tgrid-columns: 2",
    "\ta: ${Calibrate}",
    "\tb: ${Takeoff}",
    "\td: ${Land}",
    "\tc: ${Hover}",
    "\ta -> b -> c -> d -> a",
    "}${}",
  ].join("\n"),
  database: "${database}: ${Database} {shape: cylinder}${}",
};
export const snippets = Object.fromEntries(
  Object.entries(templates).map(([id, value]) => [id, snippet(value)]),
);
const reserved =
  /^(?:shape|style|label|direction|icon|link|tooltip|width|height|class|classes|vars|near|constraint|fill|stroke|opacity|font-size|stroke-width|grid-rows|grid-columns|source-arrowhead|target-arrowhead|layout|layers|scenarios|steps)$/i;
export const language = StreamLanguage.define({
  name: "D2",
  languageData: { commentTokens: { line: "#" } },
  startState: () => ({ value: false, block: false }),
  token(s, state) {
    if (s.sol()) state.value = false;
    if (state.block) {
      if (s.match(/^.*?\|\s*$/)) state.block = false;
      else s.skipToEnd();
      return "string";
    }
    if (s.eatSpace()) return null;
    if (s.match(/^#.*/)) return "comment";
    if (s.match(/^<->|^->|^<-|^--/)) {
      state.value = false;
      return "operator";
    }
    if (s.match(/^[:{};]/)) {
      state.value = s.current() === ":";
      return "punctuation";
    }
    if (s.match(/^\|\w*\s*$/)) {
      state.block = true;
      return "string";
    }
    if (s.match(/^"(?:\\.|[^"\\])*"?|^'(?:\\.|[^'\\])*'?/)) return "string";
    if (s.match(/^[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/u)) {
      if (state.value)
        return /^(diamond|cylinder|rectangle|circle|oval|hexagon|queue|cloud|right|down|up|left)$/.test(
          s.current(),
        )
          ? "typeName"
          : "string";
      return reserved.test(s.current()) ? "keyword" : "variableName";
    }
    s.next();
    return null;
  },
});
// Keep quoted paths intact, including dots and punctuation inside a key.
const parts = (id: string) =>
  id.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^.]+/g) ?? [];
export function candidates(text: string, pos: number, compiled: string[]) {
  const names = new Set(compiled);
  let scope: string[] = [],
    at: string[] = [],
    key = "",
    value = false;
  const parents: string[][] = [];
  function record() {
    const name = key.trim();
    if (
      !name ||
      parts(name).some((p) => reserved.test(p)) ||
      /[=*@|]/.test(name)
    )
      return [];
    const path = [...scope, ...parts(name)];
    names.add(path.join("."));
    return path;
  }
  for (const m of text.matchAll(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*|<->|->|<-|--|[:{};\n]|[^"'#<:{};\n-]+|./g,
  )) {
    const t = m[0];
    if (t.startsWith("#")) continue;
    if (t === "{") {
      parents.push(scope);
      const next = record();
      if (next.length) scope = next;
    } else if (t === "}") {
      record();
      scope = parents.pop() ?? [];
    } else if (t === ":") {
      value = true;
      continue;
    } else if (/^(?:->|<-|--|<->|;|\n)$/.test(t)) record();
    else {
      if (!value) key += t;
      continue;
    }
    key = "";
    value = false;
    if (m.index! < pos) at = scope;
  }
  record();
  return [...names].flatMap((id) => {
    const path = parts(id);
    let common = 0;
    while (
      common < path.length - 1 &&
      common < at.length &&
      path[common] === at[common]
    )
      common++;
    if (at.slice(0, path.length).join(".") === id) return [];
    return ["_.".repeat(at.length - common) + path.slice(common).join(".")];
  });
}
export function complete(context: CompletionContext, compiled: string[]) {
  const { state, pos } = context;
  const line = state.sliceDoc(state.doc.lineAt(pos).from, pos);
  const fragment = line
    .split(/<->|->|<-|--|[{};]/)
    .pop()!
    .trimStart();
  if (
    fragment.includes(":") ||
    line.includes("#") ||
    (!context.explicit && !fragment)
  )
    return null;
  const from = pos - fragment.length;
  const all = candidates(
    state.sliceDoc(0, from) + state.sliceDoc(pos),
    from,
    compiled,
  );
  return {
    from,
    options: all
      .filter((id) => id !== fragment)
      .map((label) => ({ label, type: "variable" })),
  };
}
