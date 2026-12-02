import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { authInterceptor } from './auth.interceptor';
import { filenameFrom } from './api.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctl: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    ctl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => ctl.verify());

  it('gắn Bearer token cho /api/', () => {
    sessionStorage.setItem('pii.access', 'A1');
    http.get('/api/jobs/').subscribe();
    expect(ctl.expectOne('/api/jobs/').request.headers.get('Authorization')).toBe('Bearer A1');
  });

  it('không gắn token cho endpoint đăng nhập', () => {
    sessionStorage.setItem('pii.access', 'A1');
    http.post('/api/auth/token/', {}).subscribe();
    expect(ctl.expectOne('/api/auth/token/').request.headers.has('Authorization')).toBe(false);
  });

  it('401 -> refresh một lần cho nhiều request rồi gửi lại', () => {
    sessionStorage.setItem('pii.access', 'OLD');
    sessionStorage.setItem('pii.refresh', 'R');
    const got: unknown[] = [];
    http.get('/api/jobs/').subscribe((r) => got.push(r));
    http.get('/api/auth/me/').subscribe((r) => got.push(r));

    ctl.expectOne('/api/jobs/').flush({}, { status: 401, statusText: 'Unauthorized' });
    ctl.expectOne('/api/auth/me/').flush({}, { status: 401, statusText: 'Unauthorized' });
    const refresh = ctl.match('/api/auth/token/refresh/');
    expect(refresh.length).toBe(1);
    expect(refresh[0].request.body).toEqual({ refresh: 'R' });
    refresh[0].flush({ access: 'NEW' });

    const retried = ctl.match((r) => r.headers.get('Authorization') === 'Bearer NEW');
    expect(retried.map((r) => r.request.url).sort()).toEqual(['/api/auth/me/', '/api/jobs/']);
    retried.forEach((r) => r.flush({ ok: true }));
    expect(got.length).toBe(2);
    expect(sessionStorage.getItem('pii.access')).toBe('NEW');
  });

  it('refresh hỏng -> xoá phiên', () => {
    sessionStorage.setItem('pii.access', 'OLD');
    sessionStorage.setItem('pii.refresh', 'R');
    let failed = false;
    http.get('/api/jobs/').subscribe({ error: () => (failed = true) });
    ctl.expectOne('/api/jobs/').flush({}, { status: 401, statusText: 'Unauthorized' });
    ctl.expectOne('/api/auth/token/refresh/').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(sessionStorage.getItem('pii.refresh')).toBeNull();
  });
});

describe('filenameFrom', () => {
  it('đọc tên file từ Content-Disposition', () => {
    expect(filenameFrom('attachment; filename="masked_1a2b3c4d.pdf"')).toBe('masked_1a2b3c4d.pdf');
    expect(filenameFrom(null)).toBeNull();
  });
});
