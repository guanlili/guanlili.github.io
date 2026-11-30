// Probe image dimensions before `astro check` and `astro build` run, so the
// integration hook in src/lib/astro-image-cache.mjs finds a warm cache. Probing
// from inside `astro check` was several times slower on CI and timed out on far
// more images than probing from a plain Node process.
import { preheat, IMAGE_CONTENT_DIRS, MAX_MISSING_IMAGES } from "../src/lib/image-cache.mjs";

const { total, probed, missing } = await preheat(IMAGE_CONTENT_DIRS);

// A few images without dimensions are broken links to fix at leisure. More
// than that means the image host was unreachable, and publishing those images
// without width/height, lazy loading or a srcset is worse than not publishing.
if (missing.length > MAX_MISSING_IMAGES) {
  console.error(
    `[image-cache] ${missing.length} of ${total} images have no dimensions (${probed} probed), ` +
      `more than the ${MAX_MISSING_IMAGES} tolerated. Re-run once the image host answers, ` +
      `or fix the URLs listed above.`,
  );
  process.exitCode = 1;
}
