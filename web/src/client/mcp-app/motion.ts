/**
 * How the view moves from one state to the next: a view transition, where
 * the browser has them and the reader hasn't asked for less motion, so a
 * list hands over to an evening's lineup and back rather than blinking
 * between them. Everywhere else, the next state simply takes its place.
 */

/** Whether the reader asked for less motion. */
export const prefersLessMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type WithTransitions = Document & {
  readonly startViewTransition?: (update: () => void) => {
    readonly updateCallbackDone?: Promise<void>;
    readonly finished?: Promise<void>;
  };
};

/**
 * How many transitions are moving each element's parts: one that starts
 * before the last has ended takes over from it, and the parts stay named
 * until the last of them ends.
 */
const moving = new WeakMap<HTMLElement, number>();

function startMoving(parts: HTMLElement): void {
  moving.set(parts, (moving.get(parts) ?? 0) + 1);
  parts.toggleAttribute("data-moving", true);
}

function stopMoving(parts: HTMLElement): void {
  const left = (moving.get(parts) ?? 1) - 1;
  moving.set(parts, left);
  if (left === 0) parts.removeAttribute("data-moving");
}

/**
 * Runs `update`, the change from one state to the next, and resolves once
 * it has run: a view transition runs it only after it has captured the old
 * state, so a caller moving focus into the next state waits for this
 * first. `direction` says which way it reads: forward into a lineup, back
 * to the list (mcp-app.css moves each its own way). `parts`, if given, is
 * an element whose parts move each on their own rather than as the view
 * does: it carries `data-moving` until the transition ends, and
 * mcp-app.css names its parts while it does.
 */
export async function transition(
  update: () => void,
  direction: "forward" | "back" = "forward",
  parts?: HTMLElement,
): Promise<void> {
  const start = (document as WithTransitions).startViewTransition;
  if (typeof start !== "function" || prefersLessMotion()) {
    update();
    return;
  }
  let ran = false;
  document.documentElement.dataset["direction"] = direction;
  if (parts !== undefined) startMoving(parts);
  const shift = start.call(document, () => {
    ran = true;
    update();
  });
  if (parts !== undefined) {
    const ended = () => stopMoving(parts);
    if (shift.finished === undefined) ended();
    else void shift.finished.then(ended, ended);
  }
  try {
    await shift.updateCallbackDone;
  } catch {
    // The update ran or failed on its own; the state is what it is.
  }
  // A transition the browser skipped never ran the update.
  if (!ran) update();
}

/** Puts `next` in `target`'s place, as `transition` moves it. */
export async function swap(
  target: HTMLElement | null,
  next: HTMLElement,
  direction: "forward" | "back" = "forward",
): Promise<void> {
  if (target === null) return;
  await transition(() => target.replaceChildren(next), direction);
}
