import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cacheVersions } from "../scripts/cache-versions.mjs";

const urls = ["/", "/app.js"];
const coreUrls = ["/ffmpeg-core/core.js", "/ffmpeg-core/core.wasm"];
const core = { version: "1.0.0", integrity: "sha512-example" };

function fixture(pkg = core) {
    return {
        "package-lock.json": JSON.stringify({
            packages: { "node_modules/@videocrop/ffmpeg-core-mt": pkg },
        }),
        "node_modules/@videocrop/ffmpeg-core-mt/package.json": JSON.stringify({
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
        await versions(fixture({ ...core, version: "1.0.1" })),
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
    files["node_modules/@videocrop/ffmpeg-core-mt/package.json"] = '{"version":"0.9.0"}';
    await assert.rejects(
        cacheVersions(urls, coreUrls, (path) => files[path]),
        /npm ci/,
    );
});

test("the installed custom archive matches its content version and replaces the official cache", async () => {
    const pkg = JSON.parse(await readFile("node_modules/@videocrop/ffmpeg-core-mt/package.json"));
    const hash = createHash("sha256");
    const paths = ["/ffmpeg-core/ffmpeg-core.js", "/ffmpeg-core/ffmpeg-core.wasm"];
    for (const name of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
        hash.update(await readFile("node_modules/@videocrop/ffmpeg-core-mt/" + name));
    }
    assert.ok(pkg.version.endsWith("-videocrop.b" + hash.digest("hex").slice(0, 16)));
    const { coreVersion } = await cacheVersions(["/"], paths);
    assert.notEqual(coreVersion, "819b0025bd493c22"); // Official 0.13.0.
});
