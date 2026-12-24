import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { packageName, release } from "./release.mjs";

const [directory, version, output] = process.argv.slice(2);
const { archive } = release(version);
const manifest = {
    name: packageName,
    version,
    private: true,
    type: "module",
    license: "GPL-2.0-or-later",
};
await writeFile(join(directory, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
await mkdir(output, { recursive: true });
execFileSync("npm", ["pack", directory, "--pack-destination", output, "--ignore-scripts"], {
    stdio: "inherit",
});
const digest = createHash("sha256")
    .update(await readFile(join(output, archive)))
    .digest("hex");
await writeFile(join(output, "SHA256SUMS"), digest + "  " + archive + "\n");
