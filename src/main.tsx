/// <reference types="vite/client" />
import { Properties } from "./Properties";
import { applyFonts, readStyle, styleEdit, type Style } from "./appearance";
import { Draw } from "./Draw";
import {
  drawLabels,
  shapes,
  preserve,
  rebase,
  rewrite,
  pinned,
  type Edit,
  type Sheet,
} from "./drawing";
import { isolateHistory, undo, redo } from "@codemirror/commands";
import { hit, type Region } from "./navigation";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { D2 } from "@d2lang/d2";
import { compileDiagram, scopedDirection } from "./layout";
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

type Project = { name: string; tabs: { path: string; name: string }[] };
type Doc = { project?: Project; text: string; base: string; path: string | null };
const file = <T,>(op: string, data: unknown = {}) =>
  invoke<T>("file", { op, data });
const mac = navigator.platform.includes("Mac");
const labels: Record<string, string> = {
  ...drawLabels,
  properties: "Toggle Properties",
  copyStyle: "Copy Style",
  pasteStyle: "Paste Style",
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
  loop: "Insert State Machine Loop",
  directionalSection: "Insert Directional Section",
  openProject: "Open Project…",
  addDiagram: "Add Diagram…",
  deleteDiagram: "Delete Diagram…",
  renameDiagram: "Rename Diagram…",
  nextDiagram: "Next Diagram",
  previousDiagram: "Previous Diagram",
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
  const [tool, toolState] = useState("");
  const toolRef = useRef("");
  const [ids, selection] = useState<string[]>([]);
  const [properties, showProperties] = useState(false);
  const [copied, setCopied] = useState(false);
  const selected = ids.at(-1) ?? "";
  const many = useRef<string[]>([]);
  const select = (id: string, extend = false) => {
    const next = !id
      ? []
      : extend
        ? many.current.includes(id)
          ? many.current.filter((v) => v !== id)
          : [...many.current, id]
        : [id];
    many.current = next;
    selection(next);
  };
  const [snap, toggleSnap] = useState(true);
  const [rename, renaming] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const submit = useRef<(edit: Edit) => void>(() => {});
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

  const tabMenu = useRef<HTMLDialogElement>(null);
  const menuPath = useRef("");
  const renameDialog = useRef<HTMLDialogElement>(null);
  const filename = useRef<HTMLInputElement>(null);
  const [renameError, setRenameError] = useState("");
  const recentPath = useRef("");
  const editor = useRef<HTMLDivElement>(null);
  const run = useRef<(id: string, path?: string) => void>((_) => {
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

    let drawing: Sheet | null = null;
    let editing = false;
    let shiftNext = { x: 0, y: 0 };
    const emptyBox = () =>
      [1000, 1000, panel.clientWidth || 600, panel.clientHeight || 500].join(
        " ",
      );
    function choose(id: string) {
      toolRef.current = id;
      toolState(id);
      renaming(false);
      if (!id) select("");
      panel.focus();
    }
    async function compile(source: string) {
      return compileDiagram(d2, source, layout);
    }
    submit.current = (action) => {
      const { edit, shift } = rebase(action);
      const snapshot = drawing;
      if (!snapshot || editing || snapshot.source !== view.state.doc.toString())
        return;
      editing = true;
      const version = rev;
      enqueue(async () => {
        try {
          const next = rewrite(snapshot, edit, shift);
          if (next === snapshot.source) return;
          const checked = next.trim() ? await compile(next) : null;
          if (version !== rev || snapshot !== drawing) {
            warn("Source changed. Try the edit again.");
            return;
          }
          if (
            edit.kind === "remove" &&
            checked?.diagram.shapes?.some((s) => s.id === edit.id)
          )
            throw Error(
              "Other references remain. Remove this block in source.",
            );
          if (
            edit.kind === "remove" &&
            snapshot.result?.diagram.shapes?.some(
              (old) =>
                old.id !== edit.id &&
                !checked?.diagram.shapes?.some((s) => old.id === s.id),
            )
          )
            throw Error(
              "Cannot remove without affecting another block. Edit the D2 source.",
            );
          if (edit.kind === "move" || edit.kind === "create") {
            const placed = checked?.diagram.shapes?.find(
              (s) => s.id === edit.id,
            );
            if (
              !placed?.pos ||
              Math.abs(placed.pos.x - edit.box.x) > 1 ||
              Math.abs(placed.pos.y - edit.box.y) > 1
            )
              throw Error(
                "D2 cannot pin this block here. Try a top-level block.",
              );
          }
          let from = 0,
            end = snapshot.source.length,
            stop = next.length;
          while (
            from < end &&
            from < stop &&
            next[from] === snapshot.source[from]
          )
            from++;
          while (
            end > from &&
            stop > from &&
            next[stop - 1] === snapshot.source[end - 1]
          ) {
            end--;
            stop--;
          }
          shiftNext = shift;
          view.dispatch({
            changes: { from, to: end, insert: next.slice(from, stop) },
            annotations: isolateHistory.of("full"),
          });
          if (edit.kind === "remove") select("");
        } finally {
          editing = false;
        }
      });
    };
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
      const shift = shiftNext;
      shiftNext = { x: 0, y: 0 };
      const id = ++rev;
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const source = view.state.doc.toString();
        try {
          const result = source.trim() ? await compile(source) : null;
          if (id !== rev) return;
          const image = result
            ? applyFonts(await d2.render(result.diagram, result.renderOptions), result.diagram.shapes ?? [])
            : "";
          if (id === rev)
            nodes =
              result?.diagram.shapes
                ?.map((s) => s.id)
                .filter((id): id is string => !!id) ?? [];
          if (id !== rev) return;
          active = result ? overlay(source, result, image) : null;
          setFrame(active);
          const locked = result && pinned(result);
          setEngine(locked ? "TALA · pinned" : result && scopedDirection(result) ? "TALA · direction" : layout || "Auto");
          const before = drawing;
          const box = active?.box ?? emptyBox();
          const byId = new Map(
            result?.diagram.shapes?.map((s) => [s.id, s.pos]),
          );
          drawing = {
            source,
            result,
            box,
            regions: (active?.regions ?? []).filter((r) => {
              const pos = byId.get(r.id);
              return pos?.x === r.x && pos.y === r.y;
            }),
          };
          if (many.current.some((id) => !byId.has(id))) {
            many.current = many.current.filter((id) => byId.has(id));
            selection(many.current);
          }
          setSheet(drawing);
          if (before && toolRef.current && source.trim() && active && locked) {
            const w = panel.clientWidth,
              h = panel.clientHeight;
            if (w && h) move((v) => preserve(before.box, box, w, h, v, shift));
          } else if (
            !source.trim() ||
            (before?.result && pinned(before.result) && !locked)
          )
            move(fit);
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
    const states = new Map<string, { text: string; state: EditorView["state"] }>();
    function load(next: Doc, switching = false) {
      if (switching && current.path)
        states.set(current.path, { text: current.text, state: view.state });
      else states.clear();
      const cached = next.path && states.get(next.path);
      clearTimeout(saveTimer);
      view?.destroy();
      nodes = [];
      current = next;
      drawing = null;
      setSheet(null);
      choose("");
      showProperties(false);
      move(fit);
      position("Ln 1, Col 1");
      setDoc(next);
      show("");
      report("");
      flag(false);
      view = new EditorView({
        parent: editor.current!,
        state: cached && cached.text === next.text ? cached.state : undefined,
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
      current = { ...current, path, base: snapshot.text,
        project: snapshot.path === path ? snapshot.project : undefined };
      setDoc(current);
      flag(false);
      await file(current.text === current.base ? "clear" : "draft", current);
      if (snapshot.path !== path) await file("remember");
      return current.text === current.base;
    }
    let clipboard: Style | undefined;
    async function command(id: string, target?: string) {
      warn("");
      pick(false);
      const dialog = renameDialog.current!;
      if (dialog.open && id !== "applyRename") return;
      if (id === "deleteDiagram") {
        if (target && target !== current.path) return;
        if (!current.path) {
          warn("There is no saved diagram to delete.");
          return;
        }
        if (current.text !== current.base && !(await save("save"))) return;
        const workspace = document.querySelector("section")!;
        workspace.inert = true;
        let next: Doc | null;
        try {
          next = await file<Doc | null>(id, {
            path: current.path, base: current.base, project: !!current.project,
          });
        } finally {
          workspace.inert = false;
          view.focus();
        }
        if (next) {
          const removed = current.path;
          load(next, !!next.project);
          states.delete(removed);
          await file("clear");
          if (next.path) await file("remember");
        }
        return;
      }
      if (id === "renameDiagram") {
        if (target && target !== current.path) return;
        if (!current.path) {
          await save("saveAs");
          return;
        }
        const input = filename.current!;
        input.value = current.path.split(/[\\/]/).pop()!.replace(/\.d2$/i, "");
        setRenameError("");
        dialog.showModal();
        input.select();
        return;
      }
      if (id === "applyRename") {
        if (!dialog.open || !current.path) return;
        try {
          if (current.text !== current.base && !(await save("save"))) return;
          const tab = await file<{ path: string; name: string }>("renameDiagram", {
            name: target, base: current.base,
          });
          const project = current.project;
          const tabs = project?.tabs.map((item) =>
            item.path === current.path ? tab : item,
          ).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
          states.delete(current.path);
          states.delete(tab.path);
          current = { ...current, path: tab.path,
            project: project && tabs ? { ...project, tabs } : undefined };
          setDoc(current);
          dialog.close();
          view.focus();
          await file("remember");
        } catch (error) {
          if (!dialog.open) throw error;
          if (String(error).includes("Disk conflict")) {
            dialog.close();
            flag(true);
          } else setRenameError(String(error));
        }
        return;
      }
      if (id === "properties") {
        choose("select");
        showProperties((v) => !v);
        return;
      }
      if (id === "copyStyle" || id === "pasteStyle") {
        const last = many.current.at(-1);
        if (!last || !drawing || !output) {
          warn("Select a block first.");
          return;
        }
        if (id === "copyStyle") {
          clipboard = readStyle(drawing, last);
          setCopied(!!clipboard);
          warn("Style copied");
        } else if (clipboard)
          submit.current(styleEdit(many.current, clipboard));
        else warn("Copy a style first.");
        return;
      }
      if (Object.hasOwn(drawLabels, id)) {
        if (id === "undoEdit" || id === "redoEdit") {
          (id === "undoEdit" ? undo : redo)(view);
          return;
        }
        if (id === "browse") {
          choose("");
          showProperties(false);
          return;
        }
        if (id === "snap") {
          toggleSnap((v) => !v);
          choose(toolRef.current || "select");
          return;
        }
        if (id === "select" || id === "connect" || Object.hasOwn(shapes, id)) {
          if (!view.state.doc.length && drawing) {
            drawing = { ...drawing, box: emptyBox() };
            setSheet(drawing);
          }
          if (id !== "select") {
            select("");
            showProperties(false);
          } else if (!toolRef.current) showProperties(true);
          choose(id);
          return;
        }
        if (many.current.length > 1) {
          warn("Select just one block for that action.");
          return;
        }
        const block = many.current.at(-1);
        if (!block || !drawing?.regions.some((r) => r.id === block)) {
          warn("Select a block with V first.");
          return;
        }
        choose("select");
        if (id === "rename") renaming(true);
        else if (id === "remove" || id === "unpin")
          submit.current({ kind: id, id: block });
        return;
      }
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
          states.clear();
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
          if (drawing?.result && pinned(drawing.result))
            warn(
              "Pinned blocks need TALA. Auto position (A) releases a selected block.",
            );
          else if (drawing?.result && scopedDirection(drawing.result))
            warn("Container directions use TALA. Remove them to change layout engines.");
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
      if (id === "quit") {
        if (current.text !== current.base) {
          const snapshot = current;
          const choice = await file<string>("confirmQuit");
          if (current !== snapshot) return;
          if (choice === "save") {
            if (!(await save("save"))) return;
          } else if (choice !== "discard") return;
        }
        await file("clear");
        await file("quit");
        return;
      }
      const switching = ["switchDiagram", "addDiagram", "nextDiagram", "previousDiagram"].includes(id);
      if (switching) {
        if (!current.project) {
          warn("Open a project folder first.");
          return;
        }
        const tabs = current.project.tabs;
        if (id === "nextDiagram" || id === "previousDiagram") {
          const i = tabs.findIndex((tab) => tab.path === current.path);
          target = tabs[(i + (id === "nextDiagram" ? 1 : -1) + tabs.length) % tabs.length].path;
          id = "switchDiagram";
        }
        if (target === current.path) return;
        if (current.text !== current.base && !(await save("save"))) return;
      } else if (id === "reload") {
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
      // Block edits while the native file handle changes.
      const workspace = document.querySelector("section")!;
      workspace.inert = true;
      let next: Doc | null;
      try {
        next = await file<Doc | null>(
          id, id === "openRecent" ? recentPath.current : target ?? {},
        );
      } finally {
        workspace.inert = false;
        view.focus();
      }
      if (id === "reload" && next) next.project = current.project;
      if (id === "new" || next) {
        load(next ?? { text: "", base: "", path: null }, switching);
        if (next) await file("remember");
        await file("clear");
      }
    }
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (e.target instanceof HTMLInputElement && e.target.name === "label")
        return;
      if (
        document.activeElement === panel &&
        !e.altKey &&
        !e.metaKey &&
        !e.ctrlKey
      ) {
        const token =
          e.key === "Backspace"
            ? "Delete"
            : e.key.length === 1
              ? e.key.toLowerCase()
              : e.key;
        const id = Object.keys(drawLabels).find((k) => shortcuts[k] === token);
        if (id) {
          e.preventDefault();
          if (!e.repeat) run.current(id);
          return;
        }
      }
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
      const keyName = e.key === "Delete" || (mac && e.key === "Backspace")
        ? "Delete" : e.key.toLowerCase();
      const functionKey = e.key === "F2" && !e.shiftKey && !e.metaKey && !e.ctrlKey;
      if (e.altKey || (!functionKey && !(mac ? e.metaKey : e.ctrlKey))) return;
      const id = Object.keys(shortcuts).find(
        (k) =>
          shortcuts[k] ===
          (functionKey ? e.key : "Mod+" + (e.shiftKey ? "Shift+" : "") + keyName),
      );
      if (id) {
        if (
          (id === "undoEdit" || id === "redoEdit") &&
          document.activeElement !== panel
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat || id !== "deleteDiagram") run.current(id);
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
      run.current = (id, target) => {
        if (id === "applyRename" || id === "openRecent" || id === "switchDiagram" || Object.hasOwn(labels, id))
          enqueue(() => command(id, target));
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
        {["new", "open", "openProject", "save", "saveAs", "export", "palette"].map(button)}
        <small>{doc.path || "Untitled.d2"}</small>
      </header>
      <dialog ref={tabMenu} className="tab-menu" aria-label="Diagram actions"
        onClick={(event) => {
          if (event.target === tabMenu.current) tabMenu.current.close();
        }}>
        {["renameDiagram", "deleteDiagram"].map((id) => (
          <button key={id} onClick={() => {
            tabMenu.current!.close();
            run.current("switchDiagram", menuPath.current);
            run.current(id, menuPath.current);
          }}>
            {labels[id]}
            <kbd>{keys[id]?.replace("Mod", mac ? "Cmd" : "Ctrl")}</kbd>
          </button>
        ))}
      </dialog>
      <dialog ref={renameDialog} aria-label="Rename diagram" className="rename-file">
        <form onSubmit={(event) => {
          event.preventDefault();
          run.current("applyRename", filename.current!.value);
        }}>
          <label htmlFor="filename">Rename diagram</label>
          <div>
            <input id="filename" ref={filename} required autoComplete="off"
              onChange={() => setRenameError("")} />
            <span>.d2</span>
          </div>
          {renameError && <p role="alert">{renameError}</p>}
          <div>
            <button type="button" onClick={() => renameDialog.current?.close()}>Cancel</button>
            <button type="submit">Rename</button>
          </div>
        </form>
      </dialog>
      {doc.project && (
        <nav className="project" aria-label="Project diagrams">
          <b title={doc.project.name}>{doc.project.name || "Project"}</b>
          <div>
            {doc.project.tabs.map(({ path, name }) => (
              <button key={path} title={path + " · Double-click to rename"}
                onContextMenu={(event) => {
                  event.preventDefault();
                  menuPath.current = path;
                  const menu = tabMenu.current!;
                  menu.showModal();
                  menu.style.left = Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth)) + "px";
                  menu.style.top = Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight)) + "px";
                }}
                onDoubleClick={() => run.current("renameDiagram", path)}
                aria-current={doc.path === path ? "page" : undefined}
                ref={(element) => {
                  if (element && path === doc.path)
                    element.scrollIntoView({ inline: "nearest", block: "nearest" });
                }}
                onClick={() => run.current("switchDiagram", path)}>
                {name}{doc.path === path && doc.text !== doc.base && " •"}
              </button>
            ))}
          </div>
          {button("addDiagram")}
        </nav>
      )}
      {conflict && (
        <aside>
          File changed on disk. Autosave paused. {button("reload")}
          {button("saveAs")}
          {button("overwrite")}
        </aside>
      )}
      <section className={properties ? "with-properties" : ""}>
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
            <button
              aria-pressed={properties}
              title="Toggle Properties"
              onClick={() => run.current("properties")}
            >
              Style
            </button>
          </div>
          <div className="drawbar" aria-label="Drawing tools" role="toolbar">
            {[
              "select",
              "rect",
              "diamond",
              "oval",
              "databaseTool",
              "textTool",
              "connect",
              ...(tool ? ["snap", "browse"] : []),
            ].map((id) => (
              <button
                key={id}
                title={drawLabels[id] + " (" + keys[id] + ")"}
                aria-pressed={id === "snap" ? snap : tool === id}
                onClick={() => run.current(id)}
              >
                {drawLabels[id]} <kbd>{keys[id].toUpperCase()}</kbd>
              </button>
            ))}
          </div>
          {tool && (
            <div className="drawstatus">
              {ids.length > 1 ? (
                <>{ids.length} selected · choose Style to edit together</>
              ) : selected ? (
                <>
                  {selected} {button("rename")}
                  {button("unpin")}
                  {button("remove")}
                </>
              ) : tool === "select" ? (
                "Drag a block to pin it. Drag empty space to pan."
              ) : tool === "connect" ? (
                "Connect a block to another block or a midpoint circle."
              ) : (
                "Drag to draw, then enter a label."
              )}
            </div>
          )}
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
            ) : tool ? null : (
              <article>
                Type <code>a → b</code> using <code>-&gt;</code> to connect two
                blocks.
              </article>
            )}
            {tool && sheet && (
              <Draw
                key={tool}
                sheet={sheet}
                camera={camera}
                tool={tool}
                selected={selected}
                ids={ids}
                snap={snap}
                panel={canvas}
                choose={(id) => run.current(id)}
                select={select}
                submit={(edit) => submit.current(edit)}
                pan={(dx, dy) =>
                  move((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
                }
                rename={rename}
                finish={() => renaming(false)}
                disabled={!!error || (!ready && !!doc.text.trim())}
              />
            )}
          </div>
        </div>
        {properties && sheet && (
          <Properties
            key={JSON.stringify(ids)}
            sheet={sheet}
            ids={ids}
            disabled={!ready}
            submit={(a) => submit.current(a)}
            action={(id) => run.current(id)}
            copied={copied}
          />
        )}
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
