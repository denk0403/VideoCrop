import createFFmpegCore from "./ffmpeg-core/ffmpeg-core.js";

function fail(error) {
    // The owner discards this worker and any partial files on error.
    postMessage({ type: "error", message: error?.message || String(error) });
}

self.onunhandledrejection = (event) => fail(event.reason);

export const ready = createFFmpegCore().then((engine) => {
    // Raise the per-codec/filter cap only where at least two logical cores
    // remain beyond it. Smaller devices keep the core's min(cores, 4) default.
    if (navigator.hardwareConcurrency >= 10) engine.setThreads(8);
    return engine;
});
ready.then(() => postMessage({ type: "ready" }), fail);

async function mountInput(fs, file) {
    fs.mkdir("/input");
    if (typeof FileReaderSync === "function" && fs.filesystems.WORKERFS) {
        // Use a fixed path regardless of the filename. Only requested slices are read.
        fs.mount(fs.filesystems.WORKERFS, { blobs: [{ name: "source", data: file }] }, "/input");
    } else {
        fs.writeFile("/input/source", new Uint8Array(await file.arrayBuffer()));
    }
}

export function readOutput(fs, path) {
    const { size } = fs.stat(path);
    if (!size) throw new Error("No frames were exported.");
    // Snapshot bounded chunks directly into Blob storage in the worker. Avoid
    // allocating a second output-sized Uint8Array or copying it on the UI thread.
    const buffer = new Uint8Array(Math.min(size, 4 * 1024 * 1024));
    const parts = [];
    const stream = fs.open(path, "r");
    try {
        for (let offset = 0; offset < size; ) {
            const n = fs.read(stream, buffer, 0, Math.min(buffer.length, size - offset));
            if (!n) throw new Error("Incomplete output.");
            parts.push(new Blob([buffer.subarray(0, n)]));
            offset += n;
        }
    } finally {
        fs.close(stream);
        fs.unlink(path);
    }
    return new Blob(parts, { type: "video/mp4" });
}

self.onmessage = async ({ data }) => {
    const { file, args, io, duration } = data;
    try {
        const engine = await ready;
        if (file) {
            postMessage({ type: "reading" });
            await mountInput(engine.FS, file);
        }
        // The core reports output timestamps in microseconds. Its default
        // percentage uses the untrimmed input duration, even for speed changes.
        engine.setProgress(({ time }) => {
            if (duration && Number.isFinite(time)) {
                const ratio = Math.max(0, Math.min(0.99, time / (duration * 1e6)));
                postMessage({ type: "encoding", ratio });
            }
        });
        postMessage({ type: "encoding", ratio: 0 });
        const code = await engine.exec(...args);
        engine.reset();
        if (code !== 0) throw new Error("FFmpeg exited with code " + code);
        postMessage({ type: "finalizing" });
        postMessage({ type: "result", blob: readOutput(engine.FS, io.output) });
    } catch (error) {
        fail(error);
    }
};
