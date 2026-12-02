import { Injectable, inject } from '@angular/core';

import { AuthService } from './auth.service';

/**
 * Tên file gốc chỉ lưu trong trình duyệt của người upload (localStorage, theo user).
 * API cố ý không trả tên file gốc (có thể chứa tên người) - xem backend test_filename_never_exposed.
 * Mở trên máy khác thì chỉ thấy tên file output (masked_xxxxxxxx.ext).
 */
@Injectable({ providedIn: 'root' })
export class LocalNamesService {
  private readonly auth = inject(AuthService);

  private key(): string {
    return `pii.names.${this.auth.user()?.username ?? '_'}`;
  }

  private load(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem(this.key()) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }

  get(id: string): string | undefined {
    return this.load()[id];
  }

  set(id: string, name: string): void {
    const all = this.load();
    all[id] = name;
    localStorage.setItem(this.key(), JSON.stringify(all));
  }

  remove(id: string): void {
    const all = this.load();
    delete all[id];
    localStorage.setItem(this.key(), JSON.stringify(all));
  }

  /** Bỏ tên của job không còn trên server (đã xoá / hết hạn bị dọn). */
  prune(keep: Iterable<string>): void {
    const ids = new Set(keep);
    const all = this.load();
    const next = Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id)));
    if (Object.keys(next).length !== Object.keys(all).length) {
      localStorage.setItem(this.key(), JSON.stringify(next));
    }
  }
}
