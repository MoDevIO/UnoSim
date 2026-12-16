import { useEffect, useState } from "react";

/** A blob URL for a checked SVG, revoked when the SVG changes or the component unmounts. */
export function useSvgObjectUrl(svg: string | undefined): string | undefined {
  const [url, setUrl] = useState<{ svg: string; url: string } | undefined>();
  useEffect(() => {
    if (svg === undefined) {
      setUrl(undefined);
      return;
    }
    let objectUrl: string;
    try { objectUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); }
    catch {
      setUrl(undefined);
      return;
    }
    setUrl({ svg, url: objectUrl });
    return () => URL.revokeObjectURL(objectUrl);
  }, [svg]);
  return url?.svg === svg ? url?.url : undefined;
}
