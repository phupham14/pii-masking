import { HttpClient, HttpEvent, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';

import { Job, PoliciesResponse, ReviewData, ReviewEdits, ReviewResult } from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  readonly policies$: Observable<PoliciesResponse> = this.http
    .get<PoliciesResponse>('/api/policies/')
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  listJobs(limit = 100): Observable<Job[]> {
    return this.http.get<Job[]>('/api/jobs/', { params: { limit } });
  }

  getJob(id: string): Observable<Job> {
    return this.http.get<Job>(`/api/jobs/${id}/`);
  }

  /** Upload có tiến độ: dùng event HttpEventType.UploadProgress / Response. */
  upload(file: File, policy: string, ocr: boolean): Observable<HttpEvent<Job>> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('policy', policy);
    form.append('ocr', String(ocr));
    return this.http.post<Job>('/api/jobs/', form, { observe: 'events', reportProgress: true });
  }

  deleteJob(id: string): Observable<void> {
    return this.http.delete<void>(`/api/jobs/${id}/`);
  }

  /** Tải qua HttpClient (cần header Authorization, nên không dùng được link thường). */
  download(job: Job): Observable<{ blob: Blob; filename: string }> {
    return this.http.get(job.download_url!, { responseType: 'blob', observe: 'response' }).pipe(
      map((r: HttpResponse<Blob>) => ({
        blob: r.body!,
        filename: filenameFrom(r.headers.get('Content-Disposition')) ?? job.output_filename,
      })),
    );
  }

  getReview(id: string, all = false): Observable<ReviewData> {
    const params = all ? new HttpParams().set('all', '1') : undefined;
    return this.http.get<ReviewData>(`/api/jobs/${id}/review/`, { params });
  }

  submitReview(id: string, edits: ReviewEdits): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(`/api/jobs/${id}/review/`, edits);
  }
}

export function filenameFrom(disposition: string | null): string | null {
  const m = disposition?.match(/filename="?([^";]+)"?/i);
  return m ? m[1] : null;
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
