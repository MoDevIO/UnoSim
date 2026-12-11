import { DEBUG_MODE_SETTING, useSetting, writeSetting } from "@/lib/settings-store";

const setDebugMode = (value: boolean) => writeSetting(DEBUG_MODE_SETTING, value);

/** The debug mode of the settings store, with a setter that persists and announces the change. */
export const useDebugMode = () => ({
  debugMode: useSetting(DEBUG_MODE_SETTING),
  setDebugMode,
});
