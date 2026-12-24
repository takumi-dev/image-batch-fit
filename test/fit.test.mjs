import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocateBytes, fitImages, BudgetError, FileCountError } from '../dist/index.js';

const size = (a) => a.reduce((s, x) => s + x, 0);
test('redistributes unused headroom and respects priority', () => {
  assert.deepEqual(allocateBytes([5, 5, 5], [6, 100, 100], 46, [1, 1, 2]), [6, 15, 25]);
  assert.deepEqual(allocateBytes([1, 1], [5, 5], 5), [3, 2]);
  assert.deepEqual(allocateBytes([2, 4], [2, 9], 99), [2, 9]);
  assert.deepEqual(allocateBytes([], [], 2), []);
});
test('reports individual and total failures separately', () => {
  assert.throws(
    () => allocateBytes([9], [4], 10),
    (e) => e instanceof BudgetError && e.index === 0,
  );
  assert.throws(
    () => allocateBytes([9, 9], [9, 10], 10),
    (e) => e.index === undefined && e.requiredBytes === 18,
  );
});
test('rejects invalid input, including missing and non-finite entries', () => {
  for (const n of [1.2, -1, 0, Infinity, NaN, 2 ** 54]) {
    assert.throws(() => allocateBytes([1], [3], n), RangeError);
  }
  assert.throws(() => allocateBytes([1], [], 30), RangeError);
  for (const w of [[0], [NaN], [Infinity], [], [1, 2], Array(1)]) {
    assert.throws(() => allocateBytes([1], [3], 2, w), RangeError);
  }
});
test('3,000 reproducible budgets conserve bytes, bounds and ordering', () => {
  let seed = 21;
  const integer = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let round = 0; round < 3000; round++) {
    const min = Array.from({ length: 1 + integer(15) }, () => 1 + integer(500));
    const max = min.map((x) => x + integer(4000));
    const weights = min.map(() => (integer(20) + 1) / 4);
    const total = size(min) + integer(36000);
    const output = allocateBytes(min, max, total, weights);
    assert.equal(size(output), Math.min(total, size(max)));
    output.forEach((x, i) => assert.ok(x >= min[i] && x <= max[i] && Number.isSafeInteger(x)));
    assert.deepEqual(output, allocateBytes(min, max, total, weights));
  }
});

const blob = (n, type = 'image/png') => new Blob([new Uint8Array(n)], { type });
test('returns unchanged originals without needing browser APIs', async () => {
  const files = [blob(15), blob(5)];
  const result = await fitImages(files, { maxTotalBytes: 20 });
  assert.equal(result.files[0], files[0]);
  assert.equal(result.totalBytes, 20);
  assert.equal((await fitImages([], { maxTotalBytes: 1 })).totalBytes, 0);
});
test('checks media type, quality and limits before decoding', async () => {
  await assert.rejects(fitImages([blob(15, 'text/plain')], { maxTotalBytes: 32 }), TypeError);
  for (const minQuality of [0, NaN, 1.01])
    await assert.rejects(fitImages([blob(10)], { maxTotalBytes: 3, minQuality }), RangeError);
  await assert.rejects(fitImages([blob(0)], { maxTotalBytes: 3 }), RangeError);
});
test('supports cancellation before any work', async () => {
  const signal = AbortSignal.abort();
  await assert.rejects(fitImages([], { maxTotalBytes: 30, signal }), { name: 'AbortError' });
});

// Deterministic encoder double. Also exercise real encoders in the interactive example.
function browser(t, fail = false) {
  const state = { open: 0, calls: 0, max: 0 };
  globalThis.createImageBitmap = async () => {
    assert.equal(state.open++, 0);
    return {
      width: 1200,
      height: 800,
      close() {
        state.open--;
      },
    };
  };
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return { fillRect() {}, drawImage() {} };
        },
        toBlob(cb, type, q) {
          state.calls++;
          state.max = Math.max(state.max, this.width, this.height);
          cb(fail ? null : blob(Math.round((this.width * this.height * q) / 10), type));
        },
      };
    },
  };
  t.after(() => {
    delete globalThis.createImageBitmap;
    delete globalThis.document;
  });
  return state;
}
test('caps a weighted batch by measured size and keeps order', async (t) => {
  const state = browser(t);
  const small = blob(900);
  const progress = [];
  const result = await fitImages([blob(92000), small, blob(94000)], {
    maxTotalBytes: 81000,
    maxFileBytes: 49000,
    weights: [1, 1, 2],
    onProgress: (e) => progress.push(e.phase),
  });
  assert.ok(result.totalBytes <= 81000 && result.totalBytes > 74000);
  assert.equal(result.files[1], small);
  assert.ok(result.files[2].size > result.files[0].size);
  assert.ok(result.files.every((f, i) => f.size <= 49000 && f.size <= result.budgets[i]));
  assert.equal(result.files[2].type, 'image/jpeg');
  assert.deepEqual(progress, ['measure', 'measure', 'measure', 'fit', 'fit', 'fit']);
  assert.equal(state.open, 0);
});
test('a single-file cap can trigger work even when the total already fits', async (t) => {
  const state = browser(t);
  const out = await fitImages([blob(82000)], {
    maxTotalBytes: 99000,
    maxFileBytes: 50000,
    minLongEdge: 3000,
  });
  assert.ok(out.files[0].size <= 50000);
  assert.equal(state.max, 1200);
});
test('returns a typed error for settings the measured fallback cannot meet', async (t) => {
  const state = browser(t);
  await assert.rejects(fitImages([blob(90000)], { maxTotalBytes: 50 }), BudgetError);
  await assert.rejects(
    fitImages([blob(90000), blob(60000)], { maxTotalBytes: 20000, maxFileBytes: 40000 }),
    (e) => e.requiredBytes > 20000 && e.index === undefined,
  );
  assert.equal(state.open, 0);
});
test('releases bitmap on failed encode', async (t) => {
  const state = browser(t, true);
  await assert.rejects(fitImages([blob(90000)], { maxTotalBytes: 50000 }), /JPEG/);
  assert.equal(state.open, 0);
});
test('aborts a running batch before another image starts', async (t) => {
  const state = browser(t);
  const controller = new AbortController();
  await assert.rejects(
    fitImages([blob(80000), blob(70000)], {
      maxTotalBytes: 50000,
      signal: controller.signal,
      onProgress: () => controller.abort(),
    }),
    { name: 'AbortError' },
  );
  assert.equal(state.open, 0);
  assert.equal(state.calls, 1);
});
test('a photo count limit is enforced before decoding', async () => {
  await assert.rejects(
    fitImages([blob(3), blob(4), blob(5)], { maxTotalBytes: 50, maxFiles: 2 }),
    (e) => e instanceof FileCountError && e.excessCount === 1,
  );
  await assert.rejects(fitImages([], { maxTotalBytes: 50, maxFiles: 0 }), RangeError);
});
test('suggests the fewest removals to meet the measured total', () => {
  assert.throws(
    () => allocateBytes([10, 30, 40, 20], [40, 40, 40, 40], 35),
    (e) => e instanceof BudgetError && e.suggestedRemovalIndices.join(',') === '2,1',
  );
});
test('forces the requested format and honors per-photo edge floors', async (t) => {
  browser(t);
  const seen = [];
  const out = await fitImages([blob(10), blob(10)], {
    maxTotalBytes: 10000,
    outputType: 'image/webp',
    minLongEdge: [720, 320],
    encode: async ({ index, type, width }) => {
      seen.push([index, width]);
      return blob(width, type);
    },
  });
  assert.deepEqual(seen.slice(0, 2), [
    [0, 720],
    [1, 320],
  ]);
  assert.ok(out.files.every((f) => f.type === 'image/webp'));
  await assert.rejects(fitImages([blob(30)], { maxTotalBytes: 50, minLongEdge: [] }), RangeError);
});
test('refuses an unsupported encoder fallback instead of returning the wrong MIME', async (t) => {
  browser(t);
  await assert.rejects(
    fitImages([blob(10)], {
      maxTotalBytes: 500,
      outputType: 'image/avif',
      encode: async () => blob(20, 'image/png'),
    }),
    { name: 'EncodingError' },
  );
});
test('strip bypasses original pass-through even for a small JPEG', async (t) => {
  browser(t);
  const input = blob(200, 'image/jpeg');
  const out = await fitImages([input], {
    maxTotalBytes: 500,
    exif: 'strip',
    encode: async () => blob(220, 'image/jpeg'),
  });
  assert.notEqual(input, out.files[0]);
  assert.equal(out.totalBytes, 220);
});
test('counts copied JPEG EXIF against caps and normalizes orientation', async (t) => {
  browser(t);
  const app = [
    255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0,
    0, 6, 0, 0, 0, 0, 0, 0, 0,
  ];
  const jpeg = (n) =>
    new Blob([new Uint8Array([255, 216, ...(n ? app : []), 255, 218]), new Uint8Array(n)], {
      type: 'image/jpeg',
    });
  const opts = { maxTotalBytes: 40, exif: 'preserve', encode: async () => jpeg(0) };
  const result = await fitImages([jpeg(1000)], opts);
  const bytes = new Uint8Array(await result.files[0].arrayBuffer());
  assert.equal(result.totalBytes, 40);
  assert.equal(bytes[30], 1);
  await assert.rejects(fitImages([jpeg(1000)], { ...opts, maxTotalBytes: 39 }), BudgetError);
  await assert.rejects(fitImages([blob(2)], opts), TypeError);
  await assert.rejects(fitImages([blob(100, 'image/jpeg')], opts), TypeError);
});
test('supports OffscreenCanvas when the DOM is absent', async (t) => {
  browser(t);
  delete globalThis.document;
  globalThis.OffscreenCanvas = class {
    getContext() {
      return { drawImage() {} };
    }
    async convertToBlob({ type }) {
      return blob(55, type);
    }
  };
  t.after(() => delete globalThis.OffscreenCanvas);
  const r = await fitImages([blob(200)], { maxTotalBytes: 120, outputType: 'image/avif' });
  assert.equal(r.files[0].type, 'image/avif');
});
