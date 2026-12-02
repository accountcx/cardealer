# 🛡️ RISK AUDIT: Technical SEO & Blast Radius Assessment

> **Module:** `seo-optimization`  
> **Phiên bản:** `v2.0.0`  
> **Tài liệu tham chiếu:** [FLOW.md](./FLOW.md) | [SCHEMA.md](./SCHEMA.md) | [API_SPEC.md](./API_SPEC.md) | [GSC_COVERAGE_REMEDIATION_2026_12.md](./GSC_COVERAGE_REMEDIATION_2026_12.md)

---

## 1. Phân Tích Phạm Vi Ảnh Hưởng (Blast Radius Analysis)

| Vùng ảnh hưởng | Mức độ rủi ro | Chi tiết tác động tiềm ẩn | Chiến lược kiểm soát & Cô lập |
| :--- | :---: | :--- | :--- |
| **Sitemap & Indexing** | **Cao** | Nếu xuất bản sitemap lỗi hoặc canonical sai, Googlebot có thể de-index các trang quan trọng. | Kiểm tra mã phản hồi HTTP 200 trước khi ghi URL vào `sitemap.ts`; kiểm tra bằng lệnh `curl` tự động trong pre-commit. |
| **Core Web Vitals** | **Trung bình** | Chuyển đổi sang `next/image` nếu cấu hình sai `sizes` hoặc `priority` có thể làm tăng LCP hoặc gây CLS. | Đặt tỷ lệ khung hình cố định `aspect-video` kèm `bg-slate-100` giữ chỗ; chỉ bật `priority` cho duy nhất ảnh Hero đầu tiên. |
| **Storefront Routing** | **Thấp** | Thêm dynamic route `/gia-lan-banh/[carSlug]` và landing `/tra-gop` có thể xung đột với các static route hiện có. | Cấu hình router phân cấp rõ ràng; chặn các slug không tồn tại bằng `notFound()` chuẩn 404. |
| **Cache & Performance** | **Thấp** | API `/api/revalidate` nếu bị tấn công DoS có thể làm tăng tải máy chủ do purge cache liên tục. | Bảo vệ bằng Secret Token header bí mật; giới hạn rate-limit và chỉ chấp nhận phương thức POST. |

---

## 2. Bốn Bất Biến Hệ Thống (Property-Based Invariants)

1. **Bất biến 1 — Bounded Execution & ReDoS Defense:**
   * Mọi hàm regex chuẩn hóa slug hoặc bóc tách URL (ví dụ trong `sanitizePromotionSummary` hoặc `cleanAuthorFullName`) phải là Bounded Regex đơn giản $O(n)$, tuyệt đối không có lồng lặp đa thức (`(a+)+`) gây treo CPU Edge/Node Server.
2. **Bất biến 2 — Canonical Immutability & Hierarchical Inheritance Safety:**
   * Tuyệt đối không đặt `alternates.canonical: '/'` ở `RootLayout` (`app/layout.tsx`). Mọi trang Storefront độc lập tự khai báo self-canonical sạch; `/tin-tuc/[slug]` và `(main)/[slug]` tôn trọng `canonicalUrl` & `noIndex` từ CMS; URL điều hướng query cũ (`?xe=`, `?model=`, `?tab=tra-gop`, `?chuyenMuc=`, `?category=`, `?kieuDang=`) phải redirect vĩnh viễn (`301`/`308`).
3. **Bất biến 3 — Zero Soft-404 & Search/Empty NoIndex Invariant:**
   * Mọi slug không tồn tại (xe, chuyên mục `/tin-tuc/danh-muc/[slug]`, trang tĩnh) trả về HTTP 404 qua `notFound()`. Trang tìm kiếm nội bộ `/tin-tuc?q=`/`?search=` và chuyên mục rỗng đã xác nhận từ API trả về `robots: { index: false, follow: true }`.
4. **Bất biến 4 — Fail-Closed Secret Validation:**
   * Endpoint `POST /api/revalidate` bắt buộc từ chối ngay lập tức (HTTP 401) nếu thiếu Secret Token hoặc Secret Token rỗng/không khớp chuỗi cấu hình bí mật trong biến môi trường.
5. **Bất biến 5 — SSR Full Crawlability (Zero Suspense CSR Bailout):**
   * Trang chủ (`/`) và Danh mục xe (`/xe`) không được dùng `useSearchParams()` bên trong `<React.Suspense fallback={null}>`, đảm bảo 100% thẻ `<article>` và clean links (`/xe/[slug]`, `/gia-lan-banh/[slug]`, `/dong-xe/[slug]`) xuất hiện trong HTML SSR thô mà không có marker `<!--$!-->`.

---

## 3. Kế Hoạch Rollback Dự Phòng (Safe Rollback Strategy)

Nếu sau khi triển khai phát hiện lỗi nghiêm trọng trên Production:
1. **Rollback Git Commit:** Revert commit nhánh tính năng, quay về phiên bản ổn định trước đó.
2. **Purge Toàn Diện Cache:** Khởi động lại service PM2 (`pnpm run start:prod`) để làm mới bộ đệm Next.js.
3. **Bảo toàn Dữ liệu:** Không có bất kỳ thay đổi nào làm phá hủy dữ liệu trong cơ sở dữ liệu PostgreSQL / Drizzle ORM.
