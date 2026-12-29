import { apiDownload, saveBlob } from './api';

// İK'nın CSV dışa aktarımları. Dosyalar Excel'de açılabilsin diye UTF-8 BOM ve noktalı virgülle üretilir.
export async function downloadEmployeesCsv(token: string): Promise<void> {
  saveBlob(await apiDownload('/employees/export.csv', token), 'calisanlar.csv');
}

export async function downloadLeaveRequestsCsv(token: string): Promise<void> {
  saveBlob(await apiDownload('/leave-requests/export.csv', token), 'izin-talepleri.csv');
}
