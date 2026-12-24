import { execFileSync } from "node:child_process";
import { packageName, release } from "./release.mjs";

const { url } = release(process.argv[2]);
execFileSync(
    "npm",
    [
        "install",
        "--save-dev",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        packageName + "@" + url,
    ],
    { stdio: "inherit" },
);
