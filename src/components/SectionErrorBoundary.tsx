import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface SectionErrorBoundaryProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  onRetry?: () => void;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Isolated React Error Boundary preventing a malformed import, chart,
 * chat response, or proof lookup from crashing the whole ArthaDesk UI.
 */
export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: unknown): SectionErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "An unexpected rendering error occurred.";
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[ArthaDesk:${this.props.title}] ErrorBoundary caught:`, error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
    this.props.onRetry?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="rounded-2xl border border-[#EB5B3C]/35 bg-white p-5 dark:border-[#F26D5B]/35 dark:bg-[#151B23]"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EB5B3C]/10 text-[#EB5B3C] dark:text-[#F26D5B]">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-white">
                {this.props.title} temporarily unavailable
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#8B949E]">
                {this.props.description ||
                  "Recovered safely so the rest of your trading desk keeps working."}
              </p>
              {this.state.errorMessage && (
                <p className="mt-1 font-num text-[11px] text-[#EB5B3C] dark:text-[#F26D5B]">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#E5E7EB] bg-[#F7F9FB] px-3.5 py-1.5 text-xs font-semibold text-[#111827] transition hover:border-slate-300 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#00B386]" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }
}
