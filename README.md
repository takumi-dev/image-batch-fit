# Image Batch Fit

Fit a set of photos under one upload limit and a per-file limit in the browser. Reserve more room for a cover photo with a single weight. No runtime dependencies.

[Try the demo](https://takumi-dev.github.io/image-batch-fit/) · [Copy the example](example/) · [日本語](README.ja.md) · [MIT](LICENSE)

複数の写真を合計容量と1枚ごとの上限に合わせてブラウザ内で調整します。表紙だけに多めの容量を割り当てられます。

## Try it in a minute

Try the three sample landscapes at 480 KB total and 240 KB per file. Change priority to equal shares and click **Fit photos**. Output sizes depend on the browser encoder.

Open [the single HTML file](docs/index.html) locally in a modern browser after downloading it. No sign-in, build or server is needed for the demo.

## Use it in an app

Build the package from the tagged source with Node 22 or 24 and install the local tarball in your app. The shipped ESM includes TypeScript declarations.

```sh
git clone --depth 1 --branch v0.1.0 https://github.com/takumi-dev/image-batch-fit.git
cd image-batch-fit
npm ci
npm pack
# From your app, install the generated tarball
# npm install /path/to/image-batch-fit-0.1.0.tgz
```

```ts
import { fitImages, BudgetError } from 'image-batch-fit';

async function prepare(files: File[]) {
  try {
    const result = await fitImages(files, {
      maxTotalBytes: 2_000_000,
      maxFileBytes: 900_000,
      weights: files.map((_, i) => i === 0 ? 2 : 1),
    });
    return result.files;
  } catch (error) {
    if (error instanceof BudgetError) {
      console.warn(error.index, error.requiredBytes, error.limit);
    }
    throw error;
  }
}
```

Try the larger sample for a simulated receipt and four landscapes. Set `maxFiles: 5`, `maxFileBytes: 3_000_000`, and `maxTotalBytes: 10_000_000` for the same upload limits. [Sample presets](example/presets.ts) cover attachments, documents and listings.

## How it works

1. Return originals immediately when all limits are satisfied.
2. Measure a small JPEG for each image. Reserve the smaller of this trial and the original size. Reject an infeasible batch with `BudgetError`.
3. Distribute remaining bytes proportionally to the weights, redistributing excess from capped files.
4. Search for a fitting long edge, then refine JPEG quality. Keep a measured fallback, even for encoders with irregular output sizes.

The output has `files`, `budgets` and `totalBytes`. Successful results keep order and never exceed either byte limit. Size caps refer to payload bytes. Include separate allowances for multipart headers or Base64. Weights are relative claims on spare bytes. A doubled weight does not imply twice the final size or perceptual quality.

| Option | Default | Meaning |
| --- | --- | --- |
| `maxTotalBytes` | required | Positive integer, summed file sizes |
| `maxFiles` | unlimited | Reject larger batches before decoding images |
| `maxFileBytes` | total limit | Positive integer for each file |
| `weights` | all 1 | One positive value per file, up to 1,000,000 |
| `minLongEdge` | 640 | Pixel floor for downscaling, capped at native size |
| `minQuality` | 0.5 | Minimum requested JPEG quality in (0, 1] |
| `signal` | none | AbortSignal checked between decode and encode operations |
| `onProgress` | none | Receives phase, done and total during measurement and fitting |

`FileCountError.excessCount` tells your UI how many photos exceed the count limit. For a total size failure, `BudgetError.suggestedRemovalIndices` lists one smallest-count removal option based on the fallback encodes. The suggestion ignores priority, and the host decides what to keep. For a single-file failure only the first offending index is known.

`BudgetError.index` is zero-based for a per-file failure and undefined for a total failure. `requiredBytes` is the measured fallback size, not a theoretical minimum. Adjust limits, quality or resolution explicitly. No photo is dropped. The pure `allocateBytes(minimum, maximum, total, weights?)` function also works in Node.

## Browser requirements

Use a modern browser with `createImageBitmap` and Canvas 2D `toBlob`. Supply static JPEG, PNG or WebP files with a valid MIME type. The fast path checks sizes and declared types only. Unchanged files retain metadata. Re-encoded images become JPEG with white behind transparency. Use the output MIME type when naming downloads. Animated images, HEIC, EXIF preservation and metadata scrubbing are outside scope. Decoding one large image can still consume significant memory. Enforce server-side upload checks independently.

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
