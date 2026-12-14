import { describe, expect, it } from "vitest";
import { renderMermaidDiagram } from "@/lib/tutor-mermaid";

/** The graphic of a diagram, or null when it is rejected. */
const renderMermaidSubset = (source: string, markerId: string): string | null => {
  const result = renderMermaidDiagram(source, markerId);
  return result.status === "rendered" ? result.svg : null;
};

describe("local Tutor Mermaid renderer", () => {
  it("renders the supported flowchart subset as escaped SVG", () => {
    const svg = renderMermaidSubset("flowchart LR\nA[Input] -->|Next| B[Output]", "diagram-1");

    expect(svg).toContain("<svg");
    expect(svg).toContain("Input");
    expect(svg).toContain("Output");
    expect(svg).toContain("marker-end=\"url(#diagram-1)\"");
    expect(svg).toContain('aria-label="Mermaid diagram"');
    expect(svg).toContain('stroke="var(--background)"');
    expect(renderMermaidSubset("flowchart LR\nA[<script>] --> B", "diagram-2")).toBeNull();
  });

  it("keeps linear nodes separated and supports vertical flow direction", () => {
    const svg = renderMermaidSubset(
      "flowchart LR\nA[Start] --> B[Normal]\nB --> C[Umkehr]",
      "diagram-linear",
    );
    const verticalSvg = renderMermaidSubset(
      "flowchart TD\nA[Start] --> B[Normal]",
      "diagram-vertical",
    );

    expect(svg).toContain('width="120"');
    expect(svg).toContain("Start");
    expect(svg).toContain("Normal");
    expect(svg).toContain("Umkehr");
    expect(verticalSvg).toMatch(/viewBox="0 0 \d+ \d+"/);
  });

  it("renders a sequence diagram and drops unsupported syntax", () => {
    expect(renderMermaidSubset("sequenceDiagram\nA->>B: Frage", "diagram-3")).toContain("Frage");
    expect(renderMermaidSubset("pie\n\"A\": 1", "diagram-4")).toBeNull();
  });
});

describe("Tutor Mermaid labels follow the Tutor language", () => {
  const SOURCE = "stateDiagram-v2\n[*] --> A[Laden]\nA --> [*]";
  const texts = (svg: string) => [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("text")].map((node) => node.textContent);

  it("names the end node in English", () => {
    const result = renderMermaidDiagram(SOURCE, "diagram-en", { diagram: "Diagram", start: "Start", end: "End" });

    expect(result.status).toBe("rendered");
    if (result.status === "rendered") {
      expect(texts(result.svg)).toContain("End");
      expect(texts(result.svg)).not.toContain("Ende");
      expect(result.svg).toContain('aria-label="Diagram"');
    }
  });

  it("names the end node in German", () => {
    const result = renderMermaidDiagram(SOURCE, "diagram-de", { diagram: "Diagramm", start: "Start", end: "Ende" });

    expect(result.status).toBe("rendered");
    if (result.status === "rendered") {
      expect(texts(result.svg)).toContain("Ende");
      expect(result.svg).toContain('aria-label="Diagramm"');
    }
  });
});
