import uuid
from sqlalchemy import Column, String, Integer, Text, ForeignKey, DateTime, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from .database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, nullable=False, index=True)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    papers = relationship("Paper", back_populates="user", cascade="all, delete-orphan")
    literature_reviews = relationship("LiteratureReview", back_populates="user", cascade="all, delete-orphan")

class Paper(Base):
    __tablename__ = "papers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    title = Column(String, nullable=False)
    author = Column(String, nullable=True)
    uploaded_at = Column(DateTime(timezone=True), server_default=text("now()"))
    file_path = Column(String, nullable=True)

    # Relationships
    user = relationship("User", back_populates="papers")
    chunks = relationship("PaperChunk", back_populates="paper", cascade="all, delete-orphan")
    chat_histories = relationship("ChatHistory", back_populates="paper", cascade="all, delete-orphan")
    summaries = relationship("Summary", back_populates="paper", cascade="all, delete-orphan")

class PaperChunk(Base):
    __tablename__ = "paper_chunks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    paper_id = Column(UUID(as_uuid=True), ForeignKey("papers.id", ondelete="CASCADE"))
    content = Column(Text, nullable=False)
    chunk_index = Column(Integer, nullable=False)
    
    # We do not map the vector embedding directly in SQLAlchemy to avoid import issues,
    # we can use raw SQL/text when inserting/querying it.
    
    paper = relationship("Paper", back_populates="chunks")

class ChatHistory(Base):
    __tablename__ = "chat_history"

    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(UUID(as_uuid=True), ForeignKey("papers.id", ondelete="CASCADE"), nullable=True)
    role = Column(String, nullable=False) # 'user' or 'assistant'
    content = Column(Text, nullable=False)
    timestamp = Column(DateTime(timezone=True), server_default=text("now()"))

    paper = relationship("Paper", back_populates="chat_histories")

class Summary(Base):
    __tablename__ = "summaries"

    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(UUID(as_uuid=True), ForeignKey("papers.id", ondelete="CASCADE"))
    section = Column(String, nullable=False) # 'abstract', 'introduction', etc.
    summary_text = Column(Text, nullable=False)

    paper = relationship("Paper", back_populates="summaries")

class LiteratureReview(Base):
    __tablename__ = "literature_reviews"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    title = Column(String, nullable=False)
    review_text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    user = relationship("User", back_populates="literature_reviews")
