# Contributing to Image Batch Fit

Start with [an open issue](https://github.com/takumi-dev/image-batch-fit/issues) or share a small example that shows a problem. English and Japanese reports are welcome. Use synthetic data and remove any identifying details.

## Run locally

```sh
npm ci
npm test
npm pack --dry-run
```

Keep the runtime free of dependencies. Use the example with locally generated images, test both success and failure, and check the exact output byte counts. Please avoid uploading personal photos.

## Before opening a pull request

- Keep changes focused and include a regression test when fixing a bug.
- Update both guides when the public API changes. Contributions in either language are welcome and we can help translate.
- Change the demo source in `tool/` and rebuild it. Include a screenshot for visible changes.
- Explain the behavior you verified and any limitations. Please use the existing MIT license.
