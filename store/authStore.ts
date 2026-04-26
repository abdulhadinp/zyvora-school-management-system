import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

type SchoolRow = Database['public']['Tables']['schools']['Row'];
type UserRole = Database['public']['Enums']['user_role'];

type AuthState = {
  user: User | null;
  school: SchoolRow | null;
  role: UserRole | null;
  loading: boolean;
  setAuthState: (payload: { user: User | null; school: SchoolRow | null; role: UserRole | null }) => void;
  setLoading: (loading: boolean) => void;
  clearAuth: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  school: null,
  role: null,
  loading: true,
  setAuthState: ({ user, school, role }) => set({ user, school, role, loading: false }),
  setLoading: (loading) => set({ loading }),
  clearAuth: () => set({ user: null, school: null, role: null, loading: false })
}));