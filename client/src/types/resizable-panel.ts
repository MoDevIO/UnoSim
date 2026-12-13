/** Imperative API of a resizable panel, in percent of its group (see components/ui/resizable.tsx). */
export interface ResizablePanelHandle {
  collapse: () => void;
  expand: () => void;
  getSize: () => number;
  isCollapsed: () => boolean;
  resize: (sizePercent: number) => void;
}

/** Imperative API of a resizable panel group: sizes in percent, in the order of the panels. */
export interface ResizablePanelGroupHandle {
  getLayout: () => number[];
  setLayout: (sizesPercent: number[]) => void;
}
