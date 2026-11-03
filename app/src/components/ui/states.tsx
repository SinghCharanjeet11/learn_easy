import type { ReactNode } from "react";

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="state-card">
      <span className="status-dot" />
      {label}…
    </div>
  );
}

export function ErrorState({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div role="alert" className="state-card state-error">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      {children}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="state-card">
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}
