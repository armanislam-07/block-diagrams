/// <reference types="vite/client" />
import { hit, type Region } from "./navigation";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { D2 } from "@d2lang/d2";
import { CodeMirror, vim } from "@replit/codemirror-vim";
import { Compartment } from "@codemirror/state";
import { basicSetup, EditorView } from "codemirror";
import { setDiagnostics } from "@codemirror/lint";
import { bindings, defaults, serialize } from "./model";
import "./style.css";
import { formats, isFormat, prepare } from "./export";
import {
  highlight,
  navigationMark,
  overlay,
  moved,
  type Overlay,
  type Target,
} from "./navigation";

import { language, complete, snippets } from "./d2";
import { toggleLineComment } from "@codemirror/commands";
import { startCompletion } from "@codemirror/autocomplete";

import { Picker } from "./Picker";
import { fit, zoom } from "./model";
const engines = ["dagre", "elk", "tala"] as const;

type Doc = { text: string; base: string; path: string | null };
const file = <T,>(op: string, data: unknown = {}) =>
  invoke<T>("file", { op, data });
const mac = navigator.platform.includes("Mac");
const labels: Record<string, string> = {
  vim: "Toggle Vim Mode",
  export: "Export…",
  ...formats,
  comment: "Toggle Line Comment",
  complete: "Complete Node Name",
  ...Object.fromEntries(
    Object.keys(snippets).map((id) => [
      id,
      "Insert " + id[0].toUpperCase() + id.slice(1) + " Snippet",
    ]),
  ),
  new: "New",
  open: "Open…",
  save: "Save",
  saveAs: "Save As…",
  reload: "Reload",
  overwrite: "Overwrite",
  quit: "Quit",
  palette: "Command Palette",
  recent: "Recent Files",
  editor: "Focus Editor",
  preview: "Focus Preview",
  fit: "Fit",
  zoomIn: "Zoom In",
  zoomOut: "Zoom Out",
  layout: "Cycle Layout",
  auto: "Use Source Layout",
  editKeys: "Open Keybindings",
  horizontal: "Horizontal",
  vertical: "Vertical",
};
function App() {
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    panning: boolean;
    target?: Target;
    frame: Overlay | null;
  } | null>(null);
  const [hover, setHover] = useState<Region>();
  const layer = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Overlay | null>(null);
  const jump = useRef<(frame: Overlay, target: Target) => void>(() => {});

  const [camera, move] = useState(fit);
  const [engine, setEngine] = useState("Auto");
  const [cursor, position] = useState("Ln 1, Col 1");
  const [picker, pick] = useState<string[] | null | false | "export">(false);
  const [vimEnabled, showVim] = useState(false);
  const [ready, setReady] = useState(false);

  const recentPath = useRef("");
  const editor = useRef<HTMLDivElement>(null);
  const run = useRef((_: string) => {
    void _;
  });
  const [doc, setDoc] = useState<Doc>({ text: "", base: "", path: null });
  const [svg, show] = useState("");
  const [error, report] = useState("");
  const [notice, warn] = useState("");
  const [conflict, flag] = useState(false);
  const [keys, setKeys] = useState(defaults);
  const [keyError, keyWarn] = useState("");
  useEffect(() => {
    const d2 = new D2();
    const vimSlot = new Compartment();
    let enabled = false;
    try {
      enabled = localStorage.getItem("vim") === "true";
    } catch {
      warn("Unable to load Vim preference");
    }
    showVim(enabled);
    const vimExtension = () => (enabled ? vim({ status: true }) : []);
    CodeMirror.commands.save = () => run.current("save");

    let layout: (typeof engines)[number] | undefined;
    const panel = canvas.current!;
    panel.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = panel.getBoundingClientRect();
        if (
          e.ctrlKey ||
          e.metaKey ||
          e.deltaMode ||
          (Math.abs(e.deltaY) >= 80 && !e.deltaX)
        ) {
          move((v) =>
            zoom(
              v,
              Math.exp(
                -Math.sign(e.deltaY) *
                  Math.min(
                    0.3,
                    Math.abs(e.deltaY) *
                      (e.ctrlKey ? 0.015 : e.deltaMode ? 0.05 : 0.002),
                  ),
              ),
              e.clientX - r.left - r.width / 2,
              e.clientY - r.top - r.height / 2,
            ),
          );
        } else move((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      },
      { passive: false },
    );
    let lastScale = 1;
    panel.addEventListener("gesturestart", (e) => {
      e.preventDefault();
      lastScale = 1;
    });
    panel.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      const scale = (e as Event & { scale: number }).scale;
      const ratio = scale / lastScale;
      lastScale = scale;
      move((v) => zoom(v, ratio));
    });

    let output = "";
    let nodes: string[] = [];
    let active: Overlay | null = null,
      clearMark = 0;
    jump.current = (frame, t) => {
      if (active !== frame) return;
      view.focus();
      view.dispatch({
        selection: { anchor: t.from },
        effects: [
          highlight.of(t),
          EditorView.scrollIntoView(t.from, { y: "center" }),
        ],
      });
      clearTimeout(clearMark);
      clearMark = window.setTimeout(
        () => view.dispatch({ effects: highlight.of(null) }),
        1000,
      );
    };

    let view: EditorView,
      rev = 0,
      timer = 0,
      saveTimer = 0,
      current = doc,
      shortcuts = defaults;
    let queue = Promise.resolve();
    function enqueue(action: () => Promise<void>) {
      queue = queue.then(action).catch((e) => {
        if (String(e).includes("Disk conflict")) flag(true);
        else warn(String(e));
      });
    }
    function render() {
      active = null;
      output = "";
      setReady(false);
      setFrame(null);
      setHover(undefined);
      const id = ++rev;
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const source = view.state.doc.toString();
        try {
          const result = source.trim()
            ? await d2.compile(source, layout ? { layout } : {})
            : null;
          if (id !== rev) return;
          const image = result
            ? await d2.render(result.diagram, result.renderOptions)
            : "";
          if (id === rev)
            nodes =
              result?.diagram.shapes
                ?.map((s) => s.id)
                .filter((id): id is string => !!id) ?? [];
          if (id !== rev) return;
          active = result ? overlay(source, result, image) : null;
          setFrame(active);
          output = image;
          setReady(!!output);
          show(
            image
              ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(image)
              : "",
          );
          report("");
          view.dispatch(setDiagnostics(view.state, []));
        } catch (e) {
          if (id !== rev) return;
          report(String(e));
          try {
            const diag = (
              await d2.validate(source, layout ? { layout } : {})
            ).diagnostics.find((d) => d.severity === "error");
            if (id !== rev || !diag) return;
            const { from, to } = view.state.doc.line(
              Math.min(diag.line || 1, view.state.doc.lines),
            );
            report("Line " + diag.line + " · " + diag.message);
            view.dispatch(
              setDiagnostics(view.state, [
                { from, to, severity: "error", message: diag.message },
              ]),
            );
          } catch {
            /* Keep render failure visible. */
          }
        }
      }, 200);
    }
    function load(next: Doc) {
      clearTimeout(saveTimer);
      view?.destroy();
      nodes = [];
      current = next;
      move(fit);
      position("Ln 1, Col 1");
      setDoc(next);
      show("");
      report("");
      flag(false);
      view = new EditorView({
        parent: editor.current!,
        doc: next.text,
        extensions: [
          vimSlot.of(vimExtension()),
          EditorView.contentAttributes.of({
            "aria-label": "D2 source",
            spellcheck: "false",
          }),
          basicSetup,
          navigationMark,
          language,
          language.data.of({
            autocomplete: (
              ctx: import("@codemirror/autocomplete").CompletionContext,
            ) => complete(ctx, nodes),
          }),
          EditorView.updateListener.of((update) => {
            const head = update.state.selection.main.head,
              line = update.state.doc.lineAt(head);
            position("Ln " + line.number + ", Col " + (head - line.from + 1));
            if (!update.docChanged) return;
            current = {
              ...current,
              text: serialize(
                update.state.doc.toString(),
                current.base || current.text,
              ),
            };
            warn("");
            setDoc(current);
            render();
            enqueue(async () => {
              await file(
                current.text === current.base ? "clear" : "draft",
                current,
              );
            });
            clearTimeout(saveTimer);
            saveTimer = window.setTimeout(() => {
              if (current.path && current.text !== current.base)
                enqueue(async () => {
                  if (current.path && current.text !== current.base)
                    await save("save");
                });
            }, 1000);
          }),
        ],
      });
      view.focus();
      render();
    }
    async function save(id: string) {
      const snapshot = current;
      const path = await file<string | null>(id, snapshot);
      if (!path) return false;
      current = { ...current, path, base: snapshot.text };
      setDoc(current);
      flag(false);
      await file(current.text === current.base ? "clear" : "draft", current);
      if (snapshot.path !== path) await file("remember");
      return current.text === current.base;
    }
    async function command(id: string) {
      warn("");
      pick(false);
      if (id === "export" || isFormat(id)) {
        if (!output) {
          warn("Wait for a valid diagram before exporting.");
          return;
        }
        if (id === "export") {
          pick("export");
          return;
        }
        const version = rev;
        const data = await prepare(output, id);
        if (version !== rev) {
          warn("Diagram changed. Export again.");
          return;
        }
        const message = await file<string | null>("export", data);
        if (message) warn(message);
        return;
      }
      if (Object.hasOwn(snippets, id)) {
        view.focus();
        const { from, to } = view.state.selection.main;
        snippets[id](view, null, from, to);
        return;
      }
      switch (id) {
        case "vim":
          enabled = !enabled;
          view.dispatch({ effects: vimSlot.reconfigure(vimExtension()) });
          showVim(enabled);
          view.focus();
          try {
            localStorage.setItem("vim", String(enabled));
          } catch {
            warn("Vim preference could not be saved");
          }
          return;
        case "comment":
          view.focus();
          toggleLineComment(view);
          return;
        case "complete":
          view.focus();
          startCompletion(view);
          return;
        case "palette":
          pick(null);
          return;
        case "recent":
          pick(await file<string[]>("recent"));
          return;
        case "editKeys":
          await file("editKeys");
          return;
        case "editor":
          view.focus();
          return;
        case "preview":
          panel.focus();
          return;
        case "fit":
          drag.current = null;
          panel.scrollTo(0, 0);
          move(fit);
          return;
        case "zoomIn":
        case "zoomOut":
          move((v) => zoom(v, id === "zoomIn" ? 1.25 : 0.8));
          return;
        case "layout":
        case "auto":
          layout =
            id === "auto"
              ? undefined
              : engines[layout ? (engines.indexOf(layout) + 1) % 3 : 0];
          setEngine(layout || "Auto");
          render();
          return;
        case "horizontal":
        case "vertical": {
          const first = view.state.doc.line(1);
          const match = /^\s*direction:\s*(right|left|up|down)\b/.exec(
            first.text,
          );
          const value =
            "direction: " + (id === "horizontal" ? "right" : "down");
          if (!match && /^\s*direction\s*:/m.test(view.state.doc.toString())) {
            warn("Edit the existing direction in source to avoid a duplicate");
            return;
          }
          view.dispatch({
            changes: {
              from: 0,
              to: match?.[0].length ?? 0,
              insert: value + (match ? "" : "\n"),
            },
          });
          return;
        }
      }
      if (["save", "saveAs", "overwrite"].includes(id)) {
        if (
          id !== "overwrite" ||
          (await file<boolean>(
            "confirm",
            "Replace the disk version with your edits?",
          ))
        )
          await save(id);
        return;
      }
      if (id === "reload") {
        if (
          !(await file<boolean>(
            "confirm",
            "Discard local edits and reload from disk?",
          ))
        )
          return;
      } else if (current.text !== current.base) {
        if (await file<boolean>("confirm", "Save edits before continuing?")) {
          if (!(await save("save"))) return;
        } else if (!(await file<boolean>("confirm", "Discard unsaved edits?")))
          return;
      }
      if (id === "quit") {
        await file("clear");
        await file("quit");
        return;
      }
      const next = await file<Doc | null>(
        id,
        id === "openRecent" ? recentPath.current : {},
      );
      if (id === "new" || next) {
        load(next ?? { text: "", base: "", path: null });
        if (next) await file("remember");
        await file("clear");
      }
    }
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (document.activeElement === panel && e.key.startsWith("Arrow")) {
        e.preventDefault();
        move((v) => ({
          ...v,
          x:
            v.x +
            (e.key === "ArrowLeft" ? 40 : e.key === "ArrowRight" ? -40 : 0),
          y: v.y + (e.key === "ArrowUp" ? 40 : e.key === "ArrowDown" ? -40 : 0),
        }));
        return;
      }
      if (e.altKey || !(mac ? e.metaKey : e.ctrlKey)) return;
      const id = Object.keys(shortcuts).find(
        (k) =>
          shortcuts[k] ===
          "Mod+" + (e.shiftKey ? "Shift+" : "") + e.key.toLowerCase(),
      );
      if (id) {
        e.preventDefault();
        e.stopPropagation();
        run.current(id);
      }
    }
    async function poll() {
      if (current.path) flag(await file<boolean>("check", current));
      const [path, text] = await file<[string, string]>("keys");
      try {
        shortcuts = bindings(text);
        setKeys(shortcuts);
        keyWarn("");
      } catch {
        keyWarn("Invalid shortcuts in " + path);
      }
    }
    enqueue(async () => {
      const draft = await file<Doc | null>("init");
      load(draft ?? current);
      if (draft) warn("Recovered local edits");
      run.current = (id) => {
        if (id === "openRecent" || Object.hasOwn(labels, id))
          enqueue(() => command(id));
      };
      await listen<string>("command", (e) => run.current(e.payload));
      window.addEventListener("keydown", key, true);
      window.setInterval(() => enqueue(poll), 1000);
      await poll();
    });
  }, []);
  const button = (id: string) => (
    <button
      key={id}
      disabled={id === "export" && !ready}
      title={keys[id]?.replace("Mod", mac ? "Cmd" : "Ctrl")}
      onClick={() => run.current(id)}
    >
      {labels[id]}
    </button>
  );
  return (
    <main>
      <header>
        <strong>Block Diagrams</strong>
        {["new", "open", "save", "saveAs", "export", "palette"].map(button)}
        <small>{doc.path || "Untitled.d2"}</small>
      </header>
      {conflict && (
        <aside>
          File changed on disk. Autosave paused. {button("reload")}
          {button("saveAs")}
          {button("overwrite")}
        </aside>
      )}
      <section>
        <div className="source">
          <h4>
            D2 SOURCE{" "}
            <button
              className="vim-toggle"
              aria-pressed={vimEnabled}
              title="Toggle Vim Mode"
              onClick={() => run.current("vim")}
            >
              Vim {vimEnabled ? "on" : "off"}
            </button>
          </h4>
          <div ref={editor} />
        </div>
        <div className="preview">
          <div className="tools">
            {button("horizontal")}
            <button title="Cycle Layout" onClick={() => run.current("layout")}>
              {engine} ↻
            </button>
            <button
              aria-label="Zoom out"
              title="Zoom Out"
              onClick={() => run.current("zoomOut")}
            >
              −
            </button>
            {Math.round(camera.z * 100)}%
            <button
              aria-label="Zoom in"
              title="Zoom In"
              onClick={() => run.current("zoomIn")}
            >
              +
            </button>
            {button("fit")}
          </div>
          <div
            className="canvas"
            style={{ cursor: hover?.target ? "pointer" : undefined }}
            ref={canvas}
            tabIndex={0}
            aria-label="Preview"
            role="region"
            onPointerDown={(e) => {
              if (e.button > 1) return;
              e.preventDefault();

              e.currentTarget.focus();
              setHover(undefined);
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                panning: e.button !== 0,
                frame,
                target: layer.current
                  ? hit(
                      frame,
                      layer.current.getBoundingClientRect(),
                      e.clientX,
                      e.clientY,
                    )?.target
                  : undefined,
              };
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              if (
                d?.frame &&
                d.target &&
                !d.panning &&
                !moved(e.clientX - d.x, e.clientY - d.y)
              )
                jump.current(d.frame, d.target);
            }}
            onLostPointerCapture={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onPointerLeave={(e) => {
              setHover(undefined);
              if (!e.currentTarget.hasPointerCapture(e.pointerId))
                drag.current = null;
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) {
                if (layer.current)
                  setHover(
                    hit(
                      frame,
                      layer.current.getBoundingClientRect(),
                      e.clientX,
                      e.clientY,
                    ),
                  );
                return;
              }
              if (!e.buttons) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (!d.panning && !moved(dx, dy)) return;
              if (!e.currentTarget.hasPointerCapture(e.pointerId))
                e.currentTarget.setPointerCapture(e.pointerId);
              d.panning = true;
              d.x = e.clientX;
              d.y = e.clientY;
              move((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
            }}
          >
            {svg ? (
              <div
                ref={layer}
                className="diagram-layer"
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
                <img draggable={false} src={svg} alt="Diagram" />
                {frame && (
                  <svg
                    className="regions"
                    viewBox={frame.box}
                    aria-hidden="true"
                  >
                    {hover?.target && (
                      <rect
                        x={hover.x}
                        y={hover.y}
                        width={hover.width}
                        height={hover.height}
                        className="navigable"
                      />
                    )}
                  </svg>
                )}
              </div>
            ) : (
              <article>
                Type <code>a → b</code> using <code>-&gt;</code> to connect two
                blocks.
              </article>
            )}
          </div>
        </div>
      </section>
      {picker !== false && (
        <Picker
          key={picker === "export" ? "export" : picker ? "recent" : "commands"}
          title={
            picker === "export"
              ? "Export full diagram"
              : picker
                ? "Recent files"
                : "Search commands"
          }
          close={() => pick(false)}
          items={
            picker === "export"
              ? Object.entries(formats).map(([id, label]) => ({
                  id,
                  label,
                  hint: id === "exportPNG" ? "Default" : "",
                  disabled: !ready,
                }))
              : picker
                ? picker.map((path) => ({
                    id: path,
                    label: path,
                    hint: "",
                    disabled: false,
                  }))
                : Object.entries(labels).map(([id, label]) => ({
                    id,
                    label,
                    hint: keys[id]?.replace("Mod", mac ? "Cmd" : "Ctrl") || "—",
                    disabled:
                      (["reload", "overwrite"].includes(id) && !conflict) ||
                      ((isFormat(id) || id === "export") && !ready),
                  }))
          }
          choose={(id) => {
            pick(false);
            if (Array.isArray(picker)) {
              recentPath.current = id;
              run.current("openRecent");
            } else run.current(id);
          }}
        />
      )}
      <footer>
        <b>
          {doc.text !== doc.base ? "Unsaved" : doc.path ? "Saved" : "New file"}
        </b>{" "}
        <span role="status">{notice || keyError || error || "D2 · Local"}</span>
        <small>
          {cursor} · {engine} · {Math.round(camera.z * 100)}%
        </small>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
