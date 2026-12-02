import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, map, shareReplay, switchMap, tap } from 'rxjs';

import { Me, TokenPair } from './models';

const ACCESS = 'pii.access';
const REFRESH = 'pii.refresh';

/**
 * JWT lưu trong sessionStorage: đóng tab là mất (không giữ đăng nhập lâu trên máy dùng chung).
 * Access hạn 30 phút, refresh 12 giờ (backend SIMPLE_JWT).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _user = signal<Me | null>(null);
  readonly user = this._user.asReadonly();
  readonly loggedIn = computed(() => this._user() !== null);

  private refreshing$: Observable<string> | null = null;

  get accessToken(): string | null {
    return sessionStorage.getItem(ACCESS);
  }

  hasSession(): boolean {
    return sessionStorage.getItem(REFRESH) !== null;
  }

  login(username: string, password: string): Observable<Me> {
    return this.http.post<TokenPair>('/api/auth/token/', { username, password }).pipe(
      tap((t) => {
        sessionStorage.setItem(ACCESS, t.access);
        sessionStorage.setItem(REFRESH, t.refresh);
      }),
      switchMap(() => this.loadMe()),
    );
  }

  /** Gọi khi khởi động / guard: có refresh token nhưng chưa biết user. */
  loadMe(): Observable<Me> {
    return this.http.get<Me>('/api/auth/me/').pipe(tap((me) => this._user.set(me)));
  }

  /** Lấy access mới. Nhiều request 401 cùng lúc dùng chung một lần refresh. */
  refresh(): Observable<string> {
    if (!this.refreshing$) {
      const refresh = sessionStorage.getItem(REFRESH) ?? '';
      this.refreshing$ = this.http.post<{ access: string; refresh?: string }>(
        '/api/auth/token/refresh/', { refresh }).pipe(
        tap((t) => {
          sessionStorage.setItem(ACCESS, t.access);
          if (t.refresh) sessionStorage.setItem(REFRESH, t.refresh);
        }),
        map((t) => t.access),
        finalize(() => (this.refreshing$ = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.refreshing$;
  }

  logout(redirect = true): void {
    sessionStorage.removeItem(ACCESS);
    sessionStorage.removeItem(REFRESH);
    this._user.set(null);
    if (redirect) void this.router.navigate(['/login']);
  }
}
