import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import {
  palettes,
  readStyle,
  themes,
  themeEdit,
  styleEdit,
  type Style,
  type Appearance,
} from "./appearance";
import type { Sheet } from "./drawing";

function hex(value: string) {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return "#000000";
  ctx.fillStyle = value;
  return ctx.fillStyle.startsWith("#") ? ctx.fillStyle : "#000000";
}
function Range({
  label,
  value,
  max,
  step = 1,
  unit = "",
  commit,
}: {
  label: string;
  value: number;
  max: number;
  step?: number;
  unit?: string;
  commit: (n: number) => void;
}) {
  const [draft, set] = useState<number>();
  function finish() {
    if (draft != null && draft !== value) commit(draft);
    set(undefined);
  }
  return (
    <label className="range">
      {label}
      <output>
        {draft ?? value}
        {unit}
      </output>
      <input
        aria-label={label}
        type="range"
        min={0}
        max={Math.max(max, value)}
        step={step}
        value={draft ?? value}
        onChange={(e) => set(e.target.valueAsNumber)}
        onPointerUp={finish}
        onKeyUp={finish}
        onBlur={finish}
        onPointerCancel={() => set(undefined)}
      />
    </label>
  );
}
function Color({
  label,
  value,
  commit,
}: {
  label: string;
  value: string;
  commit: (s: string) => void;
}) {
  const [draft, set] = useState<string>();
  return (
    <label className="paint">
      {label}
      <input
        aria-label={label}
        type="color"
        value={draft ?? hex(value)}
        onInput={(e) => set(e.currentTarget.value)}
        ref={(node) => {
          if (node)
            node.onchange = () => {
              commit(node.value);
              set(undefined);
            };
        }}
      />
    </label>
  );
}
export function Properties({
  sheet,
  ids,
  submit,
  disabled,
  action,
  copied,
}: {
  sheet: Sheet;
  ids: string[];
  submit: (a: Appearance) => void;
  disabled: boolean;
  action: (id: string) => void;
  copied: boolean;
}) {
  const style = readStyle(sheet, ids.at(-1) ?? "");
  const [fonts, setFonts] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    invoke<string[]>("font_families")
      .then(names => setFonts([...new Set(names)].filter(n => !n.startsWith(".")).sort((a,b) => a.localeCompare(b))))
      .catch(() => setFailed(true));
  }, []);
  const current = sheet.result?.renderOptions.themeID ?? 0;
  function patch(p: Partial<Style>) {
    submit(styleEdit(ids, p));
  }
  function group(name: string, children: ReactNode) {
    return (
      <div className="prop-group">
        <h5>{name}</h5>
        {children}
      </div>
    );
  }
  return (
    <div className="properties" role="region" aria-label="Properties">
      <div className="prop-title">
        <strong>Properties</strong>
        <button
          title="Close properties"
          aria-label="Close properties"
          onClick={() => action("properties")}
        >
          ×
        </button>
      </div>
      <fieldset disabled={disabled}>
        <label className="theme">
          Diagram theme
          <select
            value={current}
            onChange={(e) => submit(themeEdit(Number(e.target.value)))}
          >
            {!themes[current] && (
              <option value={current}>Theme {current}</option>
            )}
            {Object.entries(themes).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {!style ? (
          <p>
            Select a block to change its appearance. Shift-click to select more.
          </p>
        ) : (
          <>
            <div className="selection">
              {ids.length > 1
                ? ids.length + " blocks · showing last selected"
                : ids[0]}
            </div>
            {group(
              "Colors",
              <>
                <div className="swatches">
                  {palettes.map(([name, fill, stroke, color]) => (
                    <button
                      key={name}
                      style={{ background: fill, borderColor: stroke }}
                      title={name}
                      aria-label={name + " palette"}
                      onClick={() =>
                        patch({ fill, stroke, "font-color": color })
                      }
                    />
                  ))}
                </div>
                <div className="paints">
                  {(
                    [
                      ["fill", "Fill"],
                      ["stroke", "Border"],
                      ["font-color", "Text"],
                    ] as const
                  ).map(([k, name]) => (
                    <Color
                      key={k + style[k]}
                      value={style[k]}
                      label={name}
                      commit={(v) => patch({ [k]: v })}
                    />
                  ))}
                </div>
              </>,
            )}
            {group(
              "Typography",
              <>
                <div className="typography">
                  <select
                    aria-label="Font family"
                    title={style.font}
                    value={style.font}
                    onChange={(e) => patch({ font: e.target.value })}
                  >
                    <option value="default">Default</option>
                    <option value="mono">Mono</option>
                    {style.font !== "default" && style.font !== "mono" && !fonts.includes(style.font) &&
                      <option value={style.font}>{style.font} (unavailable)</option>}
                    {failed && <option disabled>System fonts unavailable</option>}
                    {fonts.map(name => <option key={name} value={name}>{name}</option>)}
                  </select>
                  <select
                    aria-label="Font size"
                    value={style["font-size"]}
                    onChange={(e) =>
                      patch({ "font-size": Number(e.target.value) })
                    }
                  >
                    {[
                      ...new Set([
                        10,
                        12,
                        14,
                        16,
                        18,
                        20,
                        24,
                        28,
                        32,
                        36,
                        48,
                        64,
                        style["font-size"],
                      ]),
                    ]
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n} px
                        </option>
                      ))}
                  </select>
                </div>
                <div className="type-buttons">
                  {(["bold", "italic", "underline"] as const).map((k) => (
                    <button
                      key={k}
                      aria-label={k}
                      title={k}
                      aria-pressed={style[k]}
                      className={k}
                      onClick={() => patch({ [k]: !style[k] })}
                    >
                      {k[0].toUpperCase()}
                    </button>
                  ))}
                </div>
              </>,
            )}
            {group(
              "Shape",
              <>
                <Range
                  label="Border width"
                  max={10}
                  step={0.5}
                  value={style["stroke-width"]}
                  commit={(n) => patch({ "stroke-width": n })}
                />
                <Range
                  label="Corner radius"
                  max={48}
                  value={style["border-radius"]}
                  commit={(n) => patch({ "border-radius": n })}
                />
                <Range
                  label="Opacity"
                  max={100}
                  value={Math.round(style.opacity * 100)}
                  unit="%"
                  commit={(n) => patch({ opacity: n / 100 })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={style.shadow}
                    onChange={(e) => patch({ shadow: e.target.checked })}
                  />{" "}
                  Shadow
                </label>
              </>,
            )}
            <div className="copy-style">
              <button onClick={() => action("copyStyle")}>Copy style</button>
              <button disabled={!copied} onClick={() => action("pasteStyle")}>
                Paste style
              </button>
            </div>
          </>
        )}
      </fieldset>
    </div>
  );
}
