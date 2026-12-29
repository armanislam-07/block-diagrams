import { drawKeys } from "./drawing";
export const defaults: Record<string, string> = {
  ...drawKeys,
  properties: "Mod+Shift+p",
  copyStyle: "",
  pasteStyle: "",
  vim: "",
  export: "Mod+e",
  exportPNG: "",
  exportSVG: "",
  copyPNG: "",
  exportPNG1: "",
  exportPNG4: "",
  comment: "Mod+/",
  complete: "",
  block: "",
  connection: "",
  container: "",
  directionalSection: "",
  decision: "",
  loop: "Mod+Shift+l",
  database: "",
  openProject: "Mod+Shift+o",
  deleteDiagram: "Mod+Shift+Delete",
  renameDiagram: "F2",
  addDiagram: "Mod+t",
  nextDiagram: "Mod+Shift+j",
  previousDiagram: "Mod+Shift+h",
  new: "Mod+n",
  open: "Mod+o",
  save: "Mod+s",
  saveAs: "Mod+Shift+s",
  quit: "Mod+q",
  palette: "Mod+k",
  recent: "Mod+p",
  editor: "Mod+1",
  preview: "Mod+2",
  fit: "Mod+0",
  layout: "Mod+l",
  zoomIn: "Mod+=",
  zoomOut: "Mod+-",
  editKeys: "Mod+Shift+k",
  reload: "",
  overwrite: "",
  auto: "",
  horizontal: "",
  vertical: "",
};
export function bindings(text: string) {
  const input = JSON.parse(text);
  if (!input || Array.isArray(input) || typeof input !== "object")
    throw Error("Expected object");
  const result = { ...defaults };
  for (const [id, value] of Object.entries(input)) {
    if (
      !Object.hasOwn(defaults, id) ||
      typeof value !== "string" ||
      (value !== "F2" && !(
        Object.hasOwn(drawKeys, id) &&
        /^(?:[a-z]|Enter|Escape|Delete)$/.test(value)
      ) &&
        !/^Mod\+(Shift\+)?(?:[a-z0-9=,\/-]|Delete)$/i.test(value))
    )
      throw Error("Invalid shortcut");
    result[id] = !value.toLowerCase().startsWith("mod+")
      ? value
      : value.toLowerCase().replace("mod", "Mod").replace("shift", "Shift").replace("delete", "Delete");
  }
  if (
    new Set(Object.values(result).filter(Boolean)).size !==
    Object.values(result).filter(Boolean).length
  )
    throw Error("Duplicate shortcut");
  return result;
}
export function serialize(text: string, base: string) {
  return text.replace(/\r?\n/g, base.includes("\r\n") ? "\r\n" : "\n");
}
export const fit = { x: 0, y: 0, z: 1 };
export function zoom(v: typeof fit, factor: number, x = 0, y = 0) {
  const z = Math.max(0.1, Math.min(12, v.z * factor));
  return { z, x: x + ((v.x - x) * z) / v.z, y: y + ((v.y - y) * z) / v.z };
}
export function score(label: string, query: string) {
  let pos = -1,
    cost = 0;
  for (const c of query.toLowerCase()) {
    const i = label.toLowerCase().indexOf(c, pos + 1);
    if (i < 0) return Infinity;
    cost += i - pos - 1;
    pos = i;
  }
  return cost;
}
