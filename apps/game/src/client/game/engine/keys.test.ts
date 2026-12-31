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

describe("a key whose release is never heard", () => {
  const letGo = vi.fn();
  onRelease(letGo);

  it("is let go when Alt or Cmd takes the keyboard away", () => {
    for (const key of ["Alt", "AltGraph", "Meta"]) {
      letGo.mockClear();
      const preventDefault = vi.fn();
      expect(press(field("BODY"), key, { preventDefault }), key).toBe(false);
      expect(letGo, key).toHaveBeenCalledOnce();
      expect(preventDefault.mock.calls.length, key).toBe(key === "Alt" ? 1 : 0);
    }
  });

  it("isn't heard at all when it belongs to a shortcut, but its release is", () => {
    for (const held of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
      expect(press(field("BODY"), "m", held)).toBe(true);
      expect(press(field("BODY"), "m", { ...held, type: "keyup" })).toBe(false);
    }
    expect(press(field("BODY"), "Z", { shiftKey: true })).toBe(false);
    letGo.mockClear();
    press(field("BODY"), "Control", { ctrlKey: true });
    expect(letGo).not.toHaveBeenCalled();
  });
});
