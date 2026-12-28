import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { User, OrgMember, ModulePermissions } from '@/lib/types';

interface UserState {
  user: User | null;
  memberships: OrgMember[];
  permissions: ModulePermissions;
  isAuthenticated: boolean;
  isLoading: boolean;
}

const initialState: UserState = {
  user: null,
  memberships: [],
  permissions: {},
  isAuthenticated: false,
  /** True until `SessionRestorer` finishes checking session / loading user (avoids treating empty permissions as "denied"). */
  isLoading: true,
};

interface SetUserPayload {
  user: User;
  memberships: OrgMember[];
  permissions?: ModulePermissions;
}

const userSlice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    setUser: (state, action: PayloadAction<SetUserPayload>) => {
      state.user = action.payload.user;
      state.memberships = action.payload.memberships;
      state.permissions = action.payload.permissions ?? {};
      state.isAuthenticated = true;
    },
    clearUser: (state) => {
      state.user = null;
      state.memberships = [];
      state.permissions = {};
      state.isAuthenticated = false;
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
  },
});

export const { setUser, clearUser, setLoading } = userSlice.actions;
export default userSlice.reducer;

