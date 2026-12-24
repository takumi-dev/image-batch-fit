# Integration examples

After installing the package, copy the matching example into your project.

| Framework | Entry point |
| --- | --- |
| React | [PhotoPicker.tsx](react/PhotoPicker.tsx) |
| Vue 3 | [PhotoPicker.vue](vue/PhotoPicker.vue) |
| Next.js App Router | [page.tsx](next/page.tsx) plus the React example in the same directory |
| Browser | [Minimal upload form](index.html) |
| Web Worker | [Worker page](worker/index.html) and [module worker](worker/fit-worker.js) |

From the repository root, run `npm ci`, `npm run build` and `python3 -m http.server 8000 --bind 127.0.0.1`. Visit /example/ or /example/worker/ on that server. The React, Next.js and Vue snippets use their respective host apps. The worker uses OffscreenCanvas. If using a bundler, change the relative dist import to the installed package name. Options sent to a worker must be serializable. Keep callbacks in the worker and send progress back as messages.

The examples do not send files anywhere. Derive file extensions from the output MIME types before uploading.
