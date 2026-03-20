import json
from sqlalchemy import text
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import HumanMessage, SystemMessage
from .config import GEMINI_API_KEY
from .embeddings import get_query_embedding
from .models import Paper, Summary

# Initialize Gemini Flash Lite model (1500 RPM/day quota and high availability)
llm = ChatGoogleGenerativeAI(
    model="gemini-flash-lite-latest",
    google_api_key=GEMINI_API_KEY,
    temperature=0.2
)

def extract_text(content) -> str:
    if isinstance(content, str):
        return content
    elif isinstance(content, list):
        text_parts = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                text_parts.append(part.get("text", ""))
            elif isinstance(part, str):
                text_parts.append(part)
        return "".join(text_parts)
    return str(content)

def robust_llm_invoke(llm, messages, max_attempts=5, initial_delay=2.0):
    import time
    import random
    delay = initial_delay
    for attempt in range(max_attempts):
        try:
            return llm.invoke(messages)
        except Exception as e:
            err_msg = str(e).lower()
            is_rate_limit = ("429" in err_msg or 
                             "resource_exhausted" in err_msg or 
                             "quota" in err_msg or 
                             "rate limit" in err_msg or 
                             "limit exceeded" in err_msg or
                             "exhausted" in err_msg)
            
            if is_rate_limit and attempt < max_attempts - 1:
                sleep_time = delay + random.uniform(0.5, 1.5)
                print(f"Gemini Rate Limit / 429 hit. Retrying in {sleep_time:.2f}s... (Attempt {attempt + 1}/{max_attempts})")
                time.sleep(sleep_time)
                delay *= 2
            else:
                raise e

def retrieve_relevant_chunks(db, query: str, paper_ids: list[str] = None, match_count: int = 6, threshold: float = 0.2):
    """
    Query Supabase database for semantically similar paper chunks using pgvector.
    """
    # 1. Get embedding for the query
    query_emb = get_query_embedding(query)
    emb_str = "[" + ",".join(map(str, query_emb)) + "]"
    
    # 2. Format paper IDs for PostgreSQL uuid array
    paper_uuids = None
    if paper_ids:
        # Format as PostgreSQL array literal, e.g. '{uuid1,uuid2}'
        paper_uuids = "{" + ",".join(paper_ids) + "}"
        
    sql = text("""
        SELECT id, paper_id, content, chunk_index, similarity
        FROM match_paper_chunks(
            CAST(:query_embedding AS vector),
            :match_threshold,
            :match_count,
            CAST(:filter_paper_ids AS uuid[])
        )
    """)
    
    result = db.execute(sql, {
        "query_embedding": emb_str,
        "match_threshold": threshold,
        "match_count": match_count,
        "filter_paper_ids": paper_uuids
    })
    
    chunks = []
    for row in result:
        chunks.append({
            "id": str(row.id),
            "paper_id": str(row.paper_id),
            "content": row.content,
            "chunk_index": row.chunk_index,
            "similarity": row.similarity
        })
    return chunks

def answer_paper_query(db, query: str, paper_ids: list[str]) -> dict:
    """
    RAG Agent to answer questions based on selected papers.
    """
    # 1. Retrieve relevant chunks
    chunks = retrieve_relevant_chunks(db, query, paper_ids, match_count=8)
    
    if not chunks:
        return {
            "answer": "I couldn't find any relevant sections in the selected papers to answer your question. Could you please rephrase or ask something else?",
            "sources": []
        }
    
    # 2. Get Paper Titles mapping
    paper_map = {}
    if paper_ids:
        papers = db.query(Paper).filter(Paper.id.in_(paper_ids)).all()
        paper_map = {str(p.id): p.title for p in papers}
        
    # 3. Construct Context
    context_str = ""
    sources = []
    for idx, chunk in enumerate(chunks):
        paper_title = paper_map.get(chunk["paper_id"], "Unknown Paper")
        context_str += f"\n--- Source [{idx + 1}]: {paper_title} (Chunk {chunk['chunk_index']}) ---\n{chunk['content']}\n"
        sources.append({
            "index": idx + 1,
            "paper_id": chunk["paper_id"],
            "paper_title": paper_title,
            "chunk_index": chunk["chunk_index"],
            "similarity": chunk["similarity"]
        })
        
    # 4. Prompt LLM
    system_prompt = SystemMessage(content=(
        "You are ResearchBuddy, a brilliant AI research assistant. Your task is to answer the user's question "
        "using the provided research paper excerpts. Follow these guidelines:\n"
        "1. Be precise, academic, and direct.\n"
        "2. Cite your sources in the text using [Source X] format matching the excerpt numbers.\n"
        "3. If the provided context doesn't contain the answer, state honestly that the information "
        "is not in the provided documents, but provide a logical response based on what is available if possible.\n"
        "4. Format equations, datasets, or comparison points nicely using markdown."
    ))
    
    human_msg = HumanMessage(content=(
        f"Context from papers:\n{context_str}\n\n"
        f"User Question: {query}\n\n"
        "Please provide a detailed, well-structured answer with citations."
    ))
    
    response = robust_llm_invoke(llm, [system_prompt, human_msg])
    
    return {
        "answer": extract_text(response.content),
        "sources": sources
    }

def summarize_section(section_name: str, section_text: str) -> str:
    """
    Summarize a specific section of a paper using Gemini.
    """
    if not section_text or len(section_text.strip()) < 50:
        return f"No detailed content available for the {section_name.capitalize()} section."
        
    system_prompt = SystemMessage(content=(
        "You are a research paper summarization agent. Your job is to read a section of a research paper and "
        "provide a highly concise, bulleted summary of the key findings, methodologies, or data. "
        "Avoid fluff. Output markdown format."
    ))
    
    human_msg = HumanMessage(content=(
        f"Section Name: {section_name.upper()}\n\n"
        f"Section Text:\n{section_text}\n\n"
        f"Generate a professional, structured summary of this {section_name} section."
    ))
    
    response = robust_llm_invoke(llm, [system_prompt, human_msg])
    return extract_text(response.content)

def compare_papers(db, paper_ids: list[str]) -> list[dict]:
    """
    Compare multiple papers across core parameters: Dataset, Model, Methodology, Results, Key Contribution.
    """
    if not paper_ids:
        return []
        
    papers = db.query(Paper).filter(Paper.id.in_(paper_ids)).all()
    comparison_data = []
    
    for paper in papers:
        # Retrieve chunks likely to contain comparison details (abstract, methodology, results)
        chunks = retrieve_relevant_chunks(
            db, 
            query="dataset model architecture methodology accuracy result evaluation key contribution",
            paper_ids=[str(paper.id)],
            match_count=5
        )
        
        context_text = "\n".join([c["content"] for c in chunks])
        
        system_prompt = SystemMessage(content=(
            "You are a research paper analysis agent. Extract specific metrics and methodologies from the provided text. "
            "Respond ONLY with a valid JSON object matching this schema:\n"
            "{\n"
            '  "dataset": "Datasets used (comma-separated, max 10 words)",\n'
            '  "model": "Model/Architecture name (max 10 words)",\n'
            '  "methodology": "Key algorithm/method description (max 15 words)",\n'
            '  "accuracy": "Main accuracy/performance metrics (max 10 words)",\n'
            '  "contribution": "Core contribution of the paper (max 15 words)"\n'
            "}"
        ))
        
        human_msg = HumanMessage(content=(
            f"Paper Title: {paper.title}\n\n"
            f"Paper Context:\n{context_text}\n\n"
            "Extract details and output JSON."
        ))
        
        try:
            response = robust_llm_invoke(llm, [system_prompt, human_msg])
            # Strip any markdown backticks
            cleaned_resp = extract_text(response.content).replace("```json", "").replace("```", "").strip()
            parsed = json.loads(cleaned_resp)
            comparison_data.append({
                "id": str(paper.id),
                "title": paper.title,
                "dataset": parsed.get("dataset", "N/A"),
                "model": parsed.get("model", "N/A"),
                "methodology": parsed.get("methodology", "N/A"),
                "accuracy": parsed.get("accuracy", "N/A"),
                "contribution": parsed.get("contribution", "N/A")
            })
        except Exception as e:
            comparison_data.append({
                "id": str(paper.id),
                "title": paper.title,
                "dataset": "Error parsing",
                "model": "Error parsing",
                "methodology": "Error parsing",
                "accuracy": "Error parsing",
                "contribution": "Error parsing"
            })
            
    return comparison_data

def generate_literature_review(db, paper_ids: list[str], topic: str) -> str:
    """
    Generate a literature review draft based on a topic and selected papers.
    """
    if not paper_ids:
        return "Please select at least one paper to generate a literature review."
        
    papers = db.query(Paper).filter(Paper.id.in_(paper_ids)).all()
    paper_map = {str(p.id): p.title for p in papers}
    
    # Retrieve relevant contexts from all selected papers
    chunks = retrieve_relevant_chunks(db, query=topic, paper_ids=paper_ids, match_count=10)
    
    context_str = ""
    for idx, chunk in enumerate(chunks):
        title = paper_map.get(chunk["paper_id"], "Unknown Paper")
        context_str += f"\n- [{title}]: {chunk['content']}\n"
        
    system_prompt = SystemMessage(content=(
        "You are an academic writing assistant. Your task is to draft a cohesive, professional Literature Review section "
        "about a given topic based on the provided research context from selected papers.\n"
        "Guidelines:\n"
        "1. Write 3-4 paragraphs of high-quality academic prose.\n"
        "2. Do not list papers. Write in a synthesized narrative style, comparing and contrasting their findings/approaches.\n"
        "3. Cite the papers in line, referencing them by their title (e.g., 'Attention Is All You Need highlights...' or '...as shown in BERT').\n"
        "4. Include sections like Introduction, Synthesis of Methodologies, and Research Gaps."
    ))
    
    human_msg = HumanMessage(content=(
        f"Topic: {topic}\n\n"
        f"Research Context:\n{context_str}\n\n"
        f"Draft a literature review on '{topic}' using the provided context."
    ))
    
    response = robust_llm_invoke(llm, [system_prompt, human_msg])
    return extract_text(response.content)

def generate_all_sections_summary(sections: dict, first_page_text: str = "") -> dict:
    """
    Summarize all sections of a research paper and extract clean metadata (title/author)
    in a single API call to avoid Gemini free-tier rate limits.
    """
    # Filter empty sections and limit size to prevent context overflow
    active_sections = {k: v[:6000] for k, v in sections.items() if v and len(v.strip()) > 50}
    
    if not active_sections and not first_page_text:
        return {}
        
    # Dynamically build schema instructions based on active sections
    schema_keys = [
        '  "extracted_title": "Clean Official Title of the Paper (max 15 words)"',
        '  "extracted_author": "Clean list of authors (max 10 words)"'
    ]
    for sec in active_sections.keys():
        schema_keys.append(f'  "{sec}": "* Bullet 1\\n* Bullet 2"')
        
    schema_str = "{\n" + ",\n".join(schema_keys) + "\n}"
    
    system_prompt = SystemMessage(content=(
        "You are an expert academic research assistant. Analyze the provided research paper Excerpts "
        "and return a concise, structured bullet-point summary for each section. Also, analyze the first page text "
        "to extract the clean, official paper title and a list of authors.\n"
        "You MUST respond ONLY with a valid JSON object matching this schema:\n"
        f"{schema_str}"
    ))
    
    # Format the sections text
    sections_input = ""
    if first_page_text:
        sections_input += f"\n--- FIRST PAGE TEXT (For Metadata Extraction) ---\n{first_page_text[:4000]}\n"
        
    for sec_name, sec_text in active_sections.items():
        sections_input += f"\n--- SECTION: {sec_name.upper()} ---\n{sec_text}\n"
        
    human_msg = HumanMessage(content=(
        f"Excerpts from the paper sections:\n{sections_input}\n\n"
        "Analyze these sections, extract title/author metadata, and generate bullet-point summaries. Output JSON only."
    ))
    
    # Initialize all expected sections with a fallback message
    all_expected_sections = ["abstract", "introduction", "methodology", "results", "conclusion"]
    result_dict = {}
    for sec in all_expected_sections:
        result_dict[sec] = f"No cached summary details for this section. The parser did not identify the \"{sec}\" heading in the PDF text structure."
    result_dict["extracted_title"] = ""
    result_dict["extracted_author"] = ""
    
    try:
        response = robust_llm_invoke(llm, [system_prompt, human_msg])
        # Clean markdown wrappers
        cleaned = extract_text(response.content).replace("```json", "").replace("```", "").strip()
        parsed = json.loads(cleaned)
        
        # Normalize keys to be robust to Gemini variations
        for k, v in parsed.items():
            k_lower = k.lower()
            if k_lower in ["extracted_title", "title", "paper_title"]:
                result_dict["extracted_title"] = v
            elif k_lower in ["extracted_author", "extracted_authors", "author", "authors"]:
                result_dict["extracted_author"] = v
            else:
                result_dict[k_lower] = v
                
        return result_dict
    except Exception as e:
        print(f"Batch summarization failed: {e}")
        # If API failed, return the failure message for active sections
        for k in active_sections.keys():
            result_dict[k] = f"Summary generation failed: {e}"
        return result_dict
