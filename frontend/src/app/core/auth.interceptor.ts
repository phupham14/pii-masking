import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { AuthService } from './auth.service';

const AUTH_ENDPOINTS = ['/api/auth/token/', '/api/auth/token/refresh/'];

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

/** Gắn Bearer token cho /api/. Gặp 401: refresh một lần rồi gửi lại; refresh hỏng thì về trang đăng nhập. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/') || AUTH_ENDPOINTS.includes(req.url)) {
    return next(req);
  }
  const auth = inject(AuthService);
  return next(withToken(req, auth.accessToken)).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || !auth.hasSession()) {
        if (err instanceof HttpErrorResponse && err.status === 401) auth.logout();
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        catchError((e: unknown) => {
          auth.logout();
          return throwError(() => e);
        }),
        switchMap((token) => next(withToken(req, token))),
      );
    }),
  );
};
