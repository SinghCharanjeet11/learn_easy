/**
 * The LearnEasy mark: a lowercase l whose foot runs on into a node, the next step.
 * The wordmark is set lowercase and tight, in the same face as the interface.
 */
export function LogoMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--accent, #ff7b2e)" />
      <path
        d="M11.5 7.5v11a4.5 4.5 0 0 0 4.5 4.5h1.5"
        fill="none"
        stroke="var(--accent-ink, #1c0d03)"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="23" r="2.9" fill="var(--accent-ink, #1c0d03)" />
    </svg>
  );
}

export function Logo({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <span className={`logo ${className ?? ""}`.trim()}>
      <LogoMark size={size} />
      <span className="logo-word">learneasy</span>
    </span>
  );
}
