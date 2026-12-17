/**
 * "New Sketch" as the Arduino IDE 2 opens it: one file named after the day, holding the empty setup()
 * and loop() of the IDE template. UnoSim's start sketch stays as it is; only this command uses the template.
 */

/** The sketch the Arduino IDE 2 creates, character for character. */
export const NEW_SKETCH_TEMPLATE = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;
const SUFFIXES = "abcdefghijklmnopqrstuvwxyz";

/**
 * `sketch_dec17a.ino` for 17 December, in local time like the IDE. The letter moves on past the names
 * already open, so a second new sketch of the day is not mistaken for the first one.
 */
export function newSketchName(date: Date, openNames: readonly string[] = []): string {
  const stem = `sketch_${MONTHS[date.getMonth()]}${date.getDate()}`;
  const taken = new Set(openNames);
  for (const suffix of SUFFIXES) {
    const name = `${stem}${suffix}.ino`;
    if (!taken.has(name)) return name;
  }
  // All 26 letters are open at once: the IDE would refuse here; UnoSim reuses the last one.
  return `${stem}z.ino`;
}

export function createNewSketch(date: Date, openNames: readonly string[] = []): { name: string; content: string } {
  return { name: newSketchName(date, openNames), content: NEW_SKETCH_TEMPLATE };
}
