import axios from 'axios';

// We use an environment variable VITE_API_URL in production,
// falling back to empty string (which uses the local Vite dev proxy) in development.
const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  timeout: 60000, // Summarization or Lit Reviews might take some time (60 seconds max)
});

// Interceptor to attach the token
API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export const register = async (email, password) => {
  const formData = new FormData();
  formData.append('email', email);
  formData.append('password', password);
  const response = await API.post('/api/auth/register', formData);
  return response.data;
};

export const login = async (email, password) => {
  const formData = new FormData();
  formData.append('email', email);
  formData.append('password', password);
  const response = await API.post('/api/auth/login', formData);
  return response.data;
};

export const getMe = async () => {
  const response = await API.get('/api/auth/me');
  return response.data;
};

export const getPapers = async () => {
  const response = await API.get('/api/papers');
  return response.data;
};

export const uploadPaper = async (file, onUploadProgress) => {
  const formData = new FormData();
  formData.append('file', file);
  
  const response = await API.post('/api/papers/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress,
  });
  return response.data;
};

export const deletePaper = async (paperId) => {
  const response = await API.delete(`/api/papers/${paperId}`);
  return response.data;
};

export const getPaperSummary = async (paperId) => {
  const response = await API.get(`/api/papers/${paperId}/summary`);
  return response.data;
};

export const sendChatMessage = async (query, paperIds = []) => {
  const formData = new FormData();
  formData.append('query', query);
  if (paperIds.length > 0) {
    formData.append('paper_ids', paperIds.join(','));
  }
  
  const response = await API.post('/api/chat', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export const getChatHistory = async (paperId = null) => {
  const params = {};
  if (paperId) params.paper_id = paperId;
  const response = await API.get('/api/chat/history', { params });
  return response.data;
};

export const comparePapers = async (paperIds) => {
  const response = await API.post('/api/papers/compare', paperIds, {
    headers: {
      'Content-Type': 'application/json',
    },
  });
  return response.data;
};

export const generateLiteratureReview = async (topic, paperIds) => {
  const formData = new FormData();
  formData.append('topic', topic);
  formData.append('paper_ids', paperIds.join(','));
  
  const response = await API.post('/api/literature-review/generate', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export const getLiteratureReviews = async () => {
  const response = await API.get('/api/literature-reviews');
  return response.data;
};
