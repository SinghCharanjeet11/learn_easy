import Link from "next/link";

import type { components } from "@/types/api.gen";

export type Citation = components["schemas"]["CitationResponse"];

function timeLabel(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  return `${minutes}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}

export function citationLabel(citation: Citation): string {
  if (citation.start_ts !== null && citation.start_ts !== undefined) return timeLabel(citation.start_ts);
  if (citation.page !== null && citation.page !== undefined) return `Page ${citation.page}`;
  if (citation.slide !== null && citation.slide !== undefined) return `Slide ${citation.slide}`;
  if (citation.code_path)
    return `${citation.code_path}:${citation.line_start ?? 1}${citation.line_end && citation.line_end !== citation.line_start ? `–${citation.line_end}` : ""}`;
  return "Source";
}

/** Deep-links to the cited chunk; the resource view applies the same timestamp bound as the answer. */
export function citationHref(citation: Citation, allowedMaxSeconds?: number | null): string {
  const params = new URLSearchParams({ resource: String(citation.resource_id), chunk: String(citation.chunk_id) });
  if (allowedMaxSeconds !== null && allowedMaxSeconds !== undefined) params.set("t", String(allowedMaxSeconds));
  return `/resources?${params}`;
}

export function CitationChip({ citation, allowedMaxSeconds }: { citation: Citation; allowedMaxSeconds?: number | null }) {
  return (
    <Link
      className="citation-chip"
      href={citationHref(citation, allowedMaxSeconds)}
      title={`${citation.resource_title}: ${citation.excerpt}`}
      aria-label={`${citation.resource_title}, ${citationLabel(citation)}`}
    >
      <span aria-hidden="true">↗</span>
      {citationLabel(citation)}
    </Link>
  );
}
