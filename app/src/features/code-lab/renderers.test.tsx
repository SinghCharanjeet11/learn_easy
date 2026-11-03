import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ListDiagram } from "./renderers";

describe("linked list diagram", () => {
  it("draws a created node even before head points at it", () => {
    render(<ListDiagram state={{ nodes: [{ id: "n0", value: 10, next_id: null }], head_id: null, tail_id: null, current_id: null, prev_id: null }} />);
    expect(screen.getByRole("img", { name: "Linked list: 10" })).toBeInTheDocument();
    expect(screen.queryByText(/Empty list/)).not.toBeInTheDocument();
  });

  it("only draws an arrow where a real next pointer exists", () => {
    const { container } = render(
      <ListDiagram
        state={{
          nodes: [
            { id: "n0", value: 1, next_id: null },
            { id: "n1", value: 2, next_id: null },
          ],
          head_id: "n0",
          tail_id: "n0",
          current_id: null,
          prev_id: null,
        }}
      />,
    );
    expect(container.querySelectorAll(".list-edge")).toHaveLength(0);
  });
});
