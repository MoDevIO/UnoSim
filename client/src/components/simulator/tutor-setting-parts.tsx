import { CircleHelp } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useTutorStrings } from "@/lib/tutor-strings";

export const SETTING_LABEL = "text-ui-xs font-medium text-foreground";
export const SETTING_NOTE = "text-ui-xs text-muted-foreground";

/** What applies to one setting, with the button that opens its choice. */
export function SettingRow({ label, value, changeLabel, onChange, testId, children }: {
  readonly label: string;
  readonly value: string;
  readonly changeLabel: string;
  readonly onChange: () => void;
  readonly testId: string;
  readonly children?: ReactNode;
}) {
  const t = useTutorStrings();
  return (
    <div className="flex items-start justify-between gap-3" data-testid={testId}>
      <div className="min-w-0">
        <p className={SETTING_LABEL}>{label}</p>
        <p className="break-words text-ui-sm text-foreground">{value}</p>
        {children}
      </div>
      <Button type="button" variant="outline" size="sm" aria-label={changeLabel} onClick={onChange} data-testid={`${testId}-change`}>
        {t.settings.change}
      </Button>
    </div>
  );
}

/** A setting with its explanation behind a question mark; `helpId` keeps it as the control's description while hidden. */
export function ExplainedSetting({ label, help, helpId, children }: {
  readonly label: string;
  readonly help: string;
  readonly helpId: string;
  readonly children: ReactNode;
}) {
  const t = useTutorStrings();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t.settings.explain(label)}
          aria-expanded={open}
          aria-controls={helpId}
          onClick={() => setOpen((shown) => !shown)}
          data-testid={`${helpId}-toggle`}
        >
          <CircleHelp aria-hidden="true" />
        </Button>
      </div>
      <p id={helpId} hidden={!open} className={`mt-1 ${SETTING_NOTE}`}>{help}</p>
    </div>
  );
}
