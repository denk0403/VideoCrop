import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { packageName, release } from "../scripts/ffmpeg/release.mjs";
import { cacheVersions, corePath } from "../scripts/cache-versions.mjs";

const urls = ["/", "/app.js"];
const coreUrls = ["/ffmpeg-core/core.js", "/ffmpeg-core/core.wasm"];
const core = { version: "0.13.0-1", integrity: "sha512-example" };

function fixture(pkg = core) {
    return {
        "package-lock.json": JSON.stringify({
            packages: { [corePath]: { resolved: pkg.version && release(pkg.version).url, ...pkg } },
        }),
        [corePath + "/package.json"]: JSON.stringify({
            version: pkg.version,
        }),
        "public/index.html": "html",
        "public/app.js": "app",
        "public/sw.js": "worker",
    };
}

test("reads assets concurrently and keeps the previous ordered shell hash", async () => {
    const files = fixture();
    const pending = new Map();
    const result = cacheVersions(urls, coreUrls, (path) => {
        assert.ok(Object.hasOwn(files, path), "Unexpected read of " + path);
        return new Promise((resolve) => pending.set(path, resolve));
    });
    assert.equal(pending.size, Object.keys(files).length);
    for (const [path, resolve] of [...pending].reverse()) resolve(files[path]);
    const { version, coreVersion } = await result;
    const expected = createHash("sha256").update("/html/app.jsapp/sw.jsworker").digest("hex");
    assert.equal(version, expected.slice(0, 16));
    assert.match(coreVersion, /^[a-f0-9]{16}$/);
});

test("app and worker changes invalidate only the shell, package and path changes only the core", async () => {
    const versions = (files, paths = coreUrls) => cacheVersions(urls, paths, (path) => files[path]);
    const files = fixture();
    const initial = await versions(files);
    for (const path of ["public/index.html", "public/app.js", "public/sw.js"]) {
        const next = await versions({ ...files, [path]: "changed" });
        assert.notEqual(next.version, initial.version);
        assert.equal(next.coreVersion, initial.coreVersion);
    }
    for (const next of [
        await versions(fixture({ ...core, version: "0.13.0-2" })),
        await versions(fixture({ ...core, integrity: "sha512-replaced" })),
        await versions(files, [...coreUrls, "/ffmpeg-core/worker.js"]),
    ]) {
        assert.equal(next.version, initial.version);
        assert.notEqual(next.coreVersion, initial.coreVersion);
    }
    const lock = JSON.parse(files["package-lock.json"]);
    lock.packages["node_modules/other"] = { version: "2.0.0" };
    files["package-lock.json"] = JSON.stringify(lock);
    assert.deepEqual(await versions(files), initial);
});

test("rejects incomplete lock data or a stale installed encoder", async () => {
    for (const pkg of [{ version: core.version }, { integrity: core.integrity }]) {
        const files = fixture(pkg);
        await assert.rejects(
            cacheVersions(urls, coreUrls, (path) => files[path]),
            /Missing/,
        );
    }
    const files = fixture();
    files[corePath + "/package.json"] = '{"version":"0.9.0"}';
    await assert.rejects(
        cacheVersions(urls, coreUrls, (path) => files[path]),
        /npm ci/,
    );
});

test("only explicit release versions and their exact GitHub assets are accepted", async () => {
    for (const version of [
        undefined,
        "",
        "latest",
        "0.13.0",
        "0.13.0-0",
        "0.13.0-01",
        "../0.13.0-1",
    ]) {
        assert.throws(() => release(version), /build number/);
    }
    assert.equal(
        release("0.13.0-1").url,
        "https://github.com/denk0403/VideoCrop/releases/download/ffmpeg-0.13.0-1/videocrop-ffmpeg-core-mt-0.13.0-1.tgz",
    );
    for (const resolved of ["file:vendor/core.tgz", release("0.13.0-2").url]) {
        const files = fixture({ ...core, resolved });
        await assert.rejects(
            cacheVersions(urls, coreUrls, (path) => files[path]),
            /version-pinned/,
        );
    }
});

test("the app, lockfile and installed package agree on the same FFmpeg release", async () => {
    const pkg = JSON.parse(await readFile("package.json"));
    const lock = JSON.parse(await readFile("package-lock.json"));
    const installed = JSON.parse(await readFile(corePath + "/package.json"));
    const { url } = release(installed.version);
    assert.equal(installed.name, packageName);
    assert.equal(pkg.devDependencies[packageName], url);
    assert.equal(lock.packages[""].devDependencies[packageName], url);
    assert.equal(lock.packages[corePath].resolved, url);
    assert.match(lock.packages[corePath].integrity, /^sha512-/);
    const paths = ["/ffmpeg-core/ffmpeg-core.js", "/ffmpeg-core/ffmpeg-core.wasm"];
    const { coreVersion } = await cacheVersions(["/"], paths);
    assert.notEqual(coreVersion, "819b0025bd493c22"); // Official 0.13.0.
});
