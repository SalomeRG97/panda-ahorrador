import { api, refreshAccessToken, setAccessToken } from './api';
import {
  User,
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  ChangePasswordResponse,
  ShareResponse,
  SharedOwner,
  SharedViewer,
} from '../types';

export const AuthService = {
  async login(credentials: LoginRequest): Promise<AuthResponse> {
    const res = await api.post<{ success: boolean; data: AuthResponse }>('/auth/login', credentials);
    return res.data.data;
  },

  async register(data: RegisterRequest): Promise<AuthResponse> {
    const res = await api.post<{ success: boolean; data: AuthResponse }>('/auth/register', data);
    return res.data.data;
  },

  async refreshToken(): Promise<AuthResponse> {
    return await refreshAccessToken();
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout');
  },

  async logoutAll(): Promise<void> {
    await api.post('/auth/logout-all');
  },

  async getProfile(): Promise<User> {
    const res = await api.get<{ success: boolean; data: User }>('/profile');
    return res.data.data;
  },

  async updateProfile(data: { name?: string; email?: string; username?: string }): Promise<User> {
    const res = await api.put<{ success: boolean; data: User }>('/profile', data);
    return res.data.data;
  },

  async changePassword(oldPassword: string, newPassword: string): Promise<ChangePasswordResponse> {
    const res = await api.put<ChangePasswordResponse>('/profile/password', { oldPassword, newPassword });
    if (res.data?.data?.accessToken) {
      setAccessToken(res.data.data.accessToken);
    }
    return res.data;
  },

  async uploadAvatar(file: File): Promise<User> {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await api.post<{ success: boolean; data: User }>('/profile/avatar', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return res.data.data;
  },

  // ADMIN USERS (/api/admin/users)
  async getAdminUsers(): Promise<User[]> {
    const res = await api.get<{ success: boolean; data: User[] }>('/admin/users');
    return res.data.data;
  },

  async createAdminUser(data: {
    name: string;
    username: string;
    email: string;
    role: 'admin' | 'regular' | 'viewer';
    isActive?: boolean;
    password?: string;
  }): Promise<User> {
    const res = await api.post<{ success: boolean; data: User }>('/admin/users', data);
    return res.data.data;
  },

  async updateAdminUser(
    id: number,
    data: {
      name?: string;
      username?: string;
      email?: string;
      role?: 'admin' | 'regular' | 'viewer';
      isActive?: boolean;
    }
  ): Promise<User> {
    const res = await api.put<{ success: boolean; data: User }>(`/admin/users/${id}`, data);
    return res.data.data;
  },

  async toggleAdminUserStatus(id: number, isActive: boolean): Promise<User> {
    const res = await api.put<{ success: boolean; data: User }>(`/admin/users/${id}/status`, { isActive });
    return res.data.data;
  },

  // SHARE MANAGEMENT (/api/share/*)
  async getSharedViewers(): Promise<SharedViewer[]> {
    const res = await api.get<{ success: boolean; data: SharedViewer[] }>('/share/my-viewers');
    return res.data.data;
  },

  async getSharedOwners(): Promise<SharedOwner[]> {
    const res = await api.get<{ success: boolean; data: SharedOwner[] }>('/share/shared-with-me');
    return res.data.data;
  },

  async addViewerByEmail(email: string): Promise<ShareResponse> {
    const res = await api.post<{ success: boolean; message: string; data: ShareResponse }>('/share', { email });
    return res.data.data || { message: res.data.message, viewerName: email };
  },

  async removeViewer(viewerId: number): Promise<boolean> {
    const res = await api.delete<{ success: boolean }>(`/share/${viewerId}`);
    return res.data.success;
  },
};
