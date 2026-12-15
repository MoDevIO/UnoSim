export type ProjectFile = { name: string; content: string };

const MAX_NAME_LENGTH = 63;

/** The sketch name the Arduino IDE accepts, from the name of the main tab (`.ino` stripped). */
export function sketchNameOf(mainTabName: string): string {
  const stem = mainTabName.endsWith(".ino") ? mainTabName.slice(0, -".ino".length) : mainTabName;
  let name = stem.replaceAll(/[^A-Za-z0-9_.-]/g, "_");
  if (name === "") return "sketch";
  if (!/^[A-Za-z0-9]/.test(name)) name = `sketch_${name}`;
  return name.slice(0, MAX_NAME_LENGTH);
}

export type ProjectFiles =
  | { sketchName: string; files: ProjectFile[]; renamed: boolean }
  | { error: string };

/** The files to save: the main tab as `<sketchName>.ino`, then the other tabs unchanged. */
export function projectFiles(tabs: readonly ProjectFile[]): ProjectFiles {
  const [main, ...rest] = tabs;
  if (!main) return { error: "There are no files in the project." };
  const sketchName = sketchNameOf(main.name);
  const mainName = `${sketchName}.ino`;
  const files = [{ name: mainName, content: main.content }, ...rest.map(({ name, content }) => ({ name, content }))];
  const seen = new Set<string>();
  for (const { name } of files) {
    if (seen.has(name)) return { error: `A file named ${name} already exists in the project.` };
    seen.add(name);
  }
  return { sketchName, files, renamed: mainName !== main.name };
}
