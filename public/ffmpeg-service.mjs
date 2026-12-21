import { buildFFmpegCommand, outputDuration } from "./video-utils.mjs";

// One worker owns the engine and virtual filesystem for one selected file.
// Termination also cancels pending initialization, reads and nested WASM workers.
export class VideoProcessor {
    #worker;
    #pending;
    #loaded = false;
    #input;

    prepare() {
        if (this.#worker) return;
        const worker = new Worker("/ffmpeg-worker.js", { type: "module" });
        this.#worker = worker;
        worker.onmessage = ({ data }) => {
            if (worker !== this.#worker) return;
            if (data.type === "error") {
                this.dispose(new Error(data.message));
                return;
            }
            if (data.type === "ready") this.#loaded = true;
            const job = this.#pending;
            if (!job) return;
            if (data.type === "result") {
                this.#pending = undefined;
                this.#input = job.file;
                job.resolve(data.blob);
            } else if (data.type !== "ready") {
                job.progress(data);
            }
        };
        worker.onerror = (event) => {
            if (worker === this.#worker)
                this.dispose(new Error(event.message || "Could not start the video processor."));
        };
    }

    run(file, params, progress) {
        if (this.#pending) throw new Error("An export is already in progress.");
        if (this.#input && this.#input !== file) this.dispose();
        this.prepare();
        if (!this.#loaded) progress({ type: "preparing" });
        const io = { input: "/input/source", output: "result.mp4" };
        const args = buildFFmpegCommand({ ...params, io });
        return new Promise((resolve, reject) => {
            this.#pending = { resolve, reject, progress, file };
            this.#worker.postMessage({
                file: this.#input ? null : file,
                args,
                io,
                duration: outputDuration(params),
            });
        });
    }

    dispose(error = new DOMException("Canceled", "AbortError")) {
        this.#worker?.terminate();
        this.#worker = undefined;
        this.#loaded = false;
        this.#input = undefined;
        this.#pending?.reject(error);
        this.#pending = undefined;
    }
}
