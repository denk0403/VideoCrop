export const packageName = "@videocrop/ffmpeg-core-mt";

export function release(version) {
    if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-[1-9]\d*$/.test(version)) {
        throw new Error(
            "Expected an ffmpeg.wasm version and a positive build number, e.g. 0.13.0-1",
        );
    }
    const tag = "ffmpeg-" + version;
    const archive = "videocrop-ffmpeg-core-mt-" + version + ".tgz";
    return {
        tag,
        archive,
        upstream: version.split("-")[0],
        url: `https://github.com/denk0403/VideoCrop/releases/download/${tag}/${archive}`,
    };
}
