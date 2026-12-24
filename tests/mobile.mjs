import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium, devices, webkit } from "playwright-core";
import { serve } from "./server.mjs";

for (const [profile, engine] of [
    ["iPhone 13", webkit],
    ["Pixel 7", chromium],
]) {
    test(profile + " touch editing and offline export", { timeout: 60000 }, async (t) => {
        const { url, server, state } = await serve(t);
        const browser = await engine.launch(
            engine === chromium ? { channel: process.env.CHROME_CHANNEL || "chrome" } : {},
        );
        t.after(() => browser.close());
        const context = await browser.newContext(devices[profile]);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const ready = page.getByText("Ready offline", { exact: true });
        await page.goto(url);
        await ready.waitFor();
        assert.equal(state.wasmRequests, 1);
        server.close();
        server.closeAllConnections();
        // WebKit's offline emulation can block even service-worker navigations.
        // Both browsers have to reload from Cache Storage with the server stopped.
        if (engine === chromium) await context.setOffline(true);
        await page.reload();
        await ready.waitFor();
        assert.ok(
            await page.evaluate(
                () => window.crossOriginIsolated && typeof SharedArrayBuffer === "function",
            ),
        );
        const buffer = execFileSync("ffmpeg", [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x240:rate=24",
            "-f",
            "lavfi",
            "-i",
            "sine",
            "-t",
            "2",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-movflags",
            "frag_keyframe+empty_moov",
            "-f",
            "mp4",
            "pipe:1",
        ]);
        await page
            .locator("#input")
            .setInputFiles({ name: "mobile.mp4", mimeType: "video/mp4", buffer });
        await page.locator("#editor").waitFor();
        const video = page.locator("#video-input");
        assert.ok(await video.evaluate((v) => v.paused && v.videoWidth === 320));
        await page.locator("#ratio-width").fill("2");
        await page.locator("#reset-ratio").tap();
        assert.equal(await page.locator("#ratio-width").inputValue(), "4");
        assert.equal(await page.locator("#ratio-height").inputValue(), "3");
        assert.ok(await page.locator("#lock-ratio").isChecked());
        await page.locator("#aspect-ratio").selectOption("video");
        assert.ok(await page.locator("#lock-ratio").isHidden());
        assert.ok(await page.locator("#reset-ratio").isHidden());
        await page.locator("#maximize-btn").tap();
        assert.equal(await page.locator("#width").inputValue(), "320");
        assert.equal(await page.locator("#height").inputValue(), "240");
        await page.locator("#aspect-ratio").selectOption("1:1");
        await page.locator("#maximize-btn").tap();
        await page.locator("#reverse").tap();
        assert.ok(await page.locator("#reverse").isChecked());
        await page.locator("#speed").selectOption("2");
        await page.locator("#crop-btn").tap();
        await page.waitForFunction(
            () =>
                document.querySelector(".export-row") ||
                document.querySelector("#export-error").textContent,
        );
        assert.equal(await page.locator("#export-error").textContent(), "");
        const preview = page.locator(".export-row video");
        const result = await preview.evaluate((v) => [v.videoWidth, v.videoHeight, v.duration]);
        assert.deepEqual(result.slice(0, 2), [240, 240]);
        assert.ok(Math.abs(result[2] - 1) < 0.15, String(result));
        await page.locator(".export-row .toggle").tap();
        assert.ok(await preview.isHidden());
        await page.locator(".export-row .toggle").tap();
        assert.ok(await preview.isVisible());
        assert.deepEqual(errors, []);
    });
}
