# Keyboard shortcuts

[Home](../README.md) · [Practice diagrams](examples/README.md) · [Customize shortcuts](#customize-shortcuts)

Press **Cmd+K** on macOS or **Ctrl+K** on Windows to see the current bindings. Type part of a command name, move with ↑ or ↓, then press Enter to run it or Escape to cancel. The tables below show the defaults. The last column gives the exact spelling for `keybindings.json`.

## Files and commands

| Action | macOS | Windows | Command ID |
| --- | --- | --- | --- |
| Command palette | Cmd+K | Ctrl+K | `palette` |
| New | Cmd+N | Ctrl+N | `new` |
| Open | Cmd+O | Ctrl+O | `open` |
| Open project folder | Cmd+Shift+O | Ctrl+Shift+O | `openProject` |
| Add diagram | Cmd+T | Ctrl+T | `addDiagram` |
| Rename current diagram | F2 | F2 | `renameDiagram` |
| Delete current diagram | Cmd+Shift+Delete | Ctrl+Shift+Delete | `deleteDiagram` |
| Next diagram | Cmd+Shift+J | Ctrl+Shift+J | `nextDiagram` |
| Previous diagram | Cmd+Shift+H | Ctrl+Shift+H | `previousDiagram` |
| Recent files | Cmd+P | Ctrl+P | `recent` |
| Save | Cmd+S | Ctrl+S | `save` |
| Save as | Cmd+Shift+S | Ctrl+Shift+S | `saveAs` |
| Export or copy | Cmd+E | Ctrl+E | `export` |
| Open keybindings | Cmd+Shift+K | Ctrl+Shift+K | `editKeys` |
| Quit | Cmd+Q | Ctrl+Q | `quit` |

## Editor and preview

| Action | macOS | Windows | Command ID |
| --- | --- | --- | --- |
| Focus the source | Cmd+1 | Ctrl+1 | `editor` |
| Focus the preview | Cmd+2 | Ctrl+2 | `preview` |
| Toggle line comments | Cmd+/ | Ctrl+/ | `comment` |
| Fit the whole diagram | Cmd+0 | Ctrl+0 | `fit` |
| Zoom in | Cmd+= | Ctrl+= | `zoomIn` |
| Zoom out | Cmd+− | Ctrl+− | `zoomOut` |
| Cycle layout engines | Cmd+L | Ctrl+L | `layout` |
| [Insert State Machine Loop](../README.md#insert-a-state-machine-loop) | Cmd+Shift+L | Ctrl+Shift+L | `loop` |
| Toggle Properties | Cmd+Shift+P | Ctrl+Shift+P | `properties` |
| Undo visual edit | Cmd+Z | Ctrl+Z | `undoEdit` |
| Redo visual edit | Cmd+Shift+Z | Ctrl+Shift+Z | `redoEdit` |

With preview focus, use the arrow keys to pan. To jump from a block to its source, leave drawing mode with Escape and click the block.

## Drawing

Focus the preview first. Press each letter on its own, without Cmd or Ctrl.

| Key | What to do | Command ID |
| --- | --- | --- |
| V | Select a block, drag to move it or drag the lower-right handle to resize | `select` |
| R | Draw a rectangle | `rect` |
| D | Draw a decision diamond | `diamond` |
| O | Draw an ellipse | `oval` |
| B | Draw a database cylinder | `databaseTool` |
| T | Place text | `textTool` |
| C | Click the source block, then a block or midpoint circle | `connect` |
| Enter | Rename a selected block | `rename` |
| Delete or Backspace | Remove a selected block and its simple connections | `remove` |
| A | Release the selected block to automatic layout | `unpin` |
| G | Toggle snapping. Hold Option on Mac or Alt on Windows to bypass it during a drag | `snap` |
| Escape | Cancel a label prompt or return to Browse | `browse` |

## Commands without default shortcuts

Search by name in the palette. The IDs below follow the same order as the actions.

| Actions | Command IDs |
| --- | --- |
| Horizontal, Vertical, Use Source Layout | `horizontal`, `vertical`, `auto` |
| Copy Style, Paste Style | `copyStyle`, `pasteStyle` |
| Export SVG, Copy PNG at 2× | `exportSVG`, `copyPNG` |
| Export PNG at 1×, 2×, 4× | `exportPNG1`, `exportPNG`, `exportPNG4` |
| Complete Node Name, Toggle Vim Mode | `complete`, `vim` |
| Insert Block, Connection or Container Snippet | `block`, `connection`, `container` |
| Insert Directional Section | `directionalSection` |
| Insert Decision or Database Snippet | `decision`, `database` |
| Reload from disk, Overwrite disk copy | `reload`, `overwrite` |

During snippet insertion, use Tab for the next field, Shift+Tab for the previous field and Escape to leave the snippet. For Vim keys, see [Vim mode](../README.md#vim).

## Customize shortcuts

1. Open **Open Keybindings** from the palette. The app opens `keybindings.json` in your system editor.
2. Merge the entries below with any existing preferences. Keep one outer pair of braces. Use `Mod` for Cmd on macOS and Ctrl on Windows.
3. Save, wait a second, then check the palette. Try **Mod+Shift+E** on a valid diagram to copy a PNG.

```json
{
  "copyPNG": "Mod+Shift+e",
  "decision": "Mod+Shift+d",
  "vim": "Mod+Shift+v"
}
```

Use a unique shortcut for each command. Invalid JSON, unknown IDs or conflicting shortcuts leave the last working configuration active. Remove an entry to restore its default, or save `{}` to restore all defaults.
