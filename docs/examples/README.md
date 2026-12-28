# Four diagrams to try

[Home](../../README.md) · [Keyboard shortcuts](../keyboard.md)

Open each linked `.d2` file on GitHub and copy its contents into a new document. You can also download the raw file and open it with **Cmd+O** or **Ctrl+O**. Use **Save As** before experimenting with a downloaded file because named files autosave.

## 1. Route a sensor signal

[Open sensor.d2](sensor.d2)

![Sensor feeds the controller, which drives a motor and writes to a log](sensor.svg)

```d2
direction: right
Sensor -> Controller -> Motor
Controller -> Log
Log: Records {shape: cylinder}
```

1. Change `Records` to `Event history`. The arrow stays connected because `Log` is the ID and the text after it is the label.
2. Add `Controller -> Display` on a new line. A third branch appears.
3. Change `right` to `down`. Use **Fit** to see the new layout.

**Try a snippet.** On a fresh line, open the command palette and run **Insert Database Snippet**. Type `backup`, press Tab, type `Backup records` and press Tab again. On the next line add `Log -> backup`.

## 2. Style a temperature alarm

[Open temperature.d2](temperature.d2)

![A temperature decision sends a yes to a pink alarm and a no to a green database](temperature.svg)

1. Open **Style** and click **Sound alarm**. Choose a different fill and increase the font size. Look for `alarm.style` properties or the updated values inside the `alarm` block.
2. Shift-click **Save reading** and enable italic. Both labels change while their individual fills stay intact.
3. Select only **Sound alarm**, run **Copy Style** in the palette, select **Read sensor** and run **Paste Style**. Compare the two blocks.
4. Open **Export** and choose **Copy PNG**. Paste into a document to check the whole diagram.

## 3. Connect a component inside a container

[Open device.d2](device.d2)

![A field unit contains a temperature sensor and radio. The radio sends readings through a gateway to storage.](device.svg)

The line `device.radio -> gateway: LoRa` connects the radio inside the field unit to an external gateway. The dot identifies the child. The text after the colon labels the arrow.

Add `battery -> radio` inside the braces of `device`. The battery should appear inside the field unit. Then add `gateway -> dashboard` after the closing brace to create an external destination.

## 4. Mix free placement with automatic layout

[Open pinned.d2](pinned.d2)

![Input and Filter have fixed positions. Output is automatically placed below Filter.](pinned.svg)

1. Press **Cmd+2** or **Ctrl+2**, then **V**. Drag **Filter**. Its `left` and `top` values change. **Output** has no coordinates, so the engine can move it.
2. Select **Filter** and press **A**. Its coordinates disappear. **Input** stays pinned.
3. Select **Input** and press **A**. With the final pin gone, try **Cmd+L** or **Ctrl+L** to compare layouts.

**Draw another branch.** Focus the preview, press **R**, drag a rectangle, type `Monitor` and press Enter. Press **C**, click **Filter**, then click **Monitor**. The new block has coordinates and the connection appears in the source. Press Escape to return to Browse.
