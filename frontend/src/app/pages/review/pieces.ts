// Logic thuần của màn review (không phụ thuộc Angular) -> test riêng trong pieces.spec.ts
import { AddEdit, RemoveEdit, Span } from '../../core/models';

export type PieceKind = 'text' | 'masked' | 'kept' | 'added';

export interface Piece {
  start: number;
  end: number;
  text: string;
  kind: PieceKind;
  span?: Span; // masked / kept
  add?: AddEdit; // added
  removed?: boolean; // masked nhưng đang chờ bỏ che
}

export function spanKey(s: { seg: string; start: number; end: number }): string {
  return `${s.seg}:${s.start}:${s.end}`;
}

export function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Chia text một segment thành các mảnh để hiển thị. Ưu tiên khi chồng nhau:
 * chỗ đang che > chỗ thêm mới > chỗ phát hiện nhưng policy giữ lại.
 * isRemoved(span): chỗ che đang chờ bỏ (theo đúng vị trí hoặc theo giá trị khi "mọi chỗ").
 */
export function buildPieces(
  text: string,
  masked: Span[],
  kept: Span[],
  adds: AddEdit[],
  isRemoved: (s: Span) => boolean,
): Piece[] {
  const marks: Piece[] = [];
  const place = (p: Piece) => {
    if (p.start < 0 || p.end > text.length || p.start >= p.end) return;
    if (marks.some((m) => overlaps(m, p))) return;
    marks.push(p);
  };
  for (const s of masked) place({ start: s.start, end: s.end, text: '', kind: 'masked', span: s, removed: isRemoved(s) });
  for (const a of adds) place({ start: a.start, end: a.end, text: '', kind: 'added', add: a });
  for (const s of kept) place({ start: s.start, end: s.end, text: '', kind: 'kept', span: s });
  marks.sort((a, b) => a.start - b.start);

  const out: Piece[] = [];
  let pos = 0;
  for (const m of marks) {
    if (m.start > pos) out.push({ start: pos, end: m.start, text: text.slice(pos, m.start), kind: 'text' });
    out.push({ ...m, text: text.slice(m.start, m.end) });
    pos = m.end;
  }
  if (pos < text.length) out.push({ start: pos, end: text.length, text: text.slice(pos), kind: 'text' });
  return out;
}

/** Bỏ khoảng trắng đầu / cuối của vùng chọn. null nếu chỉ toàn khoảng trắng. */
export function trimRange(text: string, start: number, end: number): { start: number; end: number } | null {
  let s = Math.max(0, Math.min(start, end));
  let e = Math.min(text.length, Math.max(start, end));
  while (s < e && /\s/u.test(text[s])) s++;
  while (e > s && /\s/u.test(text[e - 1])) e--;
  return s < e ? { start: s, end: e } : null;
}

/** Vùng chọn phải có chữ hoặc số (backend cũng kiểm tra). */
export function hasAlnum(s: string): boolean {
  return /[\p{L}\p{N}]/u.test(s);
}

/** Gom chỉnh sửa gửi lên API: remove theo vị trí, add có entity. */
export function toEdits(removes: Iterable<RemoveEdit>, adds: Iterable<AddEdit>) {
  return {
    remove: [...removes].map(({ seg, start, end, all }) => ({ seg, start, end, all })),
    add: [...adds].map(({ seg, start, end, all, entity }) => ({ seg, start, end, all, entity })),
  };
}
