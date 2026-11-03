import re

from app.schemas.note_ai import DiagramEdge, DiagramNode, DiagramSpec, DiagramSuggestion


def detect_diagram_worthiness(content: str) -> tuple[bool, str]:
    sentences = [line.strip() for line in re.split(r"(?<=[.!?])\s+|\n+", content) if len(line.strip()) >= 18]
    if len(content.strip()) < 80 or len(sentences) < 2:
        return False, "This note is too short or vague to support a useful diagram. Add a few connected ideas first."
    return True, "The note contains several connected ideas that can be shown as a diagram."


def _escape_label(label: str) -> str:
    return label.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;").replace(">", "&gt;").replace("[", "&#91;").replace("]", "&#93;").replace("{", "&#123;").replace("}", "&#125;").replace("\n", " ")


def spec_to_mermaid(spec: DiagramSpec) -> str:
    if spec.type == "mindmap":
        root = _escape_label(spec.nodes[0].label)
        return "mindmap\n  root((" + root + "))\n" + "\n".join("    " + _escape_label(node.label) for node in spec.nodes[1:])
    if spec.type == "timeline":
        lines = ["timeline", f'  title "{_escape_label(spec.nodes[0].label)}"']
        for index, node in enumerate(spec.nodes[1:], start=1):
            lines.extend((f"  section {index}", f"    {_escape_label(node.label)}"))
        return "\n".join(lines)
    direction = "TD" if spec.type == "process" else "LR"
    lines = [f"flowchart {direction}"]
    by_id = {node.id: node for node in spec.nodes}
    for node in spec.nodes:
        lines.append(f'  {node.id}["{_escape_label(node.label)}"]')
    for edge in spec.edges:
        label = f'|"{_escape_label(edge.label)}"|' if edge.label else ""
        lines.append(f"  {edge.source} -->{label} {edge.target}")
    return "\n".join(lines)


def suggest_diagram(content: str, edited: DiagramSpec | None = None) -> DiagramSuggestion:
    worthy, reason = detect_diagram_worthiness(content)
    if not worthy and edited is None:
        return DiagramSuggestion(type="none", reason=reason)
    if edited is not None:
        if any(node.label not in content for node in edited.nodes) or any(edge.label and edge.label not in content for edge in edited.edges):
            return DiagramSuggestion(type="none", reason="Diagram labels must be copied from this note.")
        return DiagramSuggestion(type="diagram", reason="Edited diagram validated from the note text.", spec=edited, mermaid=spec_to_mermaid(edited))

    sentences = [line.strip() for line in re.split(r"(?<=[.!?])\s+|\n+", content) if len(line.strip()) >= 18]
    labels: list[str] = []
    for sentence in sentences:
        label = sentence[:100].strip()
        if label and label not in labels:
            labels.append(label)
        if len(labels) == 6:
            break
    if len(labels) < 2:
        return DiagramSuggestion(type="none", reason="This note does not have two distinct ideas to connect.")
    words = content.casefold()
    diagram_type = (
        "timeline" if any(word in words for word in ("timeline", "chronology", "in 202", "in 19")) else
        "mindmap" if any(word in words for word in ("mind map", "brainstorm", "branches")) else
        "architecture" if any(word in words for word in ("architecture", "component", "service layer")) else
        "process" if any(word in words for word in ("step", "process", "first", "next")) else
        "relationship" if any(word in words for word in ("depends on", "relationship", "connected to")) else
        "concept_map"
    )
    nodes = [DiagramNode(id=f"n{index}", label=label) for index, label in enumerate(labels)]
    edges = [DiagramEdge(id=f"e{index}", source=f"n{index}", target=f"n{index + 1}") for index in range(len(nodes) - 1)]
    spec = DiagramSpec(type=diagram_type, nodes=nodes, edges=edges)
    return DiagramSuggestion(type="diagram", reason=reason, spec=spec, mermaid=spec_to_mermaid(spec))
