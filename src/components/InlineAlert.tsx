/**
 * Compact inline alert banner for LabelBol.
 * Use cases: Renders restrained, neutral-toned error, warning, or informational
 * messages with a semantic status icon and optional Retry / Dismiss actions
 * without loud, oversized alert banners.
 */

export type AlertTone = 'error' | 'warning' | 'info';

export interface InlineAlertProps {
  tone?: AlertTone;
  message: string;
  retryLabel?: string;
  dismissLabel?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

/**
 * Renders a crisp inline alert with semantic icon and optional Retry / Dismiss controls.
 */
export function InlineAlert({
  tone = 'error',
  message,
  retryLabel = 'Retry',
  dismissLabel = 'Dismiss',
  onRetry,
  onDismiss,
}: InlineAlertProps) {
  const iconColor =
    tone === 'error'
      ? 'text-[var(--status-error-icon)]'
      : tone === 'warning'
        ? 'text-[var(--status-warning-icon)]'
        : 'text-[var(--text-muted)]';

  const role = tone === 'error' ? 'alert' : 'status';

  return (
    <div
      role={role}
      className="flex items-start gap-3 rounded-[8px] border border-[var(--alert-neutral-border)] bg-[var(--alert-neutral-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
    >
      {/* Semantic status icon */}
      <span className={`mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true">
        {tone === 'error' && (
          <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 4.75v3.75" strokeLinecap="round" />
            <circle cx="8" cy="11.25" r="0.65" fill="currentColor" stroke="none" />
          </svg>
        )}
        {tone === 'warning' && (
          <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M7.14 2.5a1 1 0 0 1 1.72 0l5.42 9.25A1 1 0 0 1 13.42 13.25H2.58a1 1 0 0 1-.86-1.5L7.14 2.5Z" />
            <path d="M8 6v3" strokeLinecap="round" />
            <circle cx="8" cy="11.1" r="0.6" fill="currentColor" stroke="none" />
          </svg>
        )}
        {tone === 'info' && (
          <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 7.25v4" strokeLinecap="round" />
            <circle cx="8" cy="4.9" r="0.65" fill="currentColor" stroke="none" />
          </svg>
        )}
      </span>

      {/* Message text */}
      <p className="min-w-0 flex-1 leading-5 text-[var(--text-primary)]">
        {message}
      </p>

      {/* Compact inline actions */}
      {(onRetry || onDismiss) && (
        <div className="flex shrink-0 items-center gap-1 -my-1.5 -mr-1.5">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[36px] rounded-[6px] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] whitespace-nowrap"
            >
              {retryLabel}
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={dismissLabel}
              title={dismissLabel}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
