from app.services.rag.chunking import chunk_code, chunk_pdf_pages, chunk_slides, chunk_transcript, parse_transcript


def test_pdf_slides_code_and_transcript_chunks_keep_source_metadata():
    pdf_chunks = chunk_pdf_pages([(1, "Page one fact."), (2, "Page two fact.")])
    assert [chunk.page for chunk in pdf_chunks] == [1, 2]

    slide_chunks = chunk_slides("Slide 1:\nIntro\nSlide 4:\nDetails", "lecture.md")
    assert [chunk.slide for chunk in slide_chunks] == [1, 4]
    inline_slides = chunk_slides("Slide 1: Introduction\nSlide 2: Key definitions", "deck.txt")
    assert [chunk.slide for chunk in inline_slides] == [1, 2]
    assert "Introduction" in inline_slides[0].content

    code_chunks = chunk_code("def f():\n    return 1", "src/example.py")
    assert code_chunks[0].code_path == "src/example.py"
    assert (code_chunks[0].line_start, code_chunks[0].line_end) == (1, 2)

    transcript = parse_transcript("1\n00:00:02,000 --> 00:00:04,000\nHello there\n", "clip.srt")
    transcript_chunks = chunk_transcript(transcript)
    assert transcript_chunks[0].start_ts == 2
    assert transcript_chunks[0].end_ts == 4
