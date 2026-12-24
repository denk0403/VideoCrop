import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [directory, upstreamVersion] = process.argv.slice(2);
const hash = createHash("sha256");
for (const name of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
    hash.update(await readFile(join(directory, name)));
}
// Give different binaries from the same upstream release distinct npm identities.
const manifest = {
    name: "@videocrop/ffmpeg-core-mt",
    version: upstreamVersion + "-videocrop.b" + hash.digest("hex").slice(0, 16),
    private: true,
    type: "module",
    license: "GPL-2.0-or-later",
};
await writeFile(join(directory, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
await mkdir("vendor", { recursive: true });
const archive = execFileSync(
    "npm",
    ["pack", directory, "--pack-destination", "vendor", "--ignore-scripts", "--silent"],
    { encoding: "utf8" },
).trim();
execFileSync(
    "npm",
    [
        "install",
        "--save-dev",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "file:vendor/" + archive,
    ],
    { stdio: "inherit" },
);
console.log("Installed vendor/" + archive);
