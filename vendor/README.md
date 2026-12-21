# ffmpeg.wasm 0.13.0

The npm registry returned 404 for `@ffmpeg/core-mt@0.13.0` when this upgrade was made. The local npm archive contains the unmodified `dist/esm` files from the [upstream CI build](https://github.com/ffmpegwasm/ffmpeg.wasm/actions/runs/50727058961) and the upstream package metadata for [v0.13.0](https://github.com/ffmpegwasm/ffmpeg.wasm/releases/tag/v0.13.0). Only the ES module build is included. The package declares GPL-2.0-or-later.

The [source and build scripts](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40) correspond to the exact commit used for the artifact. GitHub Actions artifacts expire. The checked-in archive lets `npm ci` keep working without access to GitHub Actions.

## Reproduce the package

From a fresh checkout of the upstream commit above, download the [artifact](https://api.github.com/repos/ffmpegwasm/ffmpeg.wasm/actions/artifacts/17407366464), verify its published SHA-256 digest, and package the browser files.

```sh
gh api repos/ffmpegwasm/ffmpeg.wasm/actions/artifacts/17407366464/zip > core-mt.zip
echo '2fdbf2442c59bce17262b674fa98ab28a10190ff80a9f8eec772ee3e4cbacaa4  core-mt.zip' | shasum -a 256 -c -
unzip core-mt.zip 'esm/*' -d packages/core-mt/dist
npm pack ./packages/core-mt --ignore-scripts
```

To switch to the registry once the package is available, install `@ffmpeg/core-mt@0.13.0` with `--save-dev --save-exact` and compare the two browser files before removing the local archive. The build expects these SHA-256 digests for this release.

| File | SHA-256 |
| --- | --- |
| ffmpeg-core.js | `10751a1a14f75f8d23fae4f2416f1e73c11ff7b196e6182c2bb038aa466d7f00` |
| ffmpeg-core.wasm | `5e9cae09729465533753dda40d0868c205d547d811c54b5d6a3dee7f566ed8d1` |
