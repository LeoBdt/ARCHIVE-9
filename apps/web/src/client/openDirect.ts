// From the hub, le direct opens in the same page: the click that opened it has already let the
// sound in, which a new page load would lose in most browsers.
let leaveSite: (() => void) | null = null;

/** The site says how to take itself down before le direct takes its place. */
export function onOpenDirect(leave: () => void): void {
  leaveSite = leave;
}

export async function openDirect(): Promise<void> {
  try {
    leaveSite?.();
    for (const style of document.querySelectorAll('link[rel="stylesheet"], style')) style.remove();
    const html = document.documentElement;
    html.dataset.api = "/api/screen";
    html.dataset.login = "/acces";
    document.title = "Le direct · ARCHIVE-9";
    const canvas = document.createElement("canvas");
    canvas.id = "screen";
    canvas.width = 1024;
    canvas.height = 600;
    document.body.replaceChildren(canvas);
    history.pushState(null, "", "/direct");
    // Back to the hub: the site comes back with a fresh load.
    window.addEventListener("popstate", () => {
      location.reload();
    });
    await import("./direct.ts");
  } catch {
    location.assign("/direct");
  }
}
