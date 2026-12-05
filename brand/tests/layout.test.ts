import { describe, expect, test } from "bun:test";
import { Schema } from "effect";
import source from "../all-things.tokens.json" with { type: "json" };
import { expandCustomMedia, length, scaled, themeCss } from "../src/css.ts";
import { below, contentVw, portrait, sizes } from "../src/layout.ts";
import {
  dimension,
  dimensionGroups,
  dimensions,
  type Fluid,
  measures,
  TokenFile,
  tokens,
  typeRoles,
} from "../src/tokens.ts";

describe("the layout tokens", () => {
  test("give every group lengths, and every length a description", () => {
    for (const group of dimensionGroups) {
      expect(dimensions(tokens, group).length).toBeGreaterThan(0);
      for (const token of dimensions(tokens, group)) {
        expect(token.px).toBeGreaterThan(0);
        expect(token.description.length).toBeGreaterThan(0);
      }
    }
    expect(measures(tokens).map((measure) => measure.name)).toEqual([
      "prose",
      "lead",
      "statement",
    ]);
  });

  test("keep the spacing scale on a 4px step", () => {
    for (const step of dimensions(tokens, "space")) {
      expect(step.px).toBe(Number(step.name) * 4);
    }
  });

  test("list the breakpoints from narrowest to widest, all below the page", () => {
    const widths = dimensions(tokens, "breakpoint").map(({ px }) => px);
    expect(widths).toEqual(widths.toSorted((a, b) => a - b));
    expect(Math.max(...widths)).toBeLessThan(
      dimensions(tokens, "layout").find(({ name }) => name === "page")?.px ?? 0,
    );
  });

  test("never let a fluid length shrink below its floor or past its size", () => {
    for (const group of dimensionGroups) {
      for (const { fluid, px } of dimensions(tokens, group)) {
        if (fluid !== undefined && "min" in fluid && fluid.min !== undefined) {
          expect(fluid.min.value).toBeLessThan(px);
        }
      }
    }
  });

  test("leave the ledger's content most of the grid", () => {
    const decode = Schema.decodeUnknownExit(TokenFile);
    const file = structuredClone(source);
    for (const labels of [6, 11, 12]) {
      file.$extensions["dev.allthings"].ledgerColumns = labels;
      expect(decode(file)._tag).toBe("Failure");
    }
    file.$extensions["dev.allthings"].ledgerColumns = 5;
    expect(decode(file)._tag).toBe("Success");
  });

  test("reject a fluid length with neither a viewport nor a container share", () => {
    const decode = Schema.decodeUnknownExit(TokenFile);
    const file = structuredClone(source);
    file.layout.margin.$extensions["dev.allthings"].fluid = {
      min: { value: 16, unit: "px" },
    } as never;
    expect(decode(file)._tag).toBe("Failure");
  });
});

describe("a length as CSS", () => {
  test("is its size, or the clamp or min that narrows it", () => {
    expect(length({ px: 24, fluid: undefined })).toBe("24px");
    expect(
      length({
        px: 64,
        fluid: { min: { value: 16, unit: "px" }, viewport: 4.5 },
      }),
    ).toBe("clamp(16px, 4.5vw, 64px)");
    expect(length({ px: 72, fluid: { viewport: 12 } })).toBe("min(72px, 12vw)");
    expect(length({ px: 112, fluid: { container: 15.5 } })).toBe(
      "min(112px, 15.5cqi)",
    );
  });
});

describe("the theme's layout", () => {
  const css = themeCss(tokens);

  test("declares every length once, on :root", () => {
    for (const group of dimensionGroups.filter(
      (name) => name !== "breakpoint",
    )) {
      for (const token of dimensions(tokens, group)) {
        const name = `--at-${group.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}-${token.name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: `;
        // Text sizes under display's 36px, and lengths that hold text, grow
        // on a 1x display, and are declared there too.
        expect(css.split(name)).toHaveLength(
          (group === "fontSize" && token.px < 36) || token.withType ? 3 : 2,
        );
      }
    }
    expect(css).toContain("--at-layout-margin: clamp(16px, 4.5vw, 64px);");
    expect(css).toContain("--at-measure-prose: 63ch;");
    expect(css).toContain("--at-ledger-label: 3;");
    expect(css).toContain("--at-ledger-content: 9;");
  });

  test("sizes each type role through its own custom property", () => {
    for (const role of typeRoles(tokens)) {
      const kebab = role.name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      expect(css).toContain(
        `.at-type-${kebab} {\n  font-family: var(--at-font-${role.family});\n  font-size: var(--at-type-${kebab}-size);`,
      );
    }
    expect(css).toContain(
      "--at-type-lead-size: clamp(1.375rem, calc(3vw * tan(atan2(1rem, 16px))), 1.875rem);",
    );
    expect(css).toContain("--at-type-body-size: 1.375rem;");
  });

  test("names each breakpoint as a custom media query", () => {
    for (const { name, px } of dimensions(tokens, "breakpoint")) {
      expect(css).toContain(
        `@custom-media --at-below-${name} (max-width: ${px - 0.02}px);`,
      );
    }
  });
});

describe("custom media queries", () => {
  test("expand where @media names them, and their definitions go", () => {
    const css = expandCustomMedia(
      [
        "@custom-media --at-below-l (max-width: 767.98px);",
        "@media (--at-below-l) {",
        "  .a {",
        "    display: none;",
        "  }",
        "}",
        "@media (prefers-reduced-motion: reduce) and (--at-below-l) {}",
      ].join("\n"),
    );
    expect(css).not.toContain("@custom-media");
    expect(css).toContain("@media (max-width: 767.98px) {");
    expect(css).toContain(
      "@media (prefers-reduced-motion: reduce) and (max-width: 767.98px) {}",
    );
  });

  test("expand where @container names them too, after a container's name", () => {
    const css = expandCustomMedia(
      [
        "@custom-media --at-below-s (max-width: 479.98px);",
        "@container (--at-below-s) {}",
        "@container evenings (--at-below-s) {}",
      ].join("\n"),
    );
    expect(css).toBe(
      [
        "@container (max-width: 479.98px) {}",
        "@container evenings (max-width: 479.98px) {}",
      ].join("\n"),
    );
  });

  test("fail on a name nobody defined", () => {
    expect(() => expandCustomMedia("@media (--at-below-q) {}")).toThrow(
      "No custom media --at-below-q",
    );
    expect(() => expandCustomMedia("@container (--at-below-q) {}")).toThrow(
      "No custom media --at-below-q",
    );
  });

  test("leave the theme with none unexpanded", () => {
    const css = expandCustomMedia(themeCss(tokens));
    expect(css).not.toMatch(/@custom-media|@(?:media|container)[^{]*\(--/);
  });
});

describe("image sizes from the layout", () => {
  test("follow the stylesheet's breakpoints", () => {
    expect(below("l")).toBe("(max-width: 767.98px)");
  });

  test("give a share of the grid's columns as the margins narrow, and at its widest", () => {
    // The ledger's photos: a third of 9 of 12 columns, 12px apart; half the
    // page below the large breakpoint.
    expect(contentVw).toBe(91);
    expect(
      sizes(
        { span: 9, parts: 3, gap: 12 },
        { below: "l", span: 12, parts: 2, gap: 12 },
      ),
    ).toBe(
      "(max-width: 767.98px) calc(45.5vw - 6px), (max-width: 1439.98px) calc(22.75vw - 10px), 318px",
    );
  });

  test("give portraits their token sizes", () => {
    expect(portrait).toEqual({ xs: 36, s: 44, m: 72, l: 96, xl: 168 });
  });
});

describe("x-heights", () => {
  // What legibility thresholds are measured by, with the size: the angle a
  // lowercase x makes at the eye (brand/foundations.md, Typography).
  test("measure each role's from its face", () => {
    const roles = typeRoles(tokens);
    for (const role of roles) {
      expect([role.name, role.xHeight > 0.5 && role.xHeight < 0.56]).toEqual([
        role.name,
        true,
      ]);
    }
    const of = (name: string) =>
      roles.find((role) => role.name === name)?.xHeight;
    // Archivo's x at 400, and Geist Mono's, as Chromium's canvas metrics read them too.
    expect(of("body")).toBe(0.526);
    expect(of("meta")).toBe(0.532);
  });
});

describe("optical insets", () => {
  const css = themeCss(tokens);

  test("pull every role's letters back by its face's measured bearing", () => {
    for (const role of typeRoles(tokens)) {
      const kebab = role.name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      expect(role.inset).toBeGreaterThan(0);
      expect(role.inset).toBeLessThan(0.1);
      expect(css).toContain(`--at-type-${kebab}-inset: -${role.inset}em;`);
      expect(css).toContain(`text-indent: var(--at-type-${kebab}-inset);`);
    }
  });
});

/**
 * The size a length set with `fluid` comes to in a window `width` px wide,
 * as length() writes it; null for one that follows its container instead.
 */
function sizeAt(
  largest: number,
  fluid: Fluid | undefined,
  width: number,
): number | null {
  if (fluid === undefined) return largest;
  if ("container" in fluid) return null;
  const share = (fluid.viewport * width) / 100;
  return Math.max(fluid.min?.value ?? 0, Math.min(share, largest));
}

interface Display {
  /** The physical size of one CSS pixel, and the distance it's read from. */
  readonly mmPerPx: number;
  readonly distanceMm: number;
  /** A window on it, in CSS pixels wide, and its device pixel ratio. */
  readonly width: number;
  readonly dpr: number;
}

/** The visual angle, in degrees, that `px` CSS pixels make on `display`. */
const degrees = (px: number, { mmPerPx, distanceMm }: Display) =>
  (Math.atan((px * mmPerPx) / distanceMm) * 180) / Math.PI;

/**
 * The displays a web page is read on, as the accessibility framework's
 * catalog declares them: the CSS reference pixel (1/96 inch at 28 inches),
 * a 14-inch laptop at 2x from 50 cm and a phone at 3x from 30 cm; a 49-inch
 * 5120x1440 ultrawide at 1x from 70 cm, whose pixel looks smallest of all;
 * and each desktop with a narrow window, which is read from as far away.
 */
const displays = {
  reference: { mmPerPx: 0.2646, distanceMm: 711, width: 1280, dpr: 1 },
  referenceNarrow: { mmPerPx: 0.2646, distanceMm: 711, width: 600, dpr: 1 },
  laptop2x: { mmPerPx: 0.2, distanceMm: 500, width: 1512, dpr: 2 },
  laptop2xNarrow: { mmPerPx: 0.2, distanceMm: 500, width: 800, dpr: 2 },
  phone3x: { mmPerPx: 0.1657, distanceMm: 300, width: 390, dpr: 3 },
  ultrawide1x: { mmPerPx: 0.2341, distanceMm: 700, width: 2515, dpr: 1 },
  ultrawide1xNarrow: { mmPerPx: 0.2341, distanceMm: 700, width: 900, dpr: 1 },
} as const satisfies Record<string, Display>;

/** How much larger text people read is on a 1x display (css.ts, `desktop1x`). */
const factor = tokens.$extensions["dev.allthings"].desktop1x;

/** The display size, from which headlines and marks don't grow on a 1x display. */
const displaySize = dimension(tokens, "fontSize", "display").px;

/**
 * A size on `display`, as css.ts writes it: `factor` larger on a 1x
 * display, whatever its window, if it's text people read (under the
 * display size), else the token's own.
 */
function sizeOn(
  largest: number,
  fluid: Fluid | undefined,
  display: Display,
): number | null {
  const at =
    display.dpr < 1.5 && largest < displaySize
      ? scaled({ px: largest, fluid }, factor)
      : { px: largest, fluid };
  return sizeAt(at.px, at.fluid, display.width);
}

describe("reading sizes, at the accessibility framework's excellent bar", () => {
  // Legibility runs by x-height, as the angle it makes at the eye. ISO
  // 9241-3 prefers 20 arcminutes of character height for reading, about
  // 0.24 degrees of x-height and about the critical print size of a reader
  // near 60; its 16 arcminute minimum, about 0.19 degrees, is the least for
  // anything else people read.
  const bars = { body: 0.24, meta: 0.19 };
  const role = (name: string) => {
    const found = typeRoles(tokens).find((each) => each.name === name);
    if (found === undefined) throw new Error(`No type role ${name}`);
    return found;
  };
  const small = dimension(tokens, "fontSize", "small");
  const readers = [
    [
      "body",
      role("body").size,
      role("body").fluid,
      role("body").xHeight,
      bars.body,
    ],
    [
      "meta",
      role("meta").size,
      role("meta").fluid,
      role("meta").xHeight,
      bars.meta,
    ],
    [
      "listPlace",
      role("listPlace").size,
      role("listPlace").fluid,
      role("listPlace").xHeight,
      bars.meta,
    ],
    // Small copy is set in Archivo, as body is.
    ["small", small.px, small.fluid, role("body").xHeight, bars.meta],
  ] as const;

  test("set nothing people read under 16px, on any screen", () => {
    const narrowest = 320;
    const readingSizes = [
      ...typeRoles(tokens).map(
        (each) =>
          [each.name, sizeAt(each.size, each.fluid, narrowest)] as const,
      ),
      ...dimensions(tokens, "fontSize").map(
        (token) =>
          [token.name, sizeAt(token.px, token.fluid, narrowest)] as const,
      ),
    ];
    expect(readingSizes.length).toBeGreaterThan(15);
    expect(
      readingSizes.filter(([, size]) => size !== null && !(size >= 16)),
    ).toEqual([]);
  });

  test.each(Object.entries(displays))(
    "clear body's 0.24 degrees and everything else's 0.19 on %s",
    (_, display) => {
      const short = readers.flatMap(([name, size, fluid, xHeight, bar]) => {
        const angle = degrees(
          (sizeOn(size, fluid, display) ?? 0) * xHeight,
          display,
        );
        return angle >= bar ? [] : [[name, Number(angle.toFixed(3)), bar]];
      });
      expect(short).toEqual([]);
    },
  );

  test("set reading text at one size whatever the window, as no display reads it smaller", () => {
    // A narrow window doesn't bring a display closer or make its pixels
    // larger, and nothing a page can query says how far away it is read.
    for (const [name, , fluid] of readers) {
      expect([name, fluid]).toEqual([name, undefined]);
    }
  });

  test("keep a simple date inside the date column, on a 1x display too", () => {
    const column = dimension(tokens, "size", "dateColumn");
    expect(column.withType).toBe(true);
    // 2026.09.30 in meta is 6.6 em with its tracking.
    const date = (size: number) => 10 * (0.6 + 0.06) * size;
    for (const display of [displays.laptop2x, displays.ultrawide1x]) {
      // A length that holds text grows on a 1x display, whatever its size.
      const width = display.dpr < 1.5 ? scaled(column, factor).px : column.px;
      const meta = sizeOn(role("meta").size, role("meta").fluid, display) ?? 0;
      expect(width).toBeGreaterThan(date(meta));
    }
  });

  test("set body at 23.9px and meta at 19.5px on a 1x display, and keep the scale's order", () => {
    const on = (name: string) =>
      sizeOn(role(name).size, role(name).fluid, displays.ultrawide1x) ?? 0;
    expect(on("body")).toBe(23.9);
    expect(on("meta")).toBe(19.5);
    expect(on("listName")).toBeGreaterThan(on("meta"));
    expect(on("lead")).toBeGreaterThan(on("body"));
    expect(on("label")).toBeGreaterThan(on("lead"));
    // Headlines and marks, from the display size up, stay as they are.
    expect(on("eventLockup")).toBe(
      sizeAt(role("eventLockup").size, role("eventLockup").fluid, 2515) ?? -1,
    );
    expect(factor).toBe(1.0869);
  });

  test("never render text smaller from one zoom step to the next, on any display or window", () => {
    // Browsers' page zoom moves in these steps, in percent.
    const steps = {
      chrome: [
        25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400,
        500,
      ],
      safari: [50, 75, 85, 100, 115, 125, 150, 175, 200, 250, 300, 400, 500],
      firefox: [
        30, 50, 67, 80, 90, 100, 110, 120, 133, 150, 170, 200, 240, 300, 500,
      ],
    };
    // Native device pixel ratios: a 1x monitor, the 125% and 150% scales of
    // Windows, and 2x to 3x laptops, tablets and phones.
    const natives = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3];
    // Windows, in device pixels wide at 100% zoom. Zooming in narrows the
    // window in CSS pixels, so a role set by the window's width is checked
    // across these too.
    const windows = [800, 1200, 1920, 2560, 5120];
    // The roles people read, fluid or not, up to the display size.
    const reading = typeRoles(tokens).filter((each) => each.size < displaySize);
    expect(reading.some((each) => each.fluid !== undefined)).toBe(true);
    // The size on the screen in device pixels: CSS px x the device pixel ratio.
    const onScreen = (
      each: (typeof reading)[number],
      native: number,
      window: number,
      percent: number,
    ) => {
      const dpr = native * (percent / 100);
      const display = {
        ...displays.ultrawide1x,
        dpr,
        width: (window / percent) * 100,
      };
      return (sizeOn(each.size, each.fluid, display) ?? 0) * dpr;
    };
    const drops: unknown[] = [];
    for (const [browser, list] of Object.entries(steps)) {
      for (const each of reading) {
        for (const native of natives) {
          for (const window of windows) {
            list.slice(1).forEach((to, index) => {
              const from = list[index] ?? 0;
              if (
                onScreen(each, native, window, to) <
                onScreen(each, native, window, from) - 1e-9
              ) {
                drops.push([each.name, browser, native, window, from, to]);
              }
            });
          }
        }
      }
    }
    expect(drops).toEqual([]);
    // Held by the enlargement being under the closest two steps' ratio.
    expect(factor).toBeLessThan(125 / 115);
    expect(factor).toBeLessThan(120 / 110);
  });

  test("build a token file without a display size, with no 1x block", () => {
    const file = structuredClone(source) as Record<string, any>;
    delete file["fontSize"].display;
    const decoded = Schema.decodeUnknownExit(TokenFile)(file);
    const css = decoded._tag === "Success" ? themeCss(decoded.value) : "";
    expect(css).toContain("--at-layout-margin");
    expect(css).not.toContain("max-resolution");
  });

  test("write the 1x sizes in one media query on :root, by resolution alone", () => {
    const css = themeCss(tokens);
    const query = "@media (max-resolution: 1.49dppx) {";
    const block = css.slice(css.indexOf(query));
    expect(block).toStartWith(`${query}\n  :root {\n`);
    for (const line of [
      "--at-type-body-size: 1.49375rem;",
      "--at-type-meta-size: 1.21875rem;",
      "--at-type-list-name-size: 1.425rem;",
      "--at-size-date-column: 143.4px;",
    ]) {
      expect(block.slice(0, block.indexOf("\n}\n"))).toContain(line);
    }
    expect(css.split("max-resolution")).toHaveLength(2);
  });

  test("find text under its bar", () => {
    // As the site had them: 18px body and 14px meta made 0.19 and 0.16
    // degrees at the reference pixel, and 18px body narrowed with the
    // window would be under body's bar on a laptop in an 800px window; and
    // 22px body is 0.22 degrees on a 1x ultrawide.
    expect(degrees(18 * role("body").xHeight, displays.reference)).toBeLessThan(
      bars.body,
    );
    expect(degrees(14 * role("meta").xHeight, displays.reference)).toBeLessThan(
      bars.meta,
    );
    expect(
      degrees(18 * role("body").xHeight, displays.laptop2xNarrow),
    ).toBeLessThan(bars.body);
    expect(
      degrees(22 * role("body").xHeight, displays.ultrawide1x),
    ).toBeLessThan(bars.body);
    // A share of the window stays as it is; only the floor and ceiling grow.
    expect(scaled({ px: 72, fluid: { viewport: 12 } }, 1.5)).toEqual({
      px: 108,
      fluid: { viewport: 12 },
    });
    const fluid = { min: { value: 18, unit: "px" }, viewport: 2.2 } as const;
    expect(sizeAt(22, fluid, 800)).toBe(18);
    expect(sizeAt(72, { viewport: 12 }, 320)).toBe(38.4);
    expect(sizeAt(112, { container: 15.5 }, 320)).toBeNull();
  });
});

/**
 * A CSS length, resolved to pixels at a root text size, a viewport width and
 * a container width. It reads only what the generator emits (numbers with px,
 * rem, vw or cqi, `*`, `calc`, `clamp`, `min`, `tan` and `atan2`) and
 * evaluates none of it as code.
 */
function resolve(
  css: string,
  rootPx: number,
  viewportPx: number,
  containerPx = viewportPx,
): number {
  const pieces =
    css.match(/-?[\d.]+(?:px|rem|vw|cqi)?|[a-z0-9]+\(|[),*]/g) ?? [];
  let at = 0;
  const unit = {
    px: 1,
    rem: rootPx,
    vw: viewportPx / 100,
    cqi: containerPx / 100,
    "": 1,
  };
  const args = (): number[] => {
    const values = [product()];
    while (pieces[at] === ",") {
      at += 1;
      values.push(product());
    }
    at += 1; // the closing parenthesis
    return values;
  };
  const term = (): number => {
    const token = pieces[at++] ?? "";
    const number = token.match(/^(-?[\d.]+)(px|rem|vw|cqi)?$/);
    if (number) {
      return Number(number[1]) * unit[(number[2] ?? "") as keyof typeof unit];
    }
    const [first = 0, second = 0, third = 0] = args();
    switch (token) {
      case "calc(":
        return first;
      case "min(":
        return Math.min(first, second);
      case "clamp(":
        return Math.max(first, Math.min(second, third));
      case "tan(":
        return Math.tan(first);
      case "atan2(":
        return Math.atan2(first, second);
      default:
        throw new Error(`can't resolve ${token} in ${css}`);
    }
  };
  const product = (): number => {
    let value = term();
    while (pieces[at] === "*") {
      at += 1;
      value *= term();
    }
    return value;
  };
  return product();
}

describe("text sizes follow the reader's root size", () => {
  const lead =
    themeCss(tokens).match(/--at-type-lead-size: ([^;]+);/)?.[1] ?? "";

  test("keeps the default size at a 16px root", () => {
    expect(resolve(lead, 16, 900)).toBeCloseTo(27, 5);
    expect(resolve(lead, 16, 800)).toBeCloseTo(24, 5);
  });

  test("doubles with the root size, bounds and viewport share alike", () => {
    for (const viewport of [500, 800, 900, 1200]) {
      expect(resolve(lead, 32, viewport)).toBeCloseTo(
        2 * resolve(lead, 16, viewport),
        5,
      );
    }
    expect(resolve(lead, 32, 900)).toBeCloseTo(54, 5);
  });

  test("scales a share of the container the same way", () => {
    const hero =
      themeCss(tokens).match(/--at-font-size-hero-l: ([^;]+);/)?.[1] ?? "";
    expect(hero).toContain("cqi * tan(atan2(1rem, 16px))");
    for (const container of [320, 532, 900]) {
      expect(resolve(hero, 32, 1280, container)).toBeCloseTo(
        2 * resolve(hero, 16, 1280, container),
        5,
      );
    }
    expect(resolve(hero, 16, 1280, 532)).toBeCloseTo(108, 0);
    expect(resolve(hero, 32, 1280, 532)).toBeCloseTo(216, 0);
  });
});
