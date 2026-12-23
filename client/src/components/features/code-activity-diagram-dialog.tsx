import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CodeActivityTarget, CodeActivityTargetInfo } from "@shared/code-activity";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type CodeActivityState, useCodeActivityDiagram } from "@/hooks/use-code-activity-diagram";
import { useSvgObjectUrl } from "@/hooks/use-svg-object-url";
import type { TutorSketch } from "@/hooks/use-tutor";
import type { CodeActivityResult } from "@/lib/code-activity-api";
import { sameCodeActivityTarget } from "@/lib/code-activity-target";
import { downloadBlob } from "@/lib/sketch-zip";

const SKETCH_TARGET: CodeActivityTarget = { kind: "sketch" };
const SKETCH_INFO: CodeActivityTargetInfo = { target: SKETCH_TARGET, label: "setup() / loop()" };
const DEFAULT_ENTRY_FILE = "sketch.ino";

const safePart = (value: string): string => value.replaceAll(/[^A-Za-z0-9_-]/g, "");

/** `sketch-activity.svg` for the whole sketch, `sketch-blinkTwice-activity.svg` for one function. */
function fileNameOf(entryFile: string, target: CodeActivityTarget, label: string): string {
  const base = safePart(entryFile.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "")) || "sketch";
  if (target.kind === "sketch") return `${base}-activity.svg`;
  return `${base}-${safePart(label.split("(")[0]) || "function"}-activity.svg`;
}

/** The learner-facing name of a target in the picture's description, without the file of a header function. */
const subjectOf = (label: string, target: CodeActivityTarget): string =>
  target.kind === "sketch" ? "setup() and loop()" : label.split(" – ")[0];

/** Draws when the dialog opens and cancels when it closes; returns the element that had focus before. */
function useDrawWhileOpen(open: boolean, draw: (target?: CodeActivityTarget) => void, cancel: () => void) {
  const wasOpen = useRef(false);
  // The dialog has no trigger of its own: remember what had focus when it opened (before the dialog takes it).
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);
  useEffect(() => {
    if (open && !wasOpen.current) draw(SKETCH_TARGET);
    if (!open && wasOpen.current) cancel();
    wasOpen.current = open;
  }, [open, draw, cancel]);
  return opener;
}

type DiagramImage = Extract<CodeActivityResult, { kind: "diagram" }>["image"];

/** What the dialog offers and shows as chosen; the whole sketch until the server has named the functions. */
function targetSelection(state: CodeActivityState) {
  const targets = state.phase === "idle" || state.targets.length === 0 ? [SKETCH_INFO] : state.targets;
  const target = state.phase === "idle" ? SKETCH_TARGET : state.target;
  // -1: the chosen function is no longer there; a placeholder is shown so that every real option can be chosen.
  const selected = targets.findIndex((info) => sameCodeActivityTarget(info.target, target));
  return { targets, target, selected, label: targets[selected]?.label ?? "" };
}

function TargetSelect({ targets, selected, onSelect }: {
  readonly targets: readonly CodeActivityTargetInfo[];
  readonly selected: number;
  readonly onSelect: (target: CodeActivityTarget) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-ui-sm">
      Show{" "}
      <Select
        aria-label="Diagram target"
        value={selected < 0 ? "" : String(selected)}
        onChange={(event) => onSelect(targets[Number(event.target.value)].target)}
        className="min-w-0 max-w-xs flex-1"
      >
        {selected < 0 && <option value="" disabled>Choose a function</option>}
        {targets.map((info, index) => <option key={`${info.label}-${index}`} value={String(index)}>{info.label}</option>)}
      </Select>
    </label>
  );
}

/** Why there is no picture: the code cannot be drawn, or the request failed and can be repeated. */
function DiagramMessage({ result, onRetry }: { readonly result: CodeActivityResult; readonly onRetry: () => void }) {
  if (result.kind === "unsupported") return <output className="block text-ui-sm">{result.message}</output>;
  if (result.kind !== "error") return null;
  return (
    <div className="flex flex-col items-start gap-2 text-ui-sm">
      <output className="block">{result.message}</output>
      <Button type="button" variant="outline" onClick={onRetry}>Try again</Button>
    </div>
  );
}

function DiagramPicture({ image, alt, failed, onFail }: {
  readonly image: DiagramImage;
  readonly alt: string;
  readonly failed: boolean;
  readonly onFail: () => void;
}) {
  const url = useSvgObjectUrl(image.svg);
  if (failed) return <output className="block text-ui-sm">The diagram could not be shown.</output>;
  if (!url) return null;
  return (
    // A scrollable region must take focus, or keyboard users cannot scroll a diagram wider than the dialog.
    <section
      tabIndex={0} // NOSONAR S6845
      aria-label="Diagram, scrollable"
      className="max-h-[70vh] overflow-auto rounded border bg-diagram-paper"
    >
      <img
        src={url}
        alt={alt}
        width={image.width}
        height={image.height}
        style={{ width: `calc(${image.width}px * max(1, var(--ui-font-scale, 1)))`, height: "auto", maxWidth: "none" }}
        onError={onFail}
      />
    </section>
  );
}

/** UML activity diagram of the code in the editor, drawn by the server like the Tutor's diagrams. */
export function CodeActivityDiagramDialog({ open, onOpenChange, sketch }: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly sketch: TutorSketch;
}) {
  const { state, draw, cancel } = useCodeActivityDiagram(sketch);
  const opener = useDrawWhileOpen(open, draw, cancel);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const { targets, target, selected, label } = targetSelection(state);
  const result = state.phase === "done" ? state.result : undefined;
  const image = result?.kind === "diagram" ? result.image : undefined;
  useEffect(() => setFailedImage(null), [image]);
  const imageFailed = failedImage !== null && failedImage === image?.svg;

  const save = () => {
    if (image) downloadBlob(new Blob([image.svg], { type: "image/svg+xml" }), fileNameOf(sketch.entryFile ?? DEFAULT_ENTRY_FILE, target, label));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[95dvh] w-[calc(100%-2rem)] max-w-4xl min-w-0"
        data-testid="code-activity-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Activity diagram</DialogTitle>
          <DialogDescription>UML activity diagram of the code in the editor, drawn like the Tutor's diagrams.</DialogDescription>
        </DialogHeader>
        <TargetSelect targets={targets} selected={selected} onSelect={draw} />
        <div data-testid="code-activity-content" className="min-h-24 min-w-0">
          {state.phase === "loading" && <output className="block text-ui-sm text-muted-foreground">Drawing diagram…</output>}
          {result && <DiagramMessage result={result} onRetry={() => draw()} />}
          {image && (
            <DiagramPicture
              image={image}
              alt={`Activity diagram of ${subjectOf(label, target)}`}
              failed={imageFailed}
              onFail={() => setFailedImage(image.svg)}
            />
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => draw()} data-testid="button-activity-redraw">Redraw</Button>
          <Button type="button" variant="outline" disabled={!image || imageFailed} onClick={save} data-testid="button-activity-save">Save SVG</Button>
          <Button type="button" onClick={() => onOpenChange(false)} data-testid="button-activity-close">Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
