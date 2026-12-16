import { Component, type ErrorInfo, type ReactNode } from "react";
import { Logger } from "@shared/logger";
import { Button } from "@/components/ui/button";

const logger = new Logger("PanelErrorBoundary");

interface Props {
  readonly children: ReactNode;
  /** Names the panel in the log. */
  readonly name: string;
  /** Shown instead of the default message; `null` hides a failed panel that has no visible area of its own. */
  readonly fallback?: ReactNode;
  /** Called once when the panel fails, for a panel that wants to close itself or tell the learner. */
  readonly onError?: (error: Error) => void;
}

interface State {
  readonly error: Error | null;
}

/**
 * Contains a render error to one panel. The rest of the app, and with it the learner's code,
 * stays as it is; "Retry" renders the panel again.
 */
export class PanelErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error(`[${this.props.name}] ${error.message}${info.componentStack ?? ""}`);
    this.props.onError?.(error);
  }

  private readonly retry = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 p-4 text-center text-ui-sm text-muted-foreground" role="alert">
        <p>This panel stopped working.</p>
        <Button type="button" variant="outline" size="sm" onClick={this.retry}>Retry</Button>
      </div>
    );
  }
}
