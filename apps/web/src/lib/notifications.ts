import { apiRequest } from './api';

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};

export type NotificationList = { unreadCount: number; items: AppNotification[] };

export function listNotifications(token: string): Promise<NotificationList> {
  return apiRequest<NotificationList>('/notifications', { token });
}

export function markNotificationRead(token: string, id: string): Promise<unknown> {
  return apiRequest(`/notifications/${id}/read`, { token, method: 'PATCH' });
}

export function markAllNotificationsRead(token: string): Promise<unknown> {
  return apiRequest('/notifications/read-all', { token, method: 'POST' });
}
