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

<<<<<<< HEAD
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
=======
{
    /** @type {HTMLInputElement} */
    const inputHtml = document.getElementById("input");
    /** @type {HTMLVideoElement} */
    const videoIn = document.getElementById("video-input");
    /** @type {HTMLVideoElement} */
    const videoOut = document.getElementById("video-output");
    /** @type {HTMLDivElement} */
    const editor = document.getElementById("editor");
    /** @type {HTMLButtonElement} */
    const cropBtn = document.getElementById("crop-btn");
    /** @type {import("./area-selector.mjs").AreaSelector} */
    const areaSelector = document.getElementById("area");
    /** @type {HTMLDivElement} */
    const loader = document.getElementById("loader");
    /** @type {HTMLSpanElement} */
    const progress = document.getElementById("progress");
    /** @type {HTMLDivElement} */
    const errorMsg = document.getElementById("error-msg");
    /** @type {HTMLDivElement} */
    const shareBtn = document.getElementById("share-btn");
    /** @type {HTMLAnchorElement} */
    const downloadBtn = document.getElementById("download-btn");

    /** @type {HTMLDivElement} */
    const areaTxtX = document.getElementById("area-txt-x");
    /** @type {HTMLDivElement} */
    const areaTxtY = document.getElementById("area-txt-y");
    /** @type {HTMLDivElement} */
    const areaTxtW = document.getElementById("area-txt-w");
    /** @type {HTMLDivElement} */
    const areaTxtH = document.getElementById("area-txt-h");

    /** @type {HTMLSpanElement} */
    const cmd = document.getElementById("cmd");

    /** @type {HTMLDivElement} */
    const progressIndicator = document.getElementById("progress-indicator");

    /** @type {HTMLInputElement} */
    const startTimeInput = document.getElementById("start-time");
    /** @type {HTMLInputElement} */
    const endTimeInput = document.getElementById("end-time");
    /** @type {HTMLInputElement} */
    const scaleInput = document.getElementById("scale");
    /** @type {HTMLInputElement} */
    const removeAudioInput = document.getElementById("remove-audio");
    /** @type {HTMLDivElement} */
    const outDim = document.getElementById("out-dim");
    /** @type {HTMLDivElement} */
    const resultBox = document.getElementById("result");

    /** @type {HTMLButtonElement} */
    const minimizeBtn = document.getElementById("minimize-btn");
    /** @type {HTMLButtonElement} */
    const maximizeBtn = document.getElementById("maximize-btn");

    maximizeBtn.onclick = () => {
        areaSelector.setX(0);
        areaSelector.setY(0);
        areaSelector.setWidth(videoIn.videoWidth);
        areaSelector.setHeight(videoIn.videoHeight);
        areaSelector.dispatchChangeEvent();
    };

    minimizeBtn.onclick = () => {
        areaSelector.setWidth(areaSelector.width / 2);
        areaSelector.setHeight(areaSelector.height / 2);
        areaSelector.dispatchChangeEvent();
    };

    cmd.onclick = () => {
        const selection = window.getSelection();
        selection.removeAllRanges();
        const range = document.createRange();
        range.selectNodeContents(cmd);
        selection.addRange(range);

        navigator.clipboard.writeText(cmd.textContent);
    };

    /** The minimum number of pixels a video must be in either direction. */
    const MIN_DIM = 50;

    let errorTimer;
    /**
     * @param {string} msg error msg to show below input
     */
    function showError(msg) {
        const ERROR_DURATION = 5100; // 5.1 seconds
>>>>>>> origin/master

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
<<<<<<< HEAD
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
=======

    function renderAreaText() {
        const x = areaSelector.offsetLeft;
        const y = areaSelector.offsetTop;
        const width = areaSelector.offsetWidth;
        const height = areaSelector.offsetHeight;
        areaTxtX.textContent = x;
        areaTxtY.textContent = y;
        areaTxtW.textContent = width;
        areaTxtH.textContent = height;

        const [outWidth, outHeight] = calcDimensions(width, height, scaleInput.valueAsNumber);
        outDim.textContent = getOutputDimensionsStr(outWidth, outHeight);
    }

    /**
     * Must use onresize because the "resize" event will always fire when a video src has successfully changed.
     * onloadeddata will not fire in mobile/tablet devices if data-saver is on in browser settings.
     */
    videoOut.onresize = () => {
        resultBox.style.display = "block";
        resultBox.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const { createFFmpeg, fetchFile } = FFmpeg;

    /** @type {import("../types").FFmpeg} */
    let ffmpeg;
    function initFFmpeg() {
        ffmpeg = createFFmpeg({
            // corePath: "./ffmpeg-core/ffmpeg-core.js",
            corePath: "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js",
            progress: ({ ratio }) => {
                const clampedRatio = clamp(0, ratio, 100);
                progress.textContent = `${(clampedRatio * 100).toFixed(2)}%`;
            },
        });
        return ffmpeg;
    }
    initFFmpeg();

    /**
     * Calculates new dimensions using some scale factor.
     * @param {number} width
     * @param {number} height
     * @param {number} scale
     * @returns {[number, number]}
     */
    function calcDimensions(width, height, scale) {
        const outWidth = Math.floor((width * scale) / 2) * 2;
        const outHeight = Math.floor((height * scale) / 2) * 2;

        return [outWidth, outHeight];
    }

    /**
     * Creates the ffmpeg command as an array of strings.
     * @param {import("../types").BuildFFmpegCommandParams} params
     * @returns {Promise<void>}
     */
    function buildFFmpegCommand({ io, box, time, transform }) {
        const result = ["-i", io.input];

        // add time filter
        result.push("-ss", `${time.start}`, "-to", `${time.end}`);

        // add filter to crop and scale
        // https://trac.ffmpeg.org/wiki/FilteringGuide

        const [outWidth, outHeight] = calcDimensions(box.width, box.height, transform.scale);
        result.push(
            "-vf",
            `crop=${box.width}:${box.height}:${box.x}:${box.y},scale=${outWidth}:${outHeight}`,
        );

        // decide whether to remove audio
        if (removeAudioInput.checked) result.push("-an");

        // lastly, add output file
        result.push(io.output);

        return result;
    }

    /**
     * Returns the output file name given the input file name.
     * @param {string} inputName
     * @returns {string} The output file name
     */
    function getOutputName(inputName) {
        return inputName.trim().replace(/\.[^/.]+$/, "") + " cropped.mp4";
    }

    /**
     * Renders the ffmpeg command as a string to the command preview.
     * @param {import("../types").BuildFFmpegCommandParams} params
     */
    function renderFFmpegCommand({ io, ...params }) {
        const commandArray = buildFFmpegCommand({
            ...params,
            io: {
                input: `"${io.input}"`,
                output: `"${getOutputName(io.input)}"`,
            },
        });
        commandArray.unshift("ffmpeg");
        cmd.textContent = commandArray.join(" ");
    }

    /**
     * Transcodes the video using the supplied params.
     * @param {import("../types").TranscodeParams} params
     * @returns {Promise<void>}
     */
    async function transcode(params) {
        if (!ffmpeg.isLoaded()) await ffmpeg.load();

        const { file, ...restParams } = params;

        const buildCmdParams = {
            ...restParams,
            io: {
                input: file.name,
                output: "output.mp4",
            },
        };

        /** @type {Uint8Array} */
        let ffmpegFile;
        try {
            ffmpegFile = await fetchFile(file);
        } catch (err) {
            throw new Error("Error fetching input file", { cause: err });
        }

        try {
            ffmpeg.FS("writeFile", file.name, ffmpegFile);
        } catch (err) {
            throw new Error("Error writing input file", { cause: err });
        }

        try {
            await ffmpeg.run(...buildFFmpegCommand(buildCmdParams));
        } catch (err) {
            throw new Error("Error running crop command", { cause: err });
        }

        /** @type {Uint8Array} */
        let data;
        try {
            data = ffmpeg.FS("readFile", "output.mp4");
        } catch (err) {
            throw new Error("Error reading output file", { cause: err });
        }

        if (videoOut.src) URL.revokeObjectURL(videoOut.src);

        const objURL = URL.createObjectURL(new Blob([data.buffer], { type: "video/mp4" }));
        videoOut.src = objURL;
        downloadBtn.href = objURL;
        downloadBtn.download = getOutputName(file.name);

        if (!navigator.canShare) return;

        const blob = await fetch(objURL).then((res) => res.blob());
        try {
            const shareData = {
                files: [new File([blob], file.name, { type: "video/mp4" })],
                text: `Cropped using ${location.href}`,
            };

            if (navigator.canShare(shareData)) {
                shareBtn.style.display = "inline";
                shareBtn.onclick = () => {
                    navigator.share(shareData);
                };
            } else {
                shareBtn.style.display = "none";
                shareBtn.onclick = undefined;
            }
        } catch (err) {
            console.error(
                new Error(`Something went fetching the video at ${objURL}`, { cause: err }),
            );
        }
    }

    function getOutputDimensionsStr(width, height) {
        return `Output: ${width} × ${height}`;
    }

    function unloadEditor() {
        editor.style.display = "none";
        if (videoIn.src) URL.revokeObjectURL(videoIn.src);
        if (videoOut.src) URL.revokeObjectURL(videoOut.src);
    }

    inputHtml.addEventListener("input", async () => {
        resultBox.style.display = "none";

        const file = inputHtml.files[0];
        if (!file || !file.type.startsWith("video")) {
            unloadEditor();
            return;
        }

        const fr = new FileReader();
        fr.onload = () => {
            if (videoIn.src) URL.revokeObjectURL(videoIn.src);

            videoIn.textContent = "";
            videoIn.src = URL.createObjectURL(new Blob([fr.result], { type: "video/mp4" }));

            videoIn.onresize = () => {
                if (videoIn.videoWidth < MIN_DIM || videoIn.videoHeight < MIN_DIM) {
                    showError(
                        `Video dimensions must be at least ${MIN_DIM}px in either direction.`,
                    );
                    unloadEditor();
                    return;
                }

                editor.style.removeProperty("display");

                const videoInBox = videoIn.getBoundingClientRect();
                areaSelector.style.left = `0`;
                areaSelector.style.top = `0`;
                areaSelector.style.width = `${videoInBox.width / 3}px`;
                areaSelector.style.height = `${videoInBox.height / 3}px`;

                progress.textContent = "";
                cropBtn.textContent = "Go";

                const duration = Math.floor(videoIn.duration * 100) / 100;
                startTimeInput.disabled = false;
                startTimeInput.max = toRange(duration - 0.01);
                startTimeInput.value = "0";
                startTimeInput.title = formatNumber2Time(0);
                endTimeInput.disabled = false;
                endTimeInput.value = toRange(duration);
                endTimeInput.min = toRange(0.01);
                endTimeInput.max = toRange(duration);
                endTimeInput.title = formatNumber2Time(duration);
                scaleInput.disabled = false;
                scaleInput.value = "1";
                scaleInput.min = toRange(0.1);

                // initialize values
                renderAreaText();

                /**
                 * Creates the transcode params object.
                 * @returns {import("../types").TranscodeParams}
                 */
                function createTranscodeParams() {
                    return {
                        file,
                        box: {
                            x: areaSelector.offsetLeft,
                            y: areaSelector.offsetTop,
                            width: areaSelector.offsetWidth,
                            height: areaSelector.offsetHeight,
                        },
                        time: {
                            start: startTimeInput.valueAsNumber || 0,
                            end: endTimeInput.valueAsNumber || duration,
                        },
                        transform: {
                            scale: scaleInput.valueAsNumber || 1,
                        },
                    };
                }

                /**
                 * Creates the transcode params object.
                 * @returns {import("../types").TranscodeParams}
                 */
                function createRenderCmdParams() {
                    return {
                        io: {
                            input: file.name,
                            output: getOutputName(file.name),
                        },
                        box: {
                            x: areaSelector.offsetLeft,
                            y: areaSelector.offsetTop,
                            width: areaSelector.offsetWidth,
                            height: areaSelector.offsetHeight,
                        },
                        time: {
                            start: startTimeInput.valueAsNumber || 0,
                            end: endTimeInput.valueAsNumber || duration,
                        },
                        transform: {
                            scale: scaleInput.valueAsNumber || 1,
                        },
                    };
                }

                function isValidStart() {
                    const curValue = startTimeInput.valueAsNumber;
                    return curValue < prevEnd && curValue >= 0;
                }

                function isValidEnd() {
                    const curValue = endTimeInput.valueAsNumber;
                    return curValue > prevStart && curValue <= duration;
                }

                let prevStart = 0;
                startTimeInput.oninput = () => {
                    if (isValidStart()) {
                        const newValue = startTimeInput.valueAsNumber;
                        prevStart = newValue;
                        endTimeInput.min = toRange(newValue + 0.01);
                        startTimeInput.title = formatNumber2Time(newValue);
                        renderFFmpegCommand(createRenderCmdParams());
                    }
                };
                startTimeInput.onblur = () => {
                    if (!isValidStart()) {
                        startTimeInput.valueAsNumber = prevStart;
                        renderFFmpegCommand(createRenderCmdParams());
                    }
                };

                let prevEnd = duration;
                endTimeInput.oninput = () => {
                    if (isValidEnd()) {
                        const newValue = endTimeInput.valueAsNumber;
                        prevEnd = newValue;
                        startTimeInput.max = toRange(newValue - 0.01);
                        endTimeInput.title = formatNumber2Time(newValue);
                        renderFFmpegCommand(createRenderCmdParams());
                    }
                };
                endTimeInput.onblur = () => {
                    if (!isValidEnd()) {
                        endTimeInput.valueAsNumber = prevEnd;
                        renderFFmpegCommand(createRenderCmdParams());
                    }
                };

                let prevScale = 1;
                scaleInput.oninput = (e) => {
                    e.preventDefault();
                    let newValue = scaleInput.valueAsNumber;
                    if (!newValue || newValue < 0) newValue = 0.1;

                    const width = areaSelector.offsetWidth;
                    const height = areaSelector.offsetHeight;
                    const [outWidth, outHeight] = calcDimensions(width, height, newValue);

                    // only update if the new dimensions are valid
                    if (outWidth >= MIN_DIM && outHeight >= MIN_DIM) {
                        prevScale = newValue;
                        outDim.textContent = getOutputDimensionsStr(outWidth, outHeight);
                        renderFFmpegCommand(createRenderCmdParams());
                    }
                };
                scaleInput.onblur = () => {
                    const newValue = scaleInput.valueAsNumber;
                    if (!newValue || newValue < 0) scaleInput.valueAsNumber = 0.1;

                    const width = areaSelector.offsetWidth;
                    const height = areaSelector.offsetHeight;
                    const [outWidth, outHeight] = calcDimensions(
                        width,
                        height,
                        scaleInput.valueAsNumber,
                    );

                    // revert to previous value if the new dimensions are invalid
                    if (outWidth < MIN_DIM || outHeight < MIN_DIM) {
                        scaleInput.valueAsNumber = prevScale;
                        scaleInput.dispatchEvent(new InputEvent("input"));
                        renderFFmpegCommand(createRenderCmdParams());
                    } else {
                        outDim.textContent = getOutputDimensionsStr(outWidth, outHeight);
                    }
                };

                removeAudioInput.oninput = () => {
                    renderFFmpegCommand(createRenderCmdParams());
                };

                function cancel() {
                    try {
                        ffmpeg.exit();
                    } finally {
                        progress.textContent = "Canceled";
                        cropBtn.textContent = "Crop";
                        cropBtn.style.background = "snow";
                        cropBtn.onclick = crop;
                        loader.style.display = "none";

                        initFFmpeg();
                    }
                }

                async function crop() {
                    progress.textContent = "0.00%";
                    cropBtn.textContent = "Cancel";
                    cropBtn.style.background = "#ef3746";
                    cropBtn.onclick = cancel;
                    loader.style.display = "inline-block";
                    progressIndicator.style.display = "flex";

                    try {
                        await transcode(createTranscodeParams());
                    } catch (err) {
                        progress.textContent = "Errored";
                        console.error(err);
                    } finally {
                        loader.style.display = "none";
                        cropBtn.textContent = "Go";
                        cropBtn.style.removeProperty("background");
                        cropBtn.onclick = crop;
                    }
                }

                areaSelector.onchange = () => {
                    renderAreaText();
                    renderFFmpegCommand(createRenderCmdParams());
                };

                cropBtn.onclick = crop;
                editor.style.display = "block";
                renderFFmpegCommand(createRenderCmdParams());
            };
>>>>>>> origin/master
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
