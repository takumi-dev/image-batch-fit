# Image Batch Fit 日本語ガイド

複数の写真をアップロードする前に、ブラウザで1枚ごとと合計の容量を調整します。大きく見せたい写真に多めの容量を割り当てられます。

[English](README.md) ・ [デモを試す](https://takumi-dev.github.io/image-batch-fit/?lang=ja) ・ [サンプル](example/) ・ [MITライセンス](LICENSE)

## 使用例　掲載用の写真3枚を合計480 KB以内に収める

1枚目を表紙にして、残りの2枚よりも容量を多く割り当てます。サンプル3枚の合計上限を480 KB、1枚の上限を240 KBに設定済みです。「配分の重み」を「均等に配分」に変えて「容量を調整」を押すと配分を比較できます。実際の容量はブラウザによって変わります。[デモのHTMLファイル](docs/index.html)をダウンロードしてブラウザで開くと、オフラインでも試せます。

## カスタマイズ

デモの「変換の詳細設定」で形式や画質を決めると、「コードをコピー」でそのまま使えるTypeScript関数をコピーできます。写真の中身やファイル名は含めません。[React・Next.js・Vue・Web Workerの例](example/README.md)もあります。

- `minLongEdge` に配列を渡すと、領収書だけ1600px、その他を640pxなど画像別に指定できます。元画像より大きく拡大しません。
- `outputType` でJPEG・WebP・AVIFを指定できます。エンコーダーの対応が必要です。違う形式が返った場合は `EncodingError` になります。`encode` で処理を差し替えることもできます。
- `exif: 'auto'` は元ファイルがそのまま返る場合に撮影情報が残ります。`'strip'` は必ず再圧縮します。`'preserve'` はJPEG同士に限定し、元のEXIFをコピーして向きのタグを補正します。位置情報、古い寸法やサムネイルが残る可能性があります。独自エンコーダーはメタデータを含まない出力を返す必要があります。
- Web WorkerではOffscreenCanvasを使用します。送信する画像はブラウザごとに結果が異なるため、実際の対象端末で確認してください。

[APIと実測値](docs/API.md) ・ [生成コードの例](example/playground.ts)

## 導入

タグから直接導入する場合は `npm install github:takumi-dev/image-batch-fit#v0.1.0` を実行します。Gitとnpmのインストールスクリプトが必要です。手元でパッケージを作る場合はNode 22または24でビルドし、生成されたtgzファイルを利用するアプリにインストールします。型定義を同梱しています。

```sh
git clone --depth 1 --branch v0.1.0 https://github.com/takumi-dev/image-batch-fit.git
cd image-batch-fit
npm ci
npm pack
# アプリ側で生成したパッケージをインストールします
# npm install /path/to/image-batch-fit-0.1.0.tgz
```

掲載フォームで選んだ写真を、表紙の画質を優先して送信用の `FormData` にまとめます。写真を1枚以上選んだ後に `prepare` を呼びます。送信先はアプリ側で指定します。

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

## 写真を選んで枚数と容量を確認する

ブラウザで `<input type="file" multiple>` を用意し、選んだ写真をまとめて渡します。`maxFiles` を超えると変換前に `FileCountError` が発生します。選択枚数は `count`、上限は `limit`、超過分は `excessCount` です。容量が足りない場合の `suggestedRemovalIndices` は、外す候補の位置（0始まり）です。削除するかどうかは利用者が選べます。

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

`outputType` には `image/jpeg`、`image/webp`、`image/avif` を指定できます。形式が一致しない場合は `EncodingError` の `requested` と `received` を確認します。既定の `encodeCanvas` を差し替えるには、`encode` に `{ bitmap, width, height, type, quality, index, signal }` を受け取って `Promise<Blob>` を返す関数を指定します。

配分だけを試す例です。2枚に100バイトずつ確保してから、残りの300バイトを2対1で分けます。

進捗を表示するときは `onProgress({ phase, done, total })` で、計測中（`measure`）と調整中（`fit`）を分けて件数を表示します。

次の例をアプリのフォルダに `example.mts` として保存し、Node.js 22.18以降で `node example.mts` を実行すると、末尾のコメントと同じ結果になります。

```ts
import { allocateBytes } from 'image-batch-fit';

const budgets = allocateBytes([100, 100], [500, 500], 500, [2, 1]);
console.log(budgets.join(',')); // => 300,200
```

## 容量の決め方

容量が上限内で、形式の変更やEXIFの削除が不要なら元画像を返します。変換が必要な場合は各写真を縮小・再圧縮して実測し、必要な容量を確保した後、残りを重みに応じて配ります。上限に達した画像の余りはほかの画像に回します。重みが2でも完成画像の容量が必ず2倍になるわけではありません。

`files` は元の順序、`budgets` は各画像への割り当て、`totalBytes` は出力の実測合計です。`BudgetError.index` は1枚の超過なら0始まりの位置、合計超過なら `undefined` です。`requiredBytes` は試した設定での容量です。`minLongEdge` は既定640ピクセル、`minQuality` は0.5です。`AbortSignal` と進捗通知にも対応しています。

静止画のJPEG、PNG、WebPが対象です。既定の再圧縮では透明部分は白背景のJPEGになります。元ファイルが返る場合は位置情報などのメタデータが残ることがあります。入力のMIMEタイプと上限はサーバー側でも確認してください。容量には送信ヘッダーやBase64の増加分を含みません。

### 設定項目

| 設定 | 既定値 | 内容 |
|---|---|---|
| `maxTotalBytes` | 必須 | 合計サイズの上限（正の整数） |
| `maxFileBytes` | 合計上限 | 1枚の上限（正の整数） |
| `maxFiles` | 制限なし | 選択できる枚数の上限（正の整数） |
| `outputType` | 再圧縮時はJPEG | 指定した形式と異なる元画像は変換 |
| `exif` | `auto` | `strip` で削除、`preserve` でJPEGの撮影情報を保持 |
| `encode` | `encodeCanvas` | 画像の変換に使う関数 |
| `weights` | すべて1 | 画像ごとの重み。0より大きく1,000,000以下 |
| `minLongEdge` | 640 | 長辺の下限（ピクセル）。画像ごとの配列も指定可能 |
| `minQuality` | 0.5 | 画質の下限。0より大きく1以下 |
| `signal` | なし | 読み込みや変換の合間に中止を確認するAbortSignal |
| `onProgress` | なし | 計測・調整時に `phase`、`done`、`total` を受け取る関数 |

元画像を使えるときは試しに変換した画像と元画像の小さい方を、それ以外は変換後の画像を基準にして、長辺を決めてから画質を調整します。変換結果の容量が不規則に変わる場合に備え、上限内に収まった実測結果を保持します。容量が足りない場合も画像は自動で削除しません。`requiredBytes` は理論上の最小値ではないため、必要に応じて容量、画質、解像度を調整してください。容量の配分だけならNode.jsでも `allocateBytes(minimum, maximum, total, weights?)` を使えます。

### ブラウザの要件

`createImageBitmap` とCanvas 2Dの `toBlob` が必要です。アニメーション画像とHEICは対象外です。大きな画像は1枚でも多くのメモリを使います。元画像をそのまま返す場合は、容量と申告されたMIMEタイプのみを確認します。保存するファイルの拡張子は出力結果のMIMEタイプに合わせてください。詳しくは[画像形式とEXIFの設定](docs/API.md)をご覧ください。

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

リポジトリ直下で実行します。デモの変更は `src/index.ts` または `tool/demo.html` に加え、`npm run build` で `docs/index.html` を再生成します。

```sh
npm ci
npm test
npm pack --dry-run
```

[貢献ガイド](CONTRIBUTING.md) ・ [課題一覧](https://github.com/takumi-dev/image-batch-fit/issues)
