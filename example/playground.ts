import { fitImages } from 'image-batch-fit';

export async function prepareUpload(files: File[]) {
  return fitImages(files, {
    maxTotalBytes: 10000000,
    maxFileBytes: 3000000,
    maxFiles: 5,
    minLongEdge: 480,
    minQuality: 0.5,
    exif: 'auto',
    weights: files.map((_, i) => i === 0 ? 2 : 1),
  });
}