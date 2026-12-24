import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

async function inventory(directory) {
    const url = pathToFileURL(resolve(directory, "ffmpeg-core.js"));
    const { default: createCore } = await import(url);
    const engine = await createCore();
    const result = {};
    try {
        for (const list of [
            "decoders",
            "demuxers",
            "protocols",
            "bsfs",
            "pix_fmts",
            "sample_fmts",
            "layouts",
            "encoders",
            "muxers",
            "filters",
        ]) {
            const lines = [];
            engine.setLogger(({ message }) => lines.push(message));
            const code = await engine.exec("-hide_banner", "-" + list);
            engine.reset();
            assert.equal(code, 0, "Cannot list " + list);
            assert.ok(lines.length, "Empty " + list);
            result[list] = lines.join("\n");
        }
    } finally {
        engine.terminateThreads();
    }
    return result;
}

const reference = await inventory(process.argv[2]);
const custom = await inventory(process.argv[3]);
const required = {
    encoders: ["libx264", "aac"],
    muxers: ["mp4"],
    filters: [
        "crop",
        "scale",
        "setsar",
        "reverse",
        "areverse",
        "setpts",
        "atempo",
        "trim",
        "atrim",
        "aresample",
        "format",
        "aformat",
        "transpose",
        "rotate",
        "hflip",
        "vflip",
    ],
};
for (const [list, output] of Object.entries(custom)) {
    if (required[list]) {
        for (const name of required[list]) {
            assert.match(
                output,
                new RegExp("^\\s*\\S+\\s+" + name + "\\s", "m"),
                "Missing " + name,
            );
        }
    } else {
        assert.equal(output, reference[list], "Input support differs for " + list);
    }
}
console.log(
    "Input inventories match the official core and VideoCrop output components are present.",
);
