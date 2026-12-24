import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

function updateWorker(page) {
    return page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        const outcome = new Promise((resolve) => {
            registration.onupdatefound = () => {
                const next = registration.installing;
                next.onstatechange = () => {
                    if (["redundant", "installed"].includes(next.state)) resolve(next.state);
                };
            };
        });
        await registration.update();
        return outcome;
    });
}

async function checkAccessibility(page) {
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    const violations = await page.evaluate(async () => {
        const report = await axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        });
        return report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
    });
    assert.deepEqual(violations, []);
}

test("local editing, encoding and offline reload", { timeout: 90000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "videocrop-"));
    t.after(() => rm(dir, { force: true, recursive: true }));
    const clip = join(dir, "output.mp4");
    execFileSync("ffmpeg", [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=640x360:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine",
        "-t",
        "8",
        "-c:v",
        "libx264",
        "-g",
        "48",
        "-c:a",
        "aac",
        clip,
    ]);
    const { url, server, state } = await serve(t);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
    t.after(() => browser.close());
    const context = await browser.newContext({ hasTouch: true, reducedMotion: "reduce" });
    await context.addInitScript(() => {
        window.shared = [];
        Object.defineProperties(navigator, {
            clipboard: {
                value: {
                    writeText: async (text) => {
                        window.copied = text;
                    },
                },
            },
            canShare: { value: (data) => !!data.files?.length },
            share: {
                value: async (data) => {
                    if (window.shareFailure)
                        throw new DOMException("Share failed", window.shareFailure);
                    window.shared.push(data.files[0].name);
                },
            },
        });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (m) => {
        if (m.type() === "error") console.log(m.text());
    });
    const remote = [];
    context.on("request", (req) => {
        if (
            req.url().startsWith("http") &&
            (!req.url().startsWith(url + "/") || req.method() !== "GET")
        )
            remote.push(req.url());
    });
    const el = (id) => page.locator("#" + id);
    const pick = async (file = clip) => {
        await el("input").setInputFiles(file);
        await el("editor").waitFor();
    };
    const rows = page.locator(".export-row");
    const newest = rows.first();
    const createExport = async () => {
        const count = await rows.count();
        await el("crop-btn").click();
        await page.waitForFunction(
            (previous) =>
                document.querySelectorAll(".export-row").length > previous ||
                document.querySelector("#export-error").textContent,
            count,
        );
        assert.equal(await el("export-error").textContent(), "");
        assert.equal(await rows.count(), count + 1);
        assert.equal(await newest.locator(".toggle").getAttribute("aria-expanded"), "true");
        assert.equal(await rows.locator("video:visible").count(), 1);
        assert.ok(await newest.locator(".unsaved").isVisible());
        assert.ok(!(await newest.locator(".download").getAttribute("href")).includes("#"));
    };
    const encode = async () => {
        await createExport();
        const [file] = await Promise.all([
            page.waitForEvent("download"),
            newest.locator(".download").click(),
        ]);
        const path = await file.path();
        const probe = JSON.parse(
            execFileSync("ffprobe", [
                "-v",
                "error",
                "-show_streams",
                "-show_format",
                "-of",
                "json",
                path,
            ]),
        );
        return { ...probe, name: file.suggestedFilename() };
    };
    await page.goto(url);
    await page.getByText("Ready offline", { exact: true }).waitFor();
    await checkAccessibility(page);
    await pick();
    assert.equal(await el("aspect-ratio").inputValue(), "custom");
    assert.equal(await el("ratio-width").inputValue(), "16");
    assert.equal(await el("ratio-height").inputValue(), "9");
    assert.ok(!(await el("lock-ratio").isChecked()));
    assert.ok(await el("lock-ratio").isVisible());
    assert.equal(await el("video-ratio").textContent(), "Video ratio (16:9)");
    const resetRatio = page.getByRole("button", { name: "Reset custom ratio to video ratio" });
    assert.ok(await resetRatio.isVisible());
    await el("aspect-ratio").selectOption("1:1");
    assert.ok(await el("lock-ratio").isHidden());
    assert.ok(await el("custom-ratio").isHidden());
    assert.ok(await resetRatio.isHidden());
    await el("maximize-btn").click();
    assert.equal(await el("width").inputValue(), "360");
    assert.equal(await el("x").inputValue(), "140");
    await el("minimize-btn").click();
    await el("area").focus();
    await page.keyboard.press("Control+Alt+ArrowRight");
    assert.equal(await el("height").inputValue(), "181");
    await el("width").fill("120");
    assert.equal(await el("height").inputValue(), "120");
    const corner = await el("area").locator("#bottom-right").boundingBox();
    const cx = corner.x + corner.width / 2;
    const cy = corner.y + corner.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 30, cy + 10);
    await page.mouse.up();
    assert.equal(await el("width").inputValue(), "140");
    assert.equal(await el("height").inputValue(), "140");
    await el("aspect-ratio").selectOption("custom");
    assert.ok(!(await el("lock-ratio").isChecked()));
    await el("ratio-width").fill("0");
    assert.ok(await el("crop-btn").isDisabled());
    await resetRatio.click();
    assert.ok(await el("crop-btn").isEnabled());
    assert.ok(await el("lock-ratio").isChecked());
    await el("ratio-width").fill("3");
    await el("ratio-height").fill("2");
    await el("height").fill("100");
    assert.equal(await el("width").inputValue(), "150");
    await el("aspect-ratio").selectOption("video");
    assert.ok(await el("lock-ratio").isHidden());
    assert.ok(await el("custom-ratio").isHidden());
    await el("width").fill("320");
    assert.equal(await el("height").inputValue(), "180");
    await el("aspect-ratio").selectOption("custom");
    assert.ok(await el("lock-ratio").isChecked());
    assert.equal(await el("ratio-width").inputValue(), "3");
    assert.equal(await el("ratio-height").inputValue(), "2");
    await el("lock-ratio").uncheck();
    await resetRatio.press("Enter");
    assert.equal(await el("aspect-ratio").inputValue(), "custom");
    assert.ok(await el("lock-ratio").isChecked());
    assert.equal(await el("ratio-width").inputValue(), "16");
    assert.equal(await el("ratio-height").inputValue(), "9");
    await el("height").fill("90");
    assert.equal(await el("width").inputValue(), "160");
    assert.equal(await rows.count(), 0);
    await el("lock-ratio").uncheck();
    await el("maximize-btn").click();
    await page.waitForFunction(() => document.querySelector("#video-input").readyState >= 2);
    assert.ok(await el("video-input").evaluate((v) => v.paused && v.currentTime < 0.01));
    await el("start-time").fill("2");
    await el("end-time").fill("4");
    await el("reset-start").click();
    assert.equal(await el("start-time").inputValue(), "0");
    assert.equal(await el("end-time").inputValue(), "4");
    await el("reset-end").click();
    assert.equal(await el("end-time").inputValue(), await el("end-time").getAttribute("max"));
    assert.match(await el("cmd").textContent(), /-ss 0 -i .* -t 8.00/);
    await el("cmd").dblclick();
    assert.ok(await page.evaluate(() => getSelection().toString().length > 0));
    assert.equal(await page.evaluate(() => window.copied), undefined);
    await el("copy").focus();
    await page.keyboard.press("Enter");
    await page.getByText("Command copied.", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.copied), await el("cmd").textContent());
    await el("width").fill("320");
    await el("height").fill("180");
    await el("start-time").fill("5.37");
    await el("end-time").fill("6.37");
    const result = await encode();
    assert.equal(result.name, "output cropped.mp4");
    assert.equal(result.streams[0].width, 320);
    assert.equal(result.streams[0].height, 180);
    assert.ok(Math.abs(Number(result.format.duration) - 1) < 0.1);
    assert.ok(result.streams.some((s) => s.codec_type === "audio"));
    await page.waitForFunction(() => document.querySelector(".export-row video").readyState >= 2);
    const previewSize = await newest.locator("video").boundingBox();
    assert.equal(previewSize.width, 320);
    assert.equal(previewSize.height, 180);
    await newest.locator(".share").click();
    assert.deepEqual(await page.evaluate(() => window.shared), ["output cropped.mp4"]);
    await checkAccessibility(page);
    // The same worker should retain exactly one source and no stale result.
    const active = page.workers().find((worker) => worker.url().endsWith("/ffmpeg-worker.js"));
    const checkFiles = async () => {
        const snapshot = await active.evaluate(async () => {
            const { ready } = await import("/ffmpeg-worker.js");
            const { FS } = await ready;
            return {
                inputs: FS.readdir("/input").filter((name) => !name.startsWith(".")),
                mounted: FS.lookupPath("/input/source").node.contents instanceof Blob,
                output: FS.readdir("/").includes("result.mp4"),
            };
        });
        assert.deepEqual(snapshot, { inputs: ["source"], mounted: true, output: false });
    };
    await checkFiles();
    // Exercise a partial last chunk and reuse of the scratch buffer without
    // making the browser test encode a multi-megabyte movie.
    const chunked = await active.evaluate(async () => {
        const { ready, readOutput } = await import("/ffmpeg-worker.js");
        const { FS } = await ready;
        const bytes = new Uint8Array(4 * 1024 * 1024 + 3);
        bytes[0] = 23;
        bytes.set([51, 52, 53], bytes.length - 3);
        FS.writeFile("result.mp4", bytes);
        const blob = readOutput(FS, "result.mp4");
        const output = new Uint8Array(await blob.arrayBuffer());
        return output.length === bytes.length && bytes.every((v, i) => output[i] === v);
    });
    assert.ok(chunked);
    await checkFiles();
    // Check actual decoded pixels, since a valid command can still be rounded
    // to the previous even offset by FFmpeg's default chroma subsampling.
    const firstFrame = (probe) =>
        execFileSync("ffmpeg", [
            "-v",
            "error",
            "-i",
            probe.format.filename,
            "-frames:v",
            "1",
            "-pix_fmt",
            "gray",
            "-f",
            "rawvideo",
            "pipe:1",
        ]);
    await el("x").fill("1");
    const shifted = await encode();
    assert.ok(!firstFrame(result).equals(firstFrame(shifted)));
    await el("x").fill("0");
    await el("remove-audio").check();
    await el("scale").fill("0.5");
    const muted = await encode();
    assert.equal(muted.streams[0].width, 160);
    assert.equal(muted.streams.length, 1);
    await checkFiles();
    assert.match(await newest.locator(".filename").textContent(), /^Export 3/);
    assert.match(await rows.last().locator(".filename").textContent(), /^Export 1/);
    assert.ok(await rows.last().locator("video").isHidden());
    await rows.last().locator(".toggle").click();
    await page.waitForFunction(
        () => [...document.querySelectorAll(".export-row video")].at(-1).videoWidth === 320,
    );
    assert.ok(await rows.last().locator("video").isVisible());
    await rows.last().locator(".toggle").click();
    assert.ok(await rows.last().locator("video").isHidden());
    await el("maximize-btn").click();
    await el("scale").fill("0.2");
    await el("minimize-btn").click();
    assert.ok(await el("crop-btn").isDisabled());
    assert.match(await el("validation").textContent(), /Output/);
    await el("scale").fill("1");
    await el("area").focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Control+Alt+ArrowRight");
    assert.equal(await el("y").inputValue(), "1");
    assert.equal(await el("width").inputValue(), "321");
    await el("preview").click();
    assert.ok(await el("area").isHidden());
    await el("preview").click();
    await el("input").setInputFiles({
        name: "invalid.mp4",
        mimeType: "video/mp4",
        buffer: Buffer.from("invalid"),
    });
    await page.getByText(/Could not open/).waitFor();
    assert.ok(await el("editor").isHidden());
    assert.equal(await rows.count(), 3);

    const buffer = await readFile(clip);
    await el("input").evaluate((input, base64) => {
        const dataTransfer = new DataTransfer();
        const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
        dataTransfer.items.add(new File([bytes], "drop.mp4", { type: "video/mp4" }));
        input.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
    }, buffer.toString("base64"));
    await el("editor").waitFor();
    assert.match(await el("file-title").textContent(), /drop.mp4/);
    await el("maximize-btn").click();
    await page.evaluate(() => {
        document.querySelector("#crop-btn").click();
        document.querySelector("#cancel").click();
    });
    assert.equal(await el("status").textContent(), "Export canceled.");
    await el("crop-btn").click();
    await page.locator('progress[title="Exporting video…"]').waitFor();
    assert.equal((await el("status").boundingBox()).width, 1);
    await el("cancel").click();
    assert.equal(await el("status").textContent(), "Export canceled.");
    assert.equal(await rows.count(), 3);
    await el("crop-btn").click();
    await page.locator('progress[title="Exporting video…"]').waitFor();
    const longName = "a".repeat(90) + ".mov";
    await pick({ name: longName, mimeType: "video/quicktime", buffer });
    await el("cmd").getByText(longName, { exact: false }).waitFor();
    assert.equal(await rows.count(), 3);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    const fitted = await el("bounds").boundingBox();
    assert.ok(fitted.width < 390);
    await el("zoom").click();
    assert.equal((await el("bounds").boundingBox()).width, 640);
    await el("zoom").click();
    await el("area").scrollIntoViewIfNeeded();
    const rect = await el("area").boundingBox();
    const x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + fitted.width / 4, y + fitted.height / 4);
    await page.mouse.up();
    assert.ok(Math.abs(Number(await el("x").inputValue()) - 160) < 3);
    assert.ok(Math.abs(Number(await el("y").inputValue()) - 90) < 3);
    const handle = await el("area").locator("#bottom-right").boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(
        handle.x + handle.width / 2 + fitted.width / 10,
        handle.y + handle.height / 2 + fitted.height / 10,
    );
    await page.mouse.up();
    assert.ok(Math.abs(Number(await el("width").inputValue()) - 277) <= 2);
    assert.ok(Math.abs(Number(await el("height").inputValue()) - 156) <= 2);
    await el("width").fill("213");
    await el("height").fill("120");
    await el("area").scrollIntoViewIfNeeded();
    const touch = await context.newCDPSession(page);
    const touchStart = async () => {
        const r = await el("area").boundingBox();
        const point = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ ...point, x: point.x + 20 }],
        });
    };
    await touchStart();
    await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await touchStart();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok(Number(await el("x").inputValue()) > 180);
    await el("end-time").fill("1");
    const replacement = await encode();
    assert.equal(replacement.name, "a".repeat(90) + " cropped.mp4");
    assert.equal(replacement.streams[0].width, 212);
    assert.equal(replacement.streams[0].sample_aspect_ratio, "1:1");
    await newest.locator(".share").click();
    assert.equal(await page.evaluate(() => window.shared.at(-1)), replacement.name);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    // Multiple pending exports share one unload warning. Downloading or
    // deleting a different row must not silence it.
    await el("remove-audio").uncheck();
    await el("maximize-btn").click();
    await createExport();
    const scaled = await newest.locator("video").boundingBox();
    assert.ok(scaled.width < 390 && scaled.width > 300);
    assert.ok(Math.abs(scaled.width / scaled.height - 640 / 360) < 0.02);
    await el("minimize-btn").click();
    await createExport();
    assert.equal(await rows.locator(".unsaved:visible").count(), 2);
    await page.evaluate(() => (window.shareFailure = "AbortError"));
    await newest.locator(".share").click();
    assert.ok(await newest.locator(".unsaved").isVisible());
    assert.equal(await newest.locator("[role=alert]").textContent(), "");
    await page.evaluate(() => (window.shareFailure = "NotAllowedError"));
    await newest.locator(".share").click();
    assert.ok(await newest.locator(".unsaved").isVisible());
    assert.match(await newest.locator("[role=alert]").textContent(), /Could not share/);
    await page.evaluate(() => (window.shareFailure = null));
    const dialogs = [];
    let accept = false;
    page.on("dialog", async (dialog) => {
        dialogs.push(dialog.type());
        if (accept) await dialog.accept();
        else await dialog.dismiss();
    });
    const closing = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    await closing;
    assert.deepEqual(dialogs, ["beforeunload"]);
    await newest.locator(".delete").click();
    assert.equal(await rows.count(), 6);
    assert.deepEqual(dialogs, ["beforeunload", "confirm"]);
    const deletedURL = await newest.locator(".download").getAttribute("href");
    accept = true;
    await newest.locator(".delete").click();
    assert.equal(await rows.count(), 5);
    assert.notEqual(await newest.locator(".download").getAttribute("href"), deletedURL);
    assert.deepEqual(dialogs, ["beforeunload", "confirm", "confirm"]);
    const shouldWarn = () =>
        page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    assert.ok(await shouldWarn());
    await newest.locator(".share").click();
    assert.ok(await newest.locator(".unsaved").isHidden());
    assert.ok(!(await shouldWarn()));
    await newest.locator(".delete").click();
    assert.equal(await rows.count(), 4);
    assert.equal(dialogs.length, 3);
    await createExport();
    await createExport();
    await rows.nth(1).locator(".share").click();
    assert.ok(await rows.nth(1).locator(".unsaved").isHidden());
    assert.ok(await shouldWarn());
    await Promise.all([page.waitForEvent("download"), newest.locator(".download").click()]);
    assert.ok(!(await shouldWarn()));
    await newest.locator(".delete").click();
    await newest.locator(".delete").click();
    assert.equal(dialogs.length, 3);
    await checkAccessibility(page);
    // Force a real worker update with one missing app asset. The engine is
    // unchanged and the original version must remain available for offline use.
    assert.equal(state.wasmRequests, 1);
    state.failUpdate = true;
    const update = await updateWorker(page);
    assert.equal(update, "redundant");
    assert.equal(state.wasmRequests, 1);
    // Stop serving files as well as switching Chrome offline.
    server.close();
    server.closeAllConnections();
    await context.setOffline(true);
    await page.reload();
    await page.getByText("Ready offline", { exact: true }).waitFor();

    // Exercise worker restarts with no network available. Advance only the
    // page's timer, leaving FFmpeg in its real dedicated worker.
    await page.clock.install();
    const encoder = () => page.workers().find((w) => w.url().endsWith("/ffmpeg-worker.js"));
    const setHidden = (hidden) =>
        page.evaluate((value) => {
            Object.defineProperty(document, "hidden", { configurable: true, value });
            document.dispatchEvent(new Event("visibilitychange"));
        }, hidden);
    const prepared = page.waitForEvent("worker", (w) => w.url().endsWith("/ffmpeg-worker.js"));
    await pick();
    const preloaded = await prepared;
    await Promise.all([preloaded.waitForEvent("close"), page.clock.fastForward(60_000)]);
    assert.equal(encoder(), undefined);

    await el("end-time").fill("1");
    assert.equal((await encode()).streams[0].width, 212);
    assert.deepEqual(dialogs, ["beforeunload", "confirm", "confirm"]);
    assert.equal(await rows.count(), 1);
    const warm = encoder();
    await page.clock.fastForward(45_000);
    assert.equal(encoder(), warm);
    await createExport();
    await page.clock.fastForward(20_000);
    assert.equal(encoder(), warm, "The previous idle deadline must not stop a reused worker");
    await Promise.all([warm.waitForEvent("close"), page.clock.fastForward(40_000)]);
    assert.equal(encoder(), undefined);
    assert.equal(await rows.count(), 2);

    await createExport();
    await Promise.all([encoder().waitForEvent("close"), setHidden(true)]);
    assert.equal(encoder(), undefined);
    await setHidden(false);
    assert.equal(encoder(), undefined, "Returning to the tab should not start a worker");

    // Hide the tab in the same task as submission so even a fast export is active.
    const started = page.waitForEvent("worker", (w) => w.url().endsWith("/ffmpeg-worker.js"));
    await page.evaluate(() => {
        document.querySelector("#settings").requestSubmit();
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
    });
    const background = await started;
    await background.waitForEvent("close");
    assert.equal(await rows.count(), 4, "A hidden export must finish before cleanup");
    assert.equal(await el("export-error").textContent(), "");
    await setHidden(false);
    // Distinct colors and a tone in just one half let us verify the actual
    // trimmed video and audio order, rather than only inspecting filter strings.
    const colors = join(dir, "colors.mp4");
    execFileSync("ffmpeg", [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=gray:s=320x180:r=24:d=4,drawbox=color=black:t=fill:enable='between(t,1,2)',drawbox=color=white:t=fill:enable='gte(t,2)*lt(t,3)'",
        "-f",
        "lavfi",
        "-i",
        "sine=d=4,volume=0:enable='lt(t,2)'",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        colors,
    ]);
    await pick(colors);
    await el("aspect-ratio").selectOption("9:16");
    await el("maximize-btn").click();
    await el("start-time").fill("1");
    await el("end-time").fill("3");
    await el("reverse").check();
    await el("speed").selectOption("custom");
    await el("custom-speed").fill("0");
    assert.ok(await el("crop-btn").isDisabled());
    await el("custom-speed").fill("1.6");
    assert.match(await el("out-dim").textContent(), /00:01.25/);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await checkAccessibility(page);
    const reversed = await encode();
    const checkDuration = (probe, seconds) => {
        for (const stream of probe.streams)
            assert.ok(
                Math.abs(Number(stream.duration) - seconds) < 0.1,
                stream.codec_type + " duration " + stream.duration,
            );
    };
    checkDuration(reversed, 1.25);
    assert.equal(reversed.streams.length, 2);
    assert.ok(firstFrame(reversed)[0] > 230);
    const decoded = (args) =>
        execFileSync("ffmpeg", ["-v", "error", "-i", reversed.format.filename, ...args, "pipe:1"]);
    const last = decoded(["-ss", "1", "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo"]);
    assert.ok(last[0] < 20);
    const samples = decoded(["-vn", "-ar", "8000", "-f", "s16le"]);
    assert.ok(samples.subarray(3200, 6400).some((v) => v > 0));
    assert.ok(samples.subarray(14400, 17600).every((v) => v === 0));
    await el("reverse").uncheck();
    await el("speed").selectOption("0.25");
    checkDuration(await encode(), 8);
    await el("remove-audio").check();
    await el("reverse").check();
    await el("speed").selectOption("4");
    const fast = await encode();
    assert.equal(fast.streams.length, 1);
    checkDuration(fast, 0.5);
    const fallback = page.waitForEvent("worker", (w) => w.url().endsWith("/ffmpeg-worker.js"));
    await pick({
        name: "silent.mp4",
        mimeType: "video/mp4",
        buffer: await readFile(fast.format.filename),
    });
    // Exercise the full-file fallback in a worker without synchronous Blob reads.
    const fallbackWorker = await fallback;
    await fallbackWorker.evaluate(() => {
        Object.defineProperty(self, "FileReaderSync", { value: undefined });
    });
    assert.equal(await el("speed").inputValue(), "1");
    assert.ok(!(await el("reverse").isChecked()));
    assert.equal(await el("aspect-ratio").inputValue(), "custom");
    assert.ok(await el("lock-ratio").isVisible());
    assert.ok(!(await el("lock-ratio").isChecked()));
    assert.equal(
        await el("video-ratio").textContent(),
        `Video ratio (${await el("ratio-width").inputValue()}:${await el("ratio-height").inputValue()})`,
    );
    await el("maximize-btn").click();
    await el("remove-audio").uncheck();
    await el("reverse").check();
    await el("speed").selectOption("0.5");
    const silent = await encode();
    assert.equal(silent.streams.length, 1);
    checkDuration(silent, Number(fast.streams[0].duration) * 2);
    while (await rows.count()) await newest.locator(".delete").click();
    assert.ok(await el("result").isHidden());
    await setHidden(true);
    await setHidden(false);
    // A failed command must reject and discard the engine. Retry offline
    // with the same processor to verify a fresh mount and valid result.
    const recovered = await page.evaluate(async () => {
        const { VideoProcessor } = await import("/ffmpeg-service.mjs");
        const processor = new VideoProcessor();
        const file = await fetch(document.querySelector("#video-input").src).then((r) => r.blob());
        const params = {
            box: { x: 0, y: 0, width: 80, height: 80 },
            time: { start: 0, end: 0.4 },
            transform: { scale: 1, removeAudio: true },
        };
        try {
            const error = await processor
                .run(new Blob(["invalid"]), params, () => {})
                .then(
                    () => "",
                    (reason) => reason.message,
                );
            const output = await processor.run(file, params, () => {});
            return { error, size: output.size };
        } finally {
            processor.dispose();
        }
    });
    assert.match(recovered.error, /FFmpeg exited with code/);
    assert.ok(recovered.size > 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(remote, []);
});

test(
    "a core-only upgrade preserves the active cache until the last tab closes",
    { timeout: 30000 },
    async (t) => {
        const { url, server, state } = await serve(t);
        state.previousCore = true;
        const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
        t.after(() => browser.close());
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.goto(url);
        await page.getByText("Ready offline", { exact: true }).waitFor();
        const old = "videocrop-core-819b0025bd493c22";
        const keys = await page.evaluate(() => caches.keys());
        assert.ok(keys.includes(old));
        state.previousCore = false;
        assert.equal(await updateWorker(page), "installed");
        const pending = await page.evaluate(() => caches.keys());
        assert.equal(pending.length, keys.length + 1);
        assert.ok(keys.every((key) => pending.includes(key)));
        assert.equal(state.wasmRequests, 2);
        await page.close();
        const next = await context.newPage();
        await next.goto(url);
        await next.getByText("Ready offline", { exact: true }).waitFor();
        await next.waitForFunction(async (key) => !(await caches.keys()).includes(key), old);
        server.close();
        server.closeAllConnections();
        await context.setOffline(true);
        await next.reload();
        await next.getByText("Ready offline", { exact: true }).waitFor();
        for (const name of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
            const actual = await next.evaluate(async (name) => {
                const data = await (await fetch("/ffmpeg-core/" + name)).arrayBuffer();
                return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
            }, name);
            const expected = createHash("sha256")
                .update(await readFile("public/ffmpeg-core/" + name))
                .digest();
            assert.deepEqual(actual, [...expected]);
        }
    },
);
