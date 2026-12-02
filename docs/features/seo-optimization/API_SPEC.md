# 📡 API SPECIFICATION: Technical SEO & Cache Revalidation Contracts

> **Module:** `seo-optimization`  
> **Phiên bản:** `v2.0.0`  
> **Tài liệu tham chiếu:** [FLOW.md](./FLOW.md) | [SCHEMA.md](./SCHEMA.md) | [GSC_COVERAGE_REMEDIATION_2026_12.md](./GSC_COVERAGE_REMEDIATION_2026_12.md)

---

## 1. POST `/api/revalidate` — On-Demand Cache Invalidation Webhook

API cho phép Admin Portal hoặc CI/CD bắn tín hiệu xóa cache tức thì khi có biến động về giá, bài viết hoặc cấu hình đại lý.

* **Endpoint:** `POST /api/revalidate`
* **Môi trường:** Storefront (`apps/web`)
* **Bảo mật:** Bearer Token hoặc Query Secret Header `x-revalidate-secret` hoặc query `?secret=...`.
* **Headers:**
  ```http
  Content-Type: application/json
  x-revalidate-secret: <REVALIDATE_SECRET_TOKEN>
  ```

### Request Payload:
```json
{
  "path": "/tin-tuc",
  "tag": "catalog-cars"
}
```
*(Cả 2 trường đều là optional, nhưng phải có ít nhất 1 trường `path` hoặc `tag`).*

### Response Contracts:

#### 🟢 200 OK — Xóa Cache Thành Công
```json
{
  "success": true,
  "revalidated": true,
  "path": "/tin-tuc",
  "tag": "catalog-cars",
  "timestamp": "2026-11-05T16:15:00.000Z"
}
```

#### 🔴 401 Unauthorized — Sai hoặc Thiếu Secret Token
```json
{
  "success": false,
  "message": "Invalid or missing revalidation secret token."
}
```

#### 🔴 400 Bad Request — Thiếu cả `path` lẫn `tag`
```json
{
  "success": false,
  "message": "At least one of 'path' or 'tag' must be provided for revalidation."
}
```

---

## 2. GET `/feed.xml` — RSS 2.0 Feed Generator

Cung cấp nguồn cấp tin bài viết tự động theo chuẩn RSS 2.0 phục vụ Google News và các nền tảng đọc tin tự động.

* **Endpoint:** `GET /feed.xml`
* **Headers phản hồi:**
  ```http
  Content-Type: application/xml; charset=utf-8
  Cache-Control: public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400
  ```

### XML Schema Response:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Tin Tức &amp; Bảng Giá Xe Hyundai Vinh</title>
    <link>https://xehyundaivinh.com</link>
    <description>Cập nhật tin tức thị trường ô tô Hyundai, ưu đãi giảm giá và khuyến mãi mới nhất tại Nghệ An &amp; Hà Tĩnh.</description>
    <language>vi-VN</language>
    <lastBuildDate>Thu, 05 Nov 2026 16:15:00 GMT</lastBuildDate>
    <atom:link href="https://xehyundaivinh.com/feed.xml" rel="self" type="application/rss+xml"/>
    <item>
      <title>Bảng Giá Xe Hyundai Tháng 11/2026 Mới Nhất Tại Nghệ An</title>
      <link>https://xehyundaivinh.com/tin-tuc/bang-gia-xe-hyundai-thang-11-2026</link>
      <guid isPermaLink="true">https://xehyundaivinh.com/tin-tuc/bang-gia-xe-hyundai-thang-11-2026</guid>
      <pubDate>Thu, 05 Nov 2026 08:00:00 GMT</pubDate>
      <description><![CDATA[Tổng hợp giá niêm yết và ưu đãi giảm thuế trước bạ cho các dòng xe Accent, Creta, Tucson, Santa Fe.]]></description>
    </item>
  </channel>
</rss>
```

---

## 3. GET `/gia-lan-banh/[carSlug]` — Dynamic Route Contract

* **URL Pattern:** `/gia-lan-banh/:carSlug` (Ví dụ: `/gia-lan-banh/tucson`, `/gia-lan-banh/accent`)
* **Behavior:**
  1. Kiểm tra `:carSlug` qua `carsService.getCarBySlug(carSlug)`.
  2. Nếu không tìm thấy xe hoặc xe chưa xuất bản (`car.status !== 'published'`): Gọi `notFound()` trả về HTTP 404 thực thể.
  3. Nếu tìm thấy: Trả về trang HTML Server Component hoàn chỉnh với HTTP 200 OK, chèn sẵn các tham số phiên bản và bảng chiết tính chi phí lăn bánh của mẫu xe đó.

---

## 4. Backend Sitemap & Taxonomy Contracts (`apps/api`)

### 4.1. `GET /api/posts/sitemap`
* **Mục đích:** Cung cấp danh sách đầy đủ bài viết đã xuất bản (`status = 'published'`) và cho phép lập chỉ mục (`noIndex = false`) cho `apps/web/app/sitemap.ts` mà không bị giới hạn 50 bài/trang như endpoint `/api/posts`.
* **Lưu ý routing:** Route đơn `GET /api/posts/:slug` bỏ qua tham số `postSlug === 'sitemap'` để không xung đột route.
* **Trường trả về tối thiểu:** `id`, `slug`, `title`, `updatedAt`, `publishedAt`, `noIndex`, `canonicalUrl`, `thumbnailUrl`.

### 4.2. `GET /api/posts/categories`
* Bổ sung `updatedAt` và `postCount` (đếm bài viết `published`, `noIndex = false`) giúp `sitemap.ts` lọc chuyên mục có bài viết và trang `/tin-tuc/danh-muc/[slug]` xác định trạng thái rỗng (`noindex, follow`).

### 4.3. `GET /api/cars`
* Bổ sung `updatedAt` cho từng dòng xe trong `CarCatalogItem` để `sitemap.ts` phát `lastModified` chính xác theo dữ liệu DB.

---

## 5. Legacy Query Redirects & Indexing Routes (`apps/web`)

| Route / Query cũ | Xử lý chuẩn hóa | Mã trạng thái |
| :--- | :--- | :---: |
| `GET /xe?kieuDang=<segment>` (không lọc `price`) | Middleware ánh xạ sang `/dong-xe/[slug]` | `301` |
| `GET /gia-lan-banh?xe=\|model=\|car=<slug>` | App Router kiểm slug tồn tại -> `/gia-lan-banh/[carSlug]` (+ `#tra-gop` / `#phien-ban=...`) | `308` |
| `GET /gia-lan-banh?tab=tra-gop` (không kèm xe) | Chuyển sang trang trả góp chuyên biệt `/tra-gop` | `308` |
| `GET /tra-gop` | Render SEO Landing Page `app/tra-gop/page.tsx` | `200` |
| `GET /tin-tuc?category=\|chuyenMuc=<slug>` | Chuyển sang `/tin-tuc/danh-muc/[slug]` (hoặc `/tin-tuc` nếu slug không còn trong DB) | `308` |
| `GET /tin-tuc/danh-muc/[slug]` | Chuyên mục tồn tại -> `200` (rỗng -> `noindex, follow`); không tồn tại -> `notFound()` | `200` / `404` |
| `GET /tin-tuc?q=\|search=...` | Giữ tìm kiếm nội bộ cho người dùng với `robots: { index: false, follow: true }` | `200` |
