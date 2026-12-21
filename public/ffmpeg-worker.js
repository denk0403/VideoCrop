// The 0.11.6 browser bundle reads document.baseURI in its webpack bootstrap,
// before selecting its native WorkerGlobalScope loader.
self.document = { baseURI: location.href };
importScripts("/ffmpeg.min.js");
delete self.document;

let duration = 0;
let completed = false;
const engine = FFmpeg.createFFmpeg({
    corePath: new URL("/ffmpeg-core/ffmpeg-core.js", location.href).href,
    progress: ({ time }) => {
        if (duration && Number.isFinite(time)) {
            const ratio = Math.max(0, Math.min(0.99, time / duration));
            postMessage({ type: "encoding", ratio });
        }
    },
});

// In 0.11 the run promise can resolve even on failure. Require an encoder
// summary and a new nonempty output, then verify playback in the editor.
engine.setLogger(({ message }) => {
    if (message.startsWith("video:")) completed = true;
    if (message.includes("Conversion failed")) completed = false;
});

self.onunhandledrejection = () => {
    postMessage({ type: "error", message: "The video processor stopped unexpectedly." });
};

const ready = engine
    .load()
    .then(() => {
        postMessage({ type: "ready" });
        return true;
    })
    .catch((error) => {
        postMessage({ type: "error", message: error.message });
        return false;
    });

self.onmessage = async ({ data }) => {
    if (!(await ready)) return;
    const { file, args, io } = data;
    try {
        if (file) {
            postMessage({ type: "reading" });
            engine.FS("writeFile", io.input, new Uint8Array(await file.arrayBuffer()));
        }
        duration = data.duration;
        completed = false;
        postMessage({ type: "encoding", ratio: 0 });
        await engine.run(...args);
        if (!completed) throw new Error("Could not encode this selection.");
        postMessage({ type: "finalizing" });
        const bytes = engine.FS("readFile", io.output);
        engine.FS("unlink", io.output);
        if (!bytes.length) throw new Error("No frames were exported.");
        postMessage({ type: "result", bytes }, [bytes.buffer]);
    } catch (error) {
        // The owner discards this worker and any partial files on error.
        postMessage({ type: "error", message: error.message });
    }
};
