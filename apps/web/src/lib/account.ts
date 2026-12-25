import { apiRequest } from './api';

export type ChangePasswordResult = { accessToken: string; expiresIn: number };

// Oturumdaki kullanıcı kendi parolasını değiştirir. Eski oturumlar geçersiz olur; yeni token döner.
export function changePassword(token: string, currentPassword: string, newPassword: string): Promise<ChangePasswordResult> {
  return apiRequest<ChangePasswordResult>('/auth/change-password', {
    token,
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}
