import "./area-selector.mjs";
import { publish } from "./export-history.mjs";
import {
    fitRatio,
    initialBox,
    ratioError,
    shrink,
    sourceRatio,
    validate,
    validateBox,
} from "./editor-state.mjs";
import {
    formatTime,
    MIN_SIZE,
    outputDuration,
    outputName,
    outputSize,
    previewCommand,
} from "./video-utils.mjs";
import { VideoProcessor } from "./ffmpeg-service.mjs";

const byId = (id) => document.getElementById(id);
const input = byId("input");
const video = byId("video-input");
const area = byId("area");
const bounds = byId("bounds");
const settings = byId("settings");
const start = byId("start-time");
const end = byId("end-time");
const scale = byId("scale");
const audio = byId("remove-audio");
const lock = byId("lock-ratio");
const aspect = byId("aspect-ratio");
const ratioWidth = byId("ratio-width");
const ratioHeight = byId("ratio-height");
const speed = byId("speed");
const customSpeed = byId("custom-speed");
const reverse = byId("reverse");
const coordinates = ["x", "y", "width", "height"];
const crop = byId("crop-btn");
const cancel = byId("cancel");
const progress = byId("progress");
const status = byId("status");
const cmd = byId("cmd");
const processor = new VideoProcessor();
const supportsEncoding = window.crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
const WORKER_IDLE_MS = 60_000;

let source;
let selection;
let session;
let job;
let summaryTimer;
let workerIdleTimer;

// Keep the worker alive through output validation, even after FFmpeg has returned.
function releaseIdleWorker() {
    if (job) return;
    clearTimeout(workerIdleTimer);
    processor.dispose();
}

function scheduleWorkerCleanup() {
    clearTimeout(workerIdleTimer);
    if (document.hidden) releaseIdleWorker();
    else workerIdleTimer = setTimeout(releaseIdleWorker, WORKER_IDLE_MS);
}

function prepareWorker() {
    if (job || document.hidden) return;
    processor.prepare();
    scheduleWorkerCleanup();
}

document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseIdleWorker();
});

function release(media) {
    media.pause();
    if (media.hasAttribute("src")) {
        URL.revokeObjectURL(media.src.split("#")[0]);
        media.removeAttribute("src");
        media.load();
    }
}

function loadMedia(media, file, signal) {
    return new Promise((resolve, reject) => {
        function done(error) {
            media.onloadedmetadata = null;
            media.onerror = null;
            signal.removeEventListener("abort", abort);
            if (error) reject(error);
            else resolve();
        }
        const abort = () => done(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        media.onerror = () => done(new Error("Cannot read video metadata."));
        media.onloadedmetadata = () => done();
        // Request a frame just after zero for iOS Safari without starting playback.
        media.src = URL.createObjectURL(file) + "#t=0.001";
    });
}

function resetEditor() {
    session?.abort();
    clearTimeout(summaryTimer);
    area.clearSelection();
    job?.abort();
    job = undefined;
    source = selection = undefined;
    releaseIdleWorker();
    release(video);
    setBusy(false);
    byId("editor").hidden = true;
    byId("error-msg").textContent = "";
    byId("export-error").textContent = "";
    byId("file-title").textContent = "Crop a video on your device";
    status.textContent = "";
    byId("area-summary").textContent = "";
}

async function openVideo(file) {
    resetEditor();
    if (!file) return;
    if (file.type && !file.type.startsWith("video/")) {
        byId("error-msg").textContent = "Choose a video file.";
        return;
    }
    session = new AbortController();
    const { signal } = session;
    byId("file-title").textContent = "Opening " + file.name + "…";
    try {
        await loadMedia(video, file, signal);
        if (signal.aborted) return;
        const { videoWidth: width, videoHeight: height } = video;
        if (!width || !height || !Number.isFinite(video.duration) || video.duration <= 0)
            throw new Error("Missing video track or duration.");
        if (width < MIN_SIZE || height < MIN_SIZE) {
            resetEditor();
            byId("error-msg").textContent = "Choose a video at least 50 × 50 pixels.";
            return;
        }

        // Round up so the default end time includes the final frame.
        const duration = Math.ceil(video.duration * 100) / 100;
        source = { file, width, height, duration };
        video.onerror = () => {
            resetEditor();
            byId("error-msg").textContent = "Video playback failed. Choose a supported video.";
        };
        byId("file-title").textContent = file.name + " · " + width + " × " + height;
        bounds.style.setProperty("--ratio", width / height);
        bounds.style.setProperty("--width", width + "px");
        toggleActual(false);
        togglePlayback(false);
        start.value = 0;
        start.max = (duration - 0.01).toFixed(2);
        end.max = end.value = duration.toFixed(2);
        scale.value = 1;
        lock.checked = reverse.checked = false;
        aspect.value = "custom";
        [ratioWidth.value, ratioHeight.value] = sourceRatio(source);
        byId("video-ratio").textContent = `Video ratio (${ratioWidth.value}:${ratioHeight.value})`;
        speed.value = customSpeed.value = "1";
        syncControls();
        for (const dimension of ["width", "height"]) {
            byId(dimension).min = MIN_SIZE;
            byId(dimension).max = source[dimension];
        }
        byId("x").max = width - MIN_SIZE;
        byId("y").max = height - MIN_SIZE;
        byId("editor").hidden = false;
        setBox(initialBox(source));
        if (!supportsEncoding) {
            byId("export-error").textContent =
                "This browser cannot start the local encoder. Use a browser that supports cross-origin isolation and check the hosting headers.";
        } else {
            // Avoid competing with the initial offline download. Export can
            // still start immediately if registration fails or is unavailable.
            const sw = navigator.serviceWorker;
            if (sw && !sw.controller) {
                sw.addEventListener("controllerchange", prepareWorker, {
                    once: true,
                    signal,
                });
            } else {
                prepareWorker();
            }
        }
    } catch (error) {
        if (signal.aborted) return;
        resetEditor();
        byId("error-msg").textContent =
            "Could not open this video. Choose a playable file with a supported format, such as H.264 MP4.";
    }
}

input.onchange = () => {
    const file = input.files[0];
    input.value = ""; // Permit retrying the same file, even after a media error.
    if (file) openVideo(file);
};
window.addEventListener("dragover", (event) => {
    event.preventDefault();
    document.body.classList.add("dragging");
});
window.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) document.body.classList.remove("dragging");
});
window.addEventListener("drop", (event) => {
    event.preventDefault();
    document.body.classList.remove("dragging");
    const files = event.dataTransfer.files;
    if (files.length !== 1) {
        byId("error-msg").textContent = "Drop one video at a time.";
        return;
    }
    openVideo(files[0]);
});

function toggleActual(enabled) {
    bounds.classList.toggle("actual", enabled);
    byId("zoom").setAttribute("aria-pressed", String(enabled));
}
function togglePlayback(enabled) {
    area.hidden = enabled;
    byId("preview").setAttribute("aria-pressed", String(enabled));
}
byId("zoom").onclick = () => toggleActual(!bounds.classList.contains("actual"));
byId("preview").onclick = () => togglePlayback(!area.hidden);
byId("maximize-btn").onclick = () => {
    const full = { x: 0, y: 0, width: source.width, height: source.height };
    setBox(area.ratio ? fitRatio(full, source, area.ratio) : full);
};
byId("minimize-btn").onclick = () => setBox(shrink(selection, area.ratio));
area.onchange = (event) => setBox(event.detail);

function setBox(box) {
    for (const key of coordinates) byId(key).value = box[key];
    update();
}

function syncControls() {
    const preset = aspect.value !== "custom";
    byId("lock-ratio-label").hidden = preset;
    byId("custom-ratio").hidden = preset;
    lock.disabled = ratioWidth.disabled = ratioHeight.disabled = preset;
    byId("speed-field").hidden = customSpeed.disabled = speed.value !== "custom";
    byId("reverse-hint").hidden = !reverse.checked;
}

function readRatio() {
    if (aspect.value === "video") return source.width / source.height;
    if (aspect.value !== "custom") {
        const [w, h] = aspect.value.split(":").map(Number);
        return w / h;
    }
    if (!lock.checked) return undefined;
    const w = ratioWidth.valueAsNumber;
    const h = ratioHeight.valueAsNumber;
    return w > 0 && h > 0 ? w / h : NaN;
}

function readParams() {
    return {
        box: Object.fromEntries(coordinates.map((key) => [key, byId(key).valueAsNumber])),
        time: { start: start.valueAsNumber, end: end.valueAsNumber },
        transform: {
            scale: scale.valueAsNumber,
            removeAudio: audio.checked,
            speed: speed.value === "custom" ? customSpeed.valueAsNumber : Number(speed.value),
            reverse: reverse.checked,
        },
    };
}

function update() {
    if (!source) return;
    const params = readParams();
    const { box, time, transform } = params;
    const ratio = readRatio();
    const invalidRatio = ratio !== undefined && ratioError(ratio, source);
    const error = invalidRatio || validate(params, source);
    area.ratio = invalidRatio ? undefined : ratio;
    const boxError = validateBox(box, source);
    if (!boxError) {
        const changed = !selection || coordinates.some((key) => box[key] !== selection[key]);
        selection = box;
        if (changed) {
            area.setSelection(box, source);
            clearTimeout(summaryTimer);
            summaryTimer = setTimeout(() => {
                byId("area-summary").textContent =
                    `X ${box.x}, Y ${box.y}, width ${box.width}, height ${box.height} pixels.`;
            }, 250);
        }
    }
    byId("start-display").textContent = formatTime(time.start);
    byId("end-display").textContent = formatTime(time.end);
    const { width, height } = outputSize(box, transform.scale);
    byId("out-dim").textContent =
        Number.isFinite(width + height) && width > 0 && height > 0
            ? `Output: ${width} × ${height} · ${formatTime(outputDuration(params))}`
            : "";
    const validation = byId("validation");
    if (validation.textContent !== (error || "")) validation.textContent = error || "";
    for (const field of settings.querySelectorAll("input[type=number], #aspect-ratio")) {
        const invalid =
            ([ratioWidth, ratioHeight, aspect].includes(field)
                ? !field.disabled && invalidRatio
                : !field.disabled && !field.validity.valid) ||
            (boxError && coordinates.includes(field.id)) ||
            ((field === start || field === end) && time.end <= time.start) ||
            (field === scale &&
                !boxError &&
                !invalidRatio &&
                (customSpeed.disabled || customSpeed.validity.valid) &&
                error &&
                start.validity.valid &&
                end.validity.valid &&
                time.end > time.start);
        if (invalid) {
            field.setAttribute("aria-invalid", "true");
            field.setAttribute("aria-describedby", "validation");
        } else {
            field.removeAttribute("aria-invalid");
            field.removeAttribute("aria-describedby");
        }
    }
    crop.disabled = Boolean(error) || !supportsEncoding;
    byId("copy").disabled = Boolean(error);
    cmd.textContent = error
        ? "Adjust the settings to preview the command."
        : previewCommand(source.file.name, params);
    byId("copy-status").textContent = "";
    if (error) return;
    return params;
}
function applyRatio() {
    const ratio = readRatio();
    if (ratio !== undefined && !ratioError(ratio, source)) {
        setBox(fitRatio(selection, source, ratio));
    } else {
        update();
    }
}

byId("reset-ratio").onclick = () => {
    [ratioWidth.value, ratioHeight.value] = sourceRatio(source);
    lock.checked = true;
    applyRatio();
};

settings.oninput = ({ target }) => {
    if (!source) return;
    syncControls();
    if ([lock, aspect, ratioWidth, ratioHeight].includes(target)) {
        if (target === ratioWidth || target === ratioHeight) lock.checked = true;
        applyRatio();
        return;
    }
    if (area.ratio && (target.id === "width" || target.id === "height")) {
        // Keep the typed dimension editable, including partially entered values.
        const value = target.valueAsNumber;
        const isWidth = target.id === "width";
        const other = byId(isWidth ? "height" : "width");
        other.value = Number.isFinite(value)
            ? Math.round(isWidth ? value / area.ratio : value * area.ratio)
            : "";
        // Slide a growing crop back into view if the new dimensions fit.
        for (const [offset, dimension] of [
            ["x", "width"],
            ["y", "height"],
        ]) {
            const max = source[dimension] - byId(dimension).valueAsNumber;
            if (max >= 0 && byId(offset).valueAsNumber > max) byId(offset).value = max;
        }
    }
    update();
};
byId("reset-start").onclick = () => {
    start.value = "0";
    update();
};
byId("reset-end").onclick = () => {
    end.value = end.max;
    update();
};

async function copyCommand() {
    if (byId("copy").disabled) return;
    const text = cmd.textContent;
    try {
        await navigator.clipboard.writeText(text);
        if (cmd.textContent === text) byId("copy-status").textContent = "Command copied.";
    } catch {
        if (cmd.textContent !== text) return;
        const range = document.createRange();
        range.selectNodeContents(cmd);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        byId("copy-status").textContent =
            "Clipboard unavailable. Copy the selected command manually.";
    }
}
byId("copy").onclick = copyCommand;

function setBusy(busy) {
    const moveFocus = busy ? document.activeElement === crop : document.activeElement === cancel;
    crop.hidden = busy;
    progress.hidden = cancel.hidden = byId("percent").hidden = !busy;
    settings.inert = area.inert = busy;
    byId("minimize-btn").disabled = byId("maximize-btn").disabled = busy;
    if (moveFocus) (busy ? cancel : crop).focus({ preventScroll: true });
}

function showProgress({ type, ratio }) {
    const messages = {
        preparing: "Preparing video processor…",
        reading: "Reading video…",
        encoding: "Exporting video…",
        finalizing: "Preparing download…",
    };
    if (status.textContent !== messages[type]) {
        status.textContent = progress.title = messages[type];
    }
    byId("percent").textContent = Number.isFinite(ratio) ? Math.round(ratio * 100) + "%" : "";
    if (Number.isFinite(ratio)) {
        progress.value = ratio;
        progress.setAttribute("aria-valuetext", Math.round(ratio * 100) + "%");
    } else {
        progress.removeAttribute("value");
        progress.removeAttribute("aria-valuetext");
    }
}

cancel.onclick = () => {
    job?.abort();
    processor.dispose();
    status.textContent = "Export canceled.";
    setBusy(false);
    job = undefined;
};

settings.onsubmit = async (event) => {
    event.preventDefault();
    if (job || !source) return;
    const params = update();
    if (!params || crop.disabled) return;
    const { file } = source;
    clearTimeout(workerIdleTimer);
    job = new AbortController();
    const { signal } = job;
    video.pause();
    byId("export-error").textContent = "";
    setBusy(true);
    let phase = "preparing";
    showProgress({ type: phase });
    const output = document.createElement("video");
    output.controls = true;
    output.playsInline = true;
    output.preload = "auto";
    let published = false;
    try {
        const blob = await processor.run(file, params, (data) => {
            phase = data.type;
            showProgress(data);
        });
        if (signal.aborted) return;
        const result = new File([blob], outputName(file.name), { type: "video/mp4" });
        await loadMedia(output, result, signal);
        if (signal.aborted) return;
        const size = outputSize(params.box, params.transform.scale);
        if (
            output.videoWidth !== size.width ||
            output.videoHeight !== size.height ||
            !Number.isFinite(output.duration) ||
            output.duration <= 0
        )
            throw new Error("Missing output video.");
        status.textContent = "Video ready.";
        publish(result, output);
        published = true;
    } catch (error) {
        if (signal.aborted) return;
        processor.dispose();
        status.textContent = "";
        const errors = {
            preparing:
                "Could not load the local encoder. Reconnect to finish offline setup, then try again.",
            reading: "Could not read the file. Choose the video again.",
            encoding: "Encoding failed. Try a longer trim or a smaller output size.",
            finalizing:
                "The exported video could not be played. Try a longer trim or a different scale.",
        };
        byId("export-error").textContent = errors[phase];
        console.error(error);
    } finally {
        if (!published) release(output);
        if (!signal.aborted) {
            job = undefined;
            if (published) scheduleWorkerCleanup();
            setBusy(false);
        }
    }
};
