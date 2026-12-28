'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAppDispatch, useAppSelector } from '@/lib/store/hooks';
import { setUser, setLoading } from '@/lib/store/slices/userSlice';
import { User } from '@/lib/types';

/**
 * SessionRestorer component
 * 
 * This component runs on mount and checks for an active Supabase session.
 * If a session exists, it fetches the user data and populates Redux.
 * This ensures Redux state persists across page navigations and refreshes.
 */
export function SessionRestorer() {
  const dispatch = useAppDispatch();
  const { isAuthenticated } = useAppSelector((state) => state.user);

  useEffect(() => {
    // Only restore if not already authenticated
    if (isAuthenticated) {
      dispatch(setLoading(false));
      return;
    }

    const restoreSession = async () => {
      try {
        dispatch(setLoading(true));

        const supabase = createClient();
        
        // Check for active session
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          console.error('[SessionRestorer] Error getting session:', sessionError);
          dispatch(setLoading(false));
          return;
        }

        if (!session?.user) {
          dispatch(setLoading(false));
          return;
        }


        // Fetch user data from API
        const userResponse = await fetch('/api/users/me');
        
        if (userResponse.ok) {
          const userData = await userResponse.json();
          
          const user: User = {
            id: userData.id,
            email: userData.email,
            name: userData.name,
            phone: userData.phone,
            avatar: userData.avatar,
            created_at: userData.created_at,
            updated_at: userData.updated_at,
          };
          
          dispatch(setUser({
            user,
            memberships: userData.memberships || [],
            permissions: userData.permissions ?? {},
          }));
        }
      } catch (error) {
        console.error('[SessionRestorer] Error restoring session:', error);
      } finally {
        dispatch(setLoading(false));
      }
    };

    restoreSession();
  }, [dispatch, isAuthenticated]);

  return null; // This component doesn't render anything
}
