import { describe, expect, it, vi } from "vitest";
import { fieldOf, guardKey, onRelease, releaseKeys } from "./keys.js";

const field = (nodeName: string, more: object = {}) => ({ nodeName, blur: vi.fn(), ...more });
const press = (target: object, key: string, more: object = {}) => {
  const event = { type: "keydown", key, target, composedPath: () => [target], stopImmediatePropagation: vi.fn(), ...more };
  guardKey(event);
  return event.stopImmediatePropagation.mock.calls.length > 0;
};

describe("the keys and what is typed", () => {
  it("keeps every key of a field from the game, let go or pressed", () => {
    for (const el of [field("TEXTAREA"), field("SELECT"), field("INPUT", { type: "text" }), field("INPUT", { type: "number" }), field("INPUT", { type: "search" }), field("DIV", { isContentEditable: true })]) {
      for (const key of ["m", "z", "q", "s", "d", "b", "p", "1", "Tab", " ", "ArrowUp", "Escape"]) {
        expect(press(el, key), `${el.nodeName} ${key}`).toBe(true);
        expect(press(el, key, { type: "keyup" }), `${el.nodeName} ${key}`).toBe(true);
      }
    }
  });

  it("leaves the game its keys everywhere else", () => {
    for (const el of [field("BODY"), field("CANVAS"), field("BUTTON"), field("INPUT", { type: "checkbox" })]) expect(press(el, "m"), el.nodeName).toBe(false);
    const slider = field("INPUT", { type: "range" });
    expect(press(slider, "ArrowLeft")).toBe(true);
    expect(press(slider, "z")).toBe(false);
    expect(press(slider, "Escape")).toBe(false);
  });

  it("finds the field inside a shadow root", () => {
    const inside = field("INPUT", { type: "text" });
    expect(fieldOf({ target: field("DIV"), composedPath: () => [inside] })).toBe(inside);
  });

  it("leaves the field on Escape, but not while a word is being composed", () => {
    const el = field("TEXTAREA");
    press(el, "Escape", { isComposing: true });
    press(el, "Escape", { keyCode: 229 });
    press(el, "Escape", { type: "keyup" });
    expect(el.blur).not.toHaveBeenCalled();
    press(el, "Escape");
    expect(el.blur).toHaveBeenCalledOnce();
  });

  it("lets go of all that is held", () => {
    const [walk, light] = [vi.fn(), vi.fn()];
    onRelease(walk);
    onRelease(light);
    releaseKeys();
    expect(walk).toHaveBeenCalledOnce();
    expect(light).toHaveBeenCalledOnce();
  });
});
