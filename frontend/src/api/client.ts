// ==========================================
// API Client - Central HTTP layer with Firebase Auth
// ==========================================

import { auth, googleProvider, firebaseSignInWithPopup, firebaseSignOut as firebaseSignOutExport } from './firebase';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * If true, do not JSON.stringify the body (e.g. for FormData).
   */
  raw?: boolean;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

// Store Firebase ID token and JWT
let firebaseIdToken: string | null = localStorage.getItem('firebase_token');
let authToken: string | null = localStorage.getItem("auth_token");

export function setFirebaseToken(token: string) {
  firebaseIdToken = token;
  localStorage.setItem('firebase_token', token);
}

export function getFirebaseToken(): string | null {
  return firebaseIdToken;
}

export function clearFirebaseToken() {
  firebaseIdToken = null;
  localStorage.removeItem('firebase_token');
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setAuthToken(token: string) {
  authToken = token;
  localStorage.setItem("auth_token", token);
}

export function clearAuthToken() {
  authToken = null;
  localStorage.removeItem("auth_token");
}

export function clearAllTokens() {
  clearAuthToken();
  clearFirebaseToken();
}

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, headers = {}, raw = false } = options;

  // Prefer Firebase token, fallback to regular JWT
  const token = firebaseIdToken || authToken;

  const defaultHeaders: Record<string, string> = {
    ...(raw ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${endpoint}`, {
      method,
      headers: defaultHeaders,
      body: body ? (raw ? (body as BodyInit) : JSON.stringify(body)) : undefined,
    });
  } catch (networkError) {
    // Network error - server not reachable
    throw new ApiError("Network error — unable to reach backend. Please check your connection.", 0);
  }

  if (!response.ok) {
    let errorData: { message?: string; error?: string } = {};
    try {
      errorData = await response.json();
    } catch {
      // non-JSON error body
    }

    // Get the best error message
    const errorMessage = errorData.message || errorData.error || `API error: ${response.status}`;

    // Auto-logout on 401
    if (response.status === 401) {
      clearAllTokens();
      // Only redirect if not already on login page
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
    }

    throw new ApiError(errorMessage, response.status, errorData);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

// ==========================================
// Firebase Authentication Functions
// ==========================================

export async function loginWithGoogle(): Promise<string> {
  if (!auth || !googleProvider) {
    throw new Error('Firebase is not initialized. Please check your configuration.');
  }
  
  try {
    const result = await firebaseSignInWithPopup(auth, googleProvider);
    const idToken = await result.user.getIdToken();
    
    // Send token to backend to create/get user
    const response = await apiClient<{ user: unknown; token: string }>('/auth/firebase-login', {
      method: 'POST',
      body: { idToken }
    });
    
    // Store both Firebase token and backend JWT
    setFirebaseToken(idToken);
    setAuthToken(response.token);
    
    return response.token;
  } catch (error: unknown) {
    // Clean up on failure
    clearFirebaseToken();
    clearAuthToken();
    
    if (error instanceof ApiError) {
      throw new Error(error.message);
    }
    
    if (error instanceof Error) {
      // Check for common Firebase errors
      if (error.message.includes('popup-closed-by-user')) {
        throw new Error('Sign-in was cancelled. Please try again.');
      }
      if (error.message.includes('network-request-failed')) {
        throw new Error('Network error. Please check your connection.');
      }
      throw error;
    }
    
    throw new Error('Google sign-in failed. Please try again.');
  }
}

export async function logoutFirebase() {
  try {
    if (auth) {
      await firebaseSignOutExport(auth);
    }
  } catch (e) {
    console.log('Firebase logout error (can be ignored):', e);
  }
  clearAllTokens();
}
