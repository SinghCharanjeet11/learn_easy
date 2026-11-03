import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CitationChip, type Citation } from "./citation-chip";

const citation: Citation = {
  chunk_id: 4,
  resource_id: 9,
  resource_title: "Lecture transcript",
  source_type: "transcript",
  excerpt: "Binary search halves the search interval.",
  page: null,
  slide: null,
  start_ts: 72,
  end_ts: 80,
  code_path: null,
  line_start: null,
  line_end: null,
};

describe("citation chips", () => {
  it("deep-links timestamp citations to the cited chunk", () => {
    render(<CitationChip citation={citation} />);
    expect(screen.getByRole("link", { name: "Lecture transcript, 1:12" })).toHaveAttribute("href", "/resources?resource=9&chunk=4");
  });

  it("carries the answer's timestamp bound into the source view", () => {
    render(<CitationChip citation={citation} allowedMaxSeconds={90} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/resources?resource=9&chunk=4&t=90");
  });
});
