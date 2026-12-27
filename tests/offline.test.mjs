import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function setup(fail) {
    const handlers = {};
    const keys = new Set(["videocrop-vold", "other"]);
    const urls = ["/", "/index.js"];
    const caches = {
        keys: async () => [...keys],
        delete: async (key) => keys.delete(key),
        open: async (key) => {
            keys.add(key);
            return {
                keys: async () => [],
                addAll: async () => {
                    if (fail) throw new Error("Offline");
                },
            };
        },
    };
    const self = {
        manifest: { version: "new", urls, coreVersion: "1", coreUrls: ["/engine"] },
        clients: { claim: async () => {} },
        addEventListener: (type, fn) => (handlers[type] = fn),
    };
    vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
        self,
        caches,
        importScripts() {},
        URL,
        Request: class {
            constructor(url) {
                this.url = url;
            }
        },
        location: { origin: "https://example.com" },
    });
    function dispatch(name) {
        let result;
        handlers[name]({ waitUntil: (task) => (result = task) });
        return result;
    }
    return { dispatch, keys, handlers };
}

test("a failed upgrade preserves the previous cache and other apps", async () => {
    const { dispatch, keys } = setup(true);
    await assert.rejects(dispatch("install"), /Offline/);
    assert.ok(keys.has("videocrop-vold"));
    assert.ok(keys.has("other"));
});

test("a successful upgrade cleans up only old VideoCrop caches on activation", async () => {
    const { dispatch, keys, handlers } = setup(false);
    await dispatch("install");
    assert.ok(keys.has("videocrop-vold"));
    await dispatch("activate");
    assert.deepEqual([...keys].sort(), ["other", "videocrop-core-1", "videocrop-vnew"]);
    for (const [method, url] of [
        ["GET", "https://example.com/other"],
        ["POST", "https://example.com/"],
        ["GET", "https://other.com/"],
    ]) {
        handlers.fetch({
            request: { method, url },
            respondWith() {
                assert.fail("Unrelated request intercepted");
            },
        });
    }
});
