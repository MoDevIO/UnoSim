import { formatCode } from "@/lib/editor/format-code";
import { arduinoLanguageConfiguration } from "@/lib/editor/arduino-language-configuration";
import { useEffect, useRef } from "react";
import { useEventCallback } from "@/hooks/use-event-callback";
// Import the editor API directly; the package root pulls every Monaco language.
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { Logger } from "@shared/logger";
import { testHooksEnabled } from "@/lib/test-hooks";

const logger = new Logger("CodeEditor");

/**
 * Find the location of `void functionName()` in source lines.
 * Returns 1-indexed startLine and openBraceLine, or -1 if not found.
 */
function findFunctionInLines(
  lines: string[],
  functionName: string,
): { startLine: number; openBraceLine: number } {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(`void ${functionName}()`)) {
      const startLine = i + 1;
      let openBraceLine = startLine;
      for (let j = i; j < Math.min(i + 3, lines.length); j++) {
        if (lines[j].includes("{")) {
          openBraceLine = j + 1;
          break;
        }
      }
      return { startLine, openBraceLine };
    }
  }
  return { startLine: -1, openBraceLine: -1 };
}

/** Intentional no-op error handler - avoids anonymous function nesting in .catch() (S2004). */
const _ignoreErr = () => {};

function insertSuggestionAtLine(
  editor: monaco.editor.IStandaloneCodeEditor,
  model: monaco.editor.ITextModel,
  insertLine: number,
  text: string,
) {
  const indent = "  ";
  const range = {
    startLineNumber: insertLine,
    startColumn: model.getLineMaxColumn(insertLine),
    endLineNumber: insertLine,
    endColumn: model.getLineMaxColumn(insertLine),
  };

  editor.executeEdits("insertSuggestion", [{ range, text: "\n" + indent + text }]);
  editor.setPosition({
    lineNumber: insertLine + 1,
    column: indent.length + text.length + 1,
  });
  editor.revealPositionInCenter({
    lineNumber: insertLine + 1,
    column: 1,
  });
}

/**
 * Insert text at a specific line or at the current cursor position when line is undefined.
 * Extracted from CodeEditor.insertTextAtLine to reduce Cognitive Complexity (S3776).
 */
function insertTextAtLineInEditor(
  editor: monaco.editor.IStandaloneCodeEditor,
  model: monaco.editor.ITextModel,
  line: number | undefined,
  text: string,
): void {
  if (line === undefined) {
    const pos = editor.getPosition();
    if (!pos) return;
    const endOfLine = model.getLineMaxColumn(pos.lineNumber);
    const range = {
      startLineNumber: pos.lineNumber,
      startColumn: endOfLine,
      endLineNumber: pos.lineNumber,
      endColumn: endOfLine,
    };
    editor.executeEdits("insertSuggestion", [{ range, text: "\n" + text }]);
    editor.setPosition({ lineNumber: pos.lineNumber + 1, column: text.length + 1 });
    editor.revealPositionInCenter({ lineNumber: pos.lineNumber + 1, column: 1 });
    return;
  }
  const targetLine = Math.min(Math.max(1, Math.floor(line)), model.getLineCount());
  const endOfLine = model.getLineMaxColumn(targetLine);
  const range = {
    startLineNumber: targetLine,
    startColumn: endOfLine,
    endLineNumber: targetLine,
    endColumn: endOfLine,
  };
  editor.executeEdits("insertSuggestion", [{ range, text: "\n" + text }]);
  editor.setPosition({ lineNumber: targetLine + 1, column: text.length + 1 });
  editor.revealPositionInCenter({ lineNumber: targetLine + 1, column: 1 });
}

/**
 * Determine where to insert a suggestion: inside setup() or loop(),
 * or at the current cursor if neither function is found.
 * Extracted to reduce Cognitive Complexity of insertSuggestionSmartly (S3776).
 */
function resolveSmartInsertLine(
  editor: monaco.editor.IStandaloneCodeEditor,
  model: monaco.editor.ITextModel,
  text: string,
): number {
  const lines = model.getValue().split("\n");
  const isSetupSuggestion =
    text.includes("Serial.begin") ||
    text.includes("pinMode") ||
    text.includes("void setup");
  const targetFunctionName = isSetupSuggestion ? "setup" : "loop";
  const { startLine: functionStartLine, openBraceLine: functionOpenBraceIndex } =
    findFunctionInLines(lines, targetFunctionName);
  if (functionStartLine === -1) {
    return editor.getPosition()?.lineNumber ?? 1;
  }
  return functionOpenBraceIndex > 0 ? functionOpenBraceIndex : functionStartLine;
}

/**
 * Handle paste action with clipboard read and insert.
 * Extracted to reduce nesting depth in paste callback (S2004).
 */
async function handlePasteAction(
  editor: monaco.editor.IStandaloneCodeEditor,
  model: monaco.editor.ITextModel | null,
  sel: ReturnType<typeof editor.getSelection> | null,
): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return;
    
    if (model && sel && !sel.isEmpty()) {
      editor.executeEdits("paste", [{ range: sel, text }]);
      return;
    }
    
    const pos = editor.getPosition();
    if (pos) {
      const range = {
        startLineNumber: pos.lineNumber,
        startColumn: pos.column,
        endLineNumber: pos.lineNumber,
        endColumn: pos.column,
      };
      editor.executeEdits("paste", [{ range, text }]);
    }
  } catch {
    // ignore clipboard read errors
  }
}


interface CodeEditorAPI {
  getValue: () => string;
  undo?: () => void;
  redo?: () => void;
  find?: () => void;
  selectAll?: () => void;
  copy?: () => void;
  cut?: () => void;
  paste?: () => void;
  goToLine?: (line: number) => void;
  insertSuggestionSmartly?: (suggestion: string, line?: number) => void;
  insertTextAtLine?: (line: number | undefined, text: string) => void;
  /** Replaces the whole text as one change the editor's undo takes back (Libraries "Include"). */
  replaceContent?: (text: string) => void;
  focus?: () => void;
  formatCode?: () => void;
}

interface CodeEditorProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly readOnly?: boolean;
  readonly editorRef?: React.MutableRefObject<CodeEditorAPI | null>;
}

/** Monaco's theme colors from their tokens (index.css, `--color-editor-*`); Monaco needs concrete hex values. */
const EDITOR_THEME_TOKENS: Readonly<Record<string, string>> = {
  "editor.background": "--color-editor-background",
  "editor.foreground": "--color-editor-foreground",
  "editorLineNumber.foreground": "--color-editor-line-number",
  "editorLineNumber.activeForeground": "--color-editor-line-number-active",
  "editor.selectionBackground": "--color-editor-selection",
  "editor.lineHighlightBackground": "--color-editor-background",
};

function readEditorThemeColors(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  const colors: Record<string, string> = {};
  for (const [key, token] of Object.entries(EDITOR_THEME_TOKENS)) {
    const value = style.getPropertyValue(token).trim();
    if (value) colors[key] = value; // without the stylesheet (tests) Monaco keeps the vs-dark color
  }
  return colors;
}

export function CodeEditor({
  value,
  onChange,
  readOnly = false,
  editorRef: externalEditorRef,
}: CodeEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const ignoreChangesRef = useRef(false);
  const onChangeRef = useRef(onChange);

  // The editor is created once; it starts from the props of that moment. Later values reach it through the effect below.
  const readMountProps = useEventCallback(() => ({ value, readOnly, externalEditorRef }));

  useEffect(() => {
    if (!containerRef.current) return;
    const { value: initialValue, readOnly: initialReadOnly, externalEditorRef: editorHandle } = readMountProps();

    // Configure Monaco for Arduino C++
    monaco.languages.register({ id: "arduino-cpp" });
    monaco.languages.setLanguageConfiguration("arduino-cpp", arduinoLanguageConfiguration);

    // Set tokens provider for Arduino C++ (use stateful handling for block comments)
    monaco.languages.setMonarchTokensProvider("arduino-cpp", {
      tokenizer: {
        root: [
          [/\/\/.*$/, "comment"], // NOSONAR S5843
          [/\/\*/, "comment.block", "@comment"],
          [/".*?"/, "string"], // NOSONAR S5843
          [/'.*?'/, "string"], // NOSONAR S5843
          [
            /\b(void|int|float|double|char|bool|byte|String|long|short|unsigned)\b/,
            "type",
          ],
          [
            /\b(setup|loop|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|delay|millis|Serial)\b/,
            "keyword",
          ],
          [
            /\b(if|else|for|while|do|switch|case|break|continue|return|HIGH|LOW|INPUT|OUTPUT|LED_BUILTIN)\b/,
            "keyword",
          ],
          [/\b\d+\b/, "number"],
          [/[{}()[\]]/,  "bracket"],
          [/[<>]=?/, "operator"],
          [/[+\-*/%=!&|^~]/, "operator"],
          [/[;,.]/, "delimiter"],
          [/\b[a-zA-Z_]\w*(?=\s*\()/, "function"],
        ],

        // comment state for multiline comments
        comment: [
          [/\*\//, "comment.block", "@pop"],
          [/[^*]+/, "comment.block"],
          [/[/*]/, "comment.block"],
        ],
      },
    });

    // Configure theme
    monaco.editor.defineTheme("arduino-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "comment", foreground: "6a9955", fontStyle: "italic" },
        { token: "comment.block", foreground: "6a9955", fontStyle: "italic" },
        { token: "string", foreground: "ce9178" },
        { token: "keyword", foreground: "569cd6" },
        { token: "type", foreground: "4ec9b0" },
        { token: "number", foreground: "b5cea8" },
        { token: "function", foreground: "dcdcaa" },
        { token: "operator", foreground: "d4d4d4" },
      ],
      colors: readEditorThemeColors(),
    });

    // Read UI sizing from base vars and multiplier to avoid unresolved calc() strings
    const computeUi = () => {
      try {
        const cs = getComputedStyle(document.documentElement);
        const baseFs =
          Number.parseFloat(cs.getPropertyValue("--ui-font-base-size")) || 16;
        const baseLh = Number.parseFloat(cs.getPropertyValue("--ui-line-base")) || 20;
        const scale = Number.parseFloat(cs.getPropertyValue("--ui-font-scale")) || 1;
        const fs = baseFs * scale;
        const lh = baseLh * scale;
        return { fs, lh };
      } catch (e) {
        logger.warn(`computeUi failed ${String(e)}`);
        return { fs: 16, lh: 20 };
      }
    };

    const initial = computeUi();
    const editor = monaco.editor.create(containerRef.current, {
      value: initialValue,
      language: "arduino-cpp",
      theme: "arduino-dark",
      readOnly: initialReadOnly,
      minimap: { enabled: false },
      // Hide native Monaco scrollbars — we prefer no visible scrollbars
      scrollbar: {
        vertical: "hidden",
        horizontal: "hidden",
        useShadows: false,
        verticalScrollbarSize: 0,
        horizontalScrollbarSize: 0,
        handleMouseWheel: true,
      },
      fontSize: Math.round(initial.fs),
      lineHeight: Math.round(initial.lh),
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", Consolas, Monaco, monospace',
      wordWrap: "on",
      scrollBeyondLastLine: false,
      automaticLayout: true,
      lineNumbers: "on",
      lineNumbersMinChars: 3,
      folding: true,
      renderLineHighlight: "line",
      selectOnLineNumbers: true,
      roundedSelection: false,
      cursorStyle: "line",
      cursorWidth: 2,
      cursorSmoothCaretAnimation: "on",
      // Enter continues the indentation; setValue / executeEdits (programmatic inserts) are not affected.
      autoIndent: "full",
      tabSize: 2,
      insertSpaces: true,
      detectIndentation: false,
      formatOnPaste: false,
      formatOnType: false,
    });

    editorRef.current = editor;

    // E2E TEST HOOK: Expose the editor instance globally for Playwright
    if (globalThis.window !== undefined && testHooksEnabled()) {
      // Only expose the first editor (or last, if multiple)
      globalThis.__MONACO_EDITOR__ = editor;
    }

    // Ensure Monaco re-measures and layouts after CSS has fully applied.
    // Use rAF so the browser has painted and CSS vars are resolved.
    requestAnimationFrame(() => {
      try {
        const ui = computeUi();
        editor.updateOptions({
          fontSize: Math.round(ui.fs),
          lineHeight: Math.round(ui.lh),
        });
        try {
          editor.layout();
        } catch {}
      } catch (err) {
        logger.warn(`Monaco initial rAF sync failed ${String(err)}`);
      }
    });

    // Expose getValue method to external ref if provided
    if (editorHandle) {
      const withEditorFocus = (action: () => void) => {
        try {
          editor.focus();
          action();
        } catch {
          // ignore focus failures
        }
      };

      editorHandle.current = {
        getValue: () => editor.getValue(),
        undo: () => {
          withEditorFocus(() => editor.trigger("keyboard", "undo", {}));
        },
        redo: () => {
          withEditorFocus(() => editor.trigger("keyboard", "redo", {}));
        },
        find: () => {
          withEditorFocus(() => {
            const action = editor.getAction("actions.find");
            if (action) action.run();
          });
        },
        selectAll: () => {
          withEditorFocus(() => {
            const model = editor.getModel();
            if (model) {
              editor.setSelection(model.getFullModelRange());
              editor.revealRangeInCenter(model.getFullModelRange());
            }
          });
        },
        replaceContent: (text: string) => {
          const model = editor.getModel();
          if (!model || model.getValue() === text) return;
          editor.pushUndoStop();
          editor.executeEdits("libraries", [{ range: model.getFullModelRange(), text }]);
          editor.pushUndoStop();
        },
        insertTextAtLine: (line: number | undefined, text: string) => {
          try {
            editor.focus();
            const model = editor.getModel();
            if (!model) return;
            insertTextAtLineInEditor(editor, model, line, text);
          } catch (err) {
            logger.error(`Insert text at line failed: ${String(err)}`);
          }
        },
        insertSuggestionSmartly: (
          text: string,
          _errorLine: number | undefined,
        ) => {
          try {
            editor.focus();
            const model = editor.getModel();
            if (!model) return;
            const insertLine = resolveSmartInsertLine(editor, model, text);
            insertSuggestionAtLine(editor, model, insertLine, text);
          } catch (err) {
            logger.error(`Insert suggestion smartly failed: ${String(err)}`);
          }
        },
        copy: () => {
          const model = editor.getModel();
          const sel = editor.getSelection();
          if (!model || !sel || sel.isEmpty()) return;
          withEditorFocus(() => {
            const text = model.getValueInRange(sel);
            navigator.clipboard.writeText(text).catch(_ignoreErr);
          });
        },
        cut: () => {
          const model = editor.getModel();
          const sel = editor.getSelection();
          if (!model || !sel || sel.isEmpty()) return;
          withEditorFocus(() => {
            const text = model.getValueInRange(sel);
            // try clipboard write (async) but not await to avoid blocking
            navigator.clipboard.writeText(text).catch(_ignoreErr);
            editor.executeEdits("cut", [{ range: sel, text: "" }]);
          });
        },
        paste: () => {
          editor.focus();
          const model = editor.getModel();
          const sel = editor.getSelection();
          handlePasteAction(editor, model, sel);
        },
        focus: () => editor.focus(),
        goToLine: (ln: number) => {
          editor.focus();
          const model = editor.getModel();
          if (!model) return;
          const line = Math.min(
            Math.max(1, Math.floor(ln)),
            model.getLineCount(),
          );
          editor.setPosition({ lineNumber: line, column: 1 });
          editor.revealPositionInCenter({ lineNumber: line, column: 1 });
        },
        // "Format Code" (SSOT CodeFormatting): one edit with undo stops around it, so Undo restores the text before.
        formatCode: () => {
          const model = editor.getModel();
          if (!model) return;
          const currentCode = model.getValue();
          const formatted = formatCode(currentCode);
          if (formatted === currentCode) return;
          editor.pushUndoStop();
          editor.executeEdits("format", [{ range: model.getFullModelRange(), text: formatted }]);
          editor.pushUndoStop();
        },
      };
    }

    // Set up change listener with null check
    const changeDisposable = editor.onDidChangeModelContent(() => {
      if (ignoreChangesRef.current) return;
      const model = editor.getModel();
      if (model) {
        logger.debug("CodeEditor: onDidChangeModelContent, calling onChange");
        onChangeRef.current(editor.getValue());
      }
    });

    // Observe native Monaco paste events for diagnostics only.
    const pasteDisposable = editor.onDidPaste(() => {
      logger.debug("Paste event detected");
    });

    // Listen for UI font-scale changes and update Monaco options accordingly
    const onScale = () => {
      try {
        const ui = computeUi();
        if (editor) {
          editor.updateOptions({
            fontSize: Math.round(ui.fs),
            lineHeight: Math.round(ui.lh),
          });
          try {
            editor.layout();
          } catch {}
        }
      } catch (err) {
        logger.warn(`onScale failed ${String(err)}`);
      }
    };

    // Keep listening for scale changes (some emit on document, others on window)
    globalThis.addEventListener("uiFontScaleChange", onScale);
    document.addEventListener("uiFontScaleChange", onScale);

    return () => {
      changeDisposable.dispose();
      pasteDisposable.dispose();
      document.removeEventListener("uiFontScaleChange", onScale);
      globalThis.removeEventListener("uiFontScaleChange", onScale);
      editor.dispose();
    };
  }, [readMountProps]);

  useEffect(() => {
    if (editorRef.current && editorRef.current.getValue() !== value) {
      ignoreChangesRef.current = true;
      editorRef.current.setValue(value);
      ignoreChangesRef.current = false;
    }
  }, [value]);

  // Update callback ref whenever it changes
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      data-testid="code-editor"
    />
  );
}
