<p align="center">
  <img src="icon.svg" width="112" height="112" alt="Block Diagrams logo">
</p>

<h1 align="center">Block Diagrams</h1>

<p align="center">
  <strong>Download v1.5.0</strong><br>
  <a href="https://github.com/armanislam-07/block-diagrams/releases/download/v1.5.0/Block.Diagrams_1.5.0_aarch64.dmg">macOS · Apple silicon (.dmg)</a>
  &nbsp; | &nbsp;
  <a href="https://github.com/armanislam-07/block-diagrams/releases/download/v1.5.0/Block.Diagrams_1.5.0_x64-setup.exe">Windows · x64 (.exe)</a>
</p>

A local D2 editor for macOS and Windows. Edit the source on the left and see the diagram on the right. The app bundles the D2 WebAssembly engine and works offline. Each document is a UTF-8 `.d2` file.

[All keyboard shortcuts](docs/keyboard.md) · [Hands-on examples](docs/examples/README.md) · [Build from source](#build-and-verify)

[![Temperature alarm with a decision, alert and database](docs/examples/temperature.svg)](docs/examples/temperature.d2)

[Try the temperature alarm](docs/examples/README.md#2-style-a-temperature-alarm) to practice styling blocks and exporting an image.

## Project tabs

Choose **Open Project** and select a folder. Each top-level `.d2` file appears as a tab in filename order. Choose an empty folder to start a project and name the first diagram. Use **Add Diagram** to create another file in that folder.

Switching tabs saves pending edits and checks for disk conflicts. Each tab keeps its own undo history while the project is open. Double-click a tab or press **F2** to rename the file in place. Press Enter to confirm or Escape to cancel. Reopen the folder to refresh the list after renaming or removing files outside the app. **New**, **Open** and **Save As** to a different path return to single-file editing.

Right-click a tab and choose **Delete Diagram**, or press **Cmd+Shift+Delete** on macOS or **Ctrl+Shift+Delete** on Windows. Check the path before confirming. The app saves edits first and moves the file to Trash or the Recycle Bin. It opens the next tab, falls back to the previous tab, or starts a blank document if the project is empty. To restore a diagram, move it back into the folder and reopen the project.

## Install and try it

Download the installer for your platform from [GitHub Releases](https://github.com/armanislam-07/block-diagrams/releases/latest). On Apple silicon Macs, open the DMG and drag Block Diagrams into Applications. On Windows x64, run the NSIS installer. These are unsigned test builds. Operating systems may display security warnings. The Windows build requires WebView2.

Start with this example and save it as `sensor.d2`.

```d2
direction: right
Sensor -> Controller -> Motor
Controller -> Log
Log: Records {shape: cylinder}
```

![Sensor connected to a controller, motor and log](docs/examples/sensor.svg)

Click a block to jump to its source. Drag to pan, use the zoom controls or pinch to zoom, and use Fit to reset. Focus the preview to pan with the arrow keys. The Horizontal command edits the direction in source. Layout overrides affect the current session and exports. Choose **Use Source Layout** to clear an override.

## Mix horizontal and vertical directions

Choose **Insert Directional Section** from Edit or the command palette to insert a transparent container. Tab through the section name, direction and block names. Change `down` to `up`, `left` or `right` as needed. For example:

```d2
direction: right

vertical_section: "" {
  style.stroke: transparent
  style.fill: transparent
  direction: down
  A -> B
}
vertical_section.B -> C
```

This puts B below A and C to the right. Give each section a unique name and use that name when connecting to its blocks from outside. In D2, `direction` applies to a whole diagram or container, not to just the next connection. The app uses TALA when a container has a direction, including for exports; other D2 viewers also need TALA for this layout. Removing all container directions and pins restores the selected layout engine.

## Insert a state machine loop

Press **Mod+Shift+L** or choose **Edit → Insert State Machine Loop** on a blank line. The group title and outer box are hidden by default. Replace `transparent` in `style.stroke` or `style.fill` with a color such as `"#2563EB"` to show the border or background. Adjust `style.stroke-width` and `style.border-radius` to change the outline thickness and corner radius. Give each loop a unique ID, then press Tab to edit the state labels in reading order. The `loop` command inserts a two-by-two D2 grid with clockwise arrows. Keep `grid-rows` before `grid-columns` so D2 fills each row first.

## Draw directly in the preview

Click **Rectangle** or press Mod+2 and then R. Drag from one corner to the other, enter the label and press Enter. A click without dragging creates a default-sized block. The editor inserts plain D2 with a stable ID, label, shape, size and position. You can keep typing D2 alongside the drawn blocks.

Drawing shortcuts apply while the preview has focus. They're also available in **Draw** and the command palette.

| Key | Action |
| --- | --- |
| V | Select a block. Drag it to move it or use its lower-right handle to resize it |
| R / D / O | Draw a rectangle, diamond or ellipse |
| B / T | Draw a database or text |
| C | Click or drag from a block to another block or a midpoint circle |
| Enter | Rename the selected block without changing its ID or connections |
| Delete or Backspace | Remove the selected block and its simple connections |
| A | Return the selected block to automatic positioning |
| G | Toggle the 10-unit grid and alignment guides. Hold Alt or Option to bypass snapping |
| Mod+Z / Mod+Shift+Z | Undo or redo a visual edit |
| Escape | Cancel the label prompt or leave drawing mode for click-to-code navigation |

**Connect to an arrow.** Press **C** and drag a block to the circle on a straight horizontal or vertical connection between top-level blocks. With snapping on, the source block centers on the midpoint. Hold Option or Alt to keep its position. The app pins the endpoints and writes an indexed D2 connection such as `Alarm -> (Sensor -> Controller)[0]`. In Select mode, drag a block near the midpoint guide to align it without adding an arrow.

**Automatic and manual layout can coexist.** Drawn blocks and blocks you drag have explicit `left` and `top` values. The app uses TALA while any block is pinned. Unpinned nodes still flow automatically. Select a block and press A, or remove both properties in source, to release it without changing its size. Once the last pin is removed, the previous layout selection applies again. Other D2 viewers also need TALA to honor these coordinates.

D2 positions must be nonnegative. Moving past the origin can shift the stored coordinates of other pins together to keep their relative placement intact. In Select mode, drag empty space to pan. Use Fit to see the entire drawing.

## Style blocks and diagrams

Click **Style** or press **Mod+Shift+P** to open Properties. Choose a theme for the diagram, or click a block to change its fill, border and text colors. Choose Default, Mono or an installed font under Typography, adjust the font size, and toggle bold, italic or underline.

Installed family names are encoded in a D2 class. Other D2 viewers use Default. SVG files reference local fonts, so use PNG for sharing when the recipient lacks the font. Layout still uses Default metrics, so wide fonts may need a wider block.

Shift-click more blocks to apply a change to all of them. The panel shows the last selected block. Use **Copy Style** and **Paste Style** to reuse its appearance. Changes are saved in the same D2 source as the diagram. Explicit block colors override theme colors.

## Keyboard reference

See the [complete keyboard guide](docs/keyboard.md) for platform-specific shortcuts, command IDs and examples of custom bindings.

Use Cmd on macOS and Ctrl on Windows wherever the table says Mod.

| Shortcut | Action |
| --- | --- |
| Mod+K | Search commands. Use arrows, Enter and Escape |
| Mod+N / Mod+O / Mod+P | New, open or pick a recent file |
| Mod+S / Mod+Shift+S | Save or Save As |
| Mod+E | Export full SVG, PNG at 1×, 2× or 4×, or copy a 2× image |
| Mod+1 / Mod+2 | Focus editor or preview |
| Mod+0 / Mod+= / Mod+- | Fit, zoom in or zoom out |
| Mod+L | Cycle Dagre, ELK and TALA |
| Mod+Shift+L | [Insert a state machine loop](#insert-a-state-machine-loop) |
| Mod+Shift+P | Toggle Properties |
| Mod+/ | Toggle comments on the current line or selection |
| Mod+Shift+K | Edit keybindings |
| Mod+Q | Quit. For unsaved edits, Yes saves, No discards and Cancel keeps the app open. |

In the palette, search for **Complete Node Name** or **Insert**. Block, connection, container, decision, database and state machine loop snippets support Tab, Shift+Tab and Escape.

### Vim

Click **Vim off** above the source or run **Toggle Vim Mode**. The preference persists locally across launches and starts disabled on a fresh installation. The editor panel shows the current mode. Try `i` to insert, Escape for Normal, `v` for Visual, `u` to undo and `:w` followed by Enter to save. Application shortcuts take priority. Use the app's Save As and Quit commands for file management. This is CodeMirror Vim emulation with a subset of Vim functionality.

### Configuration and recovery

**Open Keybindings** opens `keybindings.json` in the system text editor. Save plain JSON with command IDs from [the defaults](src/model.ts). For example, this adds a shortcut for Vim.

```json
{
  "vim": "Mod+Shift+v"
}
```

Omitted commands retain their defaults. The app checks for changes every second. Duplicate or invalid bindings keep the last working set active.

Named documents autosave after one second of inactivity, including syntax errors. Save immediately with Mod+S. The app preserves LF or CRLF and replaces files atomically. A conflict pauses automatic replacement. **Save As** keeps both versions, **Reload** discards local edits and **Overwrite** replaces the disk version.

The application configuration folder contains the shortcut file, recent paths and a temporary recovery draft when edits are pending. Find it beside the file opened by **Open Keybindings**. On restart the editor restores an outstanding draft. Save a recovered untitled buffer to choose its permanent path. Use one running instance to avoid competing over recovery data.

### Limits

- One active document and the root diagram. Local imports and multi-board browsing are outside v1.
- Visual editing works best on ordinary top-level blocks. D2 may reject pins inside containers. Edit chained connections, generated nodes and complex container deletions in source. A syntax error keeps the last valid image visible and disables drawing, navigation and export until corrected.
- Generated nodes and ambiguous source references may lack a jump target. Hit testing uses block bounds. Use Fit if navigation appears misaligned after dragging.
- PNG output is limited to 16,384 pixels per side and 16,777,216 pixels overall. Choose a smaller scale or SVG for larger diagrams.

## Build and verify

Install Node.js 24, stable Rust and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). Run `npm ci` and `npm run tauri dev`. Development and initial dependency installation require build tools and may need network access.

```sh
npm run typecheck
npm run lint
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
```

Run `npm run tauri -- build --bundles dmg` on macOS or `npm run tauri -- build --bundles nsis` on Windows. Find installers in `src-tauri/target/release/bundle`. CI uploads versioned artifacts for both platforms. It does not publish a public release.

## Release smoke test

Run this checklist on each target OS before distributing a release.

- [ ] Verify package and Cargo versions match. Install on a clean machine and launch offline.
- [ ] Open the example, edit, save, restart and reopen. Check LF and CRLF documents and a Unicode path.
- [ ] Confirm Vim starts off. Toggle it, exercise Normal, Visual, Insert, undo, `:w` and Mod+K, then restart and verify persistence. Disable it and type normally.
- [ ] Navigate all controls by keyboard. Check focus indicators, palette search and scrolling, snippet fields, invalid shortcuts and live reload.
- [ ] Draw and label two blocks, connect them, resize, move, undo and redo. Save and reopen. Release one pin, then both, and verify automatic layout resumes.
- [ ] Try all layouts, pan and zoom at normal and high display scaling. Click nested blocks after dragging. Confirm dragging alone never moves the cursor.
- [ ] Introduce an error and check the last image stays visible. Repair it, export SVG and all PNG scales and paste Copy PNG into a native app.
- [ ] Test external edits, cancelled saves and crash recovery using disposable files. Confirm no silent overwrite.
