import json
import math
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class ChunkDraft:
    content: str
    page: int | None = None
    slide: int | None = None
    start_ts: float | None = None
    end_ts: float | None = None
    code_path: str | None = None
    line_start: int | None = None
    line_end: int | None = None


@dataclass(frozen=True)
class TranscriptSegment:
    start: float
    end: float
    text: str


def _split_long_text(text: str, limit: int = 1000, overlap: int = 120) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return [text] if text else []
    words = text.split(" ")
    result: list[str] = []
    current: list[str] = []
    size = 0
    for word in words:
        if current and size + len(word) + 1 > limit:
            result.append(" ".join(current))
            tail: list[str] = []
            tail_size = 0
            for previous in reversed(current):
                if tail_size + len(previous) + 1 > overlap:
                    break
                tail.insert(0, previous)
                tail_size += len(previous) + 1
            current = tail
            size = tail_size
        current.append(word)
        size += len(word) + 1
    if current:
        result.append(" ".join(current))
    return result


def chunk_note_text(text: str) -> list[ChunkDraft]:
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text.replace("\r\n", "\n")) if part.strip()]
    chunks: list[ChunkDraft] = []
    current = ""
    for paragraph in paragraphs:
        for part in _split_long_text(paragraph):
            combined = f"{current}\n\n{part}" if current else part
            if current and len(combined) > 1000:
                chunks.append(ChunkDraft(content=current))
                current = part
            else:
                current = combined
    if current:
        chunks.append(ChunkDraft(content=current))
    return chunks


def chunk_pdf_pages(pages: list[tuple[int, str]]) -> list[ChunkDraft]:
    return [ChunkDraft(content=part, page=page) for page, text in pages for part in _split_long_text(text) if part]


def _timestamp_seconds(value: object) -> float:
    if isinstance(value, bool):
        raise ValueError("Transcript timestamp is invalid")
    if isinstance(value, (float, int)):
        seconds = float(value)
        if not math.isfinite(seconds) or seconds < 0:
            raise ValueError("Transcript timestamp must be a finite non-negative number")
        return seconds
    text = str(value).strip().replace(",", ".")
    parts = text.split(":")
    try:
        if len(parts) == 3:
            hours, minutes, seconds = parts
            result = int(hours) * 3600 + int(minutes) * 60 + float(seconds)
        elif len(parts) == 2:
            minutes, seconds = parts
            result = int(minutes) * 60 + float(seconds)
        else:
            raise ValueError("Transcript timestamp is invalid")
    except ValueError as exc:
        raise ValueError("Transcript timestamp is invalid") from exc
    if not math.isfinite(result) or result < 0:
        raise ValueError("Transcript timestamp must be a finite non-negative number")
    return result


def parse_transcript(text: str, filename: str) -> list[TranscriptSegment]:
    if filename.casefold().endswith(".json"):
        try:
            payload = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError("Transcript JSON is invalid") from exc
        raw_segments = payload.get("segments", payload) if isinstance(payload, dict) else payload
        if not isinstance(raw_segments, list):
            raise ValueError("Transcript JSON must contain a segments array")
        segments: list[TranscriptSegment] = []
        for item in raw_segments:
            if not isinstance(item, dict) or "start" not in item or "end" not in item or "text" not in item:
                raise ValueError("Transcript segments need start, end, and text")
            start, end = _timestamp_seconds(item["start"]), _timestamp_seconds(item["end"])
            value = str(item["text"]).strip()
            if start > end or not value:
                raise ValueError("Transcript segment range or text is invalid")
            segments.append(TranscriptSegment(start, end, value))
        return sorted(segments, key=lambda segment: (segment.start, segment.end))

    timestamp = re.compile(
        r"(?P<start>(?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*"
        r"(?P<end>(?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3})"
    )
    segments = []
    matches = list(timestamp.finditer(text))
    for index, match in enumerate(matches):
        stop = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():stop]
        body = re.sub(r"<[^>]+>", "", body)
        body = re.sub(r"^\s*\d+\s*$", "", body, flags=re.MULTILINE).strip()
        body = re.sub(r"\s+", " ", body)
        if body:
            start, end = _timestamp_seconds(match.group("start")), _timestamp_seconds(match.group("end"))
            if start > end:
                raise ValueError("Transcript segment end precedes start")
            segments.append(TranscriptSegment(start, end, body))
    if not segments:
        raise ValueError("No timestamped transcript segments were found")
    return sorted(segments, key=lambda segment: (segment.start, segment.end))


def chunk_transcript(segments: list[TranscriptSegment]) -> list[ChunkDraft]:
    chunks: list[ChunkDraft] = []
    current: list[TranscriptSegment] = []
    current_size = 0
    for segment in segments:
        for part in _split_long_text(segment.text):
            if current and current_size + len(part) > 1000:
                chunks.append(ChunkDraft(" ".join(item.text for item in current), start_ts=current[0].start, end_ts=current[-1].end))
                current = []
                current_size = 0
            current.append(TranscriptSegment(segment.start, segment.end, part))
            current_size += len(part) + 1
    if current:
        chunks.append(ChunkDraft(" ".join(item.text for item in current), start_ts=current[0].start, end_ts=current[-1].end))
    return chunks


def chunk_slides(text: str, filename: str) -> list[ChunkDraft]:
    if filename.casefold().endswith(".json"):
        try:
            payload = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError("Slide JSON is invalid") from exc
        slides = payload.get("slides", payload) if isinstance(payload, dict) else payload
        if not isinstance(slides, list):
            raise ValueError("Slide JSON must contain a slides array")
        chunks: list[ChunkDraft] = []
        for index, slide_data in enumerate(slides, start=1):
            if isinstance(slide_data, str):
                slide_text = slide_data
            elif isinstance(slide_data, dict):
                slide_text = " ".join(str(slide_data.get(key, "")) for key in ("title", "text", "content", "notes", "bullets"))
            else:
                continue
            chunks.extend(ChunkDraft(part, slide=index) for part in _split_long_text(slide_text) if part)
        return chunks

    marker = re.compile(r"(?im)^\s*(?:#{1,3}\s*)?slide\s+(\d+)\s*:?[ \t]*$")
    matches = list(marker.finditer(text))
    if not matches:
        inline_marker = re.compile(r"(?im)^.*?slide\s+(\d+)\s*:\s*(.*?)\s*$")
        inline_matches = list(inline_marker.finditer(text))
        if inline_matches:
            chunks = []
            for index, match in enumerate(inline_matches):
                stop = inline_matches[index + 1].start() if index + 1 < len(inline_matches) else len(text)
                body = " ".join(part for part in (match.group(2).strip(), text[match.end():stop].strip()) if part)
                chunks.extend(ChunkDraft(part, slide=int(match.group(1))) for part in _split_long_text(body) if part)
            return chunks
        return [ChunkDraft(part, slide=1) for part in _split_long_text(text) if part]
    chunks = []
    for index, match in enumerate(matches):
        stop = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():stop].strip()
        chunks.extend(ChunkDraft(part, slide=int(match.group(1))) for part in _split_long_text(body) if part)
    return chunks


def chunk_code(text: str, code_path: str, lines_per_chunk: int = 80, overlap: int = 8) -> list[ChunkDraft]:
    lines = text.replace("\r\n", "\n").splitlines()
    chunks: list[ChunkDraft] = []
    start = 1
    while start <= len(lines):
        end = min(start + lines_per_chunk - 1, len(lines))
        content = "\n".join(lines[start - 1:end]).strip()
        if content:
            chunks.append(ChunkDraft(content=content, code_path=code_path, line_start=start, line_end=end))
        if end == len(lines):
            break
        start = end - overlap + 1
    return chunks
