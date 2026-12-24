import { fitImages } from '../../dist/index.js';

self.onmessage = async ({ data }) => {
  try {
    const result = await fitImages(data.files, {
      ...data.options,
      onProgress: (progress) => self.postMessage({ progress }),
    });
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({
      error: {
        name: error.name,
        message: error.message,
        index: error.index,
        requiredBytes: error.requiredBytes,
        limit: error.limit,
        suggestedRemovalIndices: error.suggestedRemovalIndices,
      },
    });
  }
};
