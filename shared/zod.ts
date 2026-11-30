/**
 * The one Zod import of the application: zod/mini, which the client bundle can tree-shake (classic Zod
 * put about 90 kB on the initial load path). Classic Zod loads the English messages by itself; zod/mini
 * does not, so this module does, and every schema reports the same messages as before.
 */
import * as z from "zod/mini";

z.config(z.locales.en());

export { z };
