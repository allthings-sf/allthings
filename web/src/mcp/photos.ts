import type * as Rows from "allthings-core/src/rows.ts";
import { type Picture, pictureOf, sourceOf } from "../images/variants.ts";

/**
 * get_year's photos as the site's variants (images/variants.ts), for its
 * view. The public contract keeps a photo's original URL, which is what an
 * agent can link and fetch; the view would load each of those originals,
 * as large as it was uploaded, into a tile under 300 pixels wide. So a
 * result also carries, in `_meta`, which only the view reads, each photo's
 * <picture> on this site: AVIF, else WebP, else JPEG, at the widths it has.
 * The view's resource lets it load images from this site (its CSP's
 * `resourceDomains`), and the Worker makes each variant once.
 *
 * Only a Worker with its Images binding makes variants; without one, as in
 * tests that bind none, a result carries none and the view shows the
 * originals.
 */

/** The `_meta` key the photos are under, by each photo's original URL. */
export const photosKey = "allthings/photos";

/**
 * The widest variant offered: the view's photo tiles are under 300 CSS
 * pixels wide in a chat (mcp-app.css, `.photos`), which 720 covers at 2x,
 * and under 664 in a full screen, where 1200, the widest the site makes,
 * comes nearest.
 */
const widest = 1200;

/**
 * Each photo's <picture> on the site at `origin`, by the photo's original
 * URL: those the Worker can make variants of.
 */
export function photoVariants(
  photos: ReadonlyArray<Rows.Photo | null>,
  origin: string,
): Readonly<Record<string, Picture>> {
  const pictures: Record<string, Picture> = {};
  for (const photo of photos) {
    const source = photo === null ? undefined : sourceOf(photo);
    if (photo === null || source === undefined) continue;
    pictures[photo.url] = pictureOf(source, photo.width, widest, origin);
  }
  return pictures;
}
