import { HttpErrorResponse } from '@angular/common/http';

import { JobStatus } from './models';

// Record<string, ...>: mat-table truyền row kiểu any vào template
export const STATUS_LABEL: Record<string, string> = {
  queued: 'Đang chờ',
  processing: 'Đang xử lý',
  done: 'Hoàn tất',
  needs_review: 'Cần review',
  failed: 'Lỗi',
  expired: 'Hết hạn',
} satisfies Record<JobStatus, string>;

export const STATUS_ICON: Record<string, string> = {
  queued: 'schedule',
  processing: 'autorenew',
  done: 'check_circle',
  needs_review: 'warning',
  failed: 'error',
  expired: 'history',
} satisfies Record<JobStatus, string>;

export const FILE_ICON: Record<string, string> = {
  '.pdf': 'picture_as_pdf',
  '.docx': 'description',
  '.json': 'data_object',
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Thông báo lỗi dễ đọc từ response DRF ({detail} hoặc {field: [msg]}). */
export function errorMessage(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return 'Đã có lỗi xảy ra';
  if (err.status === 0) return 'Không kết nối được tới server';
  if (err.status === 429) return 'Quá nhiều yêu cầu, thử lại sau';
  const body = err.error as unknown;
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (typeof b['detail'] === 'string') return b['detail'];
    const parts = Object.entries(b).map(([k, v]) => `${k === 'non_field_errors' ? '' : k + ': '}${
      Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : JSON.stringify(v)}`);
    if (parts.length) return parts.join(' · ');
  }
  return `Lỗi ${err.status}`;
}
