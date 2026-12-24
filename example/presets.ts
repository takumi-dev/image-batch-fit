import type { FitOptions } from 'image-batch-fit';

export const presets = {
  contact: { maxFiles: 5, maxFileBytes: 3_000_000, maxTotalBytes: 10_000_000 },
  documents: {
    maxFiles: 2,
    maxFileBytes: 2_500_000,
    maxTotalBytes: 4_000_000,
    minLongEdge: 1600,
    minQuality: 0.76,
  },
  listing: { maxFiles: 10, maxFileBytes: 1_500_000, maxTotalBytes: 6_000_000 },
} satisfies Record<string, FitOptions>;

// Derive weights from the actual number of selected files.
export function coverFirst(files: readonly File[]) {
  return { ...presets.listing, weights: files.map((_, i) => (i === 0 ? 2 : 1)) };
}
