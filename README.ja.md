# Image Batch Fit 日本語ガイド

[English](README.md) ・ [デモを試す](https://takumi-dev.github.io/image-batch-fit/) ・ [サンプル](example/) ・ [MITライセンス](LICENSE)

複数の写真を合計容量と1枚ごとの上限に合わせてブラウザ内で調整します。表紙だけに多めの容量を割り当てられます。

サンプル3枚の合計上限を480 KB、1枚の上限を240 KBに設定済みです。優先度を均等にして「Fit photos」を押すと配分を比較できます。実際の容量はブラウザによって変わります。 [デモのHTMLファイル](docs/index.html)をダウンロードしてブラウザで開くと、オフラインでも試せます。

## カスタマイズ

デモの「Encoding options」で形式や画質を決めると、「Copy code」でそのまま使えるTypeScript関数をコピーできます。写真の中身やファイル名は含めません。[React・Next.js・Vue・Web Workerの例](example/README.md)もあります。

- `minLongEdge` に配列を渡すと、領収書だけ1600px、その他を640pxなど画像別に指定できます。元画像より大きく拡大しません。
- `outputType` でJPEG・WebP・AVIFを指定できます。エンコーダーの対応が必要です。違う形式が返った場合は `EncodingError` になります。`encode` で処理を差し替えることもできます。
- `exif: 'auto'` は元ファイルがそのまま返る場合に撮影情報が残ります。`'strip'` は必ず再圧縮します。`'preserve'` はJPEG同士に限定し、元のEXIFをコピーして向きのタグを補正します。位置情報、古い寸法やサムネイルが残る可能性があります。独自エンコーダーはメタデータを含まない出力を返す必要があります。
- Web WorkerではOffscreenCanvasを使用します。送信する画像はブラウザごとに結果が異なるため、実際の対象端末で確認してください。

[APIと実測値](docs/API.md) ・ [生成コードの例](example/playground.ts)

## 導入

タグから直接導入する場合は `npm install github:takumi-dev/image-batch-fit#v0.1.0` を実行します。Gitとnpmのインストールスクリプトが必要です。手元でパッケージを作る場合はNode 22または24でビルドし、生成されたtgzファイルを利用側アプリにインストールします。型定義を同梱しています。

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

## 容量の決め方

両方の上限に収まる場合は元画像を返します。超過時は各写真を縮小・再圧縮して実測し、必要な容量を確保した後、残りを重みに応じて配ります。上限に達した画像の余りはほかの画像に回します。重みが2でも完成画像の容量が必ず2倍になるわけではありません。

`files` は元の順序、`budgets` は各画像への割り当て、`totalBytes` は出力の実測合計です。`BudgetError.index` は1枚の超過なら0始まりの位置、合計超過なら `undefined` です。`requiredBytes` は試した設定での容量です。`minLongEdge` は既定640ピクセル、`minQuality` は0.5です。`AbortSignal` と進捗通知にも対応しています。

静止画のJPEG、PNG、WebPが対象です。既定の再圧縮では透明部分は白背景のJPEGになります。元ファイルが返る場合は位置情報などのメタデータが残ることがあります。入力のMIMEタイプと上限はサーバー側でも確認してください。容量には送信ヘッダーやBase64の増加分を含みません。

## サンプルの実行

```sh
git clone https://github.com/takumi-dev/image-batch-fit.git
cd image-batch-fit
npm ci
npm run build
python3 -m http.server 8000 --bind 127.0.0.1
```

[http://127.0.0.1:8000/example/](http://127.0.0.1:8000/example/)

## テストとデモの再生成

リポジトリのルートで実行します。

```sh
npm ci
npm test
npm pack --dry-run
```

[貢献ガイド](CONTRIBUTING.md) ・ [課題一覧](https://github.com/takumi-dev/image-batch-fit/issues)
