import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';

import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/labels';
import { LocalNamesService } from '../../core/local-names.service';
import { AddEdit, RemoveEdit, ReviewData, ReviewSegment, Span } from '../../core/models';
import { Piece, buildPieces, hasAlnum, overlaps, spanKey, toEdits, trimRange } from './pieces';

interface Selection {
  seg: string;
  start: number;
  end: number;
  text: string;
}

const PAGE_SIZE = 50;

@Component({
  selector: 'app-review',
  imports: [FormsModule, DecimalPipe, RouterLink, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule,
    MatIconModule, MatInputModule, MatPaginatorModule, MatProgressBarModule, MatSelectModule,
    MatSlideToggleModule, MatTooltipModule],
  templateUrl: './review.html',
  styleUrl: './review.scss',
})
export class ReviewPage {
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly names = inject(LocalNamesService);

  readonly id = input.required<string>();

  protected readonly data = signal<ReviewData | null>(null);
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly submitting = signal(false);
  protected readonly showAll = signal(false);
  protected readonly query = signal('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = PAGE_SIZE;

  /** Áp chỉnh sửa cho mọi chỗ cùng giá trị (mặc định cho chỉnh sửa mới). */
  protected applyAll = true;
  protected entity = '';

  // chỉnh sửa đang chờ gửi
  protected readonly removes = signal(new Map<string, RemoveEdit>());
  protected readonly adds = signal<AddEdit[]>([]);
  protected readonly selection = signal<Selection | null>(null);

  protected readonly name = computed(() => this.names.get(this.id()) ?? `job ${this.id().slice(0, 8)}`);

  private readonly bySeg = computed(() => {
    const d = this.data();
    const masked = new Map<string, Span[]>();
    const kept = new Map<string, Span[]>();
    for (const r of d?.replacements ?? []) push(masked, r.seg, r);
    for (const r of d?.detections ?? []) if (!r.tag) push(kept, r.seg, r);
    return { masked, kept, text: new Map((d?.segments ?? []).map((s) => [s.id, s.text])) };
  });

  /** Giá trị đang chờ bỏ che ở MỌI chỗ (để tô các chỗ khác cùng giá trị). */
  private readonly removedValues = computed(() => {
    const out = new Set<string>();
    for (const r of this.removes().values()) {
      if (r.all) out.add(this.valueOf(r));
    }
    return out;
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const segs = this.data()?.segments ?? [];
    return q ? segs.filter((s) => s.text.toLowerCase().includes(q)) : segs;
  });

  protected readonly visible = computed(() => {
    const start = this.pageIndex() * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  protected readonly pieces = computed(() => {
    const { masked, kept } = this.bySeg();
    const removes = this.removes();
    const removedValues = this.removedValues();
    const adds = this.adds();
    const out = new Map<string, Piece[]>();
    for (const s of this.visible()) {
      out.set(s.id, buildPieces(s.text, masked.get(s.id) ?? [], kept.get(s.id) ?? [],
        adds.filter((a) => a.seg === s.id),
        (sp) => removes.has(spanKey(sp)) || removedValues.has(s.text.slice(sp.start, sp.end))));
    }
    return out;
  });

  protected readonly pendingCount = computed(() => this.removes().size + this.adds().length);

  constructor() {
    effect(() => {
      const all = this.showAll();
      this.id();
      untracked(() => this.load(all));
    });
    // rời trang khi còn chỉnh sửa chưa gửi
    const onUnload = (e: BeforeUnloadEvent) => {
      if (this.pendingCount()) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('beforeunload', onUnload));
  }

  hasPending(): boolean {
    return this.pendingCount() > 0;
  }

  private load(all: boolean): void {
    this.loading.set(true);
    this.api.getReview(this.id(), all).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
        this.error.set('');
        this.pageIndex.set(0);
        if (!this.entity || !d.maskable_entities.includes(this.entity)) {
          this.entity = d.maskable_entities.includes('PERSON') ? 'PERSON' : (d.maskable_entities[0] ?? '');
        }
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  protected segLabel(s: ReviewSegment): string {
    const parts: string[] = [];
    if (s.page) parts.push(`Trang ${s.page}`);
    if (s.kind) parts.push(s.kind);
    return parts.join(' · ');
  }

  protected valueOf(e: { seg: string; start: number; end: number }): string {
    return this.bySeg().text.get(e.seg)?.slice(e.start, e.end) ?? '';
  }

  protected onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    window.scrollTo({ top: 0 });
  }

  protected onQuery(q: string): void {
    this.query.set(q);
    this.pageIndex.set(0);
  }

  // ------------------------------------------------------------------ thao tác trên mảnh text
  protected clickPiece(p: Piece, segId: string): void {
    if (this.hasTextSelection()) return;          // đang bôi đen: để onMouseUp xử lý
    if (p.kind === 'masked' && p.span) {
      this.toggleRemove(p.span);
    } else if (p.kind === 'added' && p.add) {
      this.adds.update((a) => a.filter((x) => x !== p.add));
    } else if (p.kind === 'kept' && p.span) {
      // phát hiện nhưng policy giữ lại: chọn sẵn để người dùng quyết định loại
      this.selection.set({ seg: segId, start: p.start, end: p.end, text: p.text });
      if (this.data()?.maskable_entities.includes(p.span.entity)) this.entity = p.span.entity;
    }
  }

  private toggleRemove(s: Span): void {
    const key = spanKey(s);
    const value = this.valueOf(s);
    this.removes.update((m) => {
      const next = new Map(m);
      if (next.has(key)) {
        next.delete(key);
      } else {
        // đã bỏ "mọi chỗ" cùng giá trị qua một vị trí khác -> bấm lại là huỷ cái đó
        const viaAll = [...next.entries()].find(([, r]) => r.all && this.valueOf(r) === value);
        if (viaAll) next.delete(viaAll[0]);
        else next.set(key, { seg: s.seg, start: s.start, end: s.end, all: this.applyAll });
      }
      return next;
    });
  }

  private hasTextSelection(): boolean {
    const sel = document.getSelection();
    return !!sel && !sel.isCollapsed;
  }

  /** Bôi đen text trong một segment -> chọn đoạn để che thêm. */
  protected onMouseUp(root: HTMLElement, seg: ReviewSegment): void {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
      this.snack.open('Chỉ chọn trong một đoạn', undefined, { duration: 2500 });
      return;
    }
    const start = offsetWithin(root, range.startContainer, range.startOffset);
    const end = offsetWithin(root, range.endContainer, range.endOffset);
    const r = trimRange(seg.text, start, end);
    if (!r) return;
    const text = seg.text.slice(r.start, r.end);
    if (!hasAlnum(text)) return;
    this.selection.set({ seg: seg.id, ...r, text });
  }

  protected clearSelection(): void {
    this.selection.set(null);
    document.getSelection()?.removeAllRanges();
  }

  protected addSelection(): void {
    const s = this.selection();
    if (!s || !this.entity) return;
    const masked = (this.bySeg().masked.get(s.seg) ?? []).filter((m) => !this.removes().has(spanKey(m)));
    if (masked.some((m) => overlaps(m, s))) {
      this.snack.open('Đoạn chọn trùng với chỗ đang che. Bỏ che chỗ đó trước nếu muốn đổi.', 'Đóng',
        { duration: 5000 });
      return;
    }
    if (this.adds().some((a) => a.seg === s.seg && overlaps(a, s))) {
      this.snack.open('Đoạn chọn trùng với chỗ vừa thêm', undefined, { duration: 3000 });
      return;
    }
    this.adds.update((a) => [...a, { seg: s.seg, start: s.start, end: s.end, entity: this.entity, all: this.applyAll }]);
    this.clearSelection();
  }

  // ------------------------------------------------------------------ danh sách chờ gửi
  protected readonly pendingRemoves = computed(() => [...this.removes().entries()]);

  protected undoRemove(key: string): void {
    this.removes.update((m) => {
      const next = new Map(m);
      next.delete(key);
      return next;
    });
  }

  protected toggleRemoveAll(key: string): void {
    this.removes.update((m) => {
      const next = new Map(m);
      const r = next.get(key);
      if (r) next.set(key, { ...r, all: !r.all });
      return next;
    });
  }

  protected undoAdd(a: AddEdit): void {
    this.adds.update((x) => x.filter((y) => y !== a));
  }

  protected toggleAddAll(a: AddEdit): void {
    this.adds.update((x) => x.map((y) => (y === a ? { ...y, all: !y.all } : y)));
  }

  protected discard(): void {
    this.removes.set(new Map());
    this.adds.set([]);
    this.clearSelection();
  }

  protected submit(): void {
    if (!this.pendingCount()) return;
    this.submitting.set(true);
    this.api.submitReview(this.id(), toEdits(this.removes().values(), this.adds())).subscribe({
      next: (r) => {
        this.removes.set(new Map());
        this.adds.set([]);
        this.snack.open(`Đã lưu: bỏ che ${r.removed}, che thêm ${r.added}. Đang xuất lại file...`, undefined,
          { duration: 4000 });
        void this.router.navigate(['/jobs', this.id()]);
      },
      error: (e: unknown) => {
        this.submitting.set(false);
        this.snack.open(errorMessage(e), 'Đóng', { duration: 8000 });
      },
    });
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const arr = m.get(k);
  if (arr) arr.push(v);
  else m.set(k, [v]);
}

/** Vị trí ký tự trong text của root. Root chỉ chứa text của segment (nhãn tag vẽ bằng CSS ::after). */
function offsetWithin(root: HTMLElement, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}
