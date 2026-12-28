'use client';

import { useState } from 'react';
import { useAppDispatch } from '@/lib/store/hooks';
import { setUser, clearUser, setLoading } from '@/lib/store/slices/userSlice';
import { User } from '@/lib/types';
import type { DemoPersona } from '@/lib/demo';

interface LoginCredentials {
  email: string;
  password: string;
}

interface LoginResponse {
  user: {
    id: string;
    email: string | null;
    name: string | null;
    created_at: string;
    updated_at: string;
  };
  memberships: any[];
  permissions: Record<string, any>;
}

export function useAuth() {
  const dispatch = useAppDispatch();
  // Separate from the store flag, which tracks session restore and can change mid-hydration.
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (url: string, body: unknown): Promise<User | null> => {
    try {
      setIsLoading(true);
      dispatch(setLoading(true));
      setError(null);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        console.error('[useAuth] Login failed:', data.error);
        setError(data.error || 'Login failed');
        return null;
      }

      const loginData = data as LoginResponse;
      
      const user: User = {
        id: loginData.user.id,
        email: loginData.user.email,
        name: loginData.user.name,
        created_at: loginData.user.created_at,
        updated_at: loginData.user.updated_at,
      };

      dispatch(setUser({
        user,
        memberships: loginData.memberships,
        permissions: loginData.permissions ?? {},
      }));
      
      return user;
    } catch (err) {
      console.error('[useAuth] Login error:', err);
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setIsLoading(false);
      dispatch(setLoading(false));
    }
  };

  const login = (credentials: LoginCredentials) => signIn('/api/auth/login', credentials);
  const loginAsDemo = (persona: DemoPersona) => signIn('/api/auth/demo-login', { persona });

  const logout = async (): Promise<void> => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Logout failed');
        return;
      }
      setError(null);
      dispatch(clearUser());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logout failed');
      dispatch(clearUser());
    }
  };

  return {
    login,
    loginAsDemo,
    logout,
    error,
    isLoading,
  };
}

