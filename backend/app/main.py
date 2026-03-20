import uuid
import datetime
import jwt
import bcrypt
from fastapi import FastAPI, Depends, UploadFile, File, HTTPException, Form, Header
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Optional

from .database import engine, get_db, Base
from .models import User, Paper, PaperChunk, ChatHistory, Summary, LiteratureReview
from .parser import extract_pdf_data
from .embeddings import get_embeddings_batch
from .agent import answer_paper_query, summarize_section, compare_papers, generate_literature_review, generate_all_sections_summary

# Initialize Database tables if not exists
Base.metadata.create_all(bind=engine)

app = FastAPI(title="ResearchBuddy API")

# Configure CORS for frontend access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# JWT Auth Configuration
JWT_SECRET = "ResearchBuddySuperSecretJWTKey12345"
JWT_ALGORITHM = "HS256"

def hash_password(password: str) -> str:
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    pwd_bytes = plain_password.encode('utf-8')
    hashed_bytes = hashed_password.encode('utf-8')
    return bcrypt.checkpw(pwd_bytes, hashed_bytes)

def create_access_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.datetime.now(datetime.UTC) + datetime.timedelta(days=7)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def get_current_user_id(authorization: Optional[str] = Header(None)) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="Authentication token required. Please log in.")
    try:
        token_type, token = authorization.split(" ")
        if token_type.lower() != "bearer":
            raise HTTPException(status_code=401, detail="Invalid token type. Use Bearer token.")
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload["sub"]
    except Exception as e:
        raise HTTPException(status_code=401, detail="Session expired or invalid token. Please log in again.")

@app.get("/")
def read_root():
    return {"status": "ResearchBuddy API is running successfully!"}

# --- AUTH ENDPOINTS ---

@app.post("/api/auth/register")
def register_user(email: str = Form(...), password: str = Form(...), db: Session = Depends(get_db)):
    # Check if email exists
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Account with this email already exists.")
        
    hashed = hash_password(password)
    user = User(email=email, hashed_password=hashed)
    db.add(user)
    db.commit()
    db.refresh(user)
    
    token = create_access_token(str(user.id))
    return {"token": token, "email": user.email}

@app.post("/api/auth/login")
def login_user(email: str = Form(...), password: str = Form(...), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Incorrect email or password.")
        
    token = create_access_token(str(user.id))
    return {"token": token, "email": user.email}

@app.get("/api/auth/me")
def get_user_profile(user_id: str = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == uuid.UUID(user_id)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"id": str(user.id), "email": user.email}

# --- PAPERS ENDPOINTS ---

@app.post("/api/papers/upload")
async def upload_paper(
    file: UploadFile = File(...), 
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Upload a PDF research paper, parse text, generate embeddings, and cache summaries.
    """
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
        
    try:
        # 1. Read PDF bytes
        pdf_bytes = await file.read()
        
        # 2. Extract text and sections
        pdf_data = extract_pdf_data(pdf_bytes, file.filename)
        
        # 3. Create Paper record associated with current user
        db_paper = Paper(
            title=pdf_data["title"],
            author=pdf_data["author"],
            user_id=uuid.UUID(user_id)
        )
        db.add(db_paper)
        db.flush()  # Populates db_paper.id
        
        # 4. Generate embeddings for chunks in batch
        chunks = pdf_data["chunks"]
        if chunks:
            embeddings = get_embeddings_batch(chunks)
            
            # Save chunks with vector embeddings using raw SQL
            for idx, (content, emb) in enumerate(zip(chunks, embeddings)):
                chunk_uuid = uuid.uuid4()
                emb_str = "[" + ",".join(map(str, emb)) + "]"
                
                db.execute(
                    text("""
                        INSERT INTO paper_chunks (id, paper_id, content, chunk_index, embedding)
                        VALUES (:id, :paper_id, :content, :chunk_index, CAST(:embedding AS vector))
                    """),
                    {
                        "id": chunk_uuid,
                        "paper_id": db_paper.id,
                        "content": content,
                        "chunk_index": idx,
                        "embedding": emb_str
                    }
                )
        
        # 5. Generate and Cache summaries + metadata in a single batch call to prevent rate limit exceptions
        first_page_text = pdf_data.get("first_page_text", "")
        summaries_dict = generate_all_sections_summary(pdf_data["sections"], first_page_text)
        
        # Update metadata if extracted by Gemini
        if "extracted_title" in summaries_dict and summaries_dict["extracted_title"]:
            db_paper.title = summaries_dict["extracted_title"]
        if "extracted_author" in summaries_dict and summaries_dict["extracted_author"]:
            db_paper.author = summaries_dict["extracted_author"]
            
        for sec_name, summary_text in summaries_dict.items():
            if sec_name in ["extracted_title", "extracted_author"]:
                continue
            db_summary = Summary(
                paper_id=db_paper.id,
                section=sec_name,
                summary_text=summary_text
            )
            db.add(db_summary)
                
        db.commit()
        db.refresh(db_paper)
        
        return {
            "id": str(db_paper.id),
            "title": db_paper.title,
            "author": db_paper.author,
            "uploaded_at": db_paper.uploaded_at,
            "chunk_count": len(chunks)
        }
        
    except Exception as e:
        db.rollback()
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to process PDF: {str(e)}")

@app.get("/api/papers", response_model=List[dict])
def list_papers(db: Session = Depends(get_db), user_id: str = Depends(get_current_user_id)):
    """
    Get a list of all uploaded research papers for the current authenticated user.
    """
    papers = db.query(Paper).filter(Paper.user_id == uuid.UUID(user_id)).order_by(Paper.uploaded_at.desc()).all()
    return [
        {
            "id": str(p.id),
            "title": p.title,
            "author": p.author,
            "uploaded_at": p.uploaded_at
        } for p in papers
    ]

@app.delete("/api/papers/{paper_id}")
def delete_paper(paper_id: str, db: Session = Depends(get_db), user_id: str = Depends(get_current_user_id)):
    """
    Delete a research paper belonging to the current user.
    """
    try:
        paper_uuid = uuid.UUID(paper_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid paper ID format.")
        
    paper = db.query(Paper).filter(Paper.id == paper_uuid, Paper.user_id == uuid.UUID(user_id)).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found or unauthorized.")
        
    db.delete(paper)
    db.commit()
    return {"message": f"Successfully deleted paper: {paper.title}"}

@app.get("/api/papers/{paper_id}/summary")
def get_paper_summaries(paper_id: str, db: Session = Depends(get_db), user_id: str = Depends(get_current_user_id)):
    """
    Get all cached section summaries for a paper, verifying ownership.
    """
    try:
        paper_uuid = uuid.UUID(paper_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid paper ID format.")
        
    # Verify paper belongs to user
    paper = db.query(Paper).filter(Paper.id == paper_uuid, Paper.user_id == uuid.UUID(user_id)).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found or unauthorized.")
        
    summaries = db.query(Summary).filter(Summary.paper_id == paper_uuid).all()
    
    # Check if summaries are incomplete (less than 5 sections), failed, or empty
    needs_regeneration = len(summaries) < 5 or any(
        "failed" in s.summary_text.lower() or "error" in s.summary_text.lower() 
        for s in summaries
    )
    
    if needs_regeneration:
        try:
            # 1. Fetch chunks to reconstruct the paper's full text
            chunks = db.query(PaperChunk).filter(PaperChunk.paper_id == paper_uuid).order_by(PaperChunk.chunk_index.asc()).all()
            if chunks:
                full_text = "\n".join([c.content for c in chunks])
                
                # Heuristics for sections
                lower_text = full_text.lower()
                sections = {
                    "abstract": "",
                    "introduction": "",
                    "methodology": "",
                    "results": "",
                    "conclusion": ""
                }
                section_patterns = {
                    "abstract": [r"\babstract\b"],
                    "introduction": [r"\bintroduction\b", r"\b1\.?\s+introduction\b"],
                    "methodology": [r"\bmethodology\b", r"\bmaterials\s+and\s+methods\b", r"\bproposed\s+method\b", r"\b3\.?\s+method\b"],
                    "results": [r"\bresults\b", r"\bexperiments\b", r"\bevaluation\b", r"\b4\.?\s+results\b"],
                    "conclusion": [r"\bconclusion\b", r"\bconclusions\b", r"\bdiscussion\b", r"\b5\.?\s+conclusion\b"]
                }
                
                import re
                indices = {}
                for sec, patterns in section_patterns.items():
                    for pattern in patterns:
                        match = re.search(pattern, lower_text)
                        if match:
                            indices[sec] = match.start()
                            break
                            
                sorted_secs = sorted(indices.items(), key=lambda x: x[1])
                for idx, (sec, start_idx) in enumerate(sorted_secs):
                    end_idx = len(lower_text)
                    if idx + 1 < len(sorted_secs):
                        end_idx = sorted_secs[idx + 1][1]
                    sections[sec] = full_text[start_idx:end_idx].strip()[:6000]
                    
                if not sections["abstract"]:
                    sections["abstract"] = full_text[:2000]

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
                            chunk_lower = chunk.content.lower()
                            if any(kw in chunk_lower for kw in keywords):
                                matching_chunks.append(chunk.content)
                            if len(matching_chunks) >= 4:
                                break
                        if matching_chunks:
                            sections[sec] = "\n\n".join(matching_chunks)
                        else:
                            half_chunk = len(chunks) // 2
                            if sec == "methodology" and len(chunks) > 2:
                                sections[sec] = "\n\n".join([c.content for c in chunks[max(0, half_chunk - 1) : min(len(chunks), half_chunk + 1)]])
                            elif sec == "results" and len(chunks) > 3:
                                sections[sec] = "\n\n".join([c.content for c in chunks[max(0, half_chunk + 1) : min(len(chunks), half_chunk + 3)]])
                            elif sec == "conclusion" and len(chunks) > 1:
                                sections[sec] = "\n\n".join([c.content for c in chunks[-2:]])
                                
                first_page_text = full_text[:4000]
                
                # 2. Call generate_all_sections_summary using the working model
                summaries_dict = generate_all_sections_summary(sections, first_page_text)
                
                if summaries_dict:
                    # Update paper title/author if they were not extracted properly before
                    if "extracted_title" in summaries_dict and summaries_dict["extracted_title"]:
                        if not paper.title or "failed" in paper.title.lower() or len(paper.title) < 5:
                            paper.title = summaries_dict["extracted_title"]
                    if "extracted_author" in summaries_dict and summaries_dict["extracted_author"]:
                        if not paper.author or "unknown" in paper.author.lower():
                            paper.author = summaries_dict["extracted_author"]
                            
                    # Delete old failed summaries
                    db.query(Summary).filter(Summary.paper_id == paper_uuid).delete()
                    
                    # Insert fresh summaries
                    new_summaries = []
                    for sec_name, summary_text in summaries_dict.items():
                        if sec_name in ["extracted_title", "extracted_author"]:
                            continue
                        db_summary = Summary(
                            paper_id=paper_uuid,
                            section=sec_name,
                            summary_text=summary_text
                        )
                        db.add(db_summary)
                        new_summaries.append(db_summary)
                    db.commit()
                    db.refresh(paper)
                    summaries = new_summaries
        except Exception as e:
            print(f"Self-healing summarization failed: {e}")
            db.rollback()
            
    return {s.section: s.summary_text for s in summaries}

# --- CHAT ASSISTANT ENDPOINTS ---

# --- CHAT ASSISTANT ENDPOINTS ---

@app.post("/api/chat")
def chat_assistant(
    query: str = Form(...),
    paper_ids: Optional[str] = Form(None),  # Comma-separated list of UUIDs
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Chat with single or multiple research papers using RAG, verifying ownership.
    """
    parsed_ids = []
    if paper_ids:
        # Split and filter empty entries
        parsed_ids = [id.strip() for id in paper_ids.split(",") if id.strip()]
        
    try:
        # Verify ownership of requested paper IDs
        if parsed_ids:
            count = db.query(Paper).filter(Paper.id.in_(parsed_ids), Paper.user_id == uuid.UUID(user_id)).count()
            if count != len(parsed_ids):
                raise HTTPException(status_code=403, detail="Unauthorized access to selected papers.")
                
        # Run agent QA workflow
        result = answer_paper_query(db, query, parsed_ids)
        
        # Save interaction to history (for first paper if provided, else global)
        target_paper_uuid = uuid.UUID(parsed_ids[0]) if parsed_ids else None
        
        # Save User prompt
        user_history = ChatHistory(
            paper_id=target_paper_uuid,
            role="user",
            content=query
        )
        db.add(user_history)
        
        # Save Assistant response
        assistant_history = ChatHistory(
            paper_id=target_paper_uuid,
            role="assistant",
            content=result["answer"]
        )
        db.add(assistant_history)
        db.commit()
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Chat error: {str(e)}")

@app.get("/api/chat/history")
def get_chat_history(
    paper_id: Optional[str] = None, 
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Get chat history for a specific paper or general chat.
    """
    query = db.query(ChatHistory)
    if paper_id:
        try:
            paper_uuid = uuid.UUID(paper_id)
            # Verify ownership of the paper
            paper = db.query(Paper).filter(Paper.id == paper_uuid, Paper.user_id == uuid.UUID(user_id)).first()
            if not paper:
                raise HTTPException(status_code=403, detail="Unauthorized access to paper history.")
            query = query.filter(ChatHistory.paper_id == paper_uuid)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid paper ID format.")
    else:
        # For global chat, check if the records exist (we can filter by papers owned by user)
        user_papers = db.query(Paper.id).filter(Paper.user_id == uuid.UUID(user_id)).all()
        user_paper_ids = [p.id for p in user_papers]
        query = query.filter((ChatHistory.paper_id == None) | (ChatHistory.paper_id.in_(user_paper_ids)))
        
    history = query.order_by(ChatHistory.timestamp.asc()).all()
    return [
        {
            "role": h.role,
            "content": h.content,
            "timestamp": h.timestamp
        } for h in history
    ]

# --- COMPARISON & LITERATURE REVIEW ENDPOINTS ---

@app.post("/api/papers/compare")
def compare_selected_papers(
    paper_ids: List[str], 
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Compare selected papers side-by-side, verifying ownership.
    """
    if not paper_ids:
        raise HTTPException(status_code=400, detail="Please select at least one paper to compare.")
    try:
        # Verify ownership of all selected papers
        count = db.query(Paper).filter(Paper.id.in_(paper_ids), Paper.user_id == uuid.UUID(user_id)).count()
        if count != len(paper_ids):
            raise HTTPException(status_code=403, detail="Unauthorized access to selected papers.")
            
        return compare_papers(db, paper_ids)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Comparison error: {str(e)}")

@app.post("/api/literature-review/generate")
def generate_review(
    topic: str = Form(...),
    paper_ids: str = Form(...),  # Comma-separated list of UUIDs
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Generate literature review using selected papers on a specific topic, verifying ownership.
    """
    parsed_ids = [id.strip() for id in paper_ids.split(",") if id.strip()]
    if not parsed_ids:
        raise HTTPException(status_code=400, detail="At least one paper ID is required.")
        
    try:
        # Verify ownership of all selected papers
        count = db.query(Paper).filter(Paper.id.in_(parsed_ids), Paper.user_id == uuid.UUID(user_id)).count()
        if count != len(parsed_ids):
            raise HTTPException(status_code=403, detail="Unauthorized access to selected papers.")
            
        review_text = generate_literature_review(db, parsed_ids, topic)
        
        # Save to database
        db_review = LiteratureReview(
            title=f"Literature Review: {topic}",
            review_text=review_text,
            user_id=uuid.UUID(user_id)
        )
        db.add(db_review)
        db.commit()
        db.refresh(db_review)
        
        return {
            "id": str(db_review.id),
            "title": db_review.title,
            "review_text": db_review.review_text,
            "created_at": db_review.created_at
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Literature review generation failed: {str(e)}")

@app.get("/api/literature-reviews")
def list_literature_reviews(
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id)
):
    """
    Get list of all previously generated literature reviews for current user.
    """
    reviews = db.query(LiteratureReview).filter(LiteratureReview.user_id == uuid.UUID(user_id)).order_by(LiteratureReview.created_at.desc()).all()
    return [
        {
            "id": str(r.id),
            "title": r.title,
            "review_text": r.review_text,
            "created_at": r.created_at
        } for r in reviews
    ]
