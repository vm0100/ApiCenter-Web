import { apiRequest } from '@/app/core/http/client';
import type { AuthUser } from '@/app/stores/authStore';

export function login(payload: {
  userName: string;
  password: string;
  rememberMe?: boolean;
}): Promise<AuthUser> {
  return apiRequest<AuthUser>('/auth/login', {
    method: 'POST',
    body: payload,
    skipAuthRetry: true,
  });
}

export function logout(): Promise<void> {
  return apiRequest<void>('/auth/logout', {
    method: 'POST',
    skipAuthRetry: true,
  });
}

export function getCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>('/auth/me', {
    skipAuthRetry: true,
  });
}

export function changeMyPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  return apiRequest<void>('/auth/me/password', {
    method: 'PUT',
    body: payload,
    skipAuthRetry: true,
  });
}
