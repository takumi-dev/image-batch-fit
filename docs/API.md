# Customize the pipeline

[Open the playground](https://takumi-dev.github.io/image-batch-fit/), set the upload rules and open **Encoding options**. **Copy code** generates a typed function with your settings. The generated code contains no file names or image bytes. [Generated helper](../example/playground.ts) · [React, Vue, Next.js and worker examples](../example/README.md).

```ts
import { fitImages } from 'image-batch-fit';

const batch = await fitImages(files, {
  maxTotalBytes: 10_000_000,
  maxFileBytes: 3_000_000,
  maxFiles: 5,
  weights: files.map((_, i) => i === 0 ? 2 : 1),
  minLongEdge: files.map((_, i) => i === 0 ? 1600 : 640),
  outputType: 'image/webp',
  exif: 'strip',
});
```

| Field | Contract |
| --- | --- |
| `minLongEdge` | Positive integer or one per file. Native dimensions are the upper bound. |
| `outputType` | JPEG, WebP or AVIF MIME type. Omit to keep fitting originals and use JPEG for encodes. An explicit type forces conversion when the input differs. |
| `exif` | `auto` keeps unchanged files. `strip` always re-encodes. `preserve` is opt-in JPEG to JPEG only. |
| `encode` | Async function receiving an `EncodeRequest`. The hook owns codec choice and must return a nonempty Blob with the requested MIME type. |
| `signal` | Cancel between operations. For immediate termination of a dedicated worker, terminate it in the host. |

### Metadata and format support

The built-in Canvas encoder uses a white background for JPEG. Browser support for WebP and AVIF encoding varies. `EncodingError` reports an unexpected MIME fallback. A codec can also throw its own error. Choose a supported format or supply an encoder. For example, delegate AVIF to an implementation provided by your app.

```ts
import { encodeCanvas, type EncodeRequest } from 'image-batch-fit';

const encode = (request: EncodeRequest) =>
  request.type === 'image/avif' ? myAvifEncoder(request) : encodeCanvas(request);
```

Implement `myAvifEncoder` to resize the supplied bitmap to the requested width and height and honor quality. The library closes the bitmap. Do not detach or close it inside the hook. Return encoded pixels without original metadata. The library checks output sizes after adding requested metadata.

Preservation copies the first JPEG EXIF APP1 segment and normalizes the primary orientation flag for upright decoded pixels. This can retain GPS information, device identifiers, old dimensions and thumbnails. It does not rebuild camera tags or copy all metadata standards. Malformed headers may be rejected. The strip option uses newly encoded pixels. Custom encoders must honor that contract. Format checks use declared MIME types and are not a validation service. Validate uploaded contents separately.

### Workers

The same function works in a module worker with `createImageBitmap` and `OffscreenCanvas.convertToBlob`. See [the worker source](../example/worker/fit-worker.js) for progress messages and [the host](../example/worker/index.html) for cancellation. Use a worker for large batches. Decoding limits and device memory vary.

## Reproduce the microbenchmark

Run `npm run build && node tool/benchmark.mjs` from the repository root. One local Apple Silicon Node 26.3 run measured **83.45 µs per operation** for 100 images, weighted byte allocation only. This is the median of nine warm batches. It excludes browser decoding, Flutter rendering, file I/O and network time. Results vary with hardware, runtime and data.

## Compatibility

Keep the default options for existing integrations. New controls are opt-in. Check [the changelog](../CHANGELOG.md) before updating. Pin the Git tag in production. While the package is below 1.0, incompatible API changes will be called out in the next minor release. Patch releases are for compatible fixes.
