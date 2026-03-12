import google.generativeai as genai
from .config import GEMINI_API_KEY

# Configure the Gemini API client
genai.configure(api_key=GEMINI_API_KEY)

def robust_embed_invoke(embed_func, *args, max_attempts=5, initial_delay=2.0, **kwargs):
    import time
    import random
    delay = initial_delay
    for attempt in range(max_attempts):
        try:
            return embed_func(*args, **kwargs)
        except Exception as e:
            err_msg = str(e).lower()
            is_rate_limit = ("429" in err_msg or 
                             "resource_exhausted" in err_msg or 
                             "quota" in err_msg or 
                             "rate limit" in err_msg or 
                             "limit exceeded" in err_msg or
                             "exhausted" in err_msg)
            
            is_daily_limit = "perday" in err_msg.replace(" ", "") or "daily" in err_msg
            
            if is_rate_limit and not is_daily_limit and attempt < max_attempts - 1:
                sleep_time = delay + random.uniform(0.5, 1.5)
                print(f"Gemini Embedding Rate Limit hit. Retrying in {sleep_time:.2f}s... (Attempt {attempt + 1}/{max_attempts})")
                time.sleep(sleep_time)
                delay *= 2
            else:
                if is_daily_limit:
                    raise Exception(
                        "Gemini API Daily Embedding Quota Exceeded (1000 requests/day free tier limit). "
                        "Please try again tomorrow or configure a different Google AI Studio API key in your .env file."
                    )
                raise e

def get_embedding(text: str) -> list[float]:
    """
    Generate an embedding for a document chunk.
    """
    if not text.strip():
        return [0.0] * 3072
    
    def _call():
        response = genai.embed_content(
            model="models/gemini-embedding-001",
            content=text,
            task_type="retrieval_document"
        )
        return response['embedding']
        
    return robust_embed_invoke(_call)

def get_query_embedding(text: str) -> list[float]:
    """
    Generate an embedding for a search query.
    """
    if not text.strip():
        return [0.0] * 3072
        
    def _call():
        response = genai.embed_content(
            model="models/gemini-embedding-001",
            content=text,
            task_type="retrieval_query"
        )
        return response['embedding']
        
    return robust_embed_invoke(_call)

def get_embeddings_batch(texts: list[str]) -> list[list[float]]:
    """
    Generate embeddings for multiple chunks in a single request.
    """
    if not texts:
        return []
        
    # Standardize empty strings
    cleaned_texts = [t if t.strip() else "empty" for t in texts]
    
    def _call():
        response = genai.embed_content(
            model="models/gemini-embedding-001",
            content=cleaned_texts,
            task_type="retrieval_document"
        )
        return response['embedding']
        
    return robust_embed_invoke(_call)
