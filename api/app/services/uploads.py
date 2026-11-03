from fastapi import UploadFile

CHUNK_BYTES = 1024 * 1024


async def read_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Read at most max_bytes + 1 bytes in chunks, so oversized uploads are detected without loading them fully."""
    parts: list[bytes] = []
    size = 0
    while size <= max_bytes:
        chunk = await file.read(min(CHUNK_BYTES, max_bytes + 1 - size))
        if not chunk:
            break
        parts.append(chunk)
        size += len(chunk)
    return b"".join(parts)
