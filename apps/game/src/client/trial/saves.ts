export const PREFIX = "a9-essai:";

type Saves = Pick<Storage, "getItem" | "setItem" | "removeItem" | "clear" | "key"> & { readonly length: number };

/**
 * A trial has the address of the real game, so the browser would give both the same saves.
 * Here every name gets a prefix: the trial starts from nothing and never touches the real progress.
 */
export function keepApart(saves: Saves): void {
  const { getItem, setItem, removeItem, key } = saves;
  saves.getItem = function (this: Saves, name) {
    return getItem.call(this, PREFIX + name);
  };
  saves.setItem = function (this: Saves, name, value) {
    setItem.call(this, PREFIX + name, value);
  };
  saves.removeItem = function (this: Saves, name) {
    removeItem.call(this, PREFIX + name);
  };
  saves.clear = function (this: Saves) {
    const names = Array.from({ length: this.length }, (_, i) => key.call(this, i));
    for (const name of names) if (name?.startsWith(PREFIX)) removeItem.call(this, name);
  };
}
