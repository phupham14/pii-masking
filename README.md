# PII Masking

Ứng dụng web che thông tin cá nhân (PII) trong tài liệu tiếng Việt. Upload file DOCX, PDF hoặc JSON, nhận lại file
cùng định dạng, trong đó PII đã được thay bằng tag đánh số:

```
Ông Nguyễn Văn An, CCCD 079185012345   →   Ông <PERSON_1>, CCCD <ID_CARD_1>
```

Trong một file, cùng một giá trị luôn nhận cùng một tag. Phần nhận diện dùng
[Presidio](https://github.com/microsoft/presidio) kết hợp với bộ luật riêng cho tiếng Việt.

## Ví dụ

Dữ liệu dưới đây là hư cấu. Văn bản gốc:

```text
HỢP ĐỒNG LAO ĐỘNG
Bên A: Công ty Cổ phần Minh Họa, mã số thuế 0123456787
Địa chỉ trụ sở: Số 10 Trần Hưng Đạo, quận Hoàn Kiếm, Hà Nội
Bên B: Ông Nguyễn Văn An, CCCD số 079185012345
Địa chỉ thường trú: Số 25 Lê Lợi, quận 1, TP. Hồ Chí Minh
Điện thoại: 0912 345 678, email: an.nguyen@example.com
Ông Nguyễn Văn An nhận mức lương 20.000.000 đồng/tháng.
```

Sau khi che với policy `bctc`:

```text
HỢP ĐỒNG LAO ĐỘNG
Bên A: Công ty Cổ phần Minh Họa, mã số thuế <TAX_CODE_1>
Địa chỉ trụ sở: Số 10 Trần Hưng Đạo, quận Hoàn Kiếm, Hà Nội
Bên B: Ông <PERSON_1>, CCCD số <ID_CARD_1>
Địa chỉ thường trú: <ADDRESS_1>
Điện thoại: <PHONE_1>, email: <EMAIL_1>
Ông <PERSON_1> nhận mức lương 20.000.000 đồng/tháng.
```

- Ông An xuất hiện hai lần và nhận cùng một tag `<PERSON_1>`.
- Địa chỉ thường trú của cá nhân bị che, địa chỉ trụ sở công ty được giữ.
- Policy `personal` cho kết quả tương tự, nhưng giữ lại mã số thuế của công ty. Xem [Chính sách che](#chính-sách-che).

## Tính năng

- **Nhận diện PII tiếng Việt**: họ tên, CCCD/CMND, hộ chiếu, số điện thoại, email, địa chỉ, mã số thuế, số tài khoản,
  số chứng chỉ hành nghề. Địa chỉ, mã số thuế và số tài khoản được phân biệt là của cá nhân hay của tổ chức.
- **Giữ định dạng gốc**: DOCX được sửa trực tiếp trên XML; PDF có lớp text được xoá thật phần chữ bên dưới ô che.
  Metadata như tên tác giả cũng được dọn.
- **PDF scan**: OCR qua gateway LightOnOCR, rồi dựng lại trang từ kết quả OCR (không giữ layout gốc).
- **Leak-check**: file kết quả được mở lại để tìm giá trị gốc còn sót. Còn nghi vấn thì job chuyển sang `needs_review`.
- **Review thủ công**: bỏ che hoặc che thêm trên giao diện web, rồi xuất lại file.
- **Bảo vệ dữ liệu**: file gốc và mapping được mã hoá bằng khoá riêng của từng job, tự xoá khi hết hạn, có audit log.

> **Lưu ý:** leak-check bắt lỗi ghi file, không bắt được PII mà bộ luật nhận diện bỏ sót. Hãy kiểm tra lại kết quả
> trước khi chia sẻ tài liệu nhạy cảm.

## Kiến trúc

```mermaid
flowchart LR
    U(["Người dùng"]) --> WEB["Angular + nginx"]
    WEB -- "REST + JWT" --> API["Django + DRF"]
    API --> PG[("PostgreSQL")]
    API -- "job_id" --> RQ[("Redis")]
    RQ --> W["Celery worker<br/>pii_core"]
    W --> PG
    W <--> S3[("MinIO / S3")]
    API <--> S3
    W -. "trang scan" .-> OCR["LightOnOCR gateway"]
```

| Thư mục | Nội dung |
|---|---|
| [pii_core/](pii_core/) | Engine che PII, Python thuần, không phụ thuộc Django; dùng được qua CLI |
| [backend/](backend/) | API Django, Celery task, mã hoá, lưu trữ |
| [frontend/](frontend/) | Giao diện Angular ([README riêng](frontend/README.md)) |
| [tests/](tests/) | Test của `pii_core` |
| [PLAN.md](PLAN.md) | Quyết định thiết kế, ghi chú từng giai đoạn, hạn chế đã biết |

## Chạy bằng Docker

Cần Docker và Docker Compose.

1. Tạo file cấu hình:

   ```bash
   cp .env.example .env
   ```

2. Mở `.env`, thay mọi giá trị `change-me`. Đầu file có sẵn lệnh sinh `DJANGO_SECRET_KEY` và `PII_MASTER_KEY`.

   **Sao lưu `PII_MASTER_KEY` ở nơi an toàn.** Mất key này là mất mọi file gốc và mapping đã lưu.

3. Khởi động:

   ```bash
   docker compose up --build -d
   ```

4. Tạo user để đăng nhập (mật khẩu ít nhất 10 ký tự):

   ```bash
   docker compose exec api python manage.py adduser <tên>
   ```

| Địa chỉ | Dịch vụ |
|---|---|
| http://127.0.0.1:4280/ | Giao diện web (đổi cổng bằng `WEB_PORT`) |
| http://127.0.0.1:8000/api/docs/ | Swagger UI |
| http://127.0.0.1:9001/ | MinIO console |

Các cổng chỉ mở trên `127.0.0.1` vì chưa có HTTPS.

## Chạy dev không cần Docker

Mặc định backend dùng SQLite, chạy Celery đồng bộ và lưu file trên ổ đĩa, nên không cần Postgres, Redis hay MinIO.
Khoá mặc định ở chế độ này nằm công khai trong mã nguồn: **không dùng với dữ liệu thật**.

Backend (Python 3.11):

```bash
pip install -r requirements.txt -r requirements-backend.txt
cd backend
python manage.py migrate
python manage.py adduser <tên>
python manage.py runserver
```

Frontend (Node 22), ở terminal khác:

```bash
cd frontend
npm install
npm start        # http://localhost:4200, /api được proxy sang 127.0.0.1:8000
```

## Dùng qua dòng lệnh

Chỉ cần `requirements.txt`. Chạy ở thư mục gốc của repo:

```bash
python -m pii_core mask in.docx -o out.docx --policy personal --report report.json
```

| Tuỳ chọn | Ý nghĩa |
|---|---|
| `-o`, `--output` | File kết quả (mặc định `<tên>_masked.<đuôi>`) |
| `--policy` | `bctc` (mặc định) hoặc `personal` |
| `--ocr` | OCR trang scan; cần biến môi trường `OCR_URL` và `OCR_KEY` |
| `--report` | Ghi báo cáo, không chứa giá trị gốc |
| `--mapping` | Ghi mapping tag → giá trị gốc (**nhạy cảm**) |
| `--segments` | Ghi các đoạn text và vị trí che (**chứa text gốc**) |

Mã thoát: `0` sạch, `2` cần review, `1` lỗi.

## Chính sách che

| Policy | Dữ liệu cá nhân | MST, số tài khoản của tổ chức | Địa chỉ tổ chức, địa danh, số tiền |
|---|---|---|---|
| `bctc` | Che | Che | Giữ |
| `personal` | Che | Giữ | Giữ |

## API

Mọi endpoint cần header `Authorization: Bearer <access token>`, trừ đăng nhập, làm mới token, `health/` và tài liệu API.

| Endpoint | Chức năng |
|---|---|
| `POST /api/auth/token/` | Đăng nhập, lấy JWT |
| `POST /api/auth/token/refresh/` | Làm mới access token |
| `GET /api/auth/me/` | Thông tin user hiện tại |
| `GET /api/policies/` | Danh sách policy |
| `POST /api/jobs/` | Upload file (`file`, `policy`, `ocr`), trả 202 |
| `GET /api/jobs/` | Danh sách job của user |
| `GET /api/jobs/{id}/` | Trạng thái và thống kê |
| `DELETE /api/jobs/{id}/` | Xoá job cùng mọi file |
| `GET /api/jobs/{id}/download/` | Tải file đã che |
| `GET`, `POST /api/jobs/{id}/review/` | Xem và sửa các chỗ che |
| `GET /api/health/` | Kiểm tra dịch vụ |

Trạng thái job: `queued`, `processing`, `done`, `needs_review`, `failed`, `expired`. File của job `needs_review` có thể
còn PII, nên khi tải phải thêm `?confirm_review=1`.

## Cấu hình

Danh sách biến nằm trong [.env.example](.env.example). Các biến hay cần chỉnh:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OCR_URL`, `OCR_KEY` | | Gateway OCR. Để trống `OCR_KEY` là tắt OCR, trang scan sẽ thành `needs_review` |
| `ORIGINAL_TTL_HOURS` | 24 | Thời gian giữ file gốc; hết hạn thì không review được nữa |
| `OUTPUT_TTL_DAYS` | 30 | Thời gian giữ file đã che và mapping |
| `MAX_UPLOAD_MB` | 50 | Dung lượng upload tối đa. Nginx giới hạn 55 MB, muốn tăng thì sửa cả `frontend/nginx.conf` |
| `WORKER_CONCURRENCY` | 2 | Số job xử lý song song |

Đổi master key: đặt `PII_MASTER_KEYS=key_mới,key_cũ`, khởi động lại, chạy `python manage.py rewrap_keys`, rồi bỏ key cũ
khỏi danh sách và khởi động lại lần nữa.

## Test

```bash
python -m pytest tests                          # pii_core
cd backend && python manage.py test jobs        # backend
cd frontend && npx ng test --watch=false        # frontend
```

Mỗi lệnh chạy từ thư mục gốc của repo.

## Hạn chế đã biết

- Không che chữ trong ảnh và object nhúng của DOCX; file có các phần này sẽ kèm cảnh báo.
- CMND 9 số chỉ được nhận diện khi có từ khoá đi kèm. Số hộ chiếu có thể bị sót khi nhãn nằm ở ô khác.
- Trang scan được dựng lại từ OCR, một trang gốc có thể thành nhiều trang.

## Trước khi triển khai production

- Đặt reverse proxy có HTTPS phía trước.
- Thay image MinIO: bản `bitnamilegacy/minio` trong compose đã ngừng cập nhật bảo mật. Có thể dùng S3 hoặc server
  tương thích S3 khác.
- Rà soát giấy phép: PyMuPDF dùng AGPL-3.0 (hoặc license thương mại của Artifex), MinIO server cũng dùng AGPL-3.0.
