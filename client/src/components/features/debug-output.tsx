import type { RefObject } from "react";
import { Copy, LayoutGrid, Table, Trash2 } from "lucide-react";
import { UnifiedScrollArea } from "@/components/ui/unified-scroll-area";
import { ToolbarIconButton } from "@/components/ui/toolbar-icon-button";
import type { DebugMessage } from "@/types/debug-message";
import { debugMessageContent, decodeDebugFilter, filterDebugMessages, formatDebugMessages, tutorMessageDetails, type DebugFilter } from "@/lib/debug-messages";
import { DEBUG_FIELD_CLASS, DEBUG_PROTOCOL_CLASS, DEBUG_SENDER_BADGE_CLASS, DEBUG_SENDER_TEXT_CLASS } from "@/lib/data-colors";
import { getStatusTextClass } from "@/lib/status-semantics";
import { TutorReviewPanel } from "@/components/features/tutor-review-panel";
import { TUTOR_DIAGNOSTIC_OUTCOMES, TUTOR_DIAGNOSTIC_STAGES } from "@shared/tutor-diagnostic-vocabulary";
import { DisclosureSummary } from "@/components/ui/disclosure";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

export interface DebugOutputProps {
  debugMessages: DebugMessage[];
  debugMessageFilter: string;
  setDebugMessageFilter: (value: string) => void;
  debugViewMode: "table" | "tiles";
  setDebugViewMode: (value: "table" | "tiles") => void;
  debugMessagesContainerRef: RefObject<HTMLDivElement | null>;
  onCopyDebugMessages: (text?: string, count?: number) => void;
  onClearDebugMessages: () => void;
  debugDroppedCount?: number;
}

function diagnosticStatus(outcome: string | undefined): "error" | "warning" | "info" {
  if (outcome === "failed") return "error";
  if (outcome === "rejected" || outcome === "discarded") return "warning";
  return "info";
}

function MessageContent({ message }: { readonly message: DebugMessage }) {
  const details = tutorMessageDetails(message);
  const content = debugMessageContent(message);
  const status = diagnosticStatus(details?.outcome);
  if (!details) return <span className="whitespace-pre-wrap break-words">{content}</span>;
  return <div className="min-w-0 break-words">
    <span className={getStatusTextClass(status)}>{content}</span>
    <span className="block text-muted-foreground">{details.operation} · {details.requestId}</span>
    <details className="mt-1"><DisclosureSummary>Details</DisclosureSummary><pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words text-foreground"><code>{JSON.stringify(details, null, 2)}</code></pre></details>
  </div>;
}

const sortedUnique = (values: readonly string[]): string[] => Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));

type ChangeFilter = (update: DebugFilter) => void;

function FilterSelect({ label, all, value, options, onChange }: {
  readonly label: string;
  readonly all: string;
  readonly value: string | undefined;
  readonly options: readonly string[];
  readonly onChange: (value: string) => void;
}) {
  return <Select size="sm" aria-label={label} className="min-w-0" value={value ?? ""} onChange={(event) => onChange(event.target.value)}><option value="">{all}</option>{options.map((option) => <option key={option} value={option}>{option}</option>)}</Select>;
}

function TutorFilters({ messages, filter, change }: { readonly messages: DebugMessage[]; readonly filter: DebugFilter; readonly change: ChangeFilter }) {
  const reasons = sortedUnique(messages.flatMap((message) => { const reason = tutorMessageDetails(message)?.reason; return reason ? [reason] : []; }));
  return <>
    <FilterSelect label="Processing stage" all="All stages" value={filter.stage} options={TUTOR_DIAGNOSTIC_STAGES} onChange={(stage) => change({ stage })} />
    <FilterSelect label="Processing outcome" all="All outcomes" value={filter.outcome} options={TUTOR_DIAGNOSTIC_OUTCOMES} onChange={(outcome) => change({ outcome })} />
    <FilterSelect label="Processing reason" all="All reasons" value={filter.reason} options={reasons} onChange={(reason) => change({ reason })} />
  </>;
}

function FilterBar({ messages, filter, change }: { readonly messages: DebugMessage[]; readonly filter: DebugFilter; readonly change: ChangeFilter }) {
  const showsTutor = filter.category === "tutor";
  const hasTutor = showsTutor || messages.some((message) => message.category === "tutor");
  const types = sortedUnique(messages.map((message) => message.type));
  return <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
    {hasTutor && <label className="text-ui-xs text-muted-foreground">Category <Select size="sm" aria-label="Category" className="min-w-0" value={filter.category ?? ""} onChange={(event) => change({ category: event.target.value, stage: "", outcome: "", reason: "" })}><option value="">All messages</option><option value="tutor">Tutor</option></Select></label>}
    <label className="text-ui-xs text-muted-foreground">Type <Select size="sm" aria-label="Message type" className="min-w-0" value={filter.type ?? ""} onChange={(event) => change({ type: event.target.value })}><option value="">All Types</option>{types.map((type) => <option key={type} value={type.toLowerCase()}>{type}</option>)}</Select></label>
    <Input density="compact" aria-label="Search debug messages" placeholder="Search / request ID" className="w-44 min-w-0 max-w-full" maxLength={128} value={filter.query ?? ""} onChange={(event) => change({ query: event.target.value })} />
    {showsTutor && <TutorFilters messages={messages} filter={filter} change={change} />}
  </div>;
}

interface MessageListProps {
  readonly shown: readonly DebugMessage[];
  /** Said instead of a list without messages. */
  readonly emptyText: string;
}

function MessageRow({ message }: { readonly message: DebugMessage }) {
  const protocolClass = message.protocol ? DEBUG_PROTOCOL_CLASS[message.protocol] : undefined;
  return <tr className="border-b align-top">
    <td className={`whitespace-nowrap border-r px-2 py-1 font-mono ${DEBUG_FIELD_CLASS.timestamp}`}>{message.timestamp.toLocaleTimeString()}</td>
    <td className={`border-r px-2 py-1 ${DEBUG_SENDER_TEXT_CLASS[message.sender] ?? "text-foreground"}`}>{message.sender.toUpperCase()}</td>
    <td className={`border-r px-2 py-1 ${protocolClass ?? "text-muted-foreground"}`}>{message.protocol?.toUpperCase() ?? "?"}</td>
    <td className={`border-r px-2 py-1 font-mono ${DEBUG_FIELD_CLASS.type}`}>{message.type}</td>
    <td className="max-w-md px-2 py-1 font-mono text-foreground"><MessageContent message={message} /></td>
  </tr>;
}

function MessageTable({ shown, emptyText }: MessageListProps) {
  return <table className="w-full border-collapse text-ui-xs">
    <thead><tr className="sticky top-0 z-40 border-b bg-muted">{["Time", "Sender", "Protocol", "Type", "Content"].map((label) => <th key={label} className="border-r px-2 py-1 text-left font-semibold text-muted-foreground">{label}</th>)}</tr></thead>
    <tbody>{shown.map((message) => <MessageRow key={message.id} message={message} />)}{shown.length === 0 && <tr><td colSpan={5} className="px-2 py-4 text-center text-muted-foreground">{emptyText}</td></tr>}</tbody>
  </table>;
}

function MessageTiles({ shown, emptyText }: MessageListProps) {
  return <div className="space-y-3 p-3">{shown.map((message) => <div key={message.id} className="rounded border p-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-ui-xs"><span className={`rounded px-2 py-0.5 font-semibold ${DEBUG_SENDER_BADGE_CLASS[message.sender] ?? "text-foreground"}`}>{message.sender.toUpperCase()}</span><span className={`${DEBUG_FIELD_CLASS.typeBadge} break-words font-mono`}>{message.type}</span><span className={DEBUG_FIELD_CLASS.timestamp}>{message.timestamp.toLocaleTimeString()}</span></div>
    <div className="font-mono text-ui-xs text-foreground"><MessageContent message={message} /></div>
  </div>)}{shown.length === 0 && <div className="py-8 text-center text-ui-xs text-muted-foreground">{emptyText}</div>}</div>;
}

export function DebugOutput(props: Readonly<DebugOutputProps>) {
  const { debugMessages, debugMessageFilter, setDebugMessageFilter, debugViewMode, setDebugViewMode, debugMessagesContainerRef, onCopyDebugMessages, onClearDebugMessages, debugDroppedCount = 0 } = props;
  const filter = decodeDebugFilter(debugMessageFilter);
  const change: ChangeFilter = (update) => {
    const next = Object.fromEntries(Object.entries({ ...filter, ...update }).filter(([, value]) => value));
    setDebugMessageFilter(Object.keys(next).every((key) => key === "type") ? next.type?.toLowerCase() ?? "" : JSON.stringify(next));
  };
  const isTable = debugViewMode === "table";
  const filtered = filterDebugMessages(debugMessages, debugMessageFilter);
  const shown = filtered.slice(isTable ? -100 : -50);
  const MessageList = isTable ? MessageTable : MessageTiles;
  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="panel-content-header flex-wrap justify-between gap-2 border-b px-3 py-2" style={{ height: "auto" }}>
      <FilterBar messages={debugMessages} filter={filter} change={change} />
      <div className="flex shrink-0 items-center gap-2">
        <ToolbarIconButton icon={isTable ? <LayoutGrid /> : <Table />} label={isTable ? "Switch to tiles view" : "Switch to table view"} onClick={() => setDebugViewMode(isTable ? "tiles" : "table")} />
        <ToolbarIconButton icon={<Copy />} label="Copy debug messages" onClick={() => onCopyDebugMessages(formatDebugMessages(filtered), filtered.length)} />
        <ToolbarIconButton icon={<Trash2 />} label="Clear debug messages" onClick={onClearDebugMessages} />
      </div>
    </div>
    <output className="block shrink-0 border-b px-3 py-1 text-ui-xs text-muted-foreground">{shown.length} of {filtered.length} matching messages shown; {filtered.length} available to copy.{debugDroppedCount > 0 ? ` ${debugDroppedCount} older messages removed (buffer limit).` : ""}</output>
    <UnifiedScrollArea className="min-h-0 flex-1" orientation="vertical" viewportRef={debugMessagesContainerRef}>
      {/* Inside the scroll area, so the review never covers the technical messages below it. */}
      {filter.category === "tutor" && <TutorReviewPanel />}
      <MessageList shown={shown} emptyText={debugMessages.length === 0 ? "No messages yet" : "No messages match filter"} />
    </UnifiedScrollArea>
  </div>;
}
