import { describe, expect, it } from "vitest";
import { existingNames, sketchFolder, writeFiles } from "@/lib/save-sketch-folder";
import { fakeDirectory } from "../helpers/fake-directory";

const files = [
  { name: "Blink.ino", content: "main" },
  { name: "pins.h", content: "pins" },
];

describe("sketchFolder", () => {
  it("creates the sketch folder inside the chosen folder", async () => {
    const fake = fakeDirectory("Sketchbook");
    await writeFiles(await sketchFolder(fake.handle, "Blink"), files);
    expect(fake.snapshot()).toEqual({ "Blink/Blink.ino": "main", "Blink/pins.h": "pins" });
  });

  it("writes straight into a chosen folder that is named like the sketch", async () => {
    const fake = fakeDirectory("Blink");
    await writeFiles(await sketchFolder(fake.handle, "Blink"), files);
    expect(fake.snapshot()).toEqual({ "Blink.ino": "main", "pins.h": "pins" });
  });
});

describe("existingNames", () => {
  it("lists only files that exist, not a folder of the same name", async () => {
    const fake = fakeDirectory("Blink", { "Blink.ino": "old", "pins.h/inner.txt": "x" });
    expect(await existingNames(fake.handle, ["Blink.ino", "pins.h", "utils.h"])).toEqual(["Blink.ino"]);
  });
});

describe("writeFiles", () => {
  it("replaces content and keeps other files", async () => {
    const fake = fakeDirectory("Blink", { "Blink.ino": "old", "gone.h": "kept" });
    await writeFiles(fake.handle, files);
    expect(fake.snapshot()).toEqual({ "Blink.ino": "main", "pins.h": "pins", "gone.h": "kept" });
  });
});
