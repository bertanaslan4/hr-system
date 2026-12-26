import { apiUpload } from './api';

export const MAX_PHOTO_MB = 5;
export const PHOTO_TYPES = ['image/jpeg', 'image/png'];

export function employeePhotoPath(id: string): string {
  return `/employees/${id}/photo`;
}

export function assetPhotoPath(id: string): string {
  return `/assets/${id}/photo`;
}

function photoForm(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}

export function uploadEmployeePhoto(token: string, employeeId: string, file: File): Promise<unknown> {
  return apiUpload(employeePhotoPath(employeeId), token, photoForm(file));
}

export function uploadAssetPhoto(token: string, assetId: string, file: File): Promise<unknown> {
  return apiUpload(assetPhotoPath(assetId), token, photoForm(file));
}

// Ad soyadın baş harflerinden yedek avatar metni.
export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toLocaleUpperCase('tr-TR'))
    .join('');
}
