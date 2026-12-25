import { apiRequest } from '@/app/core/http/client';

export interface UserAccountDto {
  id: string;
  userName: string;
  displayName: string;
  email: string | null;
  isEnabled: boolean;
  isLockedOut: boolean;
  lockoutEnd: string | null;
  roles: string[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface RoleAccountDto {
  name: string;
  displayName: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

export function listUsers(params?: {
  keyword?: string;
  role?: string;
  isEnabled?: boolean;
}): Promise<UserAccountDto[]> {
  const qs = new URLSearchParams();
  if (params?.keyword) qs.set('keyword', params.keyword);
  if (params?.role) qs.set('role', params.role);
  if (params?.isEnabled !== undefined) qs.set('isEnabled', String(params.isEnabled));
  const query = qs.toString();
  return apiRequest<UserAccountDto[]>(`/users${query ? `?${query}` : ''}`);
}

export function listRoles(): Promise<RoleAccountDto[]> {
  return apiRequest<RoleAccountDto[]>('/roles');
}

export function createUser(payload: {
  userName: string;
  displayName: string;
  email?: string | null;
  password: string;
  roles: string[];
  isEnabled: boolean;
}): Promise<UserAccountDto> {
  return apiRequest<UserAccountDto>('/users', {
    method: 'POST',
    body: payload,
  });
}

export function updateUser(
  userId: string,
  payload: {
    displayName: string;
    email?: string | null;
    roles: string[];
    isEnabled: boolean;
  },
): Promise<UserAccountDto> {
  return apiRequest<UserAccountDto>(`/users/${userId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function resetUserPassword(userId: string, newPassword: string): Promise<void> {
  return apiRequest<void>(`/users/${userId}/reset-password`, {
    method: 'POST',
    body: { newPassword },
  });
}

export function unlockUser(userId: string): Promise<void> {
  return apiRequest<void>(`/users/${userId}/unlock`, {
    method: 'POST',
  });
}

export function deleteUser(userId: string): Promise<void> {
  return apiRequest<void>(`/users/${userId}`, {
    method: 'DELETE',
  });
}
