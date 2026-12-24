'use client';

import { useState } from 'react';
import { fitImages } from 'image-batch-fit';

export default function PhotoPicker() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function prepare(files: File[]) {
    setBusy(true);
    try {
      const result = await fitImages(files, {
        maxFiles: 5,
        maxTotalBytes: 10_000_000,
        maxFileBytes: 3_000_000,
        exif: 'strip',
        onProgress: ({ phase, done, total }) => setStatus(phase + ' ' + done + '/' + total),
      });
      // Append result.files to FormData here if the user chooses to upload.
      setStatus(result.files.length + ' ready, ' + result.totalBytes + ' bytes');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to prepare photos');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <label>
        Photos{' '}
        <input
          type="file"
          accept="image/jpeg,image/webp,image/png"
          multiple
          disabled={busy}
          onChange={(event) => {
            const chosen = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (chosen.length) void prepare(chosen);
          }}
        />
      </label>
      <output aria-live="polite">{status}</output>
    </section>
  );
}
