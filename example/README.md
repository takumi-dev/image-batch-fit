# Integration examples

複数の写真をアップロードする前に、ブラウザで1枚ごとと合計の容量を調整します。大きく見せたい写真に多めの容量を割り当てられます。

写真の添付フォームで、1枚600 KB、合計1 MBを上限にして画像を保存できます。

Prepare photos in the browser for both per-file and total upload limits. Reserve more bytes for images that need extra detail.

The attachment form lets you save photos with a 600 KB limit per file and a 1 MB total.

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

## 日本語での実行手順

パッケージを導入し、上の表から利用する環境に合った例をコピーします。React、Vue、Next.jsの例はそれぞれのアプリに組み込んでください。Next.jsではReactの例も同じディレクトリに置きます。

ブラウザとWeb Workerの例はリポジトリ直下で次を実行して、[通常のフォーム](http://127.0.0.1:8000/example/) または [Worker版](http://127.0.0.1:8000/example/worker/) を開きます。

```sh
npm ci
npm run build
python3 -m http.server 8000 --bind 127.0.0.1
```

Worker版はOffscreenCanvasを使用します。バンドラーを使う場合はdistへの相対パスを導入したパッケージ名に置き換えます。Workerにはシリアライズできる設定だけを渡し、コールバックはWorker側で実行して進捗をメッセージで返してください。

この例ではファイルを送信しません。実際にアップロードする際は、出力のMIMEタイプから拡張子を決めてください。
