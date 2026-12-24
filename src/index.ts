/** Output formats supported by the API. Availability depends on the encoder. */
export type OutputType = 'image/jpeg' | 'image/webp' | 'image/avif';

/** Implement this hook to supply a codec or a remote worker bridge. */
export interface EncodeRequest {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  type: OutputType;
  quality: number;
  index: number;
  signal?: AbortSignal | undefined;
}

/** A requested encoder was unavailable or returned a different format. */
export class EncodingError extends Error {
  constructor(
    readonly requested: OutputType,
    readonly received?: string,
  ) {
    super('Encoder cannot produce ' + requested + (received ? ' (received ' + received + ')' : ''));
    this.name = 'EncodingError';
  }
}

/** Limits are measured in bytes, before any HTTP or Base64 overhead. */
export interface FitOptions {
  maxTotalBytes: number;
  maxFileBytes?: number;
  /** Reject larger sets before decoding. */
  maxFiles?: number;
  /** Relative claims on bytes remaining after the minimum sizes are reserved. */
  weights?: readonly number[];
  /** Shorter images keep their native long edge at the smallest trial. */
  minLongEdge?: number | readonly number[];
  /** Explicit format forces conversion of mismatching inputs. */
  outputType?: OutputType;
  /** Preserve is limited to JPEG-to-JPEG. Strip forces a fresh encode. */
  exif?: 'auto' | 'strip' | 'preserve';
  /** Return pixels encoded in the requested format, without metadata. */
  encode?: (request: EncodeRequest) => Promise<Blob>;
  minQuality?: number;
  signal?: AbortSignal;
  onProgress?: (event: { phase: 'measure' | 'fit'; done: number; total: number }) => void;
}

export interface BatchResult {
  /** Input order is preserved. Re-encoded images default to JPEG. */
  files: Blob[];
  totalBytes: number;
  budgets: number[];
}

/** Raised before decoding. The host can let the user remove excess photos. */
export class FileCountError extends RangeError {
  readonly excessCount: number;
  constructor(
    readonly count: number,
    readonly limit: number,
  ) {
    super('Select at most ' + limit + ' photos. Remove ' + (count - limit) + ' to continue.');
    this.name = 'FileCountError';
    this.excessCount = count - limit;
  }
}

/** The measured fallback encodes exceed a limit. Suggested indices never cause automatic removal. */
export class BudgetError extends Error {
  constructor(
    readonly requiredBytes: number,
    readonly limit: number,
    readonly index?: number,
    readonly suggestedRemovalIndices: readonly number[] = index === undefined ? [] : [index],
  ) {
    super(
      (index === undefined ? 'Batch' : 'Image ' + (index + 1)) +
        ' needs ' +
        requiredBytes +
        ' bytes in the smallest trial. Limit is ' +
        limit +
        '.',
    );
    this.name = 'BudgetError';
  }
}

function positive(n: number, name: string): number {
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new RangeError(name + ' must be a positive safe integer');
  return n;
}
function sum(list: readonly number[]): number {
  const total = list.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw new RangeError('Byte total is not a safe integer');
  return total;
}

function getWeights(length: number, weights?: readonly number[]) {
  if (weights && weights.length !== length) throw new RangeError('Supply one weight per image');
  return Array.from({ length }, (_, i) => {
    const w = weights ? weights[i]! : 1;
    if (!Number.isFinite(w) || w <= 0 || w > 1e6)
      throw new RangeError('Use positive weights up to 1,000,000');
    return w;
  });
}

/** Weighted water filling with integer remainders. Safe to use without a DOM. */
export function allocateBytes(
  minimum: readonly number[],
  maximum: readonly number[],
  maxTotalBytes: number,
  weights?: readonly number[],
): number[] {
  positive(maxTotalBytes, 'maxTotalBytes');
  if (minimum.length !== maximum.length) throw new RangeError('Mismatched byte arrays');
  const priority = getWeights(minimum.length, weights);
  const caps = Array.from(maximum, (n) => positive(n, 'maximum'));
  const budgets = Array.from(minimum, (n, i) => {
    positive(n, 'minimum');
    if (n > caps[i]!) throw new BudgetError(n, caps[i]!, i);
    return n;
  });
  const required = sum(budgets);
  if (required > maxTotalBytes) {
    // Largest fallbacks first minimizes the number of removals for this batch.
    const order = budgets.map((_, i) => i).sort((a, b) => budgets[b]! - budgets[a]! || b - a);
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
    const open = budgets.map((_, i) => i).filter((i) => budgets[i]! < caps[i]!);
    const weight = open.reduce((s, i) => s + priority[i]!, 0);
    const shares = open.map((i) => ({ i, amount: remaining * (priority[i]! / weight) }));
    for (const { i, amount } of shares) {
      const extra = Math.min(caps[i]! - budgets[i]!, Math.floor(amount), remaining);
      budgets[i] = budgets[i]! + extra;
      remaining -= extra;
    }
    // Redistribute a capped share using the new active weights first.
    if (shares.some(({ i, amount }) => Math.floor(amount) > 0 && budgets[i] === caps[i])) continue;
    shares.sort((a, b) => (b.amount % 1) - (a.amount % 1) || a.i - b.i);
    for (const { i } of shares) {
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

async function withImage<T>(
  file: Blob,
  signal: AbortSignal | undefined,
  task: (bitmap: ImageBitmap) => Promise<T>,
): Promise<T> {
  check(signal);
  const bitmap = await createImageBitmap(file);
  try {
    check(signal);
    return await task(bitmap);
  } finally {
    bitmap.close();
  }
}

/** Default browser codec. Module workers use OffscreenCanvas automatically. */
export async function encodeCanvas(request: EncodeRequest): Promise<Blob> {
  const { width, height, bitmap, type, quality, signal } = request;
  check(signal);
  const canvas =
    typeof document === 'undefined'
      ? new OffscreenCanvas(width, height)
      : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx || !('drawImage' in ctx)) throw new Error('Canvas 2D is unavailable');
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob =
      'convertToBlob' in canvas
        ? await canvas.convertToBlob({ type, quality })
        : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    check(signal);
    if (!blob || !blob.size) throw new Error('JPEG or image encoding failed');
    if (blob.type !== type) throw new EncodingError(type, blob.type);
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// Read a JPEG marker at a time, without loading the full original into memory.
// Canvas decodes the photo upright. Normalize the main EXIF orientation to match.
async function jpegExif(file: Blob, signal?: AbortSignal): Promise<Uint8Array | undefined> {
  const invalid = () => new TypeError('Cannot safely copy this JPEG EXIF header');
  const read = async (start: number, n: number) => {
    check(signal);
    const buf = await file.slice(start, start + n).arrayBuffer();
    if (buf.byteLength !== n) throw invalid();
    return new DataView(buf);
  };
  if ((await read(0, 2)).getUint16(0) !== 0xffd8) throw invalid();
  let cursor = 2;
  while (cursor < file.size) {
    const marker = await read(cursor, 2);
    if (marker.getUint8(0) !== 255) throw invalid();
    const code = marker.getUint8(1);
    if (code === 0xda || code === 0xd9) return;
    if (code === 0xff) {
      cursor++;
      continue;
    }
    const length = (await read(cursor + 2, 2)).getUint16(0);
    if (length < 2 || cursor + length + 2 > file.size) throw invalid();
    if (code === 0xe1 && length >= 8) {
      const header = await read(cursor, length + 2);
      if (header.getUint32(4) === 0x45786966 && header.getUint16(8) === 0) {
        if (length < 18) throw invalid();
        const order = header.getUint16(10);
        if (order !== 0x4949 && order !== 0x4d4d) throw invalid();
        const le = order === 0x4949;
        if (header.getUint16(12, le) !== 42) throw invalid();
        const offset = 10 + header.getUint32(14, le);
        if (offset < 18 || offset + 2 > header.byteLength) throw invalid();
        const count = header.getUint16(offset, le);
        if (offset + 2 + count * 12 > header.byteLength) throw invalid();
        for (let i = 0; i < count; i++) {
          const tag = offset + 2 + i * 12;
          if (header.getUint16(tag, le) === 0x0112) {
            if (header.getUint16(tag + 2, le) !== 3 || header.getUint32(tag + 4, le) !== 1)
              throw invalid();
            header.setUint16(tag + 8, 1, le);
          }
        }
        return new Uint8Array(header.buffer);
      }
    }
    cursor += length + 2;
  }
  throw invalid();
}

/**
 * Fit static JPEG, PNG or WebP images sequentially. No networking or storage.
 * Original files may be returned unchanged, including any embedded metadata.
 */
export async function fitImages(input: readonly Blob[], options: FitOptions): Promise<BatchResult> {
  const images = Array.from(input);
  const {
    maxTotalBytes,
    maxFileBytes = maxTotalBytes,
    minLongEdge = 640,
    minQuality = 0.5,
    signal,
    onProgress,
  } = options;
  check(signal);
  positive(maxTotalBytes, 'maxTotalBytes');
  positive(maxFileBytes, 'maxFileBytes');
  const type = options.outputType ?? 'image/jpeg';
  const mode = options.exif ?? 'auto';
  const encode = options.encode ?? encodeCanvas;
  if (!['image/jpeg', 'image/webp', 'image/avif'].includes(type))
    throw new TypeError('Unsupported outputType');
  if (!['auto', 'preserve', 'strip'].includes(mode)) throw new TypeError('Unsupported exif mode');
  if (
    mode === 'preserve' &&
    (type !== 'image/jpeg' || images.some((f) => f.type !== 'image/jpeg'))
  ) {
    throw new TypeError('EXIF preservation requires JPEG input and output');
  }
  if (typeof minLongEdge === 'number') positive(minLongEdge, 'minLongEdge');
  else if (minLongEdge.length !== images.length)
    throw new RangeError('Supply one minimum edge per image');
  const edges = images.map((_, i) =>
    positive(typeof minLongEdge === 'number' ? minLongEdge : minLongEdge[i]!, 'minLongEdge'),
  );
  const originalAllowed = images.map(
    (f) => mode !== 'strip' && (!options.outputType || type === f.type),
  );
  const headers: (Uint8Array | undefined)[] = [];
  async function trialEncode(bitmap: ImageBitmap, index: number, edge: number, quality: number) {
    check(signal);
    const ratio = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const blob = await encode({ bitmap, index, width, height, quality, type, signal });
    check(signal);
    if (!blob.size || blob.type !== type) throw new EncodingError(type, blob.type);
    const exif = headers[index];
    if (!exif) return blob;
    if (new DataView(await blob.slice(0, 2).arrayBuffer()).getUint16(0) !== 0xffd8)
      throw new EncodingError(type);
    return new Blob([blob.slice(0, 2), new Uint8Array(exif), blob.slice(2)], { type });
  }
  if (!(Number.isFinite(minQuality) && minQuality > 0 && minQuality <= 1)) {
    throw new RangeError('minQuality must be in (0, 1]');
  }
  const total = images.length;
  if (options.maxFiles !== undefined && total > positive(options.maxFiles, 'maxFiles')) {
    throw new FileCountError(total, options.maxFiles);
  }
  const weights = getWeights(total, options.weights);
  const sizes = images.map((file) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new TypeError('Expected static JPEG, PNG or WebP input');
    }
    return positive(file.size, 'Image size');
  });
  const caps = sizes.map((n, i) =>
    Math.min(originalAllowed[i] ? n : maxTotalBytes, maxFileBytes, maxTotalBytes),
  );
  const originalBytes = sum(sizes);
  if (
    originalAllowed.every(Boolean) &&
    originalBytes <= maxTotalBytes &&
    sizes.every((n) => n <= maxFileBytes)
  ) {
    return { files: images, budgets: sizes, totalBytes: originalBytes };
  }
  // Store only the fallback encodes. Release each decoded bitmap before the next image.
  const fallback: Blob[] = [];
  for (const [index, original] of images.entries()) {
    if (mode === 'preserve') headers[index] = await jpegExif(original, signal);
    const trial = await withImage(original, signal, (b) =>
      trialEncode(b, index, edges[index]!, minQuality),
    );
    const smallest = !originalAllowed[index] || trial.size < original.size ? trial : original;
    if (smallest.size > maxFileBytes) throw new BudgetError(smallest.size, maxFileBytes, index);
    fallback.push(smallest);
    onProgress?.({ phase: 'measure', done: index + 1, total });
    check(signal);
  }
  const budgets = allocateBytes(
    fallback.map((f) => f.size),
    caps.map((cap, i) => Math.max(cap, fallback[i]!.size)),
    maxTotalBytes,
    weights,
  );
  const files: Blob[] = [];
  for (const [index, original] of images.entries()) {
    const limit = budgets[index]!;
    let best = fallback[index]!;
    if (originalAllowed[index] && original.size <= limit) {
      best = original;
    } else if (best.size < limit) {
      await withImage(original, signal, async (bitmap) => {
        const initial = Math.max(bitmap.width, bitmap.height);
        const floor = Math.min(initial, edges[index]!);
        // Prefer resolution, then improve quality. Only measured successes can replace best.
        for (let edge = initial; ; edge = Math.max(floor, Math.floor(edge * 0.78))) {
          const trial =
            edge === floor ? fallback[index]! : await trialEncode(bitmap, index, edge, minQuality);
          if (trial.size <= limit) {
            best = trial;
            let lo = minQuality,
              hi = 1;
            for (let pass = 0; pass < 7 && hi - lo > 0.005; pass++) {
              const quality = pass === 0 ? hi : (lo + hi) / 2;
              const encoded = await trialEncode(bitmap, index, edge, quality);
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
    onProgress?.({ phase: 'fit', done: index + 1, total });
    check(signal);
  }
  return { files, budgets, totalBytes: sum(files.map((file) => file.size)) };
}
