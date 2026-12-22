/**
 * The sketch text the Tutor's planning and prompts read: the entry file, then each header of the project
 * after a line that names its file. Composing and splitting live together so the format has one owner.
 */
export interface TutorSketchHeader {
  readonly name: string;
  readonly content: string;
}

const HEADER_MARK = /\n\n\/\/ ---- Datei ([^\n]+) ----\n/;

export function composeTutorSketchText(code: string, headers: readonly TutorSketchHeader[] = []): string {
  return [code, ...headers.map(({ name, content }) => `\n// ---- Datei ${name} ----\n${content}`)].join("\n");
}

/** The files of a composed sketch text: the entry file's code and each header by its name. */
export function splitTutorSketchText(text: string): { readonly code: string; readonly headers: Readonly<Record<string, string>> } {
  // A capturing split alternates: code, name, content, name, content …
  const [code, ...parts] = text.split(new RegExp(HEADER_MARK.source));
  const headers: Record<string, string> = {};
  for (let index = 0; index + 1 < parts.length; index += 2) headers[parts[index]] = parts[index + 1];
  return { code, headers };
}
