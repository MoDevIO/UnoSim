import React, { useMemo, useState, useCallback } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { Props as LegendProps } from "recharts/types/component/DefaultLegendContent";
import type { OutputLine } from "@shared/schema";

/** The plot series colors (`--plot-1` … `--plot-8` in index.css, style guide section 1); content colors. */
const PLOT_TOKENS = Array.from({ length: 8 }, (_, index) => `--plot-${index + 1}`);

/**
 * The palette as concrete values, read from the tokens: the native color input of the legend needs a hex value.
 * Without the stylesheet (tests) the token itself serves the line.
 */
function readPlotPalette(): readonly string[] {
  const style = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  return PLOT_TOKENS.map((token) => style?.getPropertyValue(token).trim() || `var(${token})`);
}

interface SerialPlotterProps {
  readonly output: OutputLine[];
}

interface ParsedValue {
  /** The "Name" of a "Name:Value" part; undefined for a plain number. */
  readonly name: string | undefined;
  readonly value: number;
}

/**
 * The plottable values of a line. The output keeps the identity of every line that did not change, so a
 * line is parsed once, not on every update of the output.
 */
const parsedLines = new WeakMap<OutputLine, readonly ParsedValue[]>();

function parsedValuesOf(line: OutputLine): readonly ParsedValue[] {
  const known = parsedLines.get(line);
  if (known) return known;
  const parsed = parseLineValues(line.text);
  parsedLines.set(line, parsed);
  return parsed;
}

function parseLineValues(lineText: string): ParsedValue[] {
  const text = lineText.trim();
  if (!text) return [];
  const values: ParsedValue[] = [];
  // Split by comma or tab to handle multiple values per line
  for (const rawPart of text.split(/[,\t]/)) {
    const part = rawPart.trim();
    if (!part) continue;
    // Check if format is "Name:Value"
    const namedMatch = /^(.+):(-?\d+(?:\.\d+)?)$/.exec(part);
    if (namedMatch) {
      values.push({ name: namedMatch[1].trim(), value: Number(namedMatch[2]) });
    } else if (/^-?\d+(?:\.\d+)?$/.test(part)) {
      // Fallback: plain number
      values.push({ name: undefined, value: Number(part) });
    }
  }
  return values;
}

export const SerialPlotter: React.FC<SerialPlotterProps> = ({ output }) => {
  const [customColors, setCustomColors] = useState<Record<string, string>>({});
  const palette = useMemo(readPlotPalette, []);
  const { chartData, seriesKeys, seriesNames } = useMemo(() => {
    const data: Array<{ index: number; [key: string]: number | string }> = [];
    const seriesRegistry = new Map<string, number>(); // Maps "Name" -> unique stable index
    const seriesNameMap = new Map<number, string>(); // Maps stable index -> display name
    const seriesSet = new Set<string>();
    let pointIndex = 0;
    let nextSeriesIndex = 0;

    for (const ln of output) {
      const values = parsedValuesOf(ln);
      if (values.length === 0) continue;
      const dataPoint: { index: number; [key: string]: number | string } = {
        index: pointIndex,
      };
      let unnamedIndex = 0;
      const localNameCounts = new Map<string, number>(); // Count names within this line

      for (const parsed of values) {
        if (parsed.name === undefined) {
          const seriesName = `series${unnamedIndex}`;
          dataPoint[seriesName] = parsed.value;
          seriesSet.add(seriesName);
          unnamedIndex++;
          continue;
        }
        // Count occurrences within this line
        const localCount = (localNameCounts.get(parsed.name) || 0) + 1;
        localNameCounts.set(parsed.name, localCount);

        // Get or create stable registry index for this name
        if (!seriesRegistry.has(parsed.name)) {
          seriesRegistry.set(parsed.name, nextSeriesIndex);
          seriesNameMap.set(nextSeriesIndex, parsed.name);
          nextSeriesIndex++;
        }
        const stableIndex = seriesRegistry.get(parsed.name)!;

        // Create internal key using stable index and local count (for uniqueness within line)
        const internalKey = `series_${stableIndex}_${localCount}`;
        dataPoint[internalKey] = parsed.value;
        seriesSet.add(internalKey);
      }
      data.push(dataPoint);
      pointIndex++;
    }

    return {
      chartData: data,
      seriesKeys: Array.from(seriesSet),
      seriesNames: seriesNameMap,
    };
  }, [output]);

  // Keep last 200 points for performance
  const displayData = useMemo(() => {
    return chartData.slice(-200);
  }, [chartData]);

  const handleColorChange = useCallback(
    (key: string, color: string) => {
      setCustomColors((prev) => ({ ...prev, [key]: color }));
    },
    [],
  );

  /**
   * Custom legend: each item shows a colored swatch + series name.
   * Clicking / activating the label opens a native color picker so the user
   * can change the line color for that series.
   */
  const renderLegend = useCallback(
    (props: LegendProps) => {
      const { payload } = props;
      if (!payload?.length) return null;
      return (
        <div className="flex flex-wrap gap-3 justify-center mt-1 px-2">
          {payload.map((entry) => {
            const key = String(entry.dataKey ?? "");
            const color = customColors[key] ?? (entry.color as string);
            return (
              <label
                key={key}
                className="flex items-center gap-1.5 cursor-pointer select-none group"
                title="Click to change the color"
              >
                <span
                  className="inline-block w-3 h-3 rounded-sm ring-1 ring-inset ring-white/20 group-hover:ring-white/60 transition-shadow shrink-0"
                  style={{ background: color }}
                />
                <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
                  {entry.value}
                </span>
                {/* visually hidden color input; clicking the label triggers it */}
                <input
                  type="color"
                  className="sr-only"
                  value={color}
                  onChange={(e) => handleColorChange(key, e.target.value)}
                />
              </label>
            );
          })}
        </div>
      );
    },
    [customColors, handleColorChange],
  );

  if (displayData.length === 0) {
    return (
      <div className="h-full flex flex-col" data-testid="serial-plotter">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-muted-foreground italic">
            No numeric data to plot.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col" data-testid="serial-plotter">
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={displayData}
            margin={{ top: 5, right: 30, left: 0, bottom: 5 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(100,100,100,0.2)"
            />
            <XAxis
              dataKey="index"
              stroke="rgba(100,100,100,0.5)"
              tick={{ className: 'text-ui-xs text-muted-foreground' }}
            />
            <YAxis stroke="rgba(100,100,100,0.5)" tick={{ className: 'text-ui-xs text-muted-foreground' }} />
            <Tooltip
              formatter={(value) => [
                typeof value === "number" ? value.toFixed(2) : value,
                "",
              ]}
            />
            <Legend content={renderLegend} />
            {seriesKeys.map((key, idx) => {
              // Extract the stable index from the internal key
              const match = /^series_(\d+)_\d+$/.exec(key);
              const stableIndex = match ? Number(match[1]) : null;

              // Get display name from the map
              const displayName =
                stableIndex !== null && seriesNames.has(stableIndex)
                  ? seriesNames.get(stableIndex)!
                  : key;

              // Resolve color: user-chosen override first, then default palette
              const defaultColor = palette[idx % palette.length];
              const color = customColors[key] ?? defaultColor;

              return (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={color}
                  isAnimationActive={false}
                  dot={false}
                  name={displayName}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
