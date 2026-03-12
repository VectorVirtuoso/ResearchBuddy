import io
import re
from pypdf import PdfReader
from langchain_text_splitters import RecursiveCharacterTextSplitter

def extract_pdf_data(pdf_bytes: bytes, filename: str) -> dict:
    """
    Extracts text, metadata, and sections from a PDF file.
    Returns a dictionary with title, author, chunks, and sections.
    """
    pdf_file = io.BytesIO(pdf_bytes)
    reader = PdfReader(pdf_file)
    
    # 1. Extract Metadata
    metadata = reader.metadata
    title = None
    author = None
    
    if metadata:
        title = metadata.title
        author = metadata.author
        
    if not title:
        # Fallback to filename (remove extension)
        title = filename.rsplit('.', 1)[0].replace('_', ' ').replace('-', ' ').title()
        
    if not author:
        author = "Unknown Author"
        
    # 2. Extract Text Page by Page
    full_text = ""
    page_texts = []
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        page_texts.append((i + 1, text))
        full_text += f"\n--- Page {i+1} ---\n{text}"
        
    # 3. Create Chunked Text (for Vector Search)
    # Larger chunk size reduces Gemini Embedding API daily quota usage by 3x-4x
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=3000,
        chunk_overlap=400,
        length_function=len
    )
    
    # We want to preserve page number context in chunks if possible, 
    # but for simplicity we split the full text.
    chunks = splitter.split_text(full_text)
    
    # 4. Basic Section Identification (Simple heuristics)
    sections = {
        "abstract": "",
        "introduction": "",
        "methodology": "",
        "results": "",
        "conclusion": ""
    }
    
    # Search for headings in full text
    # Let's combine pages text to re-construct text, then look for keywords
    lower_text = full_text.lower()
    
    # Heuristics for sections
    # Find start and end indices of each section
    section_patterns = {
        "abstract": [r"\babstract\b"],
        "introduction": [r"\bintroduction\b", r"\b1\.?\s+introduction\b"],
        "methodology": [r"\bmethodology\b", r"\bmaterials\s+and\s+methods\b", r"\bproposed\s+method\b", r"\b3\.?\s+method\b"],
        "results": [r"\bresults\b", r"\bexperiments\b", r"\bevaluation\b", r"\b4\.?\s+results\b"],
        "conclusion": [r"\bconclusion\b", r"\bconclusions\b", r"\bdiscussion\b", r"\b5\.?\s+conclusion\b"]
    }
    
    indices = {}
    for sec, patterns in section_patterns.items():
        for pattern in patterns:
            match = re.search(pattern, lower_text)
            if match:
                indices[sec] = match.start()
                break # Found one match
                
    # Sort sections by occurrence index
    sorted_secs = sorted(indices.items(), key=lambda x: x[1])
    
    for idx, (sec, start_idx) in enumerate(sorted_secs):
        end_idx = len(lower_text)
        if idx + 1 < len(sorted_secs):
            end_idx = sorted_secs[idx + 1][1]
        
        # Grab section text
        sec_text = full_text[start_idx:end_idx].strip()
        # Clean it up slightly (limit length if too huge, but keep it substantial)
        sections[sec] = sec_text[:8000] # Cap section size at 8000 chars for summarizer context
        
    # If a section wasn't identified, let's extract a fallback from the document
    if not sections["abstract"]:
        page1 = page_texts[0][1] if page_texts else ""
        sections["abstract"] = page1[:2000]

    if not sections["introduction"]:
        sections["introduction"] = full_text[:4000]

    fallback_keywords = {
        "methodology": ["method", "proposed", "framework", "architecture", "dataset", "algorithm", "model", "training"],
        "results": ["results", "evaluation", "experiments", "accuracy", "table", "performance", "f1", "comparison"],
        "conclusion": ["conclusion", "discussion", "future work", "conclude", "summary of findings"]
    }

    for sec, keywords in fallback_keywords.items():
        if not sections[sec] or len(sections[sec].strip()) < 100:
            matching_chunks = []
            for chunk in chunks:
                chunk_lower = chunk.lower()
                if any(kw in chunk_lower for kw in keywords):
                    matching_chunks.append(chunk)
                if len(matching_chunks) >= 4:
                    break
            if matching_chunks:
                sections[sec] = "\n\n".join(matching_chunks)
            else:
                half_chunk = len(chunks) // 2
                if sec == "methodology" and len(chunks) > 2:
                    sections[sec] = "\n\n".join(chunks[max(0, half_chunk - 1) : min(len(chunks), half_chunk + 1)])
                elif sec == "results" and len(chunks) > 3:
                    sections[sec] = "\n\n".join(chunks[max(0, half_chunk + 1) : min(len(chunks), half_chunk + 3)])
                elif sec == "conclusion" and len(chunks) > 1:
                    sections[sec] = "\n\n".join(chunks[-2:])
        
    return {
        "title": title,
        "author": author,
        "chunks": chunks,
        "sections": sections,
        "first_page_text": page_texts[0][1] if page_texts else ""
    }
