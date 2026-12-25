# Image Batch Fit

Prepare photos in the browser for both per-file and total upload limits. Reserve more bytes for images that need extra detail.

[Try the demo](https://takumi-dev.github.io/image-batch-fit/) · [Copy the example](example/) · [日本語](README.ja.md) · [MIT](LICENSE)

## Example · Prepare three product photos for a 480 KB upload

Reserve more space for the cover photo and compare it with an even split.

Select a codec, control EXIF, or process files in a worker. Click **Copy code** in the demo to generate an upload helper from your current settings.

[Customization & API](docs/API.md) · [Generated example](example/playground.ts) · [Benchmark](docs/API.md#reproduce-the-microbenchmark)

Try the three sample landscapes at 480 KB total and 240 KB per file. Change priority to equal shares and click **Fit photos**. Output sizes depend on the browser encoder.

Open [the single HTML file](docs/index.html) locally in a modern browser after downloading it. No sign-in, build or server is needed for the demo.

## Use it in an app

Install the tagged Git source with npm and Git. Keep install scripts enabled so npm can build the ESM and type declarations.

```sh
npm install github:takumi-dev/image-batch-fit#v0.1.0
```

For a local tarball, build with Node 22 or 24.

```sh
git clone --depth 1 --branch v0.1.0 https://github.com/takumi-dev/image-batch-fit.git
cd image-batch-fit
npm ci
npm pack
# From your app, install the generated tarball
# npm install /path/to/image-batch-fit-0.1.0.tgz
```

Build a multipart form for a listing with extra space for the first photo. Call `prepare` after selecting at least one image and submit the returned form to your own endpoint.

```ts
import { fitImages } from 'image-batch-fit';

async function prepare(files: File[]) {
  const batch = await fitImages(files, {
    maxTotalBytes: 480000, maxFileBytes: 240000, maxFiles: 3,
    weights: files.map((_, i) => i === 0 ? 2 : 1),
    outputType: 'image/jpeg', exif: 'strip',
  });
  const form = new FormData();
  batch.files.forEach((file, i) => form.append('photos', file, 'photo-' + (i + 1) + '.jpg'));
  return form;
}
```

## Check a file selection before uploading

Add `<input type="file" multiple>` to the page. Exceeding `maxFiles` raises `FileCountError` before conversion. It reports `count`, `limit` and `excessCount`. On budget failure, `suggestedRemovalIndices` lists zero-based candidates to remove. Let the user decide which files to keep.

```ts
import { fitImages, FileCountError, BudgetError } from 'image-batch-fit';

const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
input.onchange = async () => {
  const files = Array.from(input.files ?? []);
  if (!files.length) return;
  try {
    const result = await fitImages(files, { maxFiles: 3, maxTotalBytes: 500000 });
    console.log(result.files, result.totalBytes);
  } catch (error) {
    if (error instanceof FileCountError) console.warn(error.excessCount);
    else if (error instanceof BudgetError) console.warn(error.suggestedRemovalIndices);
    else throw error;
  }
};
```

Set `outputType` to `image/jpeg`, `image/webp` or `image/avif`. Compare `requested` and `received` on `EncodingError`. To replace the default `encodeCanvas`, pass an `encode` function accepting `{ bitmap, width, height, type, quality, index, signal }` and returning `Promise<Blob>`.

For allocation alone, reserve 100 bytes per file and split the remaining 300 in a 2:1 ratio.

Use `onProgress({ phase, done, total })` to display separate counts for measurement (`measure`) and fitting (`fit`).

Save the following block as `example.mts` in your app and run `node example.mts` with Node.js 22.18 or later. The last comment shows the expected output.

```ts
import { allocateBytes } from 'image-batch-fit';

const budgets = allocateBytes([100, 100], [500, 500], 500, [2, 1]);
console.log(budgets.join(',')); // => 300,200
```

## How it works

1. Return originals when all limits are satisfied and no format conversion or EXIF stripping is required.
2. Measure a small trial encode for each image. Use the smaller of the trial and the original size when the original is allowed, or the trial size otherwise. Reject an infeasible batch with `BudgetError`.
3. Distribute remaining bytes proportionally to the weights, redistributing excess from capped files.
4. Search for a fitting long edge, then refine encoding quality. Keep a measured fallback, even for encoders with irregular output sizes.

The output has `files`, `budgets` and `totalBytes`. Successful results keep order and never exceed either byte limit. Size caps refer to payload bytes. Include separate allowances for multipart headers or Base64. Weights are relative claims on spare bytes. A doubled weight does not imply twice the final size or perceptual quality.

| Option | Default | Meaning |
| --- | --- | --- |
| `maxTotalBytes` | required | Positive integer, summed file sizes |
| `maxFileBytes` | total limit | Positive integer for each file |
| `maxFiles` | unlimited | Positive integer, maximum number of files |
| `outputType` | JPEG on re-encode | An explicit type forces conversion of other formats |
| `exif` | `auto` | `strip` re-encodes and `preserve` copies JPEG metadata |
| `encode` | `encodeCanvas` | Custom encoding function |
| `weights` | all 1 | One positive value per file, up to 1,000,000 |
| `minLongEdge` | 640 | Pixel floor, a number or one per image |
| `minQuality` | 0.5 | Minimum requested quality in (0, 1] |
| `signal` | none | AbortSignal checked between decode and encode operations |
| `onProgress` | none | Receives phase, done and total during measurement and fitting |

`BudgetError.index` is zero-based for a per-file failure and undefined for a total failure. `requiredBytes` is the measured fallback size, not a theoretical minimum. Adjust limits, quality or resolution explicitly. No photo is dropped. The pure `allocateBytes(minimum, maximum, total, weights?)` function also works in Node.

## Browser requirements

Use a modern browser with `createImageBitmap` and Canvas 2D `toBlob`. Supply static JPEG, PNG or WebP files with a valid MIME type. The fast path checks sizes and declared types only. Unchanged files retain metadata. By default, newly encoded images use JPEG with white behind transparency. See [format selection and EXIF controls](docs/API.md). Use the output MIME type when naming downloads. Animated images and HEIC are outside scope. Decoding one large image can still consume significant memory. Enforce server-side upload checks independently.

## Run the example

```sh
git clone https://github.com/takumi-dev/image-batch-fit.git
cd image-batch-fit
npm ci
npm run build
python3 -m http.server 8000 --bind 127.0.0.1
```

[http://127.0.0.1:8000/example/](http://127.0.0.1:8000/example/)

## Develop

From the repository root, run the following checks.

```sh
npm ci
npm test
npm pack --dry-run
```

Edit `src/index.ts` or `tool/demo.html` and run `npm run build` to regenerate the demo. The generated page lives in `docs/index.html`.

[Contribution guide](CONTRIBUTING.md) · [Starter issues](https://github.com/takumi-dev/image-batch-fit/issues?q=is%3Aopen+label%3A%22good+first+issue%22) · [License](LICENSE)
