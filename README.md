# Block Diagrams

A local D2 editor for macOS and Windows. Edit the source on the left and see the diagram on the right. The app bundles the D2 WebAssembly engine and works offline. Each document is a UTF-8 `.d2` file.

## Install and try it

Download the versioned artifact for your platform from a successful **Desktop** workflow run. Unzip the artifact. On macOS, open the DMG and drag Block Diagrams into Applications. On Windows, run the NSIS installer. These are unsigned test builds. Operating systems may display security warnings. The Windows build requires WebView2.

Start with this example and save it as `sensor.d2`.

```d2
direction: right
Sensor -> Controller -> Motor
Controller -> Log
Log: Records {shape: cylinder}
```

Click a block to jump to its source. Drag to pan, use the zoom controls or pinch to zoom, and use Fit to reset. Focus the preview to pan with the arrow keys. The Horizontal command edits the direction in source. Layout overrides affect the current session and exports. Choose **Use Source Layout** to clear an override.

## Keyboard reference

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
| Mod+/ | Toggle comments on the current line or selection |
| Mod+Shift+K | Edit keybindings |
| Mod+Q | Quit |

In the palette, search for **Complete Node Name** or **Insert**. Block, connection, container, decision and database snippets support Tab, Shift+Tab and Escape.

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
- D2 positions individual nodes. A syntax error keeps the last valid image visible and disables source navigation and export until corrected.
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
- [ ] Try all layouts, pan and zoom at normal and high display scaling. Click nested blocks after dragging. Confirm dragging alone never moves the cursor.
- [ ] Introduce an error and check the last image stays visible. Repair it, export SVG and all PNG scales and paste Copy PNG into a native app.
- [ ] Test external edits, cancelled saves and crash recovery using disposable files. Confirm no silent overwrite.
