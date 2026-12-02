import { HttpEventType } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';

import { ApiService, saveBlob } from '../../core/api.service';
import { FILE_ICON, STATUS_ICON, STATUS_LABEL, errorMessage, formatBytes } from '../../core/labels';
import { LocalNamesService } from '../../core/local-names.service';
import { ACTIVE_STATUSES, Job } from '../../core/models';
import { confirm } from '../../shared/confirm-dialog';

const ACCEPT = ['.pdf', '.docx', '.json'];
const POLL_MS = 2500;

interface UploadItem {
  id: number;
  name: string;
  progress: number; // 0-100
  error?: string;
}

@Component({
  selector: 'app-jobs',
  imports: [FormsModule, DatePipe, MatCardModule, MatButtonModule, MatIconModule, MatProgressBarModule,
    MatSelectModule, MatSlideToggleModule, MatTableModule, MatTooltipModule, MatFormFieldModule],
  templateUrl: './jobs.html',
  styleUrl: './jobs.scss',
})
export class JobsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly names = inject(LocalNamesService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  protected readonly STATUS_LABEL = STATUS_LABEL;
  protected readonly STATUS_ICON = STATUS_ICON;
  protected readonly FILE_ICON = FILE_ICON;
  protected readonly formatBytes = formatBytes;
  protected readonly accept = ACCEPT.join(',');
  protected readonly columns = ['file', 'status', 'policy', 'found', 'created', 'actions'];

  protected readonly policies = toSignal(this.api.policies$);
  protected policy = '';
  protected ocr = true;

  protected readonly jobs = signal<Job[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly uploads = signal<UploadItem[]>([]);
  protected readonly dragging = signal(false);
  protected readonly uploading = computed(() => this.uploads().some((u) => u.progress < 100 && !u.error));

  private timer: ReturnType<typeof setTimeout> | undefined;
  private uploadSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  ngOnInit(): void {
    this.api.policies$.subscribe((p) => (this.policy ||= p.default));
    this.reload();
  }

  protected displayName(job: Job): string {
    return this.names.get(job.id) ?? job.output_filename;
  }

  protected hasLocalName(job: Job): boolean {
    return this.names.get(job.id) !== undefined;
  }

  protected policyLabel(name: string): string {
    return this.policies()?.policies.find((p) => p.name === name)?.label ?? name;
  }

  protected policyDescription(name: string): string {
    return this.policies()?.policies.find((p) => p.name === name)?.description ?? '';
  }

  reload(): void {
    clearTimeout(this.timer);
    this.api.listJobs().subscribe({
      next: (jobs) => {
        this.jobs.set(jobs);
        this.loading.set(false);
        this.loadError.set('');
        this.names.prune(jobs.map((j) => j.id));
        if (jobs.some((j) => ACTIVE_STATUSES.includes(j.status))) {
          this.timer = setTimeout(() => this.reload(), POLL_MS);
        }
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.loadError.set(errorMessage(e));
      },
    });
  }

  // ------------------------------------------------------------------ upload
  onDragOver(ev: DragEvent): void {
    ev.preventDefault();
    this.dragging.set(true);
  }

  onDrop(ev: DragEvent): void {
    ev.preventDefault();
    this.dragging.set(false);
    this.addFiles(ev.dataTransfer?.files);
  }

  onPick(input: HTMLInputElement): void {
    this.addFiles(input.files);
    input.value = '';
  }

  private addFiles(list: FileList | null | undefined): void {
    const files = Array.from(list ?? []);
    const ok = files.filter((f) => ACCEPT.some((ext) => f.name.toLowerCase().endsWith(ext)));
    if (ok.length < files.length) {
      this.snack.open(`Bỏ qua ${files.length - ok.length} file không hỗ trợ (chỉ nhận ${ACCEPT.join(', ')})`,
        'Đóng', { duration: 5000 });
    }
    void this.uploadSequential(ok);
  }

  private async uploadSequential(files: File[]): Promise<void> {
    for (const file of files) {
      await this.uploadOne(file);
    }
  }

  private uploadOne(file: File): Promise<void> {
    const id = ++this.uploadSeq;
    this.uploads.update((u) => [{ id, name: file.name, progress: 0 }, ...u]);
    const patch = (p: Partial<UploadItem>) =>
      this.uploads.update((u) => u.map((x) => (x.id === id ? { ...x, ...p } : x)));
    return new Promise((resolve) => {
      this.api.upload(file, this.policy, this.ocr).subscribe({
        next: (ev) => {
          if (ev.type === HttpEventType.UploadProgress && ev.total) {
            patch({ progress: Math.min(99, Math.round((100 * ev.loaded) / ev.total)) });
          } else if (ev.type === HttpEventType.Response && ev.body) {
            this.names.set(ev.body.id, file.name);
            this.uploads.update((u) => u.filter((x) => x.id !== id));     // job đã hiện trong bảng
            this.reload();
            resolve();
          }
        },
        error: (e: unknown) => {
          patch({ error: errorMessage(e) });
          resolve();
        },
      });
    });
  }

  dismissUpload(item: UploadItem): void {
    this.uploads.update((u) => u.filter((x) => x.id !== item.id));
  }

  // ------------------------------------------------------------------ hành động trên job
  download(job: Job, ev: Event): void {
    ev.stopPropagation();
    if (job.status === 'needs_review') {
      void this.router.navigate(['/jobs', job.id]);    // trang chi tiết hiện cảnh báo + xác nhận
      return;
    }
    this.api.download(job).subscribe({
      next: ({ blob, filename }) => saveBlob(blob, filename),
      error: (e: unknown) => this.snack.open(errorMessage(e), 'Đóng', { duration: 5000 }),
    });
  }

  remove(job: Job, ev: Event): void {
    ev.stopPropagation();
    confirm(this.dialog, {
      title: 'Xoá job?',
      message: `Xoá "${this.displayName(job)}" cùng file gốc, file đã che và mapping trên server. Không khôi phục được.`,
      confirm: 'Xoá',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.api.deleteJob(job.id).subscribe({
        next: () => {
          this.names.remove(job.id);
          this.jobs.update((j) => j.filter((x) => x.id !== job.id));
          this.snack.open('Đã xoá', undefined, { duration: 2500 });
        },
        error: (e: unknown) => this.snack.open(errorMessage(e), 'Đóng', { duration: 5000 }),
      });
    });
  }

  open(job: Job): void {
    void this.router.navigate(['/jobs', job.id]);
  }

  protected isActive(job: Job): boolean {
    return ACTIVE_STATUSES.includes(job.status);
  }
}
