import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types = {
    ".mjs": "text/javascript",
    ".js": "text/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".png": "image/png",
    ".wasm": "application/wasm",
};

export async function serve(t) {
    const state = { failUpdate: false, previousCore: false, wasmRequests: 0 };
    const server = createServer(async (req, res) => {
        const path = new URL(req.url, "http://localhost").pathname;
        const file = "public" + (path === "/" ? "/index.html" : path);
        try {
            if (path.endsWith(".wasm")) state.wasmRequests++;
            if (state.failUpdate && path === "/styles.css") {
                res.writeHead(503).end();
                return;
            }
            let data = await readFile(file);
            if (state.previousCore && path === "/sw-manifest.js") {
                data = data
                    .toString()
                    .replace(/"coreVersion":"[^"]+"/, '"coreVersion":"819b0025bd493c22"');
            }
            // A different payload exposes accidental reuse without shipping two cores.
            if (state.previousCore && path.startsWith("/ffmpeg-core/")) data = "old";
            if (state.failUpdate && path === "/sw-manifest.js") {
                data = data.toString().replace(/"version":"[^"]+"/, '"version":"broken"');
            }
            res.writeHead(200, {
                "Content-Type": types[extname(file)],
                "Cache-Control": "no-store",
                "Cross-Origin-Opener-Policy": "same-origin",
                "Cross-Origin-Embedder-Policy": "require-corp",
            }).end(data);
        } catch {
            res.writeHead(404).end();
        }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {
        if (server.listening) server.close();
    });
    return { url: "http://127.0.0.1:" + server.address().port, server, state };
}
