import React, { useState, useEffect, useRef } from 'react';
import { 
  LayoutDashboard, 
  BookOpen, 
  MessageSquare, 
  Columns, 
  FileText, 
  UploadCloud, 
  Trash2, 
  CheckCircle2, 
  Copy, 
  Plus, 
  Search, 
  Bot, 
  User, 
  Loader, 
  ArrowRight,
  Sparkles,
  Info,
  Clock,
  ChevronRight,
  BookOpenCheck
} from 'lucide-react';
import { 
  register,
  login,
  getMe,
  getPapers, 
  uploadPaper, 
  deletePaper, 
  getPaperSummary, 
  sendChatMessage, 
  getChatHistory, 
  comparePapers, 
  generateLiteratureReview, 
  getLiteratureReviews 
} from './api';

export default function App() {
  // Auth State
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Navigation State
  const [currentTab, setCurrentTab] = useState('dashboard');
  
  // Data States
  const [papers, setPapers] = useState([]);
  const [selectedPapers, setSelectedPapers] = useState([]); // Selected for compare or lit-review
  const [litReviews, setLitReviews] = useState([]);
  const [activePaperId, setActivePaperId] = useState("");
  
  // Dashboard Metrics
  const [stats, setStats] = useState({
    papersCount: 0,
    chatsCount: 0,
    reviewsCount: 0
  });

  // Load Initial Data
  const loadInitialData = async () => {
    try {
      const papersData = await getPapers();
      setPapers(papersData);
      
      const reviewsData = await getLiteratureReviews();
      setLitReviews(reviewsData);

      const chatHistory = await getChatHistory();
      
      setStats({
        papersCount: papersData.length,
        chatsCount: chatHistory.length > 0 ? Math.ceil(chatHistory.length / 2) : 0,
        reviewsCount: reviewsData.length
      });
    } catch (error) {
      console.error("Error loading initial data:", error);
    }
  };

  // Check authentication status on mount
  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('token');
      if (token) {
        try {
          const profile = await getMe();
          setUser(profile);
        } catch (error) {
          console.error("Token verification failed:", error);
          localStorage.removeItem('token');
        }
      }
      setAuthLoading(false);
    };
    checkAuth();
  }, []);

  // Load data once user is authenticated
  useEffect(() => {
    if (user) {
      loadInitialData();
    }
  }, [user]);

  // Sync stats when papers or reviews change
  useEffect(() => {
    setStats(prev => ({
      ...prev,
      papersCount: papers.length,
      reviewsCount: litReviews.length
    }));
  }, [papers, litReviews]);

  // Sync active paper selection for ChatView based on library selections
  const prevFirstPaperIdRef = useRef(null);
  const prevSelectedPapersRef = useRef([]);
  useEffect(() => {
    if (papers.length > 0) {
      const paperIds = papers.map(p => p.id);
      
      // 1. Detect if selectedPapers changed
      const addedToSelected = selectedPapers.filter(id => !prevSelectedPapersRef.current.includes(id));
      prevSelectedPapersRef.current = selectedPapers;

      if (addedToSelected.length > 0) {
        // A new paper was checked/selected in the library - switch active chat paper to it!
        const newActive = addedToSelected[addedToSelected.length - 1];
        if (paperIds.includes(newActive)) {
          setActivePaperId(newActive);
          return;
        }
      }

      // 2. If the active paper was unchecked/removed, select another one from selectedPapers or fallback
      const isCurrentActiveValid = paperIds.includes(activePaperId);
      const isCurrentActiveSelected = selectedPapers.includes(activePaperId);
      
      if (selectedPapers.length > 0) {
        if (!isCurrentActiveSelected || !isCurrentActiveValid) {
          // Select the first available selected paper
          setActivePaperId(selectedPapers[0]);
        }
      } else {
        // No papers are checked, fallback to general list sync
        if (!activePaperId || !isCurrentActiveValid || papers[0].id !== prevFirstPaperIdRef.current) {
          setActivePaperId(papers[0].id);
          prevFirstPaperIdRef.current = papers[0].id;
        }
      }
    } else {
      setActivePaperId("");
      prevFirstPaperIdRef.current = null;
      prevSelectedPapersRef.current = [];
    }
  }, [papers, selectedPapers, activePaperId]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0f19] flex w-full">
      {/* Sidebar */}
      {user && (
        <Sidebar 
          currentTab={currentTab} 
          setCurrentTab={setCurrentTab} 
          user={user} 
          setUser={setUser} 
          setPapers={setPapers}
          setLitReviews={setLitReviews}
        />
      )}

      {/* Main Content Area */}
      <main className={`flex-1 min-h-screen p-8 bg-[#0b0f19] ${user ? 'ml-64' : 'flex justify-center items-center'}`}>
        {!user ? (
          <AuthView setUser={setUser} />
        ) : (
          <div className="w-full h-full">
            <div className={currentTab === 'dashboard' ? '' : 'hidden'}>
              <DashboardView 
                papers={papers} 
                stats={stats} 
                setCurrentTab={setCurrentTab} 
              />
            </div>
            <div className={currentTab === 'library' ? '' : 'hidden'}>
              <LibraryView 
                papers={papers} 
                selectedPapers={selectedPapers} 
                setSelectedPapers={setSelectedPapers} 
                setCurrentTab={setCurrentTab} 
                loadInitialData={loadInitialData} 
              />
            </div>
            <div className={currentTab === 'chat' ? '' : 'hidden'}>
              <ChatView 
                papers={papers} 
                setCurrentTab={setCurrentTab} 
                activePaperId={activePaperId}
                setActivePaperId={setActivePaperId}
              />
            </div>
            <div className={currentTab === 'compare' ? '' : 'hidden'}>
              <CompareView 
                papers={papers} 
                selectedPapers={selectedPapers} 
                setCurrentTab={setCurrentTab} 
              />
            </div>
            <div className={currentTab === 'review' ? '' : 'hidden'}>
              <ReviewView 
                papers={papers} 
                selectedPapers={selectedPapers} 
                litReviews={litReviews} 
                setCurrentTab={setCurrentTab} 
                loadInitialData={loadInitialData} 
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// ==================== SIDEBAR COMPONENT ====================
function Sidebar({ currentTab, setCurrentTab, user, setUser, setPapers, setLitReviews }) {
  return (
    <aside className="w-64 glass flex flex-col justify-between border-r border-gray-800/60 h-screen fixed left-0 top-0 z-20">
      <div>
        {/* Logo */}
        <div className="p-6 flex items-center gap-3 border-b border-gray-800/40">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center glow-indigo">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg bg-gradient-to-r from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">ResearchBuddy</h1>
            <span className="text-[10px] text-indigo-400 font-medium tracking-wider uppercase">Agentic AI Platform</span>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="p-4 space-y-1.5">
          <button 
            onClick={() => setCurrentTab('dashboard')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
              currentTab === 'dashboard' 
                ? 'bg-gradient-to-r from-indigo-600/20 to-purple-600/10 border border-indigo-500/30 text-white shadow-lg shadow-indigo-950/20' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/30'
            }`}
          >
            <LayoutDashboard className="w-4.5 h-4.5" />
            Dashboard
          </button>
          
          <button 
            onClick={() => setCurrentTab('library')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
              currentTab === 'library' 
                ? 'bg-gradient-to-r from-indigo-600/20 to-purple-600/10 border border-indigo-500/30 text-white shadow-lg shadow-indigo-950/20' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/30'
            }`}
          >
            <BookOpen className="w-4.5 h-4.5" />
            Paper Library
          </button>

          <button 
            onClick={() => setCurrentTab('chat')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
              currentTab === 'chat' 
                ? 'bg-gradient-to-r from-indigo-600/20 to-purple-600/10 border border-indigo-500/30 text-white shadow-lg shadow-indigo-950/20' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/30'
            }`}
          >
            <MessageSquare className="w-4.5 h-4.5" />
            Chat Assistant
          </button>

          <button 
            onClick={() => setCurrentTab('compare')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
              currentTab === 'compare' 
                ? 'bg-gradient-to-r from-indigo-600/20 to-purple-600/10 border border-indigo-500/30 text-white shadow-lg shadow-indigo-950/20' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/30'
            }`}
          >
            <Columns className="w-4.5 h-4.5" />
            Paper Comparer
          </button>

          <button 
            onClick={() => setCurrentTab('review')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
              currentTab === 'review' 
                ? 'bg-gradient-to-r from-indigo-600/20 to-purple-600/10 border border-indigo-500/30 text-white shadow-lg shadow-indigo-950/20' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/30'
            }`}
          >
            <FileText className="w-4.5 h-4.5" />
            Literature Review
          </button>
        </nav>
      </div>

      {/* User / Profile Selector */}
      <div className="p-4 border-t border-gray-800/40 space-y-2">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-950/40 border border-gray-800/35">
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 flex items-center justify-center text-sm font-bold text-white shadow-md uppercase">
            {user?.email?.[0] || 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-xs font-semibold text-gray-200 truncate">{user?.email || 'Scholar'}</h4>
            <span className="text-[10px] text-indigo-400">Authenticated</span>
          </div>
        </div>
        <button
          onClick={() => {
            localStorage.removeItem('token');
            setUser(null);
            setPapers([]);
            setLitReviews([]);
          }}
          className="w-full py-2 bg-gray-900/60 hover:bg-rose-500/10 text-gray-400 hover:text-rose-450 rounded-xl text-[10px] font-bold border border-gray-850 hover:border-rose-500/20 transition-all"
        >
          Sign Out
        </button>
      </div>
    </aside>
  );
}

// ==================== AUTH VIEW COMPONENT ====================
function AuthView({ setUser }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setLoading(true);
    setError(null);

    try {
      let data;
      if (isLogin) {
        data = await login(email, password);
      } else {
        data = await register(email, password);
      }
      localStorage.setItem('token', data.token);
      setUser({ email: data.email });
    } catch (err) {
      setError(err.response?.data?.detail || "Authentication failed. Please check your details.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] px-4 w-full">
      <div className="w-full max-w-md p-8 rounded-2xl glass glow-indigo border border-indigo-500/15 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center mx-auto glow-indigo">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-2xl font-black tracking-tight text-white">
            {isLogin ? "Welcome to ResearchBuddy" : "Create Your Account"}
          </h2>
          <p className="text-xs text-gray-400">
            {isLogin ? "Log in to access your interactive papers" : "Sign up for a secure agentic research space"}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] uppercase font-bold text-gray-450">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@university.edu"
              className="w-full px-4 py-2.5 rounded-xl bg-gray-900 border border-gray-800 text-xs text-gray-200 placeholder-gray-650 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] uppercase font-bold text-gray-455">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2.5 rounded-xl bg-gray-900 border border-gray-800 text-xs text-gray-200 placeholder-gray-650 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              required
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-450 leading-relaxed">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-indigo-650 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-950/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin text-white" />
            ) : isLogin ? (
              "Log In"
            ) : (
              "Create Account"
            )}
          </button>
        </form>

        <div className="text-center pt-2 border-t border-gray-850">
          <button
            onClick={() => setIsLogin(!isLogin)}
            className="text-xs text-indigo-400 hover:underline font-semibold"
          >
            {isLogin ? "Don't have an account? Sign up" : "Already have an account? Log in"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ==================== DASHBOARD VIEW COMPONENT ====================
function DashboardView({ papers, stats, setCurrentTab }) {
  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header banner */}
      <div className="relative p-8 rounded-2xl bg-gradient-to-r from-indigo-950/40 via-purple-950/30 to-gray-950/40 border border-indigo-500/15 overflow-hidden glow-indigo">
        <div className="absolute top-0 right-0 w-[40%] h-full bg-gradient-to-bl from-indigo-500/10 via-purple-600/5 to-transparent rounded-full blur-3xl -z-10"></div>
        <div className="space-y-3 max-w-xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-xs font-semibold text-indigo-400">
            <Sparkles className="w-3.5 h-3.5" /> Welcome back, Scholar
          </div>
          <h2 className="text-3xl font-extrabold text-white tracking-tight">Accelerate Your Academic Research</h2>
          <p className="text-gray-400 text-sm leading-relaxed">
            ResearchBuddy uses agentic semantic analysis to read, summarize, compare, and draft literature reviews for your PDF papers instantly.
          </p>
          <div className="pt-2 flex gap-4">
            <button 
              onClick={() => setCurrentTab('library')}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-900/40 flex items-center gap-2 transition-all duration-200"
            >
              Upload Research Paper <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-6 rounded-2xl glass-interactive flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">Papers Uploaded</span>
            <h3 className="text-3xl font-black text-white">{stats.papersCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <BookOpen className="w-6 h-6 text-indigo-400" />
          </div>
        </div>

        <div className="p-6 rounded-2xl glass-interactive flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">Analysis Queries</span>
            <h3 className="text-3xl font-black text-white">{stats.chatsCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
            <MessageSquare className="w-6 h-6 text-purple-400" />
          </div>
        </div>

        <div className="p-6 rounded-2xl glass-interactive flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">Literature Reviews</span>
            <h3 className="text-3xl font-black text-white">{stats.reviewsCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center">
            <FileText className="w-6 h-6 text-pink-400" />
          </div>
        </div>
      </div>

      {/* Dashboard bottom half */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Library Quick List */}
        <div className="p-6 rounded-2xl glass border border-gray-800/40 space-y-6">
          <div className="flex items-center justify-between border-b border-gray-800/40 pb-4">
            <h4 className="font-bold text-base text-white">Recent Research Papers</h4>
            <button 
              onClick={() => setCurrentTab('library')}
              className="text-indigo-400 hover:text-indigo-300 text-xs font-semibold flex items-center gap-1 transition-colors"
            >
              View Library <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {papers.length === 0 ? (
            <div className="py-8 text-center text-gray-500 space-y-2">
              <BookOpenCheck className="w-10 h-10 mx-auto text-gray-700" />
              <p className="text-sm">No research papers in your library yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {papers.slice(0, 4).map((paper) => (
                <div key={paper.id} className="p-4 rounded-xl bg-gray-900/30 border border-gray-800/30 flex items-center justify-between hover:bg-gray-900/50 transition-colors">
                  <div className="space-y-1 flex-1 min-w-0 pr-4">
                    <p className="text-xs font-bold text-gray-200 truncate">{paper.title}</p>
                    <p className="text-[10px] text-gray-500">{paper.author}</p>
                  </div>
                  <button 
                    onClick={() => {
                      setActivePaperId(paper.id);
                      setCurrentTab('chat');
                    }}
                    className="p-2 bg-indigo-600/10 hover:bg-indigo-600 text-indigo-400 hover:text-white rounded-lg text-xs transition-all flex items-center gap-1.5 font-medium"
                  >
                    Analyze <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions / Getting Started */}
        <div className="p-6 rounded-2xl glass border border-gray-800/40 space-y-6">
          <h4 className="font-bold text-base text-white border-b border-gray-800/40 pb-4">Getting Started</h4>
          
          <div className="space-y-4">
            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-indigo-600/20 text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0">1</div>
              <div className="space-y-1">
                <h5 className="text-xs font-bold text-gray-200">Upload Research Papers</h5>
                <p className="text-[11px] text-gray-400">Go to Paper Library and drag and drop PDF articles to parse, chunk, and embed them.</p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-purple-600/20 text-purple-400 text-xs font-bold flex items-center justify-center shrink-0">2</div>
              <div className="space-y-1">
                <h5 className="text-xs font-bold text-gray-200">Interact in Real-Time</h5>
                <p className="text-[11px] text-gray-400">Navigate to Chat Assistant to read auto-generated section summaries and query papers using semantic search.</p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-pink-600/20 text-pink-400 text-xs font-bold flex items-center justify-center shrink-0">3</div>
              <div className="space-y-1">
                <h5 className="text-xs font-bold text-gray-200">Synthesize Literature</h5>
                <p className="text-[11px] text-gray-400">Compare papers inside a side-by-side comparison matrix, and create structured academic literature reviews.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== PAPER LIBRARY COMPONENT ====================
function LibraryView({ papers, selectedPapers, setSelectedPapers, setCurrentTab, loadInitialData }) {
  const [file, setFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && selectedFile.type === 'application/pdf') {
      setFile(selectedFile);
      setUploadError(null);
    } else {
      setUploadError("Please select a valid PDF file.");
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    setUploadProgress(10);
    setUploadError(null);

    try {
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => {
          if (prev >= 80) {
            clearInterval(progressInterval);
            return prev;
          }
          return prev + 15;
        });
      }, 1200);

      await uploadPaper(file, (progressEvent) => {
        const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        if (percentCompleted > 10) setUploadProgress(percentCompleted);
      });

      clearInterval(progressInterval);
      setUploadProgress(100);
      
      setTimeout(async () => {
        setFile(null);
        setIsUploading(false);
        setUploadProgress(0);
        await loadInitialData();
      }, 800);

    } catch (err) {
      setIsUploading(false);
      setUploadError(err.response?.data?.detail || "Upload failed. Please try again.");
    }
  };

  const handleDelete = async (id) => {
    try {
      await deletePaper(id);
      setSelectedPapers(prev => prev.filter(pid => pid !== id));
      await loadInitialData();
    } catch (error) {
      console.error("Failed to delete paper:", error);
    }
  };

  const toggleSelectPaper = (id) => {
    setSelectedPapers(prev => 
      prev.includes(id) 
        ? prev.filter(pid => pid !== id) 
        : [...prev, id]
    );
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Research Paper Library</h2>
          <p className="text-gray-400 text-xs">Manage and upload research articles to build your knowledge base.</p>
        </div>
      </div>

      {/* Upload Container */}
      <div className={`p-8 rounded-2xl glass border-2 border-dashed ${isUploading ? 'pulse-border-upload bg-indigo-950/5' : 'border-gray-800 hover:border-indigo-500/50 bg-gray-950/10'} flex flex-col items-center justify-center text-center transition-all duration-300`}>
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileChange}
          accept=".pdf"
          className="hidden" 
        />
        
        <UploadCloud className="w-12 h-12 text-indigo-400/80 mb-4" />
        
        {isUploading ? (
          <div className="w-full max-w-md space-y-4">
            <p className="text-sm font-bold text-gray-200">
              {uploadProgress < 100 ? "Uploading & Analyzing PDF..." : "Parsing chunks and cached summaries..."}
            </p>
            <div className="w-full h-1.5 bg-gray-950 rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              ></div>
            </div>
            <p className="text-[10px] text-gray-500">Do not close this page. Extracting sections and calling Gemini...</p>
          </div>
        ) : (
          <div className="space-y-4">
            {file ? (
              <div className="space-y-3">
                <div className="px-4 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                  <span className="text-xs font-bold text-gray-300">{file.name}</span>
                </div>
                <div className="flex gap-3 justify-center">
                  <button 
                    onClick={() => setFile(null)}
                    className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-gray-300 rounded-lg text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleUpload}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-950/20 transition-all"
                  >
                    Start Processing
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm text-gray-300">
                  <button 
                    onClick={() => fileInputRef.current.click()}
                    className="text-indigo-400 hover:underline font-bold"
                  >
                    Click to choose
                  </button> or drag & drop academic research PDF here
                </p>
                <p className="text-[10px] text-gray-500">Supports standard single or multi-page PDF papers.</p>
              </>
            )}

            {uploadError && (
              <p className="text-xs text-rose-400 font-medium">{uploadError}</p>
            )}
          </div>
        )}
      </div>

      {/* Papers Grid/List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-gray-800/40 pb-4">
          <h3 className="font-bold text-base text-white">Stored Papers ({papers.length})</h3>
          
          {selectedPapers.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400">{selectedPapers.length} selected</span>
              <button 
                onClick={() => setCurrentTab('compare')}
                className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold transition-all"
              >
                Compare Papers
              </button>
              <button 
                onClick={() => setCurrentTab('review')}
                className="px-4 py-1.5 bg-pink-600 hover:bg-pink-500 text-white rounded-lg text-xs font-semibold transition-all"
              >
                Generate Review
              </button>
            </div>
          )}
        </div>

        {papers.length === 0 ? (
          <div className="py-16 text-center glass rounded-2xl border border-gray-800/40 text-gray-500 space-y-3">
            <BookOpenCheck className="w-12 h-12 mx-auto text-gray-700" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-gray-400">Library Empty</p>
              <p className="text-xs text-gray-500 max-w-xs mx-auto">Upload PDF research articles above to begin semantic exploration.</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {papers.map((paper) => {
              const isSelected = selectedPapers.includes(paper.id);
              return (
                <div 
                  key={paper.id} 
                  className={`p-5 rounded-2xl glass-interactive border flex flex-col justify-between h-[180px] ${
                    isSelected ? 'border-indigo-500/50 bg-indigo-950/5' : 'border-gray-800/60'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="text-xs font-bold text-gray-200 line-clamp-2 pr-4">{paper.title}</h4>
                      <input 
                        type="checkbox" 
                        checked={isSelected}
                        onChange={() => toggleSelectPaper(paper.id)}
                        className="w-4 h-4 rounded text-indigo-600 bg-gray-950 border-gray-800 focus:ring-indigo-500 shrink-0 cursor-pointer"
                      />
                    </div>
                    <p className="text-[10px] text-gray-500 line-clamp-1">Author: {paper.author}</p>
                  </div>

                  <div className="pt-4 flex items-center justify-between border-t border-gray-800/30">
                    <span className="text-[9px] text-gray-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(paper.uploaded_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}
                    </span>

                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => handleDelete(paper.id)}
                        className="p-1.5 text-gray-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all"
                        title="Delete Paper"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      
                      <button 
                        onClick={() => {
                          setSelectedPapers([paper.id]);
                          setActivePaperId(paper.id);
                          setCurrentTab('chat');
                        }}
                        className="px-3.5 py-1.5 bg-indigo-600/15 hover:bg-indigo-600 text-indigo-400 hover:text-white rounded-lg text-[10px] font-bold transition-all flex items-center gap-1"
                      >
                        Analyze <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== INTERACTIVE CHAT COMPONENT ====================
function ChatView({ papers, setCurrentTab, activePaperId, setActivePaperId }) {
  const [summaries, setSummaries] = useState({});
  const [activeSummarySection, setActiveSummarySection] = useState('abstract');
  const [loadingSummary, setLoadingSummary] = useState(false);
  
  // Chat states
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (activePaperId) {
      loadPaperSummaries(activePaperId);
      loadChatHistory(activePaperId);
    }
  }, [activePaperId]);

  const loadPaperSummaries = async (paperId) => {
    setLoadingSummary(true);
    try {
      const data = await getPaperSummary(paperId);
      setSummaries(data);
    } catch (error) {
      console.error("Error loading summaries:", error);
    } finally {
      setLoadingSummary(false);
    }
  };

  const loadChatHistory = async (paperId) => {
    try {
      const data = await getChatHistory(paperId);
      const formatted = data.map(h => ({
        role: h.role,
        content: h.content,
        sources: []
      }));
      setMessages(formatted.length > 0 ? formatted : [
        {
          role: 'assistant',
          content: `Hello! I am your ResearchBuddy. I have analyzed this paper. You can ask me any questions about the dataset, model architecture, methodology, or results. What would you like to know?`,
          sources: []
        }
      ]);
    } catch (error) {
      console.error("Error loading chat history:", error);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputValue.trim() || !activePaperId) return;

    const userQuery = inputValue;
    setInputValue('');
    setMessages(prev => [...prev, { role: 'user', content: userQuery }]);
    setSendingMessage(true);

    try {
      const response = await sendChatMessage(userQuery, [activePaperId]);
      setMessages(prev => [
        ...prev, 
        { 
          role: 'assistant', 
          content: response.answer, 
          sources: response.sources 
        }
      ]);
    } catch (error) {
      console.error("Chat message error:", error);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: "Sorry, I encountered an error while processing your request. Please try again.",
          sources: []
        }
      ]);
    } finally {
      setSendingMessage(false);
    }
  };

  return (
    <div className="h-[calc(100vh-100px)] flex flex-col space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Interactive Research Chat</h2>
          <p className="text-gray-400 text-xs">Query paper details and examine automated section summaries.</p>
        </div>
        
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400 font-semibold">Active Paper:</span>
          <select 
            value={activePaperId}
            onChange={(e) => setActivePaperId(e.target.value)}
            className="px-4 py-2 rounded-xl bg-gray-900 border border-gray-800 text-xs font-semibold text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 max-w-sm"
          >
            {papers.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </div>
      </div>

      {papers.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-3 glass p-8 rounded-2xl max-w-md">
            <BookOpenCheck className="w-12 h-12 mx-auto text-gray-700" />
            <p className="text-sm font-bold text-gray-300">Upload a paper first</p>
            <p className="text-xs text-gray-500">You need to upload at least one research paper in your library to start chatting.</p>
            <button 
              onClick={() => setCurrentTab('library')}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold"
            >
              Go to Library
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0">
          {/* Left Column: Summary Viewer */}
          <div className="lg:col-span-5 glass rounded-2xl border border-gray-800/50 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-800/40 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> Section Summarizer
              </span>
              <Info className="w-4.5 h-4.5 text-gray-500" title="Section-wise summaries automatically generated by Gemini on upload." />
            </div>

            <div className="flex border-b border-gray-800/30 overflow-x-auto text-[10px] uppercase font-bold text-gray-400">
              {['abstract', 'introduction', 'methodology', 'results', 'conclusion'].map((sec) => (
                <button
                  key={sec}
                  onClick={() => setActiveSummarySection(sec)}
                  className={`flex-1 py-3 text-center border-b-2 whitespace-nowrap px-3 transition-colors ${
                    activeSummarySection === sec 
                      ? 'border-indigo-500 text-indigo-400 bg-indigo-500/5' 
                      : 'border-transparent hover:text-gray-300'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>

            <div className="flex-1 p-5 overflow-y-auto bg-gray-950/20 text-sm leading-relaxed text-gray-300">
              {loadingSummary ? (
                <div className="h-full flex items-center justify-center">
                  <Loader className="w-6 h-6 animate-spin text-indigo-500" />
                </div>
              ) : (
                <div className="prose prose-invert prose-sm max-w-none">
                  {summaries[activeSummarySection] ? (
                    <div className="space-y-3">
                      {renderMarkdown(summaries[activeSummarySection])}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 italic text-center py-10">
                      No cached summary details for this section. The parser did not identify the "{activeSummarySection}" heading in the PDF text structure.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Chat Feed */}
          <div className="lg:col-span-7 glass rounded-2xl border border-gray-800/50 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-800/40 bg-gray-950/20 flex items-center gap-2">
              <Bot className="w-5 h-5 text-indigo-400" />
              <span className="text-xs font-bold text-gray-300">RAG Chat Session</span>
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              {messages.map((msg, idx) => (
                <div key={idx} className={`flex gap-3 max-w-[85%] ${msg.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow ${
                    msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-gray-900 border border-gray-850 text-indigo-400'
                  }`}>
                    {msg.role === 'user' ? <User className="w-4.5 h-4.5" /> : <Bot className="w-4.5 h-4.5" />}
                  </div>

                  <div className={`p-4 rounded-xl space-y-3 ${
                    msg.role === 'user' 
                      ? 'bg-gradient-to-tr from-indigo-600 to-indigo-700 text-white shadow-md' 
                      : 'bg-gray-900/60 border border-gray-800/40 text-gray-200'
                  }`}>
                    <div className="space-y-1.5 leading-relaxed text-xs text-gray-200">
                      {renderMarkdown(msg.content)}
                    </div>
                    
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2 border-t border-gray-800/30">
                        <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider block mb-1.5">References & Citations</span>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.map((src) => (
                            <span 
                              key={src.index} 
                              className="px-2 py-0.5 rounded bg-gray-950/60 border border-gray-850 text-[9px] text-gray-400 hover:text-indigo-400 transition-colors cursor-help"
                              title={`Similarity Score: ${(src.similarity * 100).toFixed(1)}%`}
                            >
                              [Source {src.index}] Chunk {src.chunk_index}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              
              {sendingMessage && (
                <div className="flex gap-3 max-w-[80%]">
                  <div className="w-8 h-8 rounded-lg bg-gray-900 border border-gray-850 text-indigo-400 flex items-center justify-center shrink-0">
                    <Bot className="w-4.5 h-4.5" />
                  </div>
                  <div className="p-4 rounded-xl bg-gray-900/60 border border-gray-800/40 text-gray-400 flex items-center gap-2">
                    <Loader className="w-4 h-4 animate-spin text-indigo-500" />
                    <span className="text-xs">Searching database and consulting Gemini...</span>
                  </div>
                </div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-4 border-t border-gray-800/40 bg-gray-950/40 flex gap-2">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Ask a question about the methodology, limitation, accuracy..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-gray-900 border border-gray-800 text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                disabled={sendingMessage}
              />
              <button
                type="submit"
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow shadow-indigo-950/20 transition-all flex items-center gap-1.5"
                disabled={sendingMessage || !inputValue.trim()}
              >
                Ask <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== PAPER COMPARER COMPONENT ====================
function CompareView({ papers, selectedPapers, setCurrentTab }) {
  const [comparisonData, setComparisonData] = useState([]);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState(null);

  const runComparison = async () => {
    if (selectedPapers.length < 2) return;
    setComparing(true);
    setError(null);
    try {
      const data = await comparePapers(selectedPapers);
      setComparisonData(data);
    } catch (err) {
      setError("Comparison failed. Could not fetch metadata from Gemini.");
    } finally {
      setComparing(false);
    }
  };

  useEffect(() => {
    if (selectedPapers.length >= 2) {
      runComparison();
    }
  }, [selectedPapers]);

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div>
        <h2 className="text-2xl font-extrabold text-white">Multi-Paper Comparer</h2>
        <p className="text-gray-400 text-xs">Compare dataset, models, and key contributions side-by-side.</p>
      </div>

      {selectedPapers.length < 2 ? (
        <div className="py-16 text-center glass rounded-2xl border border-gray-800/40 text-gray-500 space-y-4">
          <Columns className="w-12 h-12 mx-auto text-gray-700" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-gray-400">Select papers to compare</p>
            <p className="text-xs text-gray-500 max-w-xs mx-auto">You need to select at least 2 papers in the Paper Library to view comparison matrices.</p>
          </div>
          <button 
            onClick={() => setCurrentTab('library')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow"
          >
            Select Papers
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <span className="text-xs text-gray-400 font-medium">{selectedPapers.length} papers selected</span>
            <button
              onClick={runComparison}
              disabled={comparing}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow disabled:opacity-50 transition-all flex items-center gap-1.5"
            >
              {comparing && <Loader className="w-3.5 h-3.5 animate-spin" />}
              Refresh Comparison Matrix
            </button>
          </div>

          {comparing ? (
            <div className="py-20 text-center glass rounded-2xl border border-gray-800/40 flex flex-col items-center justify-center gap-3">
              <Loader className="w-8 h-8 animate-spin text-indigo-500" />
              <p className="text-xs text-gray-400">Querying embeddings and analyzing architectures with Gemini...</p>
            </div>
          ) : error ? (
            <p className="text-sm text-rose-400 font-semibold">{error}</p>
          ) : (
            <div className="glass rounded-2xl border border-gray-800/40 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-950/80 border-b border-gray-800/50 text-[10px] uppercase font-bold text-indigo-400 tracking-wider">
                      <th className="p-4 w-1/4">Feature / Metric</th>
                      {comparisonData.map((data) => (
                        <th key={data.id} className="p-4 min-w-[200px] border-l border-gray-800/40">
                          {data.title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/30 text-gray-300">
                    <tr>
                      <td className="p-4 font-bold bg-gray-950/20 text-gray-200">Dataset Used</td>
                      {comparisonData.map((data) => (
                        <td key={data.id} className="p-4 border-l border-gray-800/20 bg-gray-900/10 font-medium">{data.dataset}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-4 font-bold bg-gray-950/20 text-gray-200">Model / Architecture</td>
                      {comparisonData.map((data) => (
                        <td key={data.id} className="p-4 border-l border-gray-800/20 bg-gray-900/10 font-medium">{data.model}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-4 font-bold bg-gray-950/20 text-gray-200">Key Methodology</td>
                      {comparisonData.map((data) => (
                        <td key={data.id} className="p-4 border-l border-gray-800/20 bg-gray-900/10 font-medium leading-relaxed">{data.methodology}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-4 font-bold bg-gray-950/20 text-gray-200">Main Accuracy / Metric</td>
                      {comparisonData.map((data) => (
                        <td key={data.id} className="p-4 border-l border-gray-800/20 bg-gray-900/10 font-medium text-emerald-400 font-semibold">{data.accuracy}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-4 font-bold bg-gray-950/20 text-gray-200">Key Contribution</td>
                      {comparisonData.map((data) => (
                        <td key={data.id} className="p-4 border-l border-gray-800/20 bg-gray-900/10 font-medium leading-relaxed">{data.contribution}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ==================== LITERATURE REVIEW COMPONENT ====================
function ReviewView({ papers, selectedPapers, litReviews, setCurrentTab, loadInitialData }) {
  const [topic, setTopic] = useState('');
  const [generating, setGenerating] = useState(false);
  const [reviewResult, setReviewResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  const steps = [
    "Retrieving research chunks from selected documents...",
    "Analyzing methodologies and datasets...",
    "Synthesizing related results and findings...",
    "Structuring literature review chapters...",
    "Polishing academic prose with Gemini API..."
  ];

  useEffect(() => {
    let interval;
    if (generating) {
      setCurrentStep(0);
      interval = setInterval(() => {
        setCurrentStep(prev => (prev < steps.length - 1 ? prev + 1 : prev));
      }, 3000);
    }
    return () => clearInterval(interval);
  }, [generating]);

  const handleGenerateReview = async (e) => {
    e.preventDefault();
    if (!topic.trim() || selectedPapers.length === 0) return;

    setGenerating(true);
    setReviewResult(null);

    try {
      const result = await generateLiteratureReview(topic, selectedPapers);
      setReviewResult(result);
      await loadInitialData();
    } catch (error) {
      console.error("Lit review generation failed:", error);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!reviewResult) return;
    navigator.clipboard.writeText(reviewResult.review_text || reviewResult);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h2 className="text-2xl font-extrabold text-white">Literature Review Creator</h2>
        <p className="text-gray-400 text-xs">Synthesize research papers automatically into structured review drafts.</p>
      </div>

      {selectedPapers.length === 0 ? (
        <div className="py-16 text-center glass rounded-2xl border border-gray-800/40 text-gray-500 space-y-4">
          <FileText className="w-12 h-12 mx-auto text-gray-700" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-gray-400">Select papers for review</p>
            <p className="text-xs text-gray-500 max-w-xs mx-auto">You need to select at least 1 paper in the Paper Library to synthesize.</p>
          </div>
          <button 
            onClick={() => setCurrentTab('library')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow"
          >
            Select Papers
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Form config */}
          <div className="lg:col-span-5 glass p-6 rounded-2xl border border-gray-800/50 space-y-6">
            <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider block border-b border-gray-800/40 pb-2">Configuration</span>
            
            <form onSubmit={handleGenerateReview} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold text-gray-400">Synthesize Topic / Prompt</label>
                <input 
                  type="text" 
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Performance of Transformer Models in Image Classification"
                  className="w-full px-4 py-2.5 rounded-xl bg-gray-900 border border-gray-800 text-xs text-gray-200 placeholder-gray-650 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  disabled={generating}
                />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] uppercase font-bold text-gray-400 block">Synthesizing papers ({selectedPapers.length})</span>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {papers.filter(p => selectedPapers.includes(p.id)).map(paper => (
                    <div key={paper.id} className="p-2 rounded bg-gray-950/60 border border-gray-800/30 text-[10px] font-medium text-gray-400 truncate">
                      {paper.title}
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={generating || !topic.trim()}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-950/20 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {generating ? "Generating..." : "Generate Review"}
                <Sparkles className="w-4 h-4" />
              </button>
            </form>

            {/* Previously generated reviews quick history */}
            {litReviews.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-gray-800/40">
                <span className="text-[10px] uppercase font-bold text-gray-400 block">Review History</span>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {litReviews.map((rev) => (
                    <button
                      key={rev.id}
                      onClick={() => setReviewResult(rev)}
                      className="w-full text-left p-3 rounded-xl bg-gray-900/30 border border-gray-850 hover:bg-gray-900/60 transition-colors flex items-center justify-between"
                    >
                      <span className="text-[10px] font-bold text-gray-300 truncate pr-4">{rev.title}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Display Review */}
          <div className="lg:col-span-7 glass rounded-2xl border border-gray-800/50 flex flex-col overflow-hidden min-h-[400px]">
            <div className="p-4 border-b border-gray-800/40 bg-gray-950/20 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-350">Academic Literature Review Draft</span>
              {reviewResult && (
                <button 
                  onClick={handleCopy}
                  className="px-3 py-1.5 bg-indigo-600/10 hover:bg-indigo-600 text-indigo-400 hover:text-white border border-indigo-500/20 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-all"
                >
                  {copied ? "Copied!" : <><Copy className="w-3.5 h-3.5" /> Copy Draft</>}
                </button>
              )}
            </div>

            {generating ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 gap-4 text-center">
                <Loader className="w-8 h-8 animate-spin text-indigo-500" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-gray-200">Writing Draft Review...</p>
                  <p className="text-[10px] text-gray-500 animate-pulse">{steps[currentStep]}</p>
                </div>
              </div>
            ) : reviewResult ? (
              <div className="flex-1 p-6 overflow-y-auto bg-gray-950/10 space-y-6">
                <h3 className="text-sm font-black text-white border-b border-gray-850 pb-2">{reviewResult.title || `Review: ${topic}`}</h3>
                
                <div className="prose prose-invert prose-xs max-w-none text-gray-300 leading-relaxed space-y-4">
                  {renderMarkdown(reviewResult.review_text || reviewResult)}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-gray-500 italic text-xs">
                Review draft has not been generated yet. Configure options on the left and click "Generate Review".
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== MARKDOWN RENDERER HELPERS ====================
function renderMarkdown(text) {
  if (!text) return null;
  
  const lines = text.split('\n');
  
  return lines.map((line, lineIdx) => {
    // 1. Check for headers
    const headerMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const content = headerMatch[2];
      const parsedContent = parseInlineMarkdown(content);
      
      if (level === 1) return <h1 key={lineIdx} className="text-base font-extrabold text-white mt-3 mb-1">{parsedContent}</h1>;
      if (level === 2) return <h2 key={lineIdx} className="text-sm font-bold text-white mt-2 mb-1">{parsedContent}</h2>;
      return <h3 key={lineIdx} className="text-xs font-bold text-indigo-400 mt-2 mb-1">{parsedContent}</h3>;
    }
    
    // 2. Check for bullet points
    const bulletMatch = line.match(/^[\*\-]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <li key={lineIdx} className="list-disc ml-4 text-xs text-gray-300 leading-relaxed">
          {parseInlineMarkdown(bulletMatch[1])}
        </li>
      );
    }
    
    // Default paragraph
    if (line.trim() === '') return <div key={lineIdx} className="h-2" />;
    return (
      <p key={lineIdx} className="text-xs text-gray-205 leading-relaxed">
        {parseInlineMarkdown(line)}
      </p>
    );
  });
}

function parseInlineMarkdown(text) {
  const parts = [];
  let currentIndex = 0;
  
  // Bold (**...**), Italic (*...*), Code (`...`)
  const regex = /(\*\*|__)(.*?)\1|(\*)(.*?)\3|(`)(.*?)\5/g;
  let match;
  
  while ((match = regex.exec(text)) !== null) {
    const matchIndex = match.index;
    
    if (matchIndex > currentIndex) {
      parts.push(text.substring(currentIndex, matchIndex));
    }
    
    if (match[1]) {
      parts.push(<strong key={matchIndex} className="font-bold text-white">{match[2]}</strong>);
    } else if (match[3]) {
      parts.push(<em key={matchIndex} className="italic text-gray-100">{match[4]}</em>);
    } else if (match[5]) {
      parts.push(<code key={matchIndex} className="px-1.5 py-0.5 rounded bg-gray-950 font-mono text-[10px] text-pink-400">{match[6]}</code>);
    }
    
    currentIndex = regex.lastIndex;
  }
  
  if (currentIndex < text.length) {
    parts.push(text.substring(currentIndex));
  }
  
  return parts.length > 0 ? parts : text;
}

