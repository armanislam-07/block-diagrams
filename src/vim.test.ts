import { test, expect } from "vitest";
import { Compartment, EditorState } from "@codemirror/state";
import { history, undoDepth } from "@codemirror/commands";
import { vim } from "@replit/codemirror-vim";
import { bindings } from "./model";

test("Vim can be bound without taking save or palette shortcuts", () => {
  const keys = bindings('{"vim":"Mod+Shift+v"}');
  expect(keys.vim).toBe("Mod+Shift+v");
  expect(keys.save).toBe("Mod+s");
  expect(keys.palette).toBe("Mod+k");
  expect(() => bindings('{"vim":"Mod+s"}')).toThrow();
});

test("switching Vim preserves the buffer, selection and undo history", () => {
  const slot = new Compartment();
  let state = EditorState.create({ extensions: [slot.of([]), history()] });
  state = state.update({
    changes: { from: 0, insert: "Sensor -> Motor" },
    selection: { anchor: 3 },
  }).state;
  for (const mode of [vim({ status: true }), [], vim({ status: true }), []]) {
    state = state.update({ effects: slot.reconfigure(mode) }).state;
    expect(state.doc.toString()).toBe("Sensor -> Motor");
    expect(state.selection.main.head).toBe(3);
    expect(undoDepth(state)).toBe(1);
  }
});
