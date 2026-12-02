import { Routes } from '@angular/router';

import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', title: 'Đăng nhập · PII Masking', loadComponent: () => import('./pages/login/login').then((m) => m.LoginPage) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'jobs' },
      { path: 'jobs', title: 'Tài liệu · PII Masking', loadComponent: () => import('./pages/jobs/jobs').then((m) => m.JobsPage) },
      { path: 'jobs/:id', title: 'Chi tiết · PII Masking', loadComponent: () => import('./pages/job-detail/job-detail').then((m) => m.JobDetailPage) },
      {
        path: 'jobs/:id/review',
        title: 'Review · PII Masking',
        loadComponent: () => import('./pages/review/review').then((m) => m.ReviewPage),
        canDeactivate: [(c: { hasPending(): boolean }) =>
          !c.hasPending() || window.confirm('Còn chỉnh sửa chưa lưu. Rời trang?')],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
