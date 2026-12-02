// Kiểu dữ liệu khớp với backend (app/backend/jobs/serializers.py, views.py)

export type JobStatus = 'queued' | 'processing' | 'done' | 'needs_review' | 'failed' | 'expired';

export const ACTIVE_STATUSES: readonly JobStatus[] = ['queued', 'processing'];

export interface LeakReport {
  clean: boolean;
  value_hits: { tag: string; label: string; where: string }[];
  redetections: { seg: string; entity: string; start: number; end: number; recognizer: string }[];
  unprocessed: { page?: number; reason?: string; [k: string]: unknown }[];
  warnings: string[];
}

export interface JobStats {
  segments?: number;
  replacements?: number;
  distinct_values?: number;
  by_entity?: Record<string, number>;
  ocr_pages?: number;
  ignored?: number;
}

export interface Job {
  id: string;
  status: JobStatus;
  progress: string;
  error: string;
  file_type: string;
  size_bytes: number;
  policy: string;
  use_ocr: boolean;
  stats: JobStats;
  leak: LeakReport | Record<string, never>;
  warnings: string[];
  timings: Record<string, number>;
  created_at: string;
  finished_at: string | null;
  original_expires_at: string | null;
  output_expires_at: string | null;
  output_filename: string;
  download_url: string | null;
}

export interface Policy {
  name: string;
  label: string;
  description: string;
}

export interface PoliciesResponse {
  default: string;
  formats: string[];
  policies: Policy[];
}

export interface Me {
  username: string;
  is_staff: boolean;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

// ----------------------------------------------------------------------------- review
export interface ReviewSegment {
  id: string;
  text: string; // TEXT GỐC - có PII
  kind: string | null;
  page: number | null;
}

export interface Span {
  seg: string;
  start: number;
  end: number;
  entity: string;
  tag: string; // '' = phát hiện nhưng policy giữ lại
  score: number;
  recognizer: string;
}

export interface ReviewData {
  segments: ReviewSegment[];
  replacements: Span[];
  detections: Span[];
  ignored: string[];
  total_segments: number;
  maskable_entities: string[];
}

export interface RemoveEdit {
  seg: string;
  start: number;
  end: number;
  all: boolean;
}

export interface AddEdit extends RemoveEdit {
  entity: string;
}

export interface ReviewEdits {
  remove: RemoveEdit[];
  add: AddEdit[];
}

export interface ReviewResult {
  removed: number;
  added: number;
  job: Job;
}
