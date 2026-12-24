# VideoCrop FFmpeg releases

The [Release FFmpeg workflow](../../.github/workflows/ffmpeg.yml) compiles the multithreaded core only on manual dispatch. Publishing an engine and adopting it in the app are separate steps. Ordinary installs fetch an exact npm archive from [GitHub Releases](https://github.com/denk0403/VideoCrop/releases). The browser loads both runtime files from VideoCrop.

## Publish a new engine

1. Prepare the recipe on the default branch. Use the ffmpeg.wasm version followed by a positive build number, for example `0.13.0-1`. Increase the build number for a change to filters, compiler settings or packaging, even when the upstream version stays the same. Use a fresh tag for every release.
2. Open [Actions → Release FFmpeg](https://github.com/denk0403/VideoCrop/actions/workflows/ffmpeg.yml), select **Run workflow** on the default branch and enter the version. The equivalent CLI command is `gh workflow run ffmpeg.yml --ref master -f version=0.13.0-2`.
3. Wait for success and check the release assets before changing the app. For version `0.13.0-2`, the tag is `ffmpeg-0.13.0-2`. The workflow publishes a versioned npm tarball, `ffmpeg-sources.tar` and `SHA256SUMS`. The tag points at the recipe commit. The release is excluded from the repository's Latest designation.
4. Keep immutable releases enabled. The workflow rejects existing tags. If publishing fails, inspect the run and any draft or tag before retrying. Leave the application pin unchanged until a complete release is available.

## Adopt or roll back a release

On the application branch with the FFmpeg release integration, choose a published version explicitly. For example, after publishing build 2, run

```sh
npm run pin:ffmpeg -- 0.13.0-2
npm ci
npm run build
npm test
npm run test:browser
npm run test:mobile
```

Review and commit `package.json` and `package-lock.json` together. The URL includes the tag and filename. npm locks the archive integrity. The offline engine cache uses the package identity, version, integrity and runtime URLs. Application-only changes reuse the engine. Roll back by pinning an earlier release with the same command. A new release by itself never changes the deployed engine.

Browser tests need Chrome, FFmpeg with libx264 and ffprobe. Install Playwright WebKit with `npx playwright-core install webkit` before the mobile tests. Verify the resulting Vercel preview can export again with the network disabled after **Ready offline**.

## Build a local candidate

Use Node 22 or newer, npm, Bash, curl, tar, shasum and Docker with Buildx. From the repository root run `bash scripts/ffmpeg/rebuild.sh 0.13.0-1`. This does not install, commit or publish anything. It writes the three release assets under `dist/ffmpeg/0.13.0-1/`. To verify them, run `shasum -a 256 -c SHA256SUMS` from that directory.

[rebuild.sh](rebuild.sh) verifies the archive digests in [sources.lock](sources.lock) before building. [verify.mjs](verify.mjs) compares decoders, demuxers, protocols, bitstream filters, pixel and sample formats and channel layouts with the matching official npm release. It checks the required output components. The script also checks parser counts against the FFmpeg source. The npm archive includes the ES module loader, WASM and license texts. The separate source bundle includes the pinned source archives and recipe.

## Upgrade ffmpeg.wasm

The starting configuration targets [ffmpeg.wasm 0.13.0](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40), FFmpeg 9.0.2 and Emscripten 6.0.10. It keeps pthreads, SIMD, WORKERFS, ffprobe and the input configuration. It limits encoding to libx264 and AAC, enables MP4 muxing (also enabling MOV) and restricts filters to the editor and automatic conversions. The libraries use `-O3`. The final link uses `-O2` because Binaryen crashed at `-O3` with this configuration.

1. Review upstream's Dockerfile, Makefile, patches, bindings and release notes. Match the source commits and Emscripten image digest in [sources.lock](sources.lock) and the [Dockerfile](Dockerfile). Each source line contains its SHA-256, local name and URL. Verify the revision and compute each new digest with `shasum -a 256`.
2. Check the source archive layout, filter list and output requirements against the application's FFmpeg commands. The selected version must match the upstream package metadata and have an official npm release available for comparison.
3. Build locally, review input support and test representative exports before publishing. Never add the generated archives to Git.
