<script setup lang="ts">
import { ref } from 'vue';
import { fitImages } from 'image-batch-fit';

const busy = ref(false);
const status = ref('');
async function prepare(event: Event) {
  const input = event.currentTarget as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  if (!files.length) return;
  busy.value = true;
  try {
    const result = await fitImages(files, {
      maxFiles: 5,
      maxTotalBytes: 10_000_000,
      maxFileBytes: 3_000_000,
      exif: 'strip',
      onProgress: ({ phase, done, total }) => {
        status.value = phase + ' ' + done + '/' + total;
      },
    });
    status.value = result.totalBytes + ' bytes ready';
  } catch (error) {
    status.value = error instanceof Error ? error.message : 'Unable to prepare photos';
  } finally {
    busy.value = false;
    input.value = '';
  }
}
</script>
<template>
  <label
    >Photos
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      :disabled="busy"
      @change="prepare"
  /></label>
  <output aria-live="polite">{{ status }}</output>
</template>
