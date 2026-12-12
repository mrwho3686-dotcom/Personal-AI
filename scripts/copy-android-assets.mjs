import { cp, mkdir, rm } from "node:fs/promises";

const source = new URL("../dist/", import.meta.url);
const target = new URL("../android/app/src/main/assets/public/", import.meta.url);
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });
console.log("Copied the production web build into the Android app assets.");
