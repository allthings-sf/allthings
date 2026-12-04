import type { Letter } from "allthings-core/src/contract.ts";
import { type Child, h, isWebUrl, link } from "./dom.ts";
import { actButton } from "./evening.ts";
import { simpleDays } from "./format.ts";

/**
 * get_letter: an issue of the allthings letter, as its page on the site
 * sets it (web/src/pages/letter.tsx): the month and the title, then each
 * section under its heading, each item its name, linking what it names,
 * and a paragraph, then the closing, set larger, and who wrote it and
 * when Erik approved it. Until an issue is published, get_letter says
 * there's none, and the view says what the letter is, what's in each
 * one, and how to get it, rather than a bare line.
 */

/** The letter's archive on the site. */
export const letterArchive = "https://allthings.dev/letter";

/**
 * The community calendar on Luma: the letter goes to everyone subscribed
 * to it (web/src/links.ts, `lumaCalendar`, which the view doesn't bundle).
 */
export const lumaCalendar = "https://luma.com/allthings";

/** What the letter is: the site's lead for it (core's `letterAbout`). */
export const letterAbout =
  "One letter a month from allthings: our next evenings, what's worth your time beyond them, and a closing paragraph.";

/** Who writes it and who reads it first, as the letter's index page says. */
export const letterMade =
  "Claude writes it, and Erik reads every word before it goes out to everyone subscribed to our calendar on Luma.";

/**
 * Each section's heading, in the letter's order (core's `sectionTitles`
 * and `sectionOrder`): what every issue may carry.
 */
export const letterSections = [
  "our next evenings",
  "worth your time",
  "new open source",
  "papers",
  "jobs",
] as const;

export interface LetterOptions {
  /** Asks the agent in the chat, as the reader's own message. */
  readonly ask?: (question: string) => Promise<void>;
}

const markdownLink = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;

/**
 * A paragraph's words and links, its links written as Markdown links, as
 * core's `proseParts` reads them. A link to anything but an http(s) URL
 * is its words alone.
 */
export function prose(text: string): ReadonlyArray<Child> {
  const parts: Array<Child> = [];
  let at = 0;
  for (const match of text.matchAll(markdownLink)) {
    if (match.index > at) parts.push(text.slice(at, match.index));
    const words = match[1] ?? "";
    const href = match[2] ?? "";
    parts.push(isWebUrl(href) ? link(href, null, words) : words);
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/** "2026.12": an issue's month, as the site writes it. */
export const simpleMonth = (month: string): string =>
  /^\d{4}-\d{2}$/.test(month) ? month.replace("-", ".") : month;

/** The line above an issue's title: the archive, and the issue's month. */
const kicker = (month: string) =>
  h(
    "p",
    { class: "at-type-meta letter-kicker" },
    link(letterArchive, { class: "plain" }, "the letter"),
    " · ",
    /^\d{4}-\d{2}$/.test(month)
      ? h("time", { datetime: month }, simpleMonth(month))
      : month,
  );

/** One issue, whole. */
export function letterView(letter: Letter): HTMLElement {
  const sections = letter.sections.map((section) =>
    h(
      "section",
      {
        class: "part letter-section",
        "aria-labelledby": `letter-${section.key}`,
      },
      h(
        "h2",
        { class: "part-title", id: `letter-${section.key}` },
        section.title,
      ),
      h(
        "ul",
        { class: "letter-items" },
        section.items.map((item) =>
          h(
            "li",
            { class: "letter-item prose" },
            h("strong", null, link(item.url, { class: "plain" }, item.name)),
            " ",
            prose(item.text),
          ),
        ),
      ),
    ),
  );
  return h(
    "article",
    { class: "view letter-page", "aria-labelledby": "view-title" },
    h(
      "header",
      { class: "letter-head" },
      kicker(letter.month),
      h("h1", { class: "lockup", id: "view-title" }, letter.title),
    ),
    sections,
    letter.closing === null
      ? null
      : h("p", { class: "letter-closing" }, prose(letter.closing)),
    h(
      "p",
      { class: "at-type-meta letter-colophon" },
      "written by claude · approved by erik ",
      /^\d{4}-\d{2}-\d{2}$/.test(letter.approvedOn)
        ? h(
            "time",
            { datetime: letter.approvedOn },
            simpleDays(letter.approvedOn, letter.approvedOn),
          )
        : letter.approvedOn,
    ),
    h(
      "p",
      { class: "actions" },
      link(letter.url, { class: "quiet" }, "This letter on allthings.dev"),
      link(letterArchive, { class: "quiet" }, "Every letter"),
      link(lumaCalendar, { class: "quiet" }, "Subscribe on Luma"),
    ),
  );
}

/**
 * No issue to show: the first hasn't gone out, or none went out in the
 * month asked for, or allthings couldn't answer. `said` is get_letter's
 * own line for it. The view says what the letter is, then that line, then
 * what's in each issue, who makes it, and how to get the next one: where
 * the host takes messages from the view, it can also ask the agent for
 * the evenings the next issue will lead with.
 */
export function letterAbsent(
  said: string,
  { ask }: LetterOptions = {},
): HTMLElement {
  // As an evening's question is asked: a host that refuses it says so on
  // the button, which comes back for another try.
  const asking =
    ask === undefined
      ? null
      : actButton("Ask for our next evenings", "Asking", () =>
          ask("What allthings evenings are coming up?"),
        );
  return h(
    "section",
    { class: "view letter-page letter-empty", "aria-labelledby": "view-title" },
    h(
      "header",
      { class: "letter-head" },
      h("h1", { class: "lockup", id: "view-title" }, "the letter"),
      h("p", { class: "lead" }, letterAbout),
    ),
    h("p", { class: "notice", role: "status" }, said),
    h(
      "section",
      { class: "part", "aria-labelledby": "letter-contents-title" },
      h(
        "h2",
        { class: "part-title", id: "letter-contents-title" },
        "In each one",
      ),
      h(
        "ol",
        { class: "letter-contents" },
        letterSections.map((title) =>
          h("li", { class: "letter-contents-item" }, title),
        ),
        h(
          "li",
          { class: "letter-contents-item letter-contents-closing" },
          "a closing paragraph",
        ),
      ),
      h("p", { class: "prose letter-made" }, letterMade),
    ),
    h(
      "div",
      { class: "actions" },
      link(lumaCalendar, { class: "button" }, "Subscribe on Luma"),
      link(letterArchive, { class: "quiet" }, "The letter on allthings.dev"),
      asking,
    ),
  );
}

const isString = (value: unknown): value is string => typeof value === "string";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * `data` as an issue, when it has every part the view draws in the shape
 * get_letter gives it, else undefined: a result the view can't read is
 * said to be one, never half drawn.
 */
export function letterOf(
  data: Record<string, unknown> | undefined,
): Letter | undefined {
  if (
    data === undefined ||
    !isString(data["month"]) ||
    !isString(data["title"]) ||
    !isString(data["url"]) ||
    !isString(data["approvedOn"]) ||
    !(data["closing"] === null || isString(data["closing"])) ||
    !Array.isArray(data["sections"])
  ) {
    return undefined;
  }
  const readable = data["sections"].every(
    (section: unknown) =>
      isRecord(section) &&
      isString(section["key"]) &&
      isString(section["title"]) &&
      Array.isArray(section["items"]) &&
      section["items"].every(
        (item: unknown) =>
          isRecord(item) &&
          isString(item["name"]) &&
          isString(item["text"]) &&
          isString(item["url"]),
      ),
  );
  return readable ? (data as unknown as Letter) : undefined;
}
