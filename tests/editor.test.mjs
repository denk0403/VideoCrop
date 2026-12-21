import test from "node:test";
import assert from "node:assert/strict";
import {
    initialBox,
    adjustBox,
    fitRatio,
    ratioError,
    sourceRatio,
    shrink,
    validate,
    validateBox,
} from "../public/editor-state.mjs";
import {
    buildFFmpegCommand,
    formatTime,
    outputSize,
    outputDuration,
    outputName,
    previewCommand,
} from "../public/video-utils.mjs";

const source = { width: 640, height: 360, duration: 60 };
const box = { x: 1, y: 3, width: 320, height: 180 };
const params = {
    box,
    time: { start: 55.37, end: 56.37 },
    transform: { scale: 1, removeAudio: true },
};

test("all eight handles preserve opposite edges and respect source bounds", () => {
    for (const handle of [
        "top",
        "left",
        "right",
        "bottom",
        "top-left",
        "top-right",
        "bottom-left",
        "bottom-right",
    ]) {
        for (const delta of [-999, -7.45, 1, 19, 1000]) {
            const moved = adjustBox(box, source, handle, delta, delta);
            assert.ok(moved.width >= 50 && moved.height >= 50);
            assert.ok(moved.x >= 0 && moved.y >= 0);
            assert.ok(moved.x + moved.width <= 640 && moved.y + moved.height <= 360);
            assert.ok(Object.values(moved).every(Number.isInteger));
            if (!handle.includes("right")) assert.equal(moved.x + moved.width, 321);
            if (!handle.includes("bottom")) assert.equal(moved.y + moved.height, 183);
            if (!handle.includes("left")) assert.equal(moved.x, 1);
            if (!handle.includes("top")) assert.equal(moved.y, 3);
        }
    }
    assert.deepEqual(adjustBox(box, source, "move", 999, -999), { ...box, x: 320, y: 0 });
    assert.deepEqual(initialBox({ width: 50, height: 60 }), { x: 0, y: 0, width: 50, height: 50 });
});

test("locked crops fit the source and preserve the ratio through every handle and shrink", () => {
    assert.deepEqual(sourceRatio(source), [16, 9]);
    assert.deepEqual(sourceRatio({ width: 1080, height: 1920 }), [9, 16]);
    for (const ratio of [0, -1, Infinity, NaN, 20, 0.01]) assert.ok(ratioError(ratio, source));
    const full = { x: 0, y: 0, width: 640, height: 360 };
    assert.deepEqual(fitRatio(full, source, 4 / 3), { x: 80, y: 0, width: 480, height: 360 });
    for (const ratio of [1, 16 / 9, 9 / 16, 4 / 3, 3 / 4, 2.39, 50 / 360, 640 / 50]) {
        assert.equal(ratioError(ratio, source), undefined);
        const check = (crop) => {
            assert.equal(validateBox(crop, source), undefined);
            assert.ok(
                Math.abs(crop.width - crop.height * ratio) <= 0.5 * Math.max(1, ratio) + 1e-9,
            );
        };
        const start = fitRatio(full, source, ratio);
        check(start);
        const small = shrink(start, ratio);
        check(small);
        check(shrink(shrink(small, ratio), ratio));
        for (const handle of [
            "top",
            "bottom",
            "left",
            "right",
            "top-left",
            "top-right",
            "bottom-left",
            "bottom-right",
            "move",
        ]) {
            for (const [dx, dy] of [
                [-1000, 500],
                [1000, -500],
                [0, 1],
                [4, 0],
                [-6.2, 3.4],
            ]) {
                const moved = adjustBox(small, source, handle, dx, dy, ratio);
                check(moved);
                if (handle.includes("left"))
                    assert.equal(moved.x + moved.width, small.x + small.width);
                if (handle.includes("top"))
                    assert.equal(moved.y + moved.height, small.y + small.height);
                if (handle.includes("right")) assert.equal(moved.x, small.x);
                if (handle.includes("bottom")) assert.equal(moved.y, small.y);
            }
        }
    }
});

test("reverse and speed trim the input first and keep audio tempo stages in range", () => {
    const command = (transform) =>
        buildFFmpegCommand({
            ...params,
            io: { input: "in", output: "out" },
            transform: { scale: 1, ...transform },
        });
    for (const speed of [0, -1, NaN, Infinity, 0.01, 11])
        assert.match(validate({ ...params, transform: { scale: 1, speed } }, source), /speed/);
    for (const speed of [0.1, 0.25, 0.51, 1.5, 2, 4, 10]) {
        const args = command({ speed, reverse: true });
        assert.deepEqual(args.slice(0, 6), ["-ss", "55.37", "-t", "1.00", "-i", "in"]);
        assert.ok(args[args.indexOf("-vf") + 1].endsWith("reverse,setpts=PTS/" + speed));
        assert.equal(args.includes("-fps_mode"), speed < 1);
        if (speed < 1) assert.equal(args[args.indexOf("-fps_mode") + 1], "cfr");
        const [first, ...stages] = args[args.indexOf("-af") + 1].split(",");
        assert.equal(first, "areverse");
        const factors = stages.map((s) => Number(s.split("=")[1]));
        assert.ok(factors.every((factor) => factor >= 0.5 && factor <= 2));
        assert.equal(
            factors.reduce((a, b) => a * b, 1),
            speed,
        );
        assert.equal(outputDuration({ ...params, transform: { speed } }), 1 / speed);
    }
    const muted = command({ speed: 2, removeAudio: true, reverse: true, scale: 2 });
    assert.ok(muted.includes("-an") && !muted.includes("-af"));
    assert.match(muted[muted.indexOf("-vf") + 1], /reverse,scale=/);
    assert.ok(command({ reverse: true }).includes("areverse"));
    assert.ok(command({ speed: 1.25 }).includes("atempo=1.25"));
});

test("validate the final selection, including after shrinking", () => {
    const full = { x: 0, y: 0, width: 640, height: 360 };
    const small = { ...params, box: full, transform: { scale: 0.2 } };
    assert.equal(validate(small, source), undefined);
    assert.match(validate({ ...small, box: shrink(full) }, source), /Output/);
    for (const time of [
        { start: 5, end: 5 },
        { start: -1, end: 1 },
        { start: 1, end: 61 },
        { start: NaN, end: 1 },
        { start: 1.001, end: 3 },
    ]) {
        assert.ok(validate({ ...params, time }, source));
    }
    for (const scale of [0, -1, NaN, Infinity, 1e7])
        assert.ok(validate({ ...params, transform: { scale } }, source));
    for (const change of [{ x: -1 }, { y: 200 }, { width: 640 }, { height: 49 }, { x: 1.5 }])
        assert.ok(validate({ ...params, box: { ...box, ...change } }, source));
    assert.deepEqual(outputSize({ width: 101, height: 103 }, 1), { width: 100, height: 102 });
});

test("accurate seeking, optional audio, exact pixels and safe command preview", () => {
    assert.deepEqual(
        buildFFmpegCommand({ ...params, io: { input: "input", output: "result.mp4" } }),
        [
            "-ss",
            "55.37",
            "-i",
            "input",
            "-t",
            "1.00",
            "-vf",
            "crop=320:180:1:3:exact=1,scale=320:180,setsar=1",
            "-an",
            "result.mp4",
        ],
    );
    assert.equal(outputName("vacation.2026.webm"), "vacation.2026 cropped.mp4");
    const preview = previewCommand("kid's.mov", { ...params, transform: { scale: 1 } });
    assert.ok(preview.includes("'./kid'\\''s cropped.mp4'"));
    assert.ok(!preview.includes("-an"));
    assert.equal(formatTime(36001.2), "10:00:01.20");
    assert.equal(formatTime(59.999), "01:00.00");
    assert.equal(formatTime(NaN), "—");
});
