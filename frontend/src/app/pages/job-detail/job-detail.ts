import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';

import { ApiService, saveBlob } from '../../core/api.service';
import { FILE_ICON, STATUS_ICON, STATUS_LABEL, errorMessage, formatBytes } from '../../core/labels';
import { LocalNamesService } from '../../core/local-names.service';
import { ACTIVE_STATUSES, Job, LeakReport } from '../../core/models';
import { confirm } from '../../shared/confirm-dialog';

const POLL_MS = 2000;
const PAGE_KIND: Record<string, string> = {
  scan: 'trang scan (ảnh)',
  scan_ocr_layer: 'trang scan có lớp text OCR sẵn',
  garbled: 'trang dùng font mã cũ (TCVN3 / VNI)',
};

@Component({
  selector: 'app-job-detail',
  imports: [DatePipe, DecimalPipe, KeyValuePipe, RouterLink, MatCardModule, MatButtonModule, MatIconModule,
    MatProgressBarModule, MatTooltipModule],
  templateUrl: './job-detail.html',
  styleUrl: './job-detail.scss',
})
export class JobDetailPage {
  private readonly api = inject(ApiService);
  private readonly names = inject(LocalNamesService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly id = input.required<string>();

  protected readonly STATUS_LABEL = STATUS_LABEL;
  protected readonly STATUS_ICON = STATUS_ICON;
  protected readonly FILE_ICON = FILE_ICON;
  protected readonly formatBytes = formatBytes;

  protected readonly job = signal<Job | null>(null);
  protected readonly error = signal('');
  protected readonly downloading = signal(false);

  protected readonly name = computed(() => {
    const j = this.job();
    return j ? (this.names.get(j.id) ?? j.output_filename) : '';
  });
  protected readonly active = computed(() => !!this.job() && ACTIVE_STATUSES.includes(this.job()!.status));
  protected readonly leak = computed<LeakReport | null>(() => {
    const l = this.job()?.leak;
    return l && 'clean' in l ? (l as LeakReport) : null;      // job chưa xong: leak = {}
  });
  /** Review cần file gốc (bị xoá sau ORIGINAL_TTL_HOURS). */
  protected readonly reviewable = computed(() => {
    const j = this.job();
    if (!j || (j.status !== 'done' && j.status !== 'needs_review')) return false;
    return !!j.original_expires_at && new Date(j.original_expires_at).getTime() > Date.now();
  });
  protected readonly reviewReasons = computed(() => {
    const l = this.leak();
    if (!l) return [];
    const out: string[] = [];
    for (const u of l.unprocessed) {
      const kind = typeof u['kind'] === 'string' ? PAGE_KIND[u['kind']] ?? u['kind'] : 'phần';
      out.push(`Trang ${u.page ?? '?'}: ${kind} chưa được xử lý (giữ nguyên trong file)`);
    }
    if (l.value_hits.length) {
      out.push(`${l.value_hits.length} giá trị đã che vẫn còn xuất hiện ở chỗ khác trong file ` +
        `(${[...new Set(l.value_hits.map((h) => h.tag))].slice(0, 6).join(', ')}${l.value_hits.length > 6 ? '…' : ''})`);
    }
    if (l.redetections.length) {
      const ents = [...new Set(l.redetections.map((r) => r.entity))].join(', ');
      out.push(`Chạy lại bộ phát hiện trên file đã che vẫn thấy ${l.redetections.length} chỗ nghi vấn (${ents})`);
    }
    return out;
  });

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    effect(() => {
      this.id();                     // đổi route param -> tải lại
      untracked(() => {
        this.job.set(null);
        this.load();
      });
    });
  }

  load(): void {
    clearTimeout(this.timer);
    this.api.getJob(this.id()).subscribe({
      next: (j) => {
        this.job.set(j);
        this.error.set('');
        if (ACTIVE_STATUSES.includes(j.status)) this.timer = setTimeout(() => this.load(), POLL_MS);
      },
      error: (e: unknown) => this.error.set(errorMessage(e)),
    });
  }

  download(): void {
    const j = this.job();
    if (!j?.download_url) return;
    if (j.status !== 'needs_review') {
      this.doDownload(j);
      return;
    }
    confirm(this.dialog, {
      title: 'File có thể còn thông tin chưa được che',
      message: 'Hãy kiểm tra kỹ file trước khi chia sẻ. Lý do:',
      details: [...this.reviewReasons(), ...j.warnings],
      confirm: 'Vẫn tải xuống',
    }).subscribe((ok) => ok && this.doDownload(j));
  }

  private doDownload(j: Job): void {
    this.downloading.set(true);
    this.api.download(j).subscribe({
      next: ({ blob, filename }) => {
        this.downloading.set(false);
        saveBlob(blob, filename);
      },
      error: (e: unknown) => {
        this.downloading.set(false);
        this.snack.open(errorMessage(e), 'Đóng', { duration: 5000 });
      },
    });
  }

  remove(): void {
    const j = this.job();
    if (!j) return;
    confirm(this.dialog, {
      title: 'Xoá job?',
      message: `Xoá "${this.name()}" cùng file gốc, file đã che và mapping trên server. Không khôi phục được.`,
      confirm: 'Xoá',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.api.deleteJob(j.id).subscribe({
        next: () => {
          this.names.remove(j.id);
          this.snack.open('Đã xoá', undefined, { duration: 2500 });
          void this.router.navigate(['/jobs']);
        },
        error: (e: unknown) => this.snack.open(errorMessage(e), 'Đóng', { duration: 5000 }),
      });
    });
  }
}
