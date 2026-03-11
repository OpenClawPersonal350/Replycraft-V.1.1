import React, { createContext, useContext, useCallback, useMemo, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { onAuthStateChanged, type User as FirebaseUser, signOut as firebaseSignOut } from "firebase/auth";
import { auth, firebaseSignOut } from "@/lib/firebase";
import { setAuthToken, clearAuthToken, setFirebaseToken, clearFirebaseToken, clearAllTokens, getAuthToken, getFirebaseToken, apiClient } from "@/api/client";
import type { User } from "@/api/types";

// ==========================================
// Auth Context — Unified Firebase + JWT Authentication
// ==========================================

interface AuthContextValue {
  /** Current authenticated user */
  user: User | null;
  /** Whether we're still checking auth status */
  isLoading: boolean;
  /** Whether user is authenticated */
  isAuthenticated: boolean;
  /** Firebase user (if using Firebase auth) */
  firebaseUser: FirebaseUser | null;
  /** Persist token and refetch current user */
  login: (token: string, firebaseToken?: string) => Promise<void>;
  /** Remove all tokens and clear user state */
  logout: () => Promise<void>;
  /** Refresh user data from backend */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isUserLoading, setIsUserLoading] = useState(false);

  // Fetch user data from backend
  const fetchUser = useCallback(async () => {
    const token = getAuthToken() || getFirebaseToken();
    if (!token) {
      setUser(null);
      return null;
    }

    try {
      const response = await apiClient<{ user: User }>('/auth/me', {
        method: 'GET'
      });
      setUser(response.user);
      return response.user;
    } catch (error) {
      console.error('Failed to fetch user:', error);
      // Token might be invalid, clear tokens
      clearAllTokens();
      setUser(null);
      return null;
    }
  }, []);

  // Listen to Firebase auth state
  useEffect(() => {
    if (!auth) {
      // Firebase not configured - check for existing JWT token only
      setIsCheckingAuth(false);
      // Try to fetch user if we have a token
      const token = getAuthToken();
      if (token) {
        fetchUser();
      }
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setFirebaseUser(fbUser);
        try {
          // Get fresh ID token
          const idToken = await fbUser.getIdToken();
          setFirebaseToken(idToken);
        } catch (e) {
          console.error('Error getting Firebase token:', e);
        }
      } else {
        setFirebaseUser(null);
        clearFirebaseToken();
      }
      setIsCheckingAuth(false);
    });

    return () => unsubscribe();
  }, [fetchUser]);

  // Initial user fetch on mount
  useEffect(() => {
    const token = getAuthToken() || getFirebaseToken();
    if (token && !isCheckingAuth) {
      setIsUserLoading(true);
      fetchUser().finally(() => setIsUserLoading(false));
    }
  }, [isCheckingAuth, fetchUser]);

  const login = useCallback(async (token: string, firebaseToken?: string) => {
    setAuthToken(token);
    if (firebaseToken) {
      setFirebaseToken(firebaseToken);
    }
    // Fetch user data after login
    await fetchUser();
  }, [fetchUser]);

  const logout = useCallback(async () => {
    // Sign out from Firebase
    if (auth) {
      try {
        await firebaseSignOut(auth);
      } catch (e) {
        console.log('Firebase signout error (can be ignored):', e);
      }
    }
    
    clearAllTokens();
    setUser(null);
    setFirebaseUser(null);
    
    // Redirect to login
    window.location.href = '/login';
  }, []);

  const refreshUser = useCallback(async () => {
    setIsUserLoading(true);
    try {
      await fetchUser();
    } finally {
      setIsUserLoading(false);
    }
  }, [fetchUser]);

  const isLoading = isCheckingAuth || isUserLoading;
  const isAuth = !!user || !!firebaseUser;

  const value = useMemo<AuthContextValue>(
    () => ({
      user: user ?? null,
      isLoading,
      isAuthenticated: isAuth,
      firebaseUser,
      login,
      logout,
      refreshUser,
    }),
    [user, isLoading, isAuth, firebaseUser, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

// ==========================================
// Route Guard — Protected Route Component
// ==========================================

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  // Show loading spinner while checking auth
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// ==========================================
// Public Route Guard — Redirect authenticated users
// ==========================================

interface PublicRouteProps {
  children: React.ReactNode;
}

export function PublicRoute({ children }: PublicRouteProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  // Show loading while checking auth
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Redirect to dashboard if already authenticated
  if (isAuthenticated) {
    // @ts-ignore - location.state may have 'from'
    const from = location.state?.from?.pathname || "/dashboard";
    return <Navigate to={from} replace />;
  }

  return <>{children}</>;
}
