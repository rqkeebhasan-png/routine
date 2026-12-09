import { mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";

const outputDirectory = resolve("www");
await mkdir(outputDirectory, { recursive: true });
await copyFile(resolve("index.html"), resolve(outputDirectory, "index.html"));
await copyFile(resolve("custom-timer.html"), resolve(outputDirectory, "custom-timer.html"));
await copyFile(resolve("styles.css"), resolve(outputDirectory, "styles.css"));
