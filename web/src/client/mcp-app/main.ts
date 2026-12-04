import type {
  Event,
  EventSummary,
  Guide,
  Speaker,
  Year,
} from "allthings-core/src/contract.ts";
import {
  type Bridge,
  connect,
  type HostCapabilities,
  type HostContext,
  type Initialized,
  protocolVersion,
} from "./bridge.ts";
import { cursor, h, isWebUrl, link } from "./dom.ts";
import { eveningView, spokenName } from "./evening.ts";
import {
  eveningsView,
  isSelection,
  listTitles,
  retellYourTimes,
  type Selection,
} from "./evenings.ts";
import { fullDate, setReaderZone } from "./format.ts";
import { type CallTool, type Host, hostOf, type ToolResult } from "./host.ts";
import { swap } from "./motion.ts";
import { peopleView } from "./people.ts";
import { picturesOf, resizePhotos } from "./pictures.ts";
import { sketchOf, stoppedOf } from "./sketch.ts";
import { keepFocusInSight, type Split, splitOf } from "./split.ts";
import { yearView } from "./year.ts";
import { guideView } from "./guide.ts";
import { letterAbsent, letterOf, letterView, simpleMonth } from "./letter.ts";

/**
 * The allthings view, as an MCP App (web/src/mcp/views.ts serves it). The
 * document names its view on <html data-view>: one per tool it renders.
 * It waits for the host's handshake, then for the tool's input and
 * result, and draws what the result's structured content holds. Until the
 * result comes, it sketches the view from the input as the agent writes
 * it (sketch.ts). What it offers beyond that follows what the host offers
 * (host.ts): it calls the server's own tools for what the reader asks next
 * (another selection of evenings, an evening's lineup, another search),
 * tells the agent what the reader has open, asks the agent in the chat,
 * saves calendar files, opens full screen, and asks the host to open every
 * link. A full screen uses the room: a lineup opens beside the evenings
 * list (split.ts), and a year's photos are large (pictures.ts).
 */

const root = document.documentElement;
const view = root.dataset["view"];
const app = document.getElementById("app");

/** What the host offers, once it has said (start). */
let host: Host = {};

/** The masthead every view keeps: the wordmark, and full screen where offered. */
let masthead: HTMLElement | null = null;

/** The view's content under the masthead. */
const stage = h("div", { class: "stage" });

/**
 * Replaces what the view shows, moving `direction` where motion is
 * welcome, and resolves once the content is in place, for focus to move
 * into it.
 */
async function show(
  content: HTMLElement,
  direction: "forward" | "back" | "none" = "none",
): Promise<void> {
  if (app !== null && !app.contains(stage)) {
    app.replaceChildren(...(masthead === null ? [] : [masthead]), stage);
  }
  // A view kept for Back was away when the reader last moved: before it
  // comes back, it says their time in the zone they keep now.
  retellYourTimes(content);
  // And its photos are asked for at the width the display mode shows them.
  resizePhotos(content);
  if (direction === "none") stage.replaceChildren(content);
  else await swap(stage, content, direction);
}

/**
 * Which change of view is the reader's latest: opening a lineup, going
 * back, another selection of evenings. Each takes the next number, and an
 * answer that comes back for any but the latest is dropped, so a slow
 * answer never replaces what the reader opened after asking for it.
 */
let latestChange = 0;
const nextChange = (): number => ++latestChange;
const isLatest = (change: number): boolean => change === latestChange;

/** A line saying what's happening: while waiting, or why there's nothing. */
function notice(
  text: string,
  role: "status" | "alert" = "status",
): HTMLElement {
  return h(
    "p",
    { class: role === "alert" ? "notice" : "waiting at-type-meta", role },
    text,
    role === "status" ? cursor() : null,
  );
}

/** The result's data: its structured content, or the JSON its text holds. */
function dataOf(result: ToolResult): Record<string, unknown> | undefined {
  if (result.structuredContent !== undefined) return result.structuredContent;
  const text = result.content?.find((part) => part.type === "text")?.text;
  try {
    const parsed: unknown = text === undefined ? undefined : JSON.parse(text);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** What the tool said went wrong, as its text says it. */
const errorOf = (result: ToolResult): string =>
  result.content?.find((part) => part.type === "text")?.text ??
  "allthings couldn't answer that just now.";

/**
 * The spacing tokens an edge the device covers is cleared by (mcp-app.css,
 * html[data-safe-*]): the least that clears it, or the largest.
 */
const clearances = [
  { token: "4", pixels: 16 },
  { token: "8", pixels: 32 },
  { token: "12", pixels: 48 },
] as const;

/** Each edge, by the data attribute that clears it. */
const edges = {
  top: "safeTop",
  right: "safeRight",
  bottom: "safeBottom",
  left: "safeLeft",
} as const;

/** The value when it's an object, as a host's context says its parts. */
const objectOf = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/** Clears each edge of the frame the device covers (a notch, a home bar). */
function clearSafeArea(insets: Record<string, unknown>) {
  for (const [side, name] of Object.entries(edges)) {
    const inset = insets[side];
    if (typeof inset !== "number" || !(inset > 0)) {
      delete root.dataset[name];
      continue;
    }
    root.dataset[name] = (
      clearances.find(({ pixels }) => pixels >= inset) ?? clearances[2]
    ).token;
  }
}

/**
 * Follows the host's theme (Paper for light, Night for dark), its frame,
 * and what it says of the reader: their zone, for evenings' times on their
 * own clocks, whether they point with a finger, and what the device covers.
 * A host says only what changed, so each is applied only when said, and
 * a part said in a shape the spec doesn't give is passed over, so the rest
 * of the change, or the handshake, still applies.
 */
function applyContext(context: HostContext | undefined): void {
  if (context?.theme === "light" || context?.theme === "dark") {
    root.dataset["theme"] = context.theme;
  }
  if (typeof context?.timeZone === "string") {
    setReaderZone(context.timeZone);
    retellYourTimes(document);
  }
  const touch = objectOf(context?.deviceCapabilities)?.["touch"];
  if (typeof touch === "boolean") root.toggleAttribute("data-touch", touch);
  const insets = objectOf(context?.safeAreaInsets);
  if (insets !== undefined) clearSafeArea(insets);
  // A frame of fixed height scrolls inside; otherwise the view sizes the frame.
  const frame = objectOf(context?.containerDimensions);
  if (frame !== undefined) {
    root.classList.toggle("fixed-height", typeof frame["height"] === "number");
  }
  if (typeof context?.displayMode === "string") setMode(context.displayMode);
  // A frame of another width may lay a lineup and its list out otherwise.
  else if (frame !== undefined) keepFocusInSight();
}

/**
 * Takes the display mode the host gives: the toggle says what it will do
 * next, the photos are asked for at the width they're shown now, and
 * focus stays where the reader can see it.
 */
function setMode(mode: string): void {
  root.dataset["mode"] = mode;
  const toggle = masthead?.querySelector<HTMLButtonElement>(".expand");
  if (toggle !== undefined && toggle !== null) labelExpand(toggle);
  resizePhotos(document);
  keepFocusInSight();
}

/** The full-screen toggle says what it will do next. */
function labelExpand(toggle: HTMLButtonElement): void {
  const full = root.dataset["mode"] === "fullscreen";
  toggle.setAttribute("aria-pressed", String(full));
  toggle.textContent = full ? "Back inline" : "Full screen";
}

/** The wordmark, linking home, and the full-screen toggle where the host offers it. */
function mastheadOf(): HTMLElement {
  const toggle =
    host.requestDisplayMode === undefined
      ? null
      : h("button", { type: "button", class: "quiet expand" });
  if (toggle !== null) {
    labelExpand(toggle);
    const flip = async () => {
      const next =
        root.dataset["mode"] === "fullscreen" ? "inline" : "fullscreen";
      try {
        const mode = await host.requestDisplayMode?.(next);
        if (mode !== undefined) setMode(mode);
        labelExpand(toggle);
      } catch {
        // The host kept the frame as it was.
      }
    };
    toggle.addEventListener("click", () => {
      void flip();
    });
  }
  return h(
    "div",
    { class: "masthead" },
    link(
      "https://allthings.dev",
      { class: "mark" },
      "allthings",
      h("span", { class: "slash" }, "/"),
      cursor(),
    ),
    toggle,
  );
}

/**
 * Tells the host the view's size whenever it changes, as the MCP Apps SDK
 * does: measured at its content's own height, so a frame the host has
 * already grown doesn't hold it there. The content is watched as well as
 * the document: in a frame of fixed height the document never changes
 * size, and a host that gave it one may still grow it to fit (MCP
 * Inspector does).
 */
function reportSize(bridge: Bridge): void {
  let queued = false;
  let last = { width: 0, height: 0 };
  const measure = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      root.classList.add("measuring");
      const height = Math.ceil(root.getBoundingClientRect().height);
      root.classList.remove("measuring");
      const width = Math.ceil(window.innerWidth);
      if (width === last.width && height === last.height) return;
      last = { width, height };
      bridge.notify("ui/notifications/size-changed", { width, height });
    });
  };
  measure();
  // Every host's browser has it; without it, the view is measured once.
  if (typeof ResizeObserver !== "function") return;
  const observer = new ResizeObserver(measure);
  observer.observe(root);
  observer.observe(document.body);
  if (app !== null) observer.observe(app);
}

/**
 * Every link the view draws opens through the host, which may ask the
 * reader first. A host that refuses one has decided, so the view never
 * opens it another way. A host that doesn't open links leaves them to the
 * frame, as plain links that open in a new tab.
 */
function openLinksThroughHost(
  bridge: Bridge,
  capabilities: HostCapabilities,
): void {
  if (capabilities.openLinks === undefined) return;
  document.addEventListener("click", (event) => {
    const anchor =
      event.target instanceof Element ? event.target.closest("a") : null;
    if (anchor === null || !isWebUrl(anchor.href)) return;
    event.preventDefault();
    bridge.request("ui/open-link", { url: anchor.href }).catch(() => {
      // Refused: the host said no, or couldn't, and the link stays shut.
    });
  });
}

/**
 * Why the lineup isn't shown, with the way back to the list it replaced,
 * so a failed request never strands the reader.
 */
function lineupFailed(
  text: string,
  back: () => void,
  backLabel = "All evenings",
): HTMLElement {
  const backButton = h(
    "button",
    { type: "button", class: "quiet back" },
    backLabel,
  );
  backButton.addEventListener("click", back);
  return h(
    "section",
    { class: "view" },
    h("nav", { "aria-label": "Evenings" }, backButton),
    notice(text, "alert"),
  );
}

/** Tells the agent which evening the reader has open, and what's in it. */
function tellEvening(event: Event): void {
  const name = spokenName(event);
  host.tellModel?.(
    `The reader has ${name} (${fullDate(event.startsAt)}) open in the allthings view, with ${event.talks.length === 1 ? "1 talk" : `${event.talks.length} talks`}${event.talks.length === 0 ? "" : `: ${event.talks.map((talk) => `“${talk.title}”`).join(", ")}`}.`,
    { view: "evening", slug: event.slug, url: event.url },
  );
}

/** Tells the agent which evenings the reader has in front of them. */
function tellEvenings(when: Selection, shown: number, place: string | null) {
  host.tellModel?.(
    `The reader is looking at ${listTitles[when].toLowerCase()} in the allthings view: ${shown === 1 ? "1 evening" : `${shown} evenings`}${place === null ? "" : ` in ${place}`}.`,
    { view: "evenings", when, place, shown },
  );
}

/** The lineup view's options, as the host allows them. */
const lineupOptions = (back?: () => void, backLabel?: string) => ({
  ...(back === undefined ? {} : { back }),
  ...(backLabel === undefined ? {} : { backLabel }),
  ...(host.download === undefined
    ? {}
    : {
        saveToCalendar: (url: string, name: string) =>
          host.download?.({ url, name, mimeType: "text/calendar" }) ??
          Promise.resolve(),
      }),
  ...(host.askInChat === undefined
    ? {}
    : {
        ask: (question: string) =>
          host.askInChat?.(question) ?? Promise.resolve(),
      }),
});

/**
 * Where a lineup opens: moving forward to its sketch as soon as the reader
 * asks, then settling, in the sketch's place, the lineup or why it isn't
 * there, unless the reader has moved on since.
 */
interface Place {
  readonly start: (sketch: HTMLElement) => Promise<void>;
  /** Whether the answer for `change`, sketched as `sketch`, is still wanted. */
  readonly wants: (sketch: HTMLElement, change: number) => boolean;
  readonly settle: (content: HTMLElement) => Promise<void> | void;
}

/**
 * In the stage, in place of the view the reader opened it from: wanted
 * while it's the reader's latest change of view.
 */
const onStage: Place = {
  start: (sketch) => show(sketch, "forward"),
  wants: (_, change) => isLatest(change),
  settle: (content) => show(content),
};

/**
 * Beside the evenings list, or in its place where there's no room
 * (split.ts): wanted while its sketch is still in the pane, as beside the
 * list the reader may choose other evenings meanwhile.
 */
const besideList = (split: Split, from: HTMLElement): Place => ({
  start: (sketch) => split.open(sketch, from),
  wants: (sketch) => split.holds(sketch),
  settle: (content) => split.fill(content),
});

/**
 * The lineup asked for last, while it's on its way: beside the list a
 * reader may choose evening after evening before one answers, and each
 * cancels the one before.
 */
let lineupAsked: AbortController | undefined;

/** Opens an evening's lineup at `place`, which `back` leaves. */
async function openEvening(
  callTool: CallTool,
  slug: string,
  place: Place,
  back: () => void,
  backLabel?: string,
): Promise<void> {
  const change = nextChange();
  lineupAsked?.abort();
  const asked = new AbortController();
  lineupAsked = asked;
  // The lineup's shape while allthings answers, as the first call has.
  const sketch = sketchOf("event", { slug }, true);
  await place.start(sketch);
  // Why it isn't there, with focus on the way back, as a lineup's title
  // takes focus when the lineup comes.
  const failed = async (text: string): Promise<void> => {
    const panel = lineupFailed(text, back, backLabel);
    await place.settle(panel);
    panel.querySelector<HTMLElement>(".back")?.focus();
  };
  let evening: ToolResult;
  try {
    evening = await callTool("get_event", { slug }, asked.signal);
  } catch {
    if (!asked.signal.aborted && place.wants(sketch, change)) {
      await failed("The host couldn't ask allthings for that evening.");
    }
    return;
  } finally {
    if (lineupAsked === asked) lineupAsked = undefined;
  }
  if (!place.wants(sketch, change)) return;
  const detail = dataOf(evening);
  if (evening.isError === true || detail === undefined) {
    await failed(errorOf(evening));
    return;
  }
  const event = detail as unknown as Event;
  await place.settle(eveningView(event, lineupOptions(back, backLabel)));
  tellEvening(event);
  document.getElementById("evening-title")?.focus();
}

/** Says, over the list it leaves in place, why another selection didn't come. */
function browseFailed(panel: HTMLElement | null, text: string): void {
  panel?.querySelector(":scope > [role=alert]")?.remove();
  panel?.prepend(notice(text, "alert"));
}

/**
 * Marks `panel` busy for `change`, until that change's answer comes,
 * whether it is drawn or dropped. A panel left behind (the reader opened a
 * lineup meanwhile) is never left busy, and an older answer never clears
 * the mark of a newer change on the same panel.
 */
function markBusy(panel: HTMLElement | null, change: number): void {
  if (panel === null) return;
  panel.setAttribute("aria-busy", "true");
  panel.dataset["busyFor"] = String(change);
}

function clearBusy(panel: HTMLElement | null, change: number): void {
  if (panel === null || panel.dataset["busyFor"] !== String(change)) return;
  panel.removeAttribute("aria-busy");
  delete panel.dataset["busyFor"];
}

/** Lists another selection of evenings in place, keeping the list until it's in. */
async function browseEvenings(
  callTool: CallTool,
  when: Selection,
  limit: unknown,
): Promise<void> {
  const args = { when, ...(typeof limit === "number" ? { limit } : {}) };
  const change = nextChange();
  const panel = document.getElementById("evenings-list");
  markBusy(panel, change);
  let found: ToolResult;
  try {
    found = await callTool("list_events", args);
  } catch {
    clearBusy(panel, change);
    if (isLatest(change)) {
      browseFailed(
        panel,
        "The host couldn't ask allthings for those evenings.",
      );
    }
    return;
  }
  clearBusy(panel, change);
  if (!isLatest(change)) return;
  // A selection that couldn't be read leaves the list and its tabs as
  // they were, to try again or choose another.
  if (found.isError === true || !Array.isArray(dataOf(found)?.["events"])) {
    browseFailed(panel, errorOf(found));
    return;
  }
  await render(found, args, "forward");
  document.getElementById(`tab-${when}`)?.focus();
}

/** Shows another year in place, keeping this one until it's in. */
async function switchYear(callTool: CallTool, year: number): Promise<void> {
  const change = nextChange();
  const panel = document.getElementById("year-panel");
  markBusy(panel, change);
  let found: ToolResult;
  try {
    found = await callTool("get_year", { year });
  } catch {
    clearBusy(panel, change);
    if (isLatest(change)) {
      browseFailed(panel, "The host couldn't ask allthings for that year.");
    }
    return;
  }
  clearBusy(panel, change);
  if (!isLatest(change)) return;
  // A year that couldn't be read leaves this one, and its tabs, in place.
  if (found.isError === true || typeof dataOf(found)?.["year"] !== "number") {
    browseFailed(panel, errorOf(found));
    return;
  }
  await render(found, { year }, "forward");
  document.getElementById(`year-${year}`)?.focus();
}

/** Tells the agent which year the reader is looking back on. */
function tellYear(year: Year): void {
  host.tellModel?.(
    `The reader is looking back on ${year.year} in the allthings view: ${year.tally.evenings === 1 ? "1 evening" : `${year.tally.evenings} evenings`}, ${year.tally.speakers} people on stage, ${year.tally.hostingCompanies} hosting companies and ${year.tally.guests} who said they were in.`,
    { view: "year", year: year.year, url: year.url },
  );
}

/** The latest search asked for: only its answer is drawn. */
let latestSearch = 0;

/** Searches the people again, everyone for an empty search. */
async function searchPeople(callTool: CallTool, query: string): Promise<void> {
  const args = query === "" ? {} : { query };
  // A search asked again before the last one answered supersedes it: an
  // answer that comes back late, or a late failure, is dropped.
  const search = ++latestSearch;
  let found: ToolResult;
  try {
    found = await callTool("list_speakers", args);
  } catch {
    if (search === latestSearch) {
      searchFailed("The host couldn't ask allthings for that search.");
    }
    return;
  }
  if (search !== latestSearch) return;
  if (found.isError === true) {
    searchFailed(errorOf(found));
    return;
  }
  await render(found, args);
  document.getElementById("people-query")?.focus();
}

/**
 * Says why a search found nothing under its form, and keeps the people
 * already shown and the search itself, so the reader can try again.
 */
function searchFailed(text: string): void {
  document.querySelector(".search + [role=alert]")?.remove();
  document.querySelector(".search")?.after(notice(text, "alert"));
}

/**
 * get_letter's answer: the issue, or, when there's none to show (the
 * first hasn't gone out yet), what the letter is and how to get it.
 */
async function renderLetter(
  result: ToolResult,
  direction: "forward" | "back" | "none",
): Promise<void> {
  const letter = result.isError === true ? undefined : letterOf(dataOf(result));
  if (letter !== undefined) {
    await show(letterView(letter), direction);
    host.tellModel?.(
      `The reader is reading the allthings letter of ${simpleMonth(letter.month)}, “${letter.title}”, in the allthings view.`,
      { view: "letter", month: letter.month },
    );
    return;
  }
  const said =
    result.isError === true
      ? errorOf(result)
      : "allthings couldn't show this letter.";
  const { askInChat } = host;
  await show(
    letterAbsent(said, askInChat === undefined ? {} : { ask: askInChat }),
    direction,
  );
  host.tellModel?.(
    `The reader has the allthings letter open in the allthings view, with no issue to read: ${said}`,
    { view: "letter", month: null },
  );
}

/** Draws `result` as `view` does, with what the host lets the view do next. */
async function render(
  result: ToolResult,
  input: Record<string, unknown>,
  direction: "forward" | "back" | "none" = "none",
): Promise<void> {
  // A view drawn anew replaces the one a lineup still on its way was asked
  // for, beside the list or on stage: that lineup is cancelled too.
  lineupAsked?.abort();
  // The letter says what it is even when there's no issue to show.
  if (view === "letter") {
    await renderLetter(result, direction);
    return;
  }
  if (result.isError === true) {
    await show(notice(errorOf(result), "alert"));
    return;
  }
  const { callTool } = host;
  const data = dataOf(result);
  if (view === "events" && Array.isArray(data?.["events"])) {
    const events = data["events"] as ReadonlyArray<EventSummary>;
    const when = isSelection(input["when"]) ? input["when"] : "upcoming";
    // What the list shows now, narrowed or not, to say again on coming back.
    let narrowedTo: { place: string | null; shown: number } = {
      place: null,
      shown: events.length,
    };
    // Set once the list is drawn, before any of its evenings can open.
    let split: Split | undefined;
    const list = eveningsView(events, {
      when,
      narrowed: (place, shown) => {
        narrowedTo = { place, shown };
        tellEvenings(when, shown, place);
      },
      ...(callTool === undefined
        ? {}
        : {
            open: (slug, from) => {
              if (split === undefined) return;
              const opened = split;
              void openEvening(callTool, slug, besideList(opened, from), () => {
                nextChange();
                void opened.close().then(() => {
                  tellEvenings(when, narrowedTo.shown, narrowedTo.place);
                  from.focus();
                  return undefined;
                });
              });
            },
            browse: (next) => {
              void browseEvenings(callTool, next, input["limit"]);
            },
          }),
    });
    split = splitOf(list);
    await show(split.element, direction);
    tellEvenings(when, events.length, null);
    return;
  }
  if (
    view === "event" &&
    data !== undefined &&
    typeof data["slug"] === "string"
  ) {
    const event = data as unknown as Event;
    await show(eveningView(event, lineupOptions()), direction);
    tellEvening(event);
    return;
  }
  if (
    view === "year" &&
    data !== undefined &&
    typeof data["year"] === "number"
  ) {
    const year = data as unknown as Year;
    const pictures = picturesOf(result._meta);
    const page = yearView(
      year,
      callTool === undefined
        ? { pictures }
        : {
            pictures,
            switchYear: (next) => {
              void switchYear(callTool, next);
            },
            open: (slug, from) => {
              void openEvening(
                callTool,
                slug,
                onStage,
                () => {
                  nextChange();
                  void show(page, "back").then(() => {
                    tellYear(year);
                    from.focus();
                    return undefined;
                  });
                },
                `${year.year} in evenings`,
              );
            },
          },
    );
    await show(page, direction);
    tellYear(year);
    return;
  }
  if (view === "guide" && Array.isArray(data?.["entries"])) {
    const guide = data as unknown as Guide;
    const tellGuide = (stars: number | null, shown: number) =>
      host.tellModel?.(
        `The reader is reading the allthings guide in the allthings view: ${shown === 1 ? "1 happening" : `${shown} happenings`}${stars === null ? "" : ` with ${stars === 1 ? "1 star" : `${stars} stars`}`}: ${guide.entries
          .filter((entry) => stars === null || entry.stars === stars)
          .map((entry) => entry.name)
          .join(", ")}.`,
        { view: "guide", stars, shown },
      );
    await show(
      guideView(guide, {
        narrowed: tellGuide,
        ...(host.askInChat === undefined
          ? {}
          : {
              ask: (question: string) =>
                host.askInChat?.(question) ?? Promise.resolve(),
            }),
      }),
      direction,
    );
    tellGuide(null, guide.entries.length);
    return;
  }
  if (view === "speakers" && Array.isArray(data?.["speakers"])) {
    const query =
      typeof input["query"] === "string" ? input["query"] : undefined;
    const speakers = data["speakers"] as ReadonlyArray<Speaker>;
    await show(
      peopleView(speakers, {
        query,
        ...(callTool === undefined
          ? {}
          : {
              search: (next) => {
                void searchPeople(callTool, next);
              },
            }),
      }),
    );
    return;
  }
  await show(notice(errorOf(result), "alert"));
}

const unhosted = "This view is drawn by an agent host that speaks MCP Apps.";

async function start(): Promise<void> {
  // Opened on its own, there's no host to ask.
  if (window.parent === window) {
    await show(notice(unhosted, "alert"));
    return;
  }
  const bridge = connect();
  // The arguments whole, which the answer is drawn with.
  let input: Record<string, unknown> = {};
  // The latest arguments the host has sent, whole or still being written:
  // a cancelled call keeps the head they say.
  let latest: Record<string, unknown> = {};
  // Whether the call has ended, answered or cancelled: input after it is old.
  let ended = false;
  // What the sketch says, so arguments that change nothing it shows
  // don't draw it again.
  let sketched: string | null = null;
  const sketch = (args: Record<string, unknown>, whole: boolean) => {
    if (ended) return;
    const next = sketchOf(view, args, whole);
    const says = next.textContent;
    if (says === sketched) return;
    sketched = says;
    void show(next);
  };
  const argumentsOf = (params: Record<string, unknown>) => {
    const args = params["arguments"];
    return args !== null && typeof args === "object" && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : undefined;
  };
  sketch({}, false);
  // Handlers first: the host sends the tool's input as soon as it has answered.
  bridge.on("ui/notifications/tool-input-partial", (params) => {
    const args = argumentsOf(params);
    if (args === undefined || ended) return;
    latest = args;
    sketch(args, false);
  });
  bridge.on("ui/notifications/tool-input", (params) => {
    const args = argumentsOf(params);
    if (args === undefined || ended) return;
    input = args;
    latest = args;
    sketch(args, true);
  });
  bridge.on("ui/notifications/tool-result", (params) => {
    ended = true;
    void render(params, input);
  });
  bridge.on("ui/notifications/tool-cancelled", (params) => {
    if (ended) return;
    ended = true;
    void show(stoppedOf(view, latest, params["reason"]));
  });
  bridge.on("ui/notifications/host-context-changed", (params) =>
    applyContext(params),
  );
  const initialized = (await bridge.request("ui/initialize", {
    appInfo: { name: "allthings", version: "1.0.0" },
    appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    protocolVersion,
  })) as Initialized;
  const capabilities = initialized.hostCapabilities ?? {};
  host = hostOf(bridge, capabilities, initialized.hostContext);
  masthead = mastheadOf();
  app?.replaceChildren(masthead, stage);
  applyContext(initialized.hostContext);
  openLinksThroughHost(bridge, capabilities);
  bridge.notify("ui/notifications/initialized", {});
  reportSize(bridge);
}

start().catch(() => {
  void show(notice(unhosted, "alert"));
});
