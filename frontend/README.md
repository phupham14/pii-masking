# Frontend: PII Masking (Angular 22 + Material)

Giao diện web cho backend `app/backend`: đăng nhập, upload DOCX / PDF / JSON, theo dõi job, review chỗ che,
tải file đã che.

## Chạy dev

Cần backend chạy ở `127.0.0.1:8000`, ví dụ `docker compose up` trong `app/`.

```bash
npm install
npm start                    # http://localhost:4200  (/api được proxy sang 127.0.0.1:8000, xem proxy.conf.json)
npx ng test --watch=false    # unit test (Vitest)
npx ng build                 # bản build production nằm ở dist/frontend/browser
```

Tạo user để đăng nhập: `docker compose exec api python manage.py adduser <tên>`.

## Chạy bằng Docker

Service `web` trong `app/docker-compose.yml`. Nginx phục vụ bản build và proxy `/api/` sang `api:8000`, nên frontend
và API cùng origin, không cần CORS. Mặc định mở ở http://127.0.0.1:4280/ (đổi bằng biến `WEB_PORT`).

## Cấu trúc

```
src/app/
├── core/            # models (kiểu API), auth (JWT + interceptor refresh + guard), api.service, nhãn tiếng Việt
├── shared/          # hộp thoại xác nhận
├── shell/           # thanh trên cùng (user, đăng xuất, link API docs)
└── pages/
    ├── login/
    ├── jobs/        # upload + danh sách job (tự poll khi có job đang chạy)
    ├── job-detail/  # trạng thái, thống kê, cảnh báo needs_review, tải / xoá
    └── review/      # text gốc: bấm để bỏ che, bôi đen để che thêm; logic thuần ở pieces.ts
```

## Lưu ý bảo mật

- JWT nằm trong `sessionStorage`, đóng tab là phải đăng nhập lại.
- Tên file gốc chỉ được nhớ trong `localStorage` của trình duyệt đã upload, vì API không trả tên file gốc.
- Màn review hiển thị **text gốc chưa che**. API trả header `no-store` và mỗi lần xem đều ghi audit.
- Font và icon tự host, không gọi CDN. CSP (trong `nginx.conf`) chỉ cho phép tài nguyên cùng origin.
