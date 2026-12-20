import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { TutorUmlDiagram } from "@shared/tutor-uml";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { acceptTutorUmlImage } from "@/lib/tutor-uml-image";
import { reportTutorGraphic } from "@/lib/tutor-diagnostics";
import { useTutorStrings } from "@/lib/tutor-strings";
import { useEventCallback } from "@/hooks/use-event-callback";

const SCROLL_STEPS = new Map<string, ScrollToOptions>([
  ["ArrowLeft", { left: -40, top: 0 }], ["ArrowRight", { left: 40, top: 0 }],
  ["ArrowUp", { left: 0, top: -40 }], ["ArrowDown", { left: 0, top: 40 }],
]);

/** Native control keys move the associated image; Escape remains owned by the dialog. */
function scrollImage(event: KeyboardEvent<HTMLElement>, viewport: HTMLElement | null): void {
  if (!viewport) return;
  const step = SCROLL_STEPS.get(event.key);
  if (step) {
    event.preventDefault();
    viewport.scrollBy(step);
  } else if (event.key === "Home" || event.key === "End") {
    event.preventDefault();
    const end = event.key === "End";
    viewport.scrollLeft = end ? viewport.scrollWidth - viewport.clientWidth : 0;
    viewport.scrollTop = end ? viewport.scrollHeight - viewport.clientHeight : 0;
  }
}

/**
 * The smallest share of its natural width the question's image shrinks to so that it fits the panel. A
 * wider diagram scrolls at this size instead, because the text in it must stay readable.
 */
const FIT_MIN_SCALE = 0.7;

/**
 * In the zoom the image has its natural width. In the question it fills the panel's width when that costs
 * no more than `FIT_MIN_SCALE` of it, so a diagram is seen whole as soon as there is room for it.
 */
function pictureWidth(width: number, zoom: boolean): string {
  const natural = `calc(${width}px * max(1, var(--ui-font-scale, 1)))`;
  return zoom ? natural : `max(min(${natural}, 100%), calc(${natural} * ${FIT_MIN_SCALE}))`;
}

/** The same short-lived image is used in the question and in its keyboard-accessible zoom. */
export function TutorUmlPreview({ diagram, subject }: { readonly diagram: TutorUmlDiagram; readonly subject: object }) {
  const t = useTutorStrings();
  const [resource, setResource] = useState<{ url: string; subject: object; image: TutorUmlDiagram["image"] } | null>(null);
  const [failed, setFailed] = useState<object | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const reported = useRef<object | null>(null);
  const image = diagram.image;
  const imageViewport = useRef<HTMLElement>(null);
  const zoomViewport = useRef<HTMLElement>(null);
  const viewportId = useId();
  const keyboardHelpId = useId();
  // The diagram's profile and kind label the report; a new image, not a new label, renders again.
  const reportRendererProblem = useEventCallback((outcome: "rejected" | "failed") => {
    reportTutorGraphic(subject, { graphicsProfile: diagram.profile, umlKind: diagram.kind, stage: "renderer", outcome, reason: "renderer-failed" });
  });
  useEffect(() => {
    setOpen(false);
    setFailed(null);
    if (!acceptTutorUmlImage(image, 0)) {
      setResource(null);
      setFailed(subject);
      reportRendererProblem("rejected");
      return;
    }
    let url: string;
    try { url = URL.createObjectURL(new Blob([image.svg], { type: "image/svg+xml" })); }
    catch {
      setFailed(subject);
      reportRendererProblem("failed");
      return;
    }
    setResource({ url, subject, image });
    return () => URL.revokeObjectURL(url);
  }, [image, subject, reportRendererProblem]);
  if (failed === subject) return <output className="mt-2 block text-ui-sm text-muted-foreground">{t.question.graphicRenderFailed}</output>;
  if (resource?.subject !== subject || resource?.image !== image || !image) return null;
  const description = `${t.uml.diagrams[diagram.kind]}: ${diagram.purpose}`;
  const picture = (zoom: boolean) => <section ref={zoom ? zoomViewport : imageViewport} id={zoom ? undefined : viewportId} aria-label={zoom ? t.uml.zoomedViewport : t.uml.viewport} aria-describedby={keyboardHelpId} tabIndex={-1} className={`${zoom ? "max-h-[70vh]" : "max-h-[70dvh]"} min-w-0 overflow-auto rounded border bg-diagram-paper`}>
    <img src={resource.url} alt={description} width={image.width} height={image.height} style={{ width: pictureWidth(image.width, zoom), height: "auto", maxWidth: "none" }}
      onLoad={() => { if (reported.current !== resource) { reported.current = resource; reportTutorGraphic(subject, { graphicsProfile: diagram.profile, umlKind: diagram.kind, stage: "renderer", outcome: "rendered", bytes: image.bytes, width: image.width, height: image.height }); } }}
      onError={() => { setFailed(subject); setOpen(false); reportTutorGraphic(subject, { graphicsProfile: diagram.profile, umlKind: diagram.kind, stage: "renderer", outcome: "failed", reason: "renderer-failed" }); }} />
  </section>;
  return <div className="mt-4 min-w-0" data-testid="tutor-uml">
    {picture(false)}
    <span id={keyboardHelpId} className="sr-only">{t.uml.keyboardHelp}</span>
    <Button ref={trigger} aria-controls={viewportId} aria-describedby={keyboardHelpId} onKeyDown={(event) => scrollImage(event, imageViewport.current)} type="button" variant="outline" className="mt-2 h-auto whitespace-normal py-1" onClick={() => setOpen(true)}>{t.uml.zoom}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); zoomViewport.current?.focus(); }} onKeyDown={(event) => scrollImage(event, zoomViewport.current)} className="max-h-[95dvh] w-[calc(100%-2rem)] max-w-[95vw] min-w-0" onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
        <DialogTitle>{t.uml.dialogTitle}</DialogTitle>
        <DialogDescription>{diagram.purpose}</DialogDescription>
        {picture(true)}
      </DialogContent>
    </Dialog>
  </div>;
}
