import { cursor, h, spoken } from "./dom.ts";
import { isSelection, listTitles, type Selection } from "./evenings.ts";

/**
 * What a view shows before allthings answers. The host sends the tool's
 * arguments while the agent is still writing them
 * (`ui/notifications/tool-input-partial`), then sends them whole
 * (`tool-input`), then sends the answer. Until the answer comes, the view
 * draws its own shape, a rule where each line will be and as tall as that
 * line's type. Over the rules it sets the head, as much of it as the
 * arguments say so far: which evenings, which year, whom to look for.
 * The frame opens at about the height the answer will fill.
 *
 * The status line says what the view is waiting for, once, and the rules
 * are hidden from assistive technology, which has nothing to read in them.
 * If the host cancels the call, `stoppedOf` keeps the head and says the
 * call was cancelled, with the host's reason when it gives one.
 */

type Width = "s" | "m" | "l";

/** A rule where a line of text will be, as tall as the type it sits in. */
const bar = (width: Width) =>
  h(
    "span",
    { class: "sketch-bar", "data-width": width, "aria-hidden": "true" },
    " ",
  );

/** A list's row: the date, the name, the place, as the evenings list sets them. */
const eveningRow = (index: number) =>
  h(
    "li",
    { class: "sketch-row" },
    h("p", { class: "evening-when at-type-meta" }, bar("s")),
    h(
      "div",
      { class: "evening-body" },
      h(
        "p",
        { class: "evening-name at-type-list-name" },
        bar(index % 2 === 0 ? "l" : "m"),
      ),
      h("p", { class: "evening-place at-type-list-place" }, bar("s")),
    ),
  );

/** A person's row: their portrait, then their name and talk. */
const personRow = (index: number) =>
  h(
    "li",
    { class: "sketch-person" },
    h("span", { class: "sketch-portrait", "aria-hidden": "true" }),
    h(
      "div",
      { class: "sketch-person-body" },
      h(
        "p",
        { class: "evening-name at-type-list-name" },
        bar(index % 2 === 0 ? "m" : "l"),
      ),
      h("p", { class: "at-type-meta" }, bar("s")),
    ),
  );

const rows = (n: number, row: (index: number) => HTMLElement = eveningRow) =>
  h(
    "ol",
    { class: "sketch-rows", "aria-hidden": "true" },
    Array.from({ length: n }, (_, index) => row(index)),
  );

/** A section's paragraphs, as the letter sets them: each a few lines long. */
const paragraphs = (n: number) =>
  h(
    "ul",
    { class: "letter-items", "aria-hidden": "true" },
    Array.from({ length: n }, (_, index) =>
      h(
        "li",
        { class: "letter-item sketch-paragraph" },
        bar("l"),
        bar(index % 2 === 0 ? "l" : "m"),
        bar(index % 2 === 0 ? "m" : "s"),
      ),
    ),
  );

/** The status the sketch says: what allthings is being asked for. */
const asking = (what: string) =>
  h("p", { class: "waiting at-type-meta", role: "status" }, what, cursor());

/** A view's title: the one the arguments say, or a rule where it will be. */
const title = (said: string | null) =>
  h(
    "h1",
    { class: "view-title", id: "view-title" },
    ...(said === null ? [spoken("allthings"), bar("m")] : [said]),
  );

const viewHead = (said: string | null, status: HTMLElement | null) =>
  h("header", { class: "view-head" }, title(said), status);

/** The written argument `name`, when it's a string with something in it. */
const written = (args: Record<string, unknown>, name: string) => {
  const value = args[name];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
};

/**
 * Which evenings list_events is asked for: the arguments' `when`, or, once
 * they're whole and say none, the tool's default (coming up).
 */
const selectionOf = (
  args: Record<string, unknown>,
  whole: boolean,
): Selection | null => {
  const when = args["when"];
  if (isSelection(when)) return when;
  return whole ? "upcoming" : null;
};

/** The year get_year is asked for, when the arguments name one. */
const yearOf = (args: Record<string, unknown>): number | null => {
  const year = args["year"];
  return typeof year === "number" && Number.isInteger(year) ? year : null;
};

/** The month get_letter is asked for, YYYY-MM, when the arguments name one. */
const monthOf = (args: Record<string, unknown>): string | null => {
  const month = written(args, "month");
  return month !== undefined && /^\d{4}-\d{2}$/.test(month) ? month : null;
};

/** Which evenings a list asks for, as the status says it. */
const askedFor: Readonly<Record<Selection, string>> = {
  upcoming: "evenings coming up",
  past: "recent evenings",
  all: "every evening",
};

/** What each view's head says from the arguments, and what it asks for. */
function headOf(
  view: string | undefined,
  args: Record<string, unknown>,
  whole: boolean,
): { readonly title: string | null; readonly asking: string } {
  if (view === "events") {
    const when = selectionOf(args, whole);
    return when === null
      ? { title: null, asking: "Asking allthings for evenings" }
      : {
          title: listTitles[when],
          asking: `Asking allthings for ${askedFor[when]}`,
        };
  }
  if (view === "event") {
    return { title: null, asking: "Asking allthings for the lineup" };
  }
  if (view === "year") {
    const year = yearOf(args);
    return {
      title: year === null ? null : `${year} in evenings`,
      asking:
        year !== null
          ? `Asking allthings for ${year} in evenings`
          : whole
            ? "Asking allthings for the latest year in evenings"
            : "Asking allthings for a year in evenings",
    };
  }
  if (view === "speakers") {
    const query = written(args, "query");
    return {
      title: "On our stages",
      asking:
        query === undefined
          ? "Asking allthings who has spoken"
          : `Looking for “${query}”`,
    };
  }
  if (view === "guide") {
    return {
      title: "The allthings guide",
      asking: "Asking allthings for the guide",
    };
  }
  if (view === "letter") {
    const month = monthOf(args);
    return {
      title: "the letter",
      asking:
        month !== null
          ? `Asking allthings for the letter of ${month.replace("-", ".")}`
          : whole
            ? "Asking allthings for the latest letter"
            : "Asking allthings for the letter",
    };
  }
  return { title: null, asking: "Asking allthings" };
}

/**
 * The sketch of `view` for the arguments written so far, `whole` once the
 * host has sent them all: the shape of the section the view will draw.
 */
export function sketchOf(
  view: string | undefined,
  args: Record<string, unknown>,
  whole: boolean,
): HTMLElement {
  const said = headOf(view, args, whole);
  const section = (...children: Array<HTMLElement | null>) =>
    h(
      "section",
      {
        class: "view sketch",
        // A lineup's title is the lineup's own, as it may open beside a list.
        "aria-labelledby": view === "event" ? "evening-title" : "view-title",
      },
      ...children,
    );
  if (view === "event") {
    return section(
      h(
        "header",
        { class: "evening-head" },
        h("p", { class: "evening-when at-type-meta" }, bar("m")),
        h(
          "h1",
          // Focusable as the lineup's own title is, for focus that leaves a
          // list laid out of sight while it's asked for (split.ts).
          { class: "lockup", id: "evening-title", tabindex: "-1" },
          spoken("An allthings evening"),
          bar("l"),
        ),
        h("p", { class: "at-type-meta" }, bar("s")),
        asking(said.asking),
      ),
      h("p", { class: "part-title", "aria-hidden": "true" }, bar("s")),
      rows(3, personRow),
    );
  }
  if (view === "year") {
    return section(
      h(
        "header",
        { class: "year-head" },
        // Seen, not read: the heading under it says the year.
        h(
          "p",
          { class: "at-type-meta", "aria-hidden": "true" },
          said.title === null ? bar("s") : said.title,
        ),
        h(
          "h1",
          { class: "statement", id: "view-title" },
          spoken(said.title ?? "A year in evenings"),
          bar("l"),
          bar("m"),
        ),
        asking(said.asking),
      ),
      h(
        "div",
        { class: "sketch-figures", "aria-hidden": "true" },
        Array.from({ length: 4 }, () =>
          h(
            "p",
            { class: "sketch-figure" },
            h("span", { class: "sketch-figure-number" }, bar("s")),
            h("span", { class: "at-type-meta" }, bar("s")),
          ),
        ),
      ),
      rows(3),
    );
  }
  if (view === "letter") {
    return section(
      h(
        "header",
        { class: "letter-head" },
        h("p", { class: "at-type-meta", "aria-hidden": "true" }, bar("s")),
        h(
          "h1",
          { class: "lockup", id: "view-title" },
          spoken("The allthings letter"),
          bar("l"),
        ),
        asking(said.asking),
      ),
      h("p", { class: "part-title", "aria-hidden": "true" }, bar("s")),
      paragraphs(3),
      h("p", { class: "part-title", "aria-hidden": "true" }, bar("s")),
      paragraphs(2),
    );
  }
  if (view === "speakers") {
    return section(
      viewHead(said.title, asking(said.asking)),
      h("p", { class: "sketch-search", "aria-hidden": "true" }, bar("l")),
      rows(4, personRow),
    );
  }
  if (view === "events") {
    return section(
      viewHead(said.title, asking(said.asking)),
      h(
        "p",
        { class: "sketch-chips", "aria-hidden": "true" },
        bar("s"),
        bar("s"),
        bar("s"),
      ),
      rows(5),
    );
  }
  return section(viewHead(said.title, asking(said.asking)), rows(4));
}

/**
 * A call the host cancelled before allthings answered: the head as far as
 * the arguments said it, and why there's nothing under it, with the
 * host's reason when it gives one.
 */
export function stoppedOf(
  view: string | undefined,
  args: Record<string, unknown>,
  reason: unknown,
): HTMLElement {
  const said = headOf(view, args, true);
  const why =
    typeof reason === "string" && reason.trim() !== "" ? reason.trim() : null;
  return h(
    "section",
    {
      class: "view stopped",
      ...(said.title === null ? {} : { "aria-labelledby": "view-title" }),
    },
    said.title === null
      ? null
      : h(
          "header",
          { class: "view-head" },
          h("h1", { class: "view-title", id: "view-title" }, said.title),
        ),
    h(
      "div",
      { class: "notice", role: "alert" },
      h("p", {}, "The call was cancelled before allthings answered."),
      why === null
        ? null
        : h(
            "p",
            { class: "notice-reason at-type-meta" },
            `The host said: ${why}`,
          ),
    ),
  );
}
