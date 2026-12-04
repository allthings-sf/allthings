import { h } from "./dom.ts";
import { transition } from "./motion.ts";

/**
 * The evenings list and the lineup it opens. In a full screen with room
 * for both (mcp-app.css, `.split`), the lineup opens beside the list,
 * which narrows to a column with the open evening marked. Anywhere
 * narrower, the lineup takes the list's place, as it always has, and Back
 * brings the list back. Both stay in the document in every mode, so the
 * frame decides only how they're laid out: a reader who goes back inline,
 * or full screen, with a lineup open keeps it open.
 */
export interface Split {
  /** The list and the pane beside it, for the stage. */
  readonly element: HTMLElement;
  /** Opens the pane with `content` in it, for the control `from` that opened it. */
  readonly open: (content: HTMLElement, from: HTMLElement) => Promise<void>;
  /**
   * Whether `content` is still in the pane, and the pane in the view:
   * nothing has taken its place.
   */
  readonly holds: (content: HTMLElement) => boolean;
  /** Puts `content` in the open pane, in place of what's there. */
  readonly fill: (content: HTMLElement) => void;
  /** Closes the pane, leaving the list as it was. */
  readonly close: () => Promise<void>;
}

/** `list` (a view, as eveningsView draws it) with a pane beside it. */
export function splitOf(list: HTMLElement): Split {
  list.classList.add("split-list");
  const pane = h("div", { class: "split-pane" });
  pane.hidden = true;
  const element = h("div", { class: "split" }, list, pane);
  // The control whose evening is open, said to be the current one.
  let current: HTMLElement | null = null;
  const mark = (from: HTMLElement | null) => {
    current?.removeAttribute("aria-current");
    current = from;
    current?.setAttribute("aria-current", "true");
  };
  return {
    element,
    open: (content, from) =>
      transition(
        () => {
          pane.replaceChildren(content);
          pane.hidden = false;
          element.toggleAttribute("data-open", true);
          mark(from);
        },
        "forward",
        element,
      ),
    holds: (content) => element.isConnected && pane.contains(content),
    fill: (content) => pane.replaceChildren(content),
    close: () =>
      transition(
        () => {
          element.toggleAttribute("data-open", false);
          pane.hidden = true;
          pane.replaceChildren();
          mark(null);
        },
        "back",
        element,
      ),
  };
}

/**
 * Keeps focus where the reader can see it once the frame lays the split
 * out again (main.ts, when the host changes the display mode or the
 * frame): focus on a list now laid out of sight moves to the open pane's
 * title, or its first control.
 */
export function keepFocusInSight(): void {
  const active = document.activeElement;
  const list = active instanceof Element ? active.closest(".split-list") : null;
  if (
    !(list instanceof HTMLElement) ||
    typeof list.checkVisibility !== "function"
  ) {
    return;
  }
  if (list.checkVisibility()) return;
  const pane = list.parentElement?.querySelector(".split-pane");
  const target =
    pane?.querySelector<HTMLElement>("#evening-title") ??
    pane?.querySelector<HTMLElement>("button, a[href]");
  target?.focus();
}
