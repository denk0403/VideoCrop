# Rebuilding FFmpeg

VideoCrop ships a private npm archive in [vendor/](../../vendor/). It contains the matching ES module loader and WASM binary, package metadata, the ffmpeg.wasm license and FFmpeg's GPLv2 license text. Normal builds simply install and copy those two runtime files. No compiler, remote CDN or server-side video processing is involved.

The current build uses [ffmpeg.wasm v0.13.0](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40), FFmpeg 9.0.2 and Emscripten 6.0.10. [sources.lock](sources.lock) records each source archive as SHA-256, local name and URL. The [Dockerfile](Dockerfile) uses upstream build scripts, bindings and patches, retains pthreads, SIMD, WORKERFS and ffprobe, and keeps the upstream input configuration. It limits encoding to libx264 and AAC, enables the MP4 muxer (which also enables MOV), and restricts filters to those used by the editor and FFmpeg's conversion and rotation paths. The final link uses `-O2` because the pinned Binaryen crashed at `-O3` for this configuration. The libraries use `-O3`.

## Recompile manually

Use Node 22 or newer, npm, Bash, curl, tar, shasum and a running Docker engine with Buildx. The rebuild downloads source archives, the matching official npm release for comparison, and Docker build dependencies. From the repository root run

```sh
npm ci
npm run rebuild:ffmpeg
```

[rebuild.sh](rebuild.sh) checks every archive before extracting it into a temporary directory. [verify.mjs](verify.mjs) compares decoder, demuxer, protocol, bitstream filter, pixel and sample format and audio layout lists against the official core. It also checks the required output components. The script checks the enabled parser count against the FFmpeg source declarations. Investigate mismatches before packaging.

[package.mjs](package.mjs) takes the first 16 hexadecimal characters of SHA-256 over the loader followed by the WASM, adds them to the upstream version and installs the resulting local archive. npm updates both dependency files. The regular build uses this version and npm's verified integrity value to identify the encoder without hashing the binary again. A UI-only change reuses the encoder cache.

## Upgrade the upstream version

1. Review the new ffmpeg.wasm release's Dockerfile, Makefile, patches and bindings. Update the `upstream` archive in [sources.lock](sources.lock) to its commit. The script reads the release version from the extracted `packages/core-mt/package.json`. The matching official package must be available for the inventory comparison.
2. Match the upstream FFmpeg and codec library revisions, Emscripten image digest and compiler options. Update each changed source URL and SHA-256 after verifying the chosen revision. For example, use `curl -fsSL "$url" -o source.tar.gz` and `shasum -a 256 source.tar.gz`. Keep the FFmpeg GitHub commit archive layout or update the paths in the parser and license checks.
3. Review the filter list against [the command generator](../../public/video-utils.mjs). Add dependencies if the new release requires them for input support. Update the output checks alongside any new editing features.
4. Run the rebuild and the checks below. Review the archive and lockfile changes together, remove superseded VideoCrop archives after validation and include the new archive, both npm files and the recipe in the same change. To roll back, restore the matching archive, recipe and npm files together and run `npm ci` and `npm run build`.

## Validate the result

Use Chrome, FFmpeg with libx264, ffprobe and Playwright WebKit. Run from the repository root.

```sh
npm ci
npm run build
npm test
npm run test:browser
npx playwright-core install webkit
npm run test:mobile
```

The desktop tests cover offline recovery, worker restarts, decoded video and audio, editing and export history. The upgrade test simulates the previous cache with small placeholder files and checks both new assets byte-for-byte via SHA-256 after activation. The mobile tests use browser profiles. For device validation, open a secure deployment with the isolation headers, wait for **Ready offline**, close the tab, enable airplane mode, reopen the page and export a local video. Check a rotated phone clip, a muted export and reverse with audio. Repeat after letting the worker idle for a minute. Check memory-sensitive workloads on real devices.
