import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterOutlet } from '@angular/router';

import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    <mat-toolbar class="bar">
      <a routerLink="/jobs" class="brand">
        <mat-icon>shield</mat-icon>
        <span>PII Masking</span>
      </a>
      <span class="spacer"></span>
      <a mat-button href="/api/docs/" target="_blank" rel="noopener">API docs</a>
      <button mat-button [matMenuTriggerFor]="menu">
        <mat-icon>account_circle</mat-icon>
        {{ auth.user()?.username }}
      </button>
      <mat-menu #menu="matMenu">
        <button mat-menu-item (click)="auth.logout()">
          <mat-icon>logout</mat-icon>
          <span>Đăng xuất</span>
        </button>
      </mat-menu>
    </mat-toolbar>
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    .bar {
      position: sticky;
      top: 0;
      z-index: 10;
      background: var(--mat-sys-surface-container);
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: inherit;
      text-decoration: none;
      font: var(--mat-sys-title-medium);
    }
    .spacer { flex: 1; }
  `,
})
export class Shell {
  protected readonly auth = inject(AuthService);
}
