// eslint.config.js
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import unicorn from "eslint-plugin-unicorn";
import reactHooks from "eslint-plugin-react-hooks";
import uiClassnameLayoutOnly from "./scripts/eslint-rules/ui-classname-layout-only.mjs";
import uiNativeControls from "./scripts/eslint-rules/ui-native-controls.mjs";
import noRawColors from "./scripts/eslint-rules/no-raw-colors.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

// The project's own lint rules (scripts/eslint-rules), registered once and enabled per file group below.
const unosim = {
  rules: {
    "ui-classname-layout-only": uiClassnameLayoutOnly,
    "ui-native-controls": uiNativeControls,
    "no-raw-colors": noRawColors,
  },
};

export default [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "coverage/**",
      "public/**",
      "build/**",
      "test-results/**",
      "playwright-report/**",
      "*.min.js",
      "*.min.css",
      "temp/**",
      // Gitignored local review evidence, outside the TypeScript projects.
      "local-temp/**",
      // Gitignored local Tutor review exports and the scripts written next to them.
      "tutor_reviews/**",
      // Local output of npm run test:tutor-quality (gitignored, holds frozen harness copies).
      ".tutor-quality-output/**",
      "*.sqlite",
      "*.db",
      ".vscode/**",
      ".idea/**",
      ".DS_Store",
      "*.swp",
      "*.swo",
      "*~",
      ".env",
      ".env.local",
      ".env.*.local",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.eslint.json"],
        tsconfigRootDir: __dirname,
      },
      ecmaVersion: "latest",
      sourceType: "module",
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      unicorn,
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
      }],
      "@typescript-eslint/prefer-readonly": "error",
      "unicorn/prefer-number-properties": "error",
      "unicorn/prefer-at": "error",
      "unicorn/prefer-string-slice": "error",
      "unicorn/prefer-node-protocol": "error",
      "unicorn/prefer-string-raw": "error",
    },
  },
  {
    // Application code: no untyped any. Tests, E2E specs and the deployment scripts still hold
    // about 400 uses (mostly mocks and loose JSON) and follow in later steps (QA-ESLINT).
    files: ["client/src/**/*.{ts,tsx}", "server/**/*.ts", "tools/**/*.ts", "shared/**/*.ts", "packages/avr-emulator/src/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // Production code: no function above 20 independent paths. Sonar limits the cognitive complexity
    // (S3776) but does not count `?.`, `??` and default parameters, so this limit is a second one.
    files: [
      "client/src/**/*.{ts,tsx}", "server/**/*.ts", "shared/**/*.ts", "tools/**/*.ts", "scripts/**/*.ts",
      "packages/avr-emulator/src/**/*.ts",
    ],
    rules: {
      complexity: ["error", 20],
    },
  },
  {
    // File names in the client are kebab-case; identifiers stay camelCase/PascalCase (docs/TESTING_STANDARDS.md).
    files: ["client/src/**/*.{ts,tsx}"],
    plugins: { unicorn },
    rules: {
      "unicorn/filename-case": ["error", { case: "kebabCase" }],
    },
  },
  {
    // Components from components/ui own their appearance and states; call sites pass layout
    // classes and named variants only (docs/adr/0011-ui-components-own-appearance-and-state.md).
    files: ["client/src/**/*.tsx"],
    ignores: ["client/src/components/ui/**"],
    plugins: { unosim },
    rules: {
      "unosim/ui-classname-layout-only": "error",
      "unosim/ui-native-controls": "error",
    },
  },
  {
    // Feature code takes its colors from role tokens, never from the raw palette (ADR 0011, rule 6).
    files: ["client/src/**/*.{ts,tsx}"],
    ignores: ["client/src/components/ui/**"],
    plugins: { unosim },
    rules: {
      "unosim/no-raw-colors": "error",
    },
  },
  {
    // Hooks only run where React renders: the client and its component tests.
    files: ["client/src/**/*.{ts,tsx}", "tests/client/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    // Schemas import z from shared/zod.ts: zod/mini with the English messages. A direct import of
    // classic "zod" would put the whole library back on the client's initial load path.
    files: ["**/*.ts", "**/*.tsx"],
    ignores: ["shared/zod.ts", "packages/avr-emulator/**"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "zod", message: "Import { z } from @shared/zod (zod/mini with the English messages)." }],
        patterns: [{ regex: "^zod/", message: "Import { z } from @shared/zod (zod/mini with the English messages)." }],
      }],
    },
  },
  {
    // The emulation core describes hardware only and must stay usable without
    // UnoSim (plan 4.3): no imports from client/, server/ or shared/.
    files: ["packages/avr-emulator/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["@/*", "@shared/*"], message: "@unosim/avr-emulator must not import UnoSim code." },
          { group: ["**/client/**", "**/server/**", "**/shared/**"], message: "@unosim/avr-emulator must not import UnoSim code." },
        ],
      }],
    },
  },
];
