export const formats = {
  exportPNG: "Export PNG · 2×",
  exportSVG: "Export SVG",
  copyPNG: "Copy PNG · 2×",
  exportPNG1: "Export PNG · 1×",
  exportPNG4: "Export PNG · 4×",
};
export type Format = keyof typeof formats;
export const isFormat = (id: string): id is Format =>
  Object.hasOwn(formats, id);
export function dimensions(box: string, scale: number) {
  const values = box
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const width = Math.ceil(values[2] * scale),
    height = Math.ceil(values[3] * scale);
  if (
    values.length !== 4 ||
    !values.every(Number.isFinite) ||
    !(width > 0 && height > 0)
  )
    throw Error("Invalid diagram dimensions");
  if (width > 16384 || height > 16384 || width * height > 16777216)
    throw Error("Diagram too large for PNG. Choose a smaller scale or SVG.");
  return { width, height };
}
export async function prepare(svg: string, id: Format) {
  if (id === "exportSVG") return { kind: "svg", payload: svg };
  const scale = id === "exportPNG1" ? 1 : id === "exportPNG4" ? 4 : 2;
  const root = new DOMParser().parseFromString(
    svg,
    "image/svg+xml",
  ).documentElement;
  const { width, height } = dimensions(
    root.getAttribute("viewBox") ?? "",
    scale,
  );
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));
  const img = new Image();
  img.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(root));
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Cannot allocate PNG canvas");
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("PNG conversion failed"))),
        "image/png",
      ),
    );
    const payload = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return { kind: id === "copyPNG" ? "copy" : "png", payload };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
