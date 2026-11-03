import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyState, ErrorState, LoadingState } from "./states";

describe("visible UI states", () => {
  it("announces loading progress", () => {
    render(<LoadingState label="Loading profile" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading profile");
  });

  it("announces errors", () => {
    render(<ErrorState message="Connection unavailable" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Connection unavailable");
  });

  it("explains empty states", () => {
    render(<EmptyState title="No notes" description="Create your first note." />);
    expect(screen.getByText("Create your first note.")).toBeInTheDocument();
  });
});
