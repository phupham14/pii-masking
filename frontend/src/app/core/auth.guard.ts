import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthService } from './auth.service';

/** Có user -> vào. Có refresh token (vd sau F5) -> hỏi /me (interceptor tự refresh). Không có -> /login. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toLogin = router.createUrlTree(['/login'], { queryParams: { next: state.url } });
  if (auth.loggedIn()) return true;
  if (!auth.hasSession()) return toLogin;
  return auth.loadMe().pipe(
    map(() => true),
    catchError(() => of(toLogin)),
  );
};
