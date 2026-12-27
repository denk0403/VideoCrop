export const MIN_SIZE = 50;

export function outputSize({ width, height }, scale) {
    const even = (n) => Math.floor((n * scale + 1e-9) / 2) * 2;
    return { width: even(width), height: even(height) };
}

export function outputName(input) {
    return input.trim().replace(/\.[^/.]+$/, "") + " cropped.mp4";
}

export function formatTime(value) {
    if (!Number.isFinite(value) || value < 0) return "—";
    const ticks = Math.round(value * 100);
    const pad = (n) => String(n).padStart(2, "0");
    const hours = Math.floor(ticks / 360000);
    return (
        (hours ? pad(hours) + ":" : "") +
        pad(Math.floor(ticks / 6000) % 60) +
        ":" +
        pad(Math.floor(ticks / 100) % 60) +
        "." +
        pad(ticks % 100)
    );
}

export function outputDuration({ time, transform }) {
    return (time.end - time.start) / (transform.speed ?? 1);
}

// Keep each atempo stage in the pitch-preserving 0.5–2 range.
function tempoFilters(speed) {
    if (!Number.isFinite(speed) || speed <= 0) throw new RangeError("Invalid audio speed");
    const filters = [];
    while (speed < 0.5 || speed > 2) {
        const factor = speed < 0.5 ? 0.5 : 2;
        filters.push("atempo=" + factor);
        speed /= factor;
    }
    if (speed !== 1) filters.push("atempo=" + speed);
    return filters;
}

/** @param {import("../types").BuildFFmpegCommandParams} params */
export function buildFFmpegCommand({ io, box, time, transform }) {
    const { width, height } = outputSize(box, transform.scale);
    const { speed = 1, reverse, removeAudio } = transform;
    const video = ["crop=" + [box.width, box.height, box.x, box.y].join(":") + ":exact=1"];
    // Reverse buffers the clip. Crop and downscale first, but defer upscaling.
    if (reverse && transform.scale > 1) video.push("reverse");
    video.push("scale=" + width + ":" + height, "setsar=1");
    if (reverse && transform.scale <= 1) video.push("reverse");
    if (speed !== 1) video.push("setpts=PTS/" + speed);
    const audio = reverse ? ["areverse"] : [];
    if (!removeAudio) audio.push(...tempoFilters(speed));
    const trim = ["-t", (time.end - time.start).toFixed(2)];
    // Limit the source before changing its timeline or buffering frames.
    const retime = reverse || speed !== 1;
    return [
        "-ss",
        String(time.start),
        ...(retime ? trim : []),
        "-i",
        io.input,
        ...(retime ? [] : trim),
        "-vf",
        video.join(","),
        // FFmpeg 9 defaults to variable frame rate for MP4. Preserve the
        // original slow-motion behavior through the final frame.
        ...(speed < 1 ? ["-fps_mode", "cfr"] : []),
        ...(removeAudio ? ["-an"] : audio.length ? ["-af", audio.join(",")] : []),
        io.output,
    ];
}

// Only the displayed shell command needs quoting. FFmpeg receives an argv array.
export function previewCommand(name, params) {
    const quote = (path) => "'" + ("./" + path).replaceAll("'", "'\\''") + "'";
    const io = { input: quote(name), output: quote(outputName(name)) };
    return ["ffmpeg", ...buildFFmpegCommand({ ...params, io })].join(" ");
}
