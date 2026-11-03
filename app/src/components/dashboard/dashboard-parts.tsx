"use client";

import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import type { ActivityItem } from "./dashboard-data";

export type Tone = "cyan" | "blue" | "amber" | "rose";

export function StatTile({
  icon: Icon,
  tone,
  label,
  value,
  caption,
  pill,
}: {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  value: string;
  caption: string;
  pill?: string;
}) {
  return (
    <article className="db-stat">
      <div className="db-stat-label">
        <span className={`db-chip tone-${tone}`} aria-hidden="true">
          <Icon size={14} />
        </span>
        <span>{label}</span>
        {pill && <span className={`db-pill ${pill === "Live" ? "is-live" : ""}`}>{pill}</span>}
      </div>
      <strong className="db-stat-value">{value}</strong>
      <p className="db-stat-caption">{caption}</p>
    </article>
  );
}

export type LoopStage = { key: string; icon: LucideIcon; tone: Tone; label: string; count: number; detail: string; href: string; action: string };

/**
 * The learning loop as a flow: each stage shows its real count and the verb that carries the learner on.
 * The first stage with nothing in it is marked as the next step.
 */
export function LoopFlow({ stages, verbs }: { stages: LoopStage[]; verbs: string[] }) {
  const nextIndex = stages.findIndex((stage) => stage.count === 0);
  return (
    <ol className="db-flow" aria-label="Your learning loop">
      {stages.map((stage, index) => {
        const Icon = stage.icon;
        const isNext = index === nextIndex;
        return (
          <li key={stage.key} className="db-flow-item">
            <Link href={stage.href} className={`db-flow-node ${isNext ? "is-next" : ""} ${stage.count > 0 ? "is-done" : ""}`}>
              <span className={`db-chip tone-${stage.tone}`} aria-hidden="true">
                <Icon size={14} />
              </span>
              <span className="db-flow-label">{stage.label}</span>
              <strong className="db-flow-count">{stage.count}</strong>
              <span className="db-flow-detail">{stage.detail}</span>
              {isNext && (
                <span className="db-flow-cta">
                  {stage.action} <ArrowRight size={13} aria-hidden="true" />
                </span>
              )}
            </Link>
            {index < stages.length - 1 && (
              <span className="db-flow-link" aria-hidden="true">
                <span>{verbs[index]}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const KIND_TONE: Record<ActivityItem["kind"], Tone> = { Note: "amber", Tutor: "cyan", "Lab run": "blue", Interview: "rose", Evidence: "cyan" };

export function ActivityList({ items }: { items: ActivityItem[] }) {
  if (!items.length) return <p className="db-empty">Nothing yet. Add a resource, write a note or run a lab, and it will appear here.</p>;
  return (
    <ul className="db-activity">
      {items.map((item) => (
        <li key={item.key}>
          <Link href={item.href}>
            <span className={`db-kind tone-${KIND_TONE[item.kind]}`}>{item.kind}</span>
            <span className="db-activity-title">{item.title}</span>
            <span className="db-activity-detail">{item.detail}</span>
            <time dateTime={item.at}>{formatWhen(item.at)}</time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function formatWhen(value: string): string {
  const date = new Date(value);
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}
