import { h, isWebUrl } from "./dom.ts";

/**
 * Photos as the site's variants. get_year's result carries, in `_meta`,
 * each photo's <picture> on allthings.dev by its original URL (web/src/
 * mcp/photos.ts): AVIF, else WebP, else JPEG, at the widths it has. The
 * view shows a photo from those, at the width its tile needs, and shows
 * the original, as large as it was uploaded, only for a photo without.
 *
 * What a result carries is read, not trusted: only absolute http(s) URLs
 * the srcset syntax can hold, with whole widths, of the two image types
 * offered, are set, and each by property, as every URL the view sets is.
 */

/** The `_meta` key the photos are under (web/src/mcp/photos.ts). */
export const photosKey = "allthings/photos";

/**
 * How wide a photo's tile is shown: the width it's laid out at, where a
 * browser can tell (`auto`, for a lazy image), else at most two of the
 * brand's small tiles and the gap between them (mcp-app.css, `.photos`:
 * a column narrower than two tiles stretches to fill the row).
 */
export const photoSizes = "auto, 284px";

/**
 * How wide a tile is shown in a full screen, where the photos are large:
 * at most two of the brand's large tiles and the gutter between them
 * (mcp-app.css, `html[data-mode="fullscreen"] .photos`), and never wider
 * than the frame.
 */
export const largePhotoSizes = "auto, (max-width: 664px) 100vw, 664px";

/** How wide the photos are shown in the display mode the view is in. */
const sizesNow = (): string =>
  document.documentElement.dataset["mode"] === "fullscreen"
    ? largePhotoSizes
    : photoSizes;

/** A photo's <picture>, its srcsets as HTML writes them. */
export interface Picture {
  readonly sources: ReadonlyArray<{
    readonly type: string;
    readonly srcset: string;
  }>;
  readonly src: string;
  readonly srcset: string;
}

/** The <source> types a picture may offer. */
const types: ReadonlySet<string> = new Set(["image/avif", "image/webp"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** A URL a srcset can hold: absolute, http(s), with no space or comma in it. */
const isCandidateUrl = (url: unknown): url is string =>
  typeof url === "string" && isWebUrl(url) && !/[\s,]/.test(url);

/** A srcset of whole widths, as HTML writes it, or `undefined`. */
function srcsetOf(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const candidates: Array<string> = [];
  for (const entry of value) {
    if (!isRecord(entry)) return undefined;
    const { url, width } = entry;
    if (!isCandidateUrl(url)) return undefined;
    if (typeof width !== "number" || !Number.isInteger(width) || width <= 0) {
      return undefined;
    }
    candidates.push(`${url} ${width}w`);
  }
  return candidates.join(", ");
}

function pictureOf(value: unknown): Picture | undefined {
  if (!isRecord(value) || !isCandidateUrl(value["src"])) return undefined;
  const srcset = srcsetOf(value["srcset"]);
  const listed = value["sources"];
  if (srcset === undefined || !Array.isArray(listed)) return undefined;
  const sources: Array<Picture["sources"][number]> = [];
  for (const source of listed) {
    if (!isRecord(source)) return undefined;
    const type = source["type"];
    const offered = srcsetOf(source["srcset"]);
    if (typeof type !== "string" || !types.has(type) || offered === undefined) {
      return undefined;
    }
    sources.push({ type, srcset: offered });
  }
  return { sources, src: value["src"], srcset };
}

/** The pictures a result's `_meta` carries, by each photo's original URL. */
export function picturesOf(meta: unknown): ReadonlyMap<string, Picture> {
  const pictures = new Map<string, Picture>();
  const photos = isRecord(meta) ? meta[photosKey] : undefined;
  if (!isRecord(photos)) return pictures;
  for (const [original, value] of Object.entries(photos)) {
    const picture = pictureOf(value);
    if (picture !== undefined) pictures.set(original, picture);
  }
  return pictures;
}

/** What a photo is: its original URL, words and size. */
interface Photo {
  readonly url: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

/**
 * `photo` as an image of `className`, loaded lazily: from its picture, when
 * `pictures` has one, else the original, when its URL is a web one.
 */
export function photoImage(
  photo: Photo,
  pictures: ReadonlyMap<string, Picture>,
  className: string,
): HTMLElement {
  const image = h("img", { class: className });
  // Lazy before any source is set: the first a browser reads is what it loads.
  image.setAttribute("loading", "lazy");
  image.setAttribute("decoding", "async");
  image.alt = photo.alt;
  image.width = photo.width;
  image.height = photo.height;
  const picture = pictures.get(photo.url);
  if (picture === undefined) {
    if (isWebUrl(photo.url)) image.src = photo.url;
    return image;
  }
  const sizes = sizesNow();
  const sources = picture.sources.map(({ type, srcset }) => {
    const source = h("source", { type });
    source.srcset = srcset;
    source.sizes = sizes;
    return source;
  });
  image.sizes = sizes;
  image.srcset = picture.srcset;
  image.src = picture.src;
  return h("picture", null, sources, image);
}

/**
 * Says again how wide each photo in `scope` is shown, once the host has
 * changed the display mode: a browser that can't lay a lazy image out
 * first picks its variant from this, and picks again when it changes.
 */
export function resizePhotos(scope: ParentNode): void {
  const sizes = sizesNow();
  for (const part of scope.querySelectorAll<
    HTMLSourceElement | HTMLImageElement
  >("picture > source, picture > img")) {
    if (part.sizes !== sizes) part.sizes = sizes;
  }
}
