# [VideoCrop](https://videocrop.vercel.app/)

**VideoCrop** is an offline, browser-based video cropping tool built on top of **`ffmpeg.wasm`**. The app never uploads or sends anything to a server, therefore performing all video manipulation on the client-side.

<p align="center">
    <img center width="600" src="demo.jpg"/>
</p>

## Running locally

Use Node.js 22 or later and run `npm ci`, then `npm start`. This builds the local assets and starts Vercel's development server with the cross-origin isolation headers in `vercel.json`.

For static hosting, run `npm run build` after changes and serve `public/` at the site root over HTTPS or localhost. The build copies the pinned FFmpeg core and generates the offline cache manifest. Serve JavaScript modules and WebAssembly with the correct MIME types and keep both isolation headers on the page and worker scripts.

The project pins a custom FFmpeg core to a specific [GitHub Release](https://github.com/denk0403/VideoCrop/releases). A clean install needs access to GitHub to download the npm archive. Normal local and Vercel builds use the precompiled loader and WASM with no Docker or compilation step. The browser loads both from VideoCrop's own origin, including when editing offline.

The app cache tracks the app assets and service worker. The separate encoder cache tracks the package identity, version, lockfile integrity and deployed URLs. Publishing a release leaves the application pin unchanged. To adopt a published build, run `npm run pin:ffmpeg -- <version>` and commit both npm files together. See [Releasing FFmpeg](scripts/ffmpeg/README.md) for the manual workflow, validation and rollback instructions.

VideoCrop loads the multithreaded ES module directly in its dedicated worker. It uses shared memory and module workers without requiring WebAssembly JSPI. On devices reporting at least 10 logical cores, the worker raises the per-codec and filter thread limit to 8. Other devices keep the upstream limit of 4 or the reported core count, whichever is lower. These limits are separate from the core's internal worker pool.

The encoder reads the selected file in slices with WORKERFS where available. Browsers without synchronous worker file reads use a full input copy. Output assembly uses a reusable buffer of at most 4 MiB. The encoded file and FFmpeg's own working memory still count toward device memory limits.

## Offline editing

Open VideoCrop online once and wait for **Ready offline** before disconnecting. The browser stores the app and encoder in Cache Storage. Clearing site data removes offline support until the next online setup. A new installation takes over after tabs using the previous version close.

Select or drop a playable video. Crop coordinates use original video pixels in both preview sizes. Use **Playback mode** to reach controls covered by the crop. With the selection focused, use arrow keys to move and Ctrl + Alt + arrows to resize. The numeric inputs offer the same precision without dragging.

Each video starts in **Custom** with its original ratio and **Lock ratio** off. Select **Video ratio** or a fixed preset to constrain the crop automatically. Return to **Custom** to restore your values and lock setting. Editing either ratio value enables the lock. The reset arrow restores and applies the video's original ratio. The lock applies to dragging, keyboard resizing, numeric dimensions, **Shrink** and **Maximize**. Dimensions round to whole pixels.

**Speed** accepts presets and custom multipliers from 0.1× to 10×. **Reverse** plays the selected trim backwards. Both apply to the exported video and its audio unless you choose **Remove audio**. The source preview keeps its original timing. Reversing buffers decoded frames in memory, so use shorter trims or smaller crops on memory-constrained devices.

Exports are MP4 files. Output dimensions round down to even numbers and must be at least 50 × 50. Upscaling is limited to 8,192 pixels per side and 33,554,432 pixels total to guard against excessive memory use. Available device memory can impose lower limits.

The encoder stays ready for 60 seconds after preparation or a completed export. Hiding the tab releases the idle encoder immediately. An active export continues and releases the encoder on completion if the tab is still hidden. The next export automatically restarts the encoder using the selected video and cached assets. Changing videos or canceling an export also releases the encoder.

Completed exports stay in the current tab, newest first, even when you select another input. Expand a row to preview it, or download, share or delete it directly. Collapsing a row releases the video decoder. Delete unwanted exports to release the files as well.

Download or share the exports you want to keep before closing or reloading the tab. The app clears the warning for each export when you click **Download** or the browser reports a successful **Share**. Canceled or failed shares leave the warning in place. The browser cannot confirm the final disk write or delivery. Some mobile browsers skip the close warning when the app is terminated.

## Tests

- `npm test` checks crop geometry, validation, FFmpeg arguments and cache upgrades.
- `npm run test:browser` builds the app, starts a temporary loopback server and exercises local exports with installed Chrome, FFmpeg (with libx264) and ffprobe. It uses generated videos, mocks clipboard and sharing, runs axe accessibility checks and verifies offline export after a failed update. It also tests switching engine caches after closing an old tab. Set `CHROME_CHANNEL` to select another installed Chrome channel.
- `npm run test:mobile` exercises touch editing and offline export in WebKit with an iPhone profile and Chrome with a Pixel profile. Install the test browser once with `npx playwright-core install webkit`. Both tests shut down the server before reloading and exporting. These profiles run on the host and do not reproduce phone memory limits.

# Support me

If you like this project and want to support more projects like it, consider buying me a coffee!

<a href="https://www.buymeacoffee.com/denniskats" title="Support me" style="vertical-align: middle;"><img
  src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee"
  style="height: 60px !important; width: 217px !important" /></a>
