/** Limits are measured in bytes, before any HTTP or Base64 overhead. */
export interface FitOptions {
  maxTotalBytes: number;
  maxFileBytes?: number;
  /** Reject larger sets before decoding. */
  maxFiles?: number;
  /** Relative claims on bytes remaining after the minimum sizes are reserved. */
  weights?: readonly number[];
  /** Shorter images keep their native long edge at the smallest trial. */
  minLongEdge?: number;
  minQuality?: number;
  signal?: AbortSignal;
  onProgress?: (event: { phase: 'measure' | 'fit'; done: number; total: number }) => void;
}

export interface BatchResult {
  /** Input order is preserved. Re-encoded images are JPEGs. */
  files: Blob[];
  totalBytes: number;
  budgets: number[];
}

/** Raised before decoding. The host can let the user remove excess photos. */
export class FileCountError extends RangeError {
  readonly excessCount: number;
  constructor(readonly count: number, readonly limit: number) {
    super('Select at most ' + limit + ' photos. Remove ' + (count - limit) + ' to continue.');
    this.name = 'FileCountError';
    this.excessCount = count - limit;
  }
}

/** The measured fallback encodes exceed a limit. Suggested indices never cause automatic removal. */
export class BudgetError extends Error {
  constructor(readonly requiredBytes: number, readonly limit: number, readonly index?: number,
    readonly suggestedRemovalIndices: readonly number[] = index === undefined ? [] : [index]) {
    super((index === undefined ? 'Batch' : 'Image ' + (index + 1)) +
      ' needs ' + requiredBytes + ' bytes in the smallest trial. Limit is ' + limit + '.');
    this.name = 'BudgetError';
  }
}

function positive(n: number, name: string): number {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(name + ' must be a positive safe integer');
  return n;
}
function sum(list: readonly number[]): number {
  const total = list.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw new RangeError('Byte total is not a safe integer');
  return total;
}

function getWeights(length: number, weights?: readonly number[]) {
  if (weights && weights.length !== length) throw new RangeError('Supply one weight per image');
  return Array.from({length}, (_, i) => {
    const w = weights ? weights[i]! : 1;
    if (!Number.isFinite(w) || w <= 0 || w > 1e6) throw new RangeError('Use positive weights up to 1,000,000');
    return w;
  });
}

/** Weighted water filling with integer remainders. Safe to use without a DOM. */
export function allocateBytes(
  minimum: readonly number[], maximum: readonly number[], maxTotalBytes: number, weights?: readonly number[]
): number[] {
  positive(maxTotalBytes, 'maxTotalBytes');
  if (minimum.length !== maximum.length) throw new RangeError('Mismatched byte arrays');
  const priority = getWeights(minimum.length, weights);
  const caps = Array.from(maximum, n => positive(n, 'maximum'));
  const budgets = Array.from(minimum, (n, i) => {
    positive(n, 'minimum');
    if (n > caps[i]!) throw new BudgetError(n, caps[i]!, i);
    return n;
  });
  const required = sum(budgets);
  if (required > maxTotalBytes) {
    // Largest fallbacks first minimizes the number of removals for this batch.
    const order = budgets.map((_, i) => i).sort((a,b) => budgets[b]! - budgets[a]! || b - a);
    const remove: number[] = [];
    let left = required;
    for (const i of order) {
      if (left <= maxTotalBytes) break;
      left -= budgets[i]!;
      remove.push(i);
    }
    throw new BudgetError(required, maxTotalBytes, undefined, remove);
  }
  let remaining = Math.min(maxTotalBytes, sum(caps)) - required;
  while (remaining > 0) {
    const open = budgets.map((_, i) => i).filter(i => budgets[i]! < caps[i]!);
    const weight = open.reduce((s, i) => s + priority[i]!, 0);
    const shares = open.map(i => ({i, amount: remaining * (priority[i]! / weight)}));
    for (const {i, amount} of shares) {
      const extra = Math.min(caps[i]! - budgets[i]!, Math.floor(amount), remaining);
      budgets[i] = budgets[i]! + extra;
      remaining -= extra;
    }
    // Redistribute a capped share using the new active weights first.
    if (shares.some(({i, amount}) => Math.floor(amount) > 0 && budgets[i] === caps[i])) continue;
    shares.sort((a, b) => (b.amount % 1) - (a.amount % 1) || a.i - b.i);
    for (const {i} of shares) {
      if (remaining > 0 && budgets[i]! < caps[i]!) {
        budgets[i] = budgets[i]! + 1;
        remaining--;
      }
    }
  }
  return budgets;
}

function check(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
}

async function withImage<T>(file: Blob, signal: AbortSignal | undefined,
    task: (bitmap: ImageBitmap) => Promise<T>): Promise<T> {
  check(signal);
  const bitmap = await createImageBitmap(file);
  try {
    check(signal);
    return await task(bitmap);
  } finally {
    bitmap.close();
  }
}

async function jpeg(bitmap: ImageBitmap, edge: number, quality: number, signal?: AbortSignal) {
  check(signal);
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    check(signal);
    if (!result || result.type !== 'image/jpeg' || !result.size) throw new Error('JPEG encoding failed');
    return result;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/**
 * Fit static JPEG, PNG or WebP images sequentially. No networking or storage.
 * Original files may be returned unchanged, including any embedded metadata.
 */
export async function fitImages(input: readonly Blob[], options: FitOptions): Promise<BatchResult> {
  const images = Array.from(input);
  const { maxTotalBytes, maxFileBytes = maxTotalBytes, minLongEdge = 640,
    minQuality = 0.5, signal, onProgress } = options;
  check(signal);
  positive(maxTotalBytes, 'maxTotalBytes');
  positive(maxFileBytes, 'maxFileBytes');
  positive(minLongEdge, 'minLongEdge');
  if (!(Number.isFinite(minQuality) && minQuality > 0 && minQuality <= 1)) {
    throw new RangeError('minQuality must be in (0, 1]');
  }
  const total = images.length;
  if (options.maxFiles !== undefined && total > positive(options.maxFiles, 'maxFiles')) {
    throw new FileCountError(total, options.maxFiles);
  }
  const weights = getWeights(total, options.weights);
  const sizes = images.map(file => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new TypeError('Expected static JPEG, PNG or WebP input');
    }
    return positive(file.size, 'Image size');
  });
  const caps = sizes.map(n => Math.min(n, maxFileBytes));
  const originalBytes = sum(sizes);
  if (originalBytes <= maxTotalBytes && sizes.every(n => n <= maxFileBytes)) {
    return {files: images, budgets: sizes, totalBytes: originalBytes};
  }
  // Store only the fallback encodes. Release each decoded bitmap before the next image.
  const fallback: Blob[] = [];
  for (const [index, original] of images.entries()) {
    const trial = await withImage(original, signal, b => jpeg(b, minLongEdge, minQuality, signal));
    const smallest = trial.size < original.size ? trial : original;
    if (smallest.size > maxFileBytes) throw new BudgetError(smallest.size, maxFileBytes, index);
    fallback.push(smallest);
    onProgress?.({phase: 'measure', done: index + 1, total});
    check(signal);
  }
  const budgets = allocateBytes(fallback.map(f => f.size), caps, maxTotalBytes, weights);
  const files: Blob[] = [];
  for (const [index, original] of images.entries()) {
    const limit = budgets[index]!;
    let best = fallback[index]!;
    if (original.size <= limit) {
      best = original;
    } else if (best.size < limit) {
      await withImage(original, signal, async bitmap => {
        const initial = Math.max(bitmap.width, bitmap.height);
        const floor = Math.min(initial, minLongEdge);
        // Prefer resolution, then improve quality. Only measured successes can replace best.
        for (let edge = initial; ; edge = Math.max(floor, Math.floor(edge * 0.78))) {
          const trial = edge === floor ? fallback[index]! : await jpeg(bitmap, edge, minQuality, signal);
          if (trial.size <= limit) {
            best = trial;
            let lo = minQuality, hi = 1;
            for (let pass = 0; pass < 7 && hi - lo > 0.005; pass++) {
              const quality = pass === 0 ? hi : (lo + hi) / 2;
              const encoded = await jpeg(bitmap, edge, quality, signal);
              if (encoded.size <= limit) {
                best = encoded;
                lo = quality;
              } else {
                hi = quality;
              }
            }
            break;
          }
          if (edge === floor) break;
        }
      });
    }
    files.push(best);
    onProgress?.({phase: 'fit', done: index + 1, total});
    check(signal);
  }
  return { files, budgets, totalBytes: sum(files.map(file => file.size)) };
}
