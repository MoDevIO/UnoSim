import React, { lazy, useState, useEffect, useRef } from "react";
import { Terminal, ChevronsDown, BarChart, Columns, Monitor, Trash2 } from "lucide-react";
import { PanelHeader } from "@/components/ui/panel-header";
import { ToolbarIconButton } from "@/components/ui/toolbar-icon-button";
import { InputGroup } from "@/components/ui/input-group";
import { getSerialLineEnding } from "@/lib/serial-line-ending";
import { SegmentButton } from "@/components/ui/segment-button";
import type { ServerCapabilities } from "@/lib/server-capabilities";
import { SerialMonitor } from "@/components/features/serial-monitor";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";

const SerialPlotter = lazy(() =>
  import("@/components/features/serial-plotter").then((m) => ({
    default: m.SerialPlotter,
  })),
);

const LoadingPlaceholder = () => (
  <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground">
    <span className="text-ui-sm">Loading chart...</span>
  </div>
);

// View mode labels and icons
const SERIAL_VIEW_LABELS: Record<SerialViewMode, string> = {
  monitor: "Monitor only",
  plotter: "Plotter only",
  both: "Split view",
};

const getSerialViewIcon = (mode: SerialViewMode) => {
  switch (mode) {
    case "monitor":
      return <Terminal className="h-4 w-4" />;
    case "plotter":
      return <BarChart className="h-4 w-4" />;
    case "both":
      return <Columns className="h-4 w-4" />;
  }
};

const serialPortName = (port: number): string => (port === 0 ? "Serial" : `Serial${port}`);

/** Selector for the hardware serial port the monitor shows (boards with more than one: Mega 2560). */
function SerialPortSelector(props: {
  readonly count: number;
  readonly selected: number;
  readonly onSelect: (port: number) => void;
}) {
  const { count, selected, onSelect } = props;
  return (
    <div role="tablist" aria-label="Serial port" className="flex items-center gap-0.5 rounded-md bg-background/60 p-0.5" data-testid="serial-port-selector">
      {Array.from({ length: count }, (_, port) => (
        <SegmentButton
          key={port}
          selected={port === selected}
          onClick={() => onSelect(port)}
          data-testid={`serial-port-${port}`}
        >
          {serialPortName(port)}
        </SegmentButton>
      ))}
    </div>
  );
}

interface SerialContentAreaProps {
  showSerialMonitor: boolean;
  showSerialPlotter: boolean;
  serialOutput: OutputLine[];
  renderedSerialOutput: OutputLine[];
  isConnected: boolean;
  simulationStatus: RuntimeSimulationStatus;
  handleSerialSend: (message: string) => void;
  handleClearSerialOutput: () => void;
  autoScrollEnabled: boolean;
}

const SerialContentArea = ({
  showSerialMonitor,
  showSerialPlotter,
  serialOutput,
  renderedSerialOutput,
  isConnected,
  simulationStatus,
  handleSerialSend,
  handleClearSerialOutput,
  autoScrollEnabled,
}: SerialContentAreaProps) => {
  if (showSerialMonitor && showSerialPlotter) {
    return (
      <ResizablePanelGroup direction="horizontal" className="h-full" id="serial-split">
        <ResizablePanel defaultSize={50} minSize={20} id="serial-monitor-panel">
          <div className="h-full flex flex-col">
            <div className="flex-1 min-h-0">
              <SerialMonitor
                output={renderedSerialOutput}
                isConnected={isConnected}
                isSimulationRunning={simulationStatus !== "idle"}
                onSendMessage={handleSerialSend}
                onClear={handleClearSerialOutput}
                showMonitor={showSerialMonitor}
                autoScrollEnabled={autoScrollEnabled}
                showHeader={false}
              />
            </div>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle data-testid="horizontal-resizer-serial" />
        <ResizablePanel defaultSize={50} minSize={20} id="serial-plot-panel">
          <div className="h-full">
            <PanelErrorBoundary name="Serial plotter">
              <React.Suspense fallback={<LoadingPlaceholder />}>
                <SerialPlotter output={serialOutput} />
              </React.Suspense>
            </PanelErrorBoundary>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    );
  }

  if (showSerialMonitor) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex-1 min-h-0">
          <SerialMonitor
            output={renderedSerialOutput}
            isConnected={isConnected}
            isSimulationRunning={simulationStatus !== "idle"}
            onSendMessage={handleSerialSend}
            onClear={handleClearSerialOutput}
            showMonitor={showSerialMonitor}
            autoScrollEnabled={autoScrollEnabled}
            showHeader={false}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full">
      <PanelErrorBoundary name="Serial plotter">
        <React.Suspense fallback={<LoadingPlaceholder />}>
          <SerialPlotter output={serialOutput} />
        </React.Suspense>
      </PanelErrorBoundary>
    </div>
  );
};

export type SerialViewMode = "monitor" | "plotter" | "both";

import type { OutputLine } from "@shared/schema";
import type { RuntimeSimulationStatus } from "@shared/types/arduino.types";
import type { TelemetryMetrics } from "@/hooks/use-telemetry-store";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";

interface SerialMonitorViewProps {
  readonly renderedSerialOutput: OutputLine[];
  readonly serialOutput: OutputLine[];
  readonly isConnected: boolean;
  readonly capabilities?: ServerCapabilities;
  readonly simulationStatus: RuntimeSimulationStatus;
  readonly handleSerialSend: (message: string) => void;
  readonly handleClearSerialOutput: () => void;
  readonly showSerialMonitor: boolean;
  readonly showSerialPlotter: boolean;
  readonly serialViewMode: SerialViewMode;
  readonly cycleSerialViewMode: () => void;
  readonly autoScrollEnabled: boolean;
  readonly setAutoScrollEnabled: (value: boolean) => void;
  readonly serialInputValue: string;
  readonly setSerialInputValue: (value: string) => void;
  /** The port the monitor shows, the ports of the board (the selector appears above 1) and the setter. */
  readonly serialPort?: number;
  readonly serialPortCount?: number;
  readonly setSerialPort?: (port: number) => void;
  /** Sends the typed text followed by the chosen line ending, like the Arduino IDE serial monitor. */
  readonly handleSerialInputSend: (lineEnding: string) => void;
  readonly debugMode: boolean;
  readonly telemetryData: { last: TelemetryMetrics | null } | null;
  readonly baudRate: number;
}

interface SerialRate {
  readonly telegramsPerSecond: number;
  readonly bytesPerTelegram: number;
}

/** The serial rate from the telemetry of the run, or counted here from the received output without one. */
function useSerialRate(
  telemetryData: SerialMonitorViewProps["telemetryData"],
  serialOutput: OutputLine[],
  renderedSerialOutput: OutputLine[],
): SerialRate {
  const lastTelemetry = telemetryData?.last;
  const serialTelegramsPerSecond = lastTelemetry?.serialOutputPerSecond ?? 0;
  const serialBytesPerSecond = lastTelemetry?.serialBytesPerSecond ?? 0;
  const [fallbackSerialTelemetry, setFallbackSerialTelemetry] = useState({
    telegramsPerSecond: 0,
    bytesPerTelegram: 0,
  });

  const serialEventsRef = useRef<Array<{ ts: number; bytes: number }>>([]);
  const lastSerialIndexRef = useRef(0);

  // Track received serial_output messages to compute a local per-second rate.
  // Use whichever output list is actually being rendered (renderedSerialOutput
  // usually contains the visible text).
  useEffect(() => {
    const now = Date.now();
    const source = serialOutput.length > 0 ? serialOutput : renderedSerialOutput;

    // Reset when output is cleared
    if (source.length < lastSerialIndexRef.current) {
      lastSerialIndexRef.current = 0;
      serialEventsRef.current = [];
    }

    for (let i = lastSerialIndexRef.current; i < source.length; i += 1) {
      const bytes = source[i]?.text?.length ?? 0;
      serialEventsRef.current.push({ ts: now, bytes });
    }
    lastSerialIndexRef.current = source.length;

    // Keep only last 2 seconds of history
    const cutoff = now - 2000;
    serialEventsRef.current = serialEventsRef.current.filter((e) => e.ts >= cutoff);
  }, [serialOutput, renderedSerialOutput]);

  // Update fallback telemetry once per second
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const windowStart = now - 1000;
      const window = serialEventsRef.current.filter((e) => e.ts >= windowStart);
      const count = window.length;
      const totalBytes = window.reduce((acc, e) => acc + e.bytes, 0);
      setFallbackSerialTelemetry({
        telegramsPerSecond: count,
        bytesPerTelegram: count > 0 ? totalBytes / count : 0,
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  if (serialTelegramsPerSecond <= 0) return fallbackSerialTelemetry;
  return {
    telegramsPerSecond: serialTelegramsPerSecond,
    bytesPerTelegram: serialBytesPerSecond / serialTelegramsPerSecond,
  };
}

function TelemetryCell({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="flex flex-col leading-tight">
      <span className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "calc(9px * var(--ui-font-scale))" }}>{label}</span>
      <span className="font-mono text-accent-cyan" style={{ fontSize: "calc(11px * var(--ui-font-scale))" }}>{children}</span>
    </div>
  );
}

function SerialTelemetry({ baudRate, rate }: { readonly baudRate: number; readonly rate: SerialRate }) {
  return (
    <div className="ml-2 flex items-center gap-3 border-l pl-4">
      <TelemetryCell label="Baud">{baudRate}</TelemetryCell>
      <TelemetryCell label="Tel/s">{rate.telegramsPerSecond.toFixed(0)}/s</TelemetryCell>
      <TelemetryCell label="Bytes/Telegramm">{rate.bytesPerTelegram.toFixed(0)} B</TelemetryCell>
    </div>
  );
}

function SerialHeaderActions({
  serialViewMode,
  cycleSerialViewMode,
  autoScrollEnabled,
  setAutoScrollEnabled,
  handleClearSerialOutput,
}: Pick<SerialMonitorViewProps, "serialViewMode" | "cycleSerialViewMode" | "autoScrollEnabled" | "setAutoScrollEnabled" | "handleClearSerialOutput">) {
  return (
    <>
      <ToolbarIconButton
        icon={getSerialViewIcon(serialViewMode)}
        label={SERIAL_VIEW_LABELS[serialViewMode]}
        onClick={cycleSerialViewMode}
        data-testid="button-serial-view-toggle"
      />
      <ToolbarIconButton
        icon={<ChevronsDown className="h-4 w-4" />}
        label={autoScrollEnabled ? "Autoscroll on" : "Autoscroll off"}
        status={autoScrollEnabled ? "info" : "muted"}
        onClick={() => setAutoScrollEnabled(!autoScrollEnabled)}
        disabled={serialViewMode === "plotter"}
        aria-pressed={autoScrollEnabled}
        data-testid="button-autoscroll"
      />
      <ToolbarIconButton
        icon={<Trash2 className="h-4 w-4" />}
        label="Clear serial output"
        onClick={handleClearSerialOutput}
        data-testid="button-clear-serial"
      />
    </>
  );
}

function SerialInputBar({
  serialPort,
  capabilities,
  simulationStatus,
  serialInputValue,
  setSerialInputValue,
  handleSerialInputSend,
}: Pick<SerialMonitorViewProps, "capabilities" | "simulationStatus" | "serialInputValue" | "setSerialInputValue" | "handleSerialInputSend"> & {
  readonly serialPort: number;
}) {
  const needsServer = capabilities !== undefined && !capabilities.canUseRealtimeControls;
  return (
    <div className="p-3 shrink-0">
      <div className="w-full">
        <InputGroup
          type="text"
          placeholder={serialPort === 0 ? "Send to Arduino..." : `Send to ${serialPortName(serialPort)}...`}
          value={serialInputValue}
          onChange={(e) => setSerialInputValue(e.target.value)}
          onSubmit={() => handleSerialInputSend(getSerialLineEnding())}
          title={needsServer ? "Server connection required" : undefined}
          submitDisabled={!serialInputValue.trim()}
          disabled={simulationStatus !== "running" || needsServer}
        />
      </div>
      {needsServer && (
        <output className="mt-1 text-ui-xs text-muted-foreground" aria-live="polite">
          Server connection required
        </output>
      )}
    </div>
  );
}

export function SerialMonitorView(props: SerialMonitorViewProps) {
  const {
    renderedSerialOutput,
    serialOutput,
    isConnected,
    capabilities,
    simulationStatus,
    handleSerialSend,
    handleClearSerialOutput,
    showSerialMonitor,
    showSerialPlotter,
    serialViewMode,
    cycleSerialViewMode,
    autoScrollEnabled,
    setAutoScrollEnabled,
    serialInputValue,
    setSerialInputValue,
    handleSerialInputSend,
    debugMode,
    telemetryData,
    baudRate,
  } = props;
  const serialPort = props.serialPort ?? 0;
  const serialPortCount = props.serialPortCount ?? 1;
  const serialRate = useSerialRate(telemetryData, serialOutput, renderedSerialOutput);
  const showsTelemetry = debugMode && (simulationStatus === "running" || simulationStatus === "paused");

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 min-h-0">
        {/* Serial area: Unified container with a single static header */}
        <div className="h-full flex flex-col">
          <PanelHeader
            title="Serial Output"
            icon={<Monitor className="!h-5 !w-5" aria-hidden="true" strokeWidth={1.5} />}
            leadingContent={showsTelemetry ? <SerialTelemetry baudRate={baudRate} rate={serialRate} /> : undefined}
            actions={(
              <SerialHeaderActions
                serialViewMode={serialViewMode}
                cycleSerialViewMode={cycleSerialViewMode}
                autoScrollEnabled={autoScrollEnabled}
                setAutoScrollEnabled={setAutoScrollEnabled}
                handleClearSerialOutput={handleClearSerialOutput}
              />
            )}
          />

          {serialPortCount > 1 && props.setSerialPort && (
            <div className="flex shrink-0 items-center border-b border-border bg-muted/40 px-[var(--header-padding-x)] py-1">
              <SerialPortSelector count={serialPortCount} selected={serialPort} onSelect={props.setSerialPort} />
            </div>
          )}

          {/* Content Area */}
          <div className="flex-1 min-h-0">
            <SerialContentArea
              showSerialMonitor={showSerialMonitor}
              showSerialPlotter={showSerialPlotter}
              serialOutput={serialOutput}
              renderedSerialOutput={renderedSerialOutput}
              isConnected={isConnected}
              simulationStatus={simulationStatus}
              handleSerialSend={handleSerialSend}
              handleClearSerialOutput={handleClearSerialOutput}
              autoScrollEnabled={autoScrollEnabled}
            />
          </div>
        </div>
      </div>
      <SerialInputBar
        serialPort={serialPort}
        capabilities={capabilities}
        simulationStatus={simulationStatus}
        serialInputValue={serialInputValue}
        setSerialInputValue={setSerialInputValue}
        handleSerialInputSend={handleSerialInputSend}
      />
    </div>
  );
}
