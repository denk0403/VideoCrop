import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { packageName, release } from "./ffmpeg/release.mjs";

export const corePath = "node_modules/" + packageName;

export async function cacheVersions(assets, coreUrls, read = readFile) {
    const urls = [...assets, "/sw.js"];
    const [lockfile, installed, ...files] = await Promise.all([
        read("package-lock.json", "utf8"),
        read(corePath + "/package.json", "utf8"),
        ...urls.map((url) => read("public" + (url === "/" ? "/index.html" : url))),
    ]);

    // Promise.all preserves URL order even when the reads finish out of order.
    const shell = createHash("sha256");
    urls.forEach((url, i) => shell.update(url).update(files[i]));

    // npm ci verifies the package integrity. Avoid reading the WASM binary again.
    const core = JSON.parse(lockfile).packages?.[corePath];
    if (!core?.version || !core.integrity) {
        throw new Error(
            "Missing @videocrop/ffmpeg-core-mt version or integrity in package-lock.json.",
        );
    }
    if (core.resolved !== release(core.version).url) {
        throw new Error("Expected a version-pinned VideoCrop FFmpeg release in package-lock.json.");
    }
    if (JSON.parse(installed).version !== core.version) {
        throw new Error(
            "Installed @videocrop/ffmpeg-core-mt differs from package-lock.json. Run npm ci.",
        );
    }
    const engine = createHash("sha256").update(
        JSON.stringify([corePath, core.version, core.integrity, coreUrls]),
    );
    return {
        version: shell.digest("hex").slice(0, 16),
        coreVersion: engine.digest("hex").slice(0, 16),
    };
}
