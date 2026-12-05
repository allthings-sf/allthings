import {
  colors,
  type Dimension,
  dimensionGroups,
  dimensions,
  measures,
  type Mode,
  modes,
  themeRoles,
  type TokenFile,
  typeRoles,
} from "./tokens.ts";
import { dataTheme } from "./modes.ts";

/**
 * The tokens as CSS: the palette, fonts, type sizes and every length as
 * custom properties on :root, each breakpoint as a custom media query, each
 * mode's roles, one class per type role, and the cursor's blink. The site's
 * own rules take every length from here (web/tests/styles.test.ts).
 *
 * Paper is the default. Night applies under `prefers-color-scheme: dark`
 * unless the page asks for Paper with `data-theme="light"`, and wherever
 * `data-theme="dark"` is set: on <html> for a whole page, when the visitor
 * chose Night, or on any element for a part of one.
 */

/** The `data-theme` value of each mode (modes.ts). */
export { dataTheme };

export function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function block(selector: string, declarations: ReadonlyArray<string>): string {
  return [
    `${selector} {`,
    ...declarations.map((line) => `  ${line}`),
    "}",
  ].join("\n");
}

/**
 * A length as CSS: its own size, or, for one that narrows with the screen,
 * the clamp or min that narrows it. Text sizes pass `rem`, so they follow
 * the size a reader sets in their browser or system (WCAG 1.4.4); every
 * other length stays in pixels. The browser's default root size is 16px, so
 * at the default a rem is the pixels it replaces.
 */
export function length(
  { px, fluid }: Pick<Dimension, "px" | "fluid">,
  rem = false,
): string {
  const size = (value: number) => (rem ? `${value / 16}rem` : `${value}px`);
  const largest = size(px);
  if (fluid === undefined) return largest;
  if ("container" in fluid) return `min(${largest}, ${fluid.container}cqi)`;
  // A bare vw ignores the root size, so text multiplies its viewport share
  // by the root's ratio to the default 16px: tan(atan2(a, b)) is the unitless
  // a / b. The ratio is 1 at the default, so nothing changes there, and the
  // preferred value grows in step with the bounds when a reader enlarges text.
  const share = rem
    ? `calc(${fluid.viewport}vw * tan(atan2(1rem, 16px)))`
    : `${fluid.viewport}vw`;
  return fluid.min === undefined
    ? `min(${largest}, ${share})`
    : `clamp(${size(fluid.min.value)}, ${share}, ${largest})`;
}

/**
 * A display at 1x: a device pixel ratio under 1.5, where a CSS pixel is a
 * whole device pixel and physically small on today's desktop monitors, so
 * text needs more of them to look as big as it does at the reference pixel
 * or on a 2x laptop. There text people read (below the display size) and
 * every length that holds it is the tokens' `desktop1x` larger. It only
 * ever enlarges, so it asks nothing about the window or the pointer: a
 * screen it catches that needed less still gets enough.
 *
 * `resolution` includes page zoom, so on a native-1x display this stops
 * matching at about 150% zoom, and text steps back to its own size. The
 * enlargement is small enough that it never shows: browsers' zoom moves in
 * steps, the closest two (Safari's 115 to 125%, Firefox's 110 to 120%) a
 * factor of 1.087 apart, and `desktop1x` is held under that. So at any pair
 * of consecutive zoom steps, on any display, text on the screen (its CSS
 * size x the device pixel ratio) never gets smaller as zoom grows. The
 * layout tests check every pair.
 */
export const desktop1x = "(max-resolution: 1.49dppx)";

/**
 * A length `factor` larger: its size and floor to a tenth of a pixel, always
 * rounded down so it is never past `factor`. Its share of the screen or
 * container stays as it is: a share of the window is the same device pixels
 * at any zoom, so growing it would step down at the 1x cutoff with nothing
 * from zoom to offset it. With the share fixed, a fluid length's floor and
 * ceiling grow and the middle doesn't, and (zoom x length) never falls as
 * zoom grows, cutoff included.
 */
export function scaled(
  { px, fluid }: Pick<Dimension, "px" | "fluid">,
  factor: number,
): Pick<Dimension, "px" | "fluid"> {
  const whole = (value: number) => Math.floor(value * factor * 10) / 10;
  if (fluid === undefined || "container" in fluid) {
    return { px: whole(px), fluid };
  }
  return {
    px: whole(px),
    fluid: {
      ...(fluid.min === undefined
        ? {}
        : { min: { value: whole(fluid.min.value), unit: "px" as const } }),
      viewport: fluid.viewport,
    },
  };
}

/**
 * The media condition that holds below a breakpoint `px` wide. Written as
 * `max-width` a fiftieth of a pixel short of it rather than as `width <`,
 * which Bun's minifier lowers to a `max-width` that can round up to the
 * breakpoint itself (1024 comes out as `max-width:1024px`).
 */
export const belowWidth = (px: number): string => `(max-width: ${px - 0.02}px)`;

/**
 * The same condition in em, which a media query reads against the reader's
 * browser text size rather than the window alone: at the default 16px it
 * holds exactly where `belowWidth` does, and at 200 percent text it holds
 * up to twice the width, so a layout that needs room for its type steps down
 * as the text grows.
 */
export const belowWidthInText = (px: number): string =>
  `(max-width: ${(px - 0.02) / 16}em)`;

/** The custom media query that holds below `breakpoint`, such as `--at-below-l`. */
export const belowBreakpoint = (breakpoint: string): string =>
  `--at-below-${kebab(breakpoint)}`;

/** Its text-size counterpart, such as `--at-below-l-text`. */
export const belowBreakpointInText = (breakpoint: string): string =>
  `${belowBreakpoint(breakpoint)}-text`;

/**
 * Expands the custom media queries a stylesheet defines with
 * `@custom-media --name (query);` wherever an `@media` uses them as
 * `(--name)`, and drops the definitions, as browsers don't read them yet.
 * An `@container` may use them too: a breakpoint's width then holds of the
 * box a component is laid out in, rather than the window. A query naming
 * one that isn't defined is an error, not a silent miss.
 */
export function expandCustomMedia(css: string): string {
  const queries = new Map<string, string>();
  const defined = css.replace(
    /@custom-media\s+(--[\w-]+)\s+([^;]+);\n?/g,
    (_, name: string, query: string) => {
      queries.set(name, query.trim());
      return "";
    },
  );
  return defined.replace(
    /@(media|container)([^{]*)\{/g,
    (_, rule: string, prelude: string) => {
      const expanded = prelude.replace(
        /\((--[\w-]+)\)/g,
        (__, name: string) => {
          const query = queries.get(name);
          if (query === undefined) throw new Error(`No custom media ${name}`);
          return query;
        },
      );
      return `@${rule}${expanded}{`;
    },
  );
}

function fontFamily(families: ReadonlyArray<string>): string {
  return families
    .map((family) => (family.includes(" ") ? `"${family}"` : family))
    .join(", ");
}

/** Each mode's background texture, as a URL; a mode without one has none. */
export type Textures = Partial<Record<Mode, string>>;

/**
 * A mode's roles, such as `--at-ground: var(--at-color-paper);`, and its
 * `--at-texture`, which pages layer over the ground.
 */
function roleDeclarations(
  file: TokenFile,
  mode: Mode,
  textures: Textures,
): ReadonlyArray<string> {
  const texture = textures[mode];
  return [
    `color-scheme: ${dataTheme[mode]};`,
    `--at-texture: ${texture === undefined ? "none" : `url("${texture}")`};`,
    ...themeRoles(file, mode).map(
      (role) =>
        `--at-${kebab(role.name)}: var(--at-color-${kebab(role.color.name)});`,
    ),
  ];
}

export function themeCss(file: TokenFile, textures: Textures = {}): string {
  const extension = file.$extensions["dev.allthings"];
  const root = block(":root", [
    ...colors(file).map(
      (color) => `--at-color-${kebab(color.name)}: ${color.hex.toLowerCase()};`,
    ),
    ...(["display", "mono"] as const).map(
      (name) => `--at-font-${name}: ${fontFamily(file.font[name].$value)};`,
    ),
    ...typeRoles(file).flatMap((role) => [
      `--at-type-${kebab(role.name)}-size: ${length({ px: role.size, fluid: role.fluid }, true)};`,
      // Pulls a first line's ink back to the box's edge (text-indent): every face, at every
      // size, starts at one visual left edge (type-metrics.json).
      `--at-type-${kebab(role.name)}-inset: ${role.inset === 0 ? 0 : `-${role.inset}em`};`,
    ]),
    `--at-grid-columns: ${extension.gridColumns};`,
    `--at-ledger-label: ${extension.ledgerColumns};`,
    `--at-ledger-content: ${extension.gridColumns - extension.ledgerColumns};`,
    ...dimensionGroups
      .filter((group) => group !== "breakpoint")
      .flatMap((group) =>
        dimensions(file, group).flatMap((token) => [
          `--at-${kebab(group)}-${kebab(token.name)}: ${length(token, group === "fontSize")};`,
          ...(group === "fontSize" &&
          token.fluid !== undefined &&
          "container" in token.fluid
            ? [
                // The same size for a headline that can wrap: its container
                // share also follows the reader's root size (WCAG 1.4.4),
                // as tan(atan2(1rem, 16px)) is that size over the default
                // 16px, 1 at the default and 2 at 32px. Its rem ceiling
                // already follows the root, so only the share takes the
                // ratio. A figure fitted to its cell uses the plain token:
                // a bigger figure would overrun the cell.
                `--at-font-size-${kebab(token.name)}-wrap: min(${token.px / 16}rem, calc(${token.fluid.container}cqi * tan(atan2(1rem, 16px))));`,
              ]
            : []),
        ]),
      ),
    ...measures(file).map(
      (measure) =>
        `--at-measure-${kebab(measure.name)}: ${measure.characters}ch;`,
    ),
    `--at-cursor-blink: ${file.motion.cursorBlink.$value.value}ms;`,
  ]);
  // What grows on a 1x desktop display: the text people read, and the
  // lengths that hold it. Headlines and marks, from the display size up, are
  // far past any reading bar already and sized to fit the grid, which
  // doesn't grow, so they stay.
  const factor = extension.desktop1x;
  const display = dimensions(file, "fontSize").find(
    (token) => token.name === "display",
  )?.px;
  // Without a display size nothing is known to be past the reading bars, so
  // nothing grows: a token file that only declares breakpoints still builds.
  const larger =
    display === undefined
      ? []
      : [
          ...typeRoles(file)
            .filter((role) => role.size < display)
            .map(
              (role) =>
                `--at-type-${kebab(role.name)}-size: ${length(scaled({ px: role.size, fluid: role.fluid }, factor), true)};`,
            ),
          ...dimensionGroups.flatMap((group) =>
            dimensions(file, group)
              .filter((token) =>
                group === "fontSize" ? token.px < display : token.withType,
              )
              .map(
                (token) =>
                  `--at-${kebab(group)}-${kebab(token.name)}: ${length(scaled(token, factor), group === "fontSize")};`,
              ),
          ),
        ];
  const onDesktop1x =
    larger.length === 0
      ? []
      : [
          [
            `@media ${desktop1x} {`,
            block(":root", larger)
              .split("\n")
              .map((line) => `  ${line}`)
              .join("\n"),
            "}",
          ].join("\n"),
        ];
  // Media queries can't read custom properties, so breakpoints are custom
  // media queries, which the build expands (expandCustomMedia).
  const breakpoints = dimensions(file, "breakpoint").flatMap((breakpoint) => [
    `@custom-media ${belowBreakpoint(breakpoint.name)} ${belowWidth(breakpoint.px)};`,
    `@custom-media ${belowBreakpointInText(breakpoint.name)} ${belowWidthInText(breakpoint.px)};`,
  ]);
  const [light, dark] = modes;
  const themes = [
    block(
      `:root,\n[data-theme="${dataTheme[light]}"]`,
      roleDeclarations(file, light, textures),
    ),
    block(
      `[data-theme="${dataTheme[dark]}"]`,
      roleDeclarations(file, dark, textures),
    ),
    [
      "@media (prefers-color-scheme: dark) {",
      block(
        `:root:not([data-theme="${dataTheme[light]}"])`,
        roleDeclarations(file, dark, textures),
      )
        .split("\n")
        .map((line) => `  ${line}`)
        .join("\n"),
      "}",
    ].join("\n"),
  ];
  const type = typeRoles(file).map((role) =>
    block(`.at-type-${kebab(role.name)}`, [
      `font-family: var(--at-font-${role.family});`,
      `font-size: var(--at-type-${kebab(role.name)}-size);`,
      `font-weight: ${role.weight};`,
      `line-height: ${role.lineHeight};`,
      `letter-spacing: ${role.letterSpacingEm}em;`,
      ...(role.width === undefined ? [] : [`font-stretch: ${role.width};`]),
      ...(role.uppercase ? ["text-transform: uppercase;"] : []),
      `text-indent: var(--at-type-${kebab(role.name)}-inset);`,
    ]),
  );
  // Swatches name a palette color without an inline style, which the
  // Content-Security-Policy forbids.
  const swatches = colors(file).map((color) =>
    block(`.at-swatch-${kebab(color.name)}`, [
      `--at-swatch: var(--at-color-${kebab(color.name)});`,
    ]),
  );
  const cursor = [
    "@keyframes at-cursor-blink {\n  50% {\n    opacity: 0;\n  }\n}",
    block(".at-cursor", [
      "animation: at-cursor-blink var(--at-cursor-blink) steps(1) infinite;",
    ]),
    "@media (prefers-reduced-motion: reduce) {\n  .at-cursor {\n    animation: none;\n  }\n}",
  ];
  return (
    [
      breakpoints.join("\n"),
      root,
      ...onDesktop1x,
      ...themes,
      ...type,
      ...swatches,
      ...cursor,
    ].join("\n\n") + "\n"
  );
}
