import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ExternalExamplesError,
  normalizeSelection,
  refreshExternalExamplesCatalog,
  setExternalExamplesOverride,
  useExternalExamples,
  validateExternalExamplesSelection,
} from "@/lib/external-examples";
import { getStatusTextClass } from "@/lib/status-semantics";
import { getServerCapabilities, type ServerCapabilities } from "@/lib/server-capabilities";

type SettingsMessage = { kind: "error" | "success"; text: string };
type CatalogSource = NonNullable<ReturnType<typeof useExternalExamples>["catalog"]>["source"];

/** What a failed operation tells the user; nothing when a later one cancelled it. */
function failureMessage(error: unknown, fallback: string): SettingsMessage | null {
  if (error instanceof DOMException && error.name === "AbortError") return null;
  return { kind: "error", text: error instanceof ExternalExamplesError ? error.message : fallback };
}

function SourceStatus({ source, validatedRevision }: {
  readonly source: CatalogSource | undefined;
  readonly validatedRevision: string | null;
}) {
  const revision = source?.revision ?? validatedRevision;
  return (
    <div className="mt-3 space-y-1 text-ui-xs text-muted-foreground">
      {revision && (
        <div>
          Active revision:{" "}
          <code className="break-all">
            {revision}
          </code>
        </div>
      )}
      {source?.stale && (
        <div className="text-status-warning">
          The last known good snapshot is currently active (stale).
        </div>
      )}
      {source?.tutor && (
        <div>
          Tutor content: {getTutorContentLabel(source.tutor.status)}
        </div>
      )}
    </div>
  );
}

export function ExternalExamplesSettings({
  open = true,
  capabilities = getServerCapabilities(true),
}: {
  readonly open?: boolean;
  readonly capabilities?: ServerCapabilities;
}) {
  const { override, catalog } = useExternalExamples();
  const [repository, setRepository] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [message, setMessage] = React.useState<SettingsMessage | null>(null);
  const [validatedRevision, setValidatedRevision] = React.useState<
    string | null
  >(null);
  const [busy, setBusy] = React.useState<"validate" | "apply" | "reset" | null>(
    null,
  );
  const operation = React.useRef(0);
  const controller = React.useRef<AbortController | undefined>(undefined);
  const capabilitiesRef = React.useRef(capabilities);
  capabilitiesRef.current = capabilities;

  React.useEffect(() => {
    if (open && !catalog && !override && capabilitiesRef.current.canUseServerExamples)
      void refreshExternalExamplesCatalog().catch(() => undefined);
  }, [catalog, open, override]);

  React.useEffect(() => {
    if (!catalog && !override) return;
    if (override) {
      setRepository(override.repository);
      setRef(override.ref);
    } else if (catalog?.source.selection === "default") {
      setRepository(catalog.source.repository ?? "");
      setRef(catalog.source.ref ?? "");
    }
  }, [catalog, override]);

  React.useEffect(() => () => controller.current?.abort(), []);

  const showFailure = (error: unknown, fallback: string) => {
    const failure = failureMessage(error, fallback);
    if (failure) setMessage(failure);
  };

  const validateDraft = async (): Promise<ReturnType<
    typeof normalizeSelection
  > | null> => {
    if (!capabilitiesRef.current.canUseServerExamples) return null;
    const currentOperation = ++operation.current;
    try {
      const selection = normalizeSelection(repository, ref);
      controller.current?.abort();
      const nextController = new AbortController();
      controller.current = nextController;
      setBusy("validate");
      setMessage(null);
      const validated = await validateExternalExamplesSelection(
        selection,
        nextController.signal,
      );
      if (currentOperation === operation.current) {
        setValidatedRevision(validated.revision);
        setMessage({
          kind: "success",
          text: "Repository and ref are valid and the snapshot is ready.",
        });
      }
      return currentOperation === operation.current ? selection : null;
    } catch (error) {
      if (currentOperation === operation.current) showFailure(error, "Could not validate the selection.");
      return null;
    } finally {
      if (currentOperation === operation.current) setBusy(null);
    }
  };

  const apply = async () => {
    if (!capabilitiesRef.current.canUseServerExamples) return;
    const selection = await validateDraft();
    if (!selection || !capabilitiesRef.current.canUseServerExamples) return;
    const currentOperation = ++operation.current;
    setBusy("apply");
    try {
      setExternalExamplesOverride(selection);
      if (!capabilitiesRef.current.canUseServerExamples) return;
      await refreshExternalExamplesCatalog();
      if (currentOperation === operation.current)
        setMessage({
          kind: "success",
          text: "External Examples override applied.",
        });
    } catch (error) {
      showFailure(error, "Could not reload examples.");
    } finally {
      setBusy(null);
    }
  };

  const reset = async () => {
    if (!capabilitiesRef.current.canUseServerExamples) return;
    ++operation.current;
    controller.current?.abort();
    setBusy("reset");
    setMessage(null);
    setExternalExamplesOverride(null);
    try {
      await refreshExternalExamplesCatalog();
      setMessage({ kind: "success", text: "Using the server default again." });
    } catch (error) {
      showFailure(error, "Could not reload the default examples.");
    } finally {
      setBusy(null);
    }
  };

  const locked = busy !== null || !capabilities.canUseServerExamples;

  return (
    <section
      className="rounded-md border p-3"
      aria-label="External Examples settings"
    >
      <div className="text-ui-sm font-semibold text-foreground">External Examples</div>
      <div className="mt-0.5 mb-3 text-ui-xs leading-snug text-muted-foreground">
        Select one public Course Content repository and ref for this browser
        only. The selection controls both Examples and Tutor content; no
        credentials are needed.
      </div>
      {!capabilities.canUseServerExamples && (
        <output className="mb-3 text-ui-xs text-muted-foreground" aria-live="polite">
          Server connection required
        </output>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-2">
        <label className="text-ui-sm" htmlFor="external-examples-repository">
          Repository
        </label>
        <Input
          id="external-examples-repository"
          value={repository}
          onChange={(event) => {
            setRepository(event.target.value);
            setValidatedRevision(null);
          }}
          placeholder="owner/repository or GitHub URL"
          disabled={locked}
        />
        <label className="text-ui-sm" htmlFor="external-examples-ref">
          Ref
        </label>
        <Input
          id="external-examples-ref"
          value={ref}
          onChange={(event) => {
            setRef(event.target.value);
            setValidatedRevision(null);
          }}
          placeholder="main"
          disabled={locked}
        />
      </div>
      <SourceStatus source={catalog?.source} validatedRevision={validatedRevision} />
      {message && (
        <output
          aria-live="polite"
          className={`mt-3 text-ui-sm ${getStatusTextClass(message.kind)}`}
        >
          {message.text}
        </output>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void validateDraft()}
          disabled={locked}
        >
          Validate
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => void apply()}
          disabled={locked || !repository || !ref}
        >
          Apply
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void reset()}
          disabled={locked || !override}
        >
          Reset to default
        </Button>
      </div>
    </section>
  );
}

function getTutorContentLabel(status: "valid" | "invalid" | "absent"): string {
  if (status === "valid") return "available";
  if (status === "invalid") return "built-in fallback active";
  return "not configured";
}
