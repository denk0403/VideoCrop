import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { cacheVersions } from "./cache-versions.mjs";

const assets = [
    "/",
    "/icon.png",
    "/default-yellow.png",
    "/styles.css",
    "/index.js",
    "/editor-state.mjs",
    "/area-selector.mjs",
    "/video-utils.mjs",
    "/ffmpeg-service.mjs",
    "/export-history.mjs",
    "/ffmpeg-worker.js",
    "/ffmpeg.min.js",
    "/sw-registrar.js",
];
const core = ["ffmpeg-core.js", "ffmpeg-core.wasm", "ffmpeg-core.worker.js"];
const coreUrls = core.map((name) => "/ffmpeg-core/" + name);
const { version, coreVersion } = await cacheVersions(assets, coreUrls);

await mkdir("public/ffmpeg-core", { recursive: true });
for (const name of core) {
    await copyFile("node_modules/@ffmpeg/core/dist/" + name, "public/ffmpeg-core/" + name);
}

const manifest = { version, urls: assets, coreVersion, coreUrls };
await writeFile("public/sw-manifest.js", "self.manifest = " + JSON.stringify(manifest) + ";\n");
