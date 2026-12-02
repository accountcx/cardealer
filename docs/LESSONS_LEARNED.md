# 📚 BÀI HỌC KINH NGHIỆM & TRI THỨC DỰ ÁN (LESSONS LEARNED)

Tài liệu này ghi lại các bài học kiến trúc, kinh nghiệm xử lý lỗi thực tế và các quy tắc thiết kế hệ thống quan trọng được đúc kết từ quá trình phát triển hệ thống CarDealer.

---

## 1. Cơ Sở Dữ Liệu & Toàn Vẹn Khóa Ngoại (PostgreSQL UUID & Foreign Keys)

### Vấn đề gặp phải
- Khi tạo mới phiên bản xe ở client trước khi lưu, việc gán ID tạm dạng `v_${Date.now()}` khiến câu lệnh chèn vào bảng `version_colors` bị lỗi `invalid input syntax for type uuid` hoặc `foreign key constraint violation` do cột `version_id` yêu cầu kiểu dữ liệu UUID và tham chiếu tới bảng `car_versions`.

### Giải pháp chuẩn mực
1. **Client-side UUID Generation:**
   - Sử dụng chuẩn `crypto.randomUUID()` cho các bản ghi tạo mới ở client thay vì chuỗi timestamp hay prefix tùy biến.
   - Khi submit form, luôn có hàm sanitize rà soát các ID để bảo đảm 100% tuân thủ định dạng UUID v4.
2. **Backend Defensive Validation & Sanitization:**
   - Trong endpoint xử lý batch insert (ví dụ `POST /api/admin/version-colors`), backend phải chủ động lọc danh sách `validVersionIds` dựa trên các phiên bản xe thực sự tồn tại trong cơ sở dữ liệu trước khi thực thi lệnh `insert`.
   - Nếu có version_id không hợp lệ hoặc chưa được lưu, bỏ qua hoặc xử lý tuần tự sau khi lưu version chính để tránh làm crash transaction.

---

## 2. Giao Diện & Thiết Kế CSS Flexbox (UI Squishing & Button Layouts)

### Vấn đề gặp phải
- Nút bấm hoặc nhãn `<label>` chứa input file nằm trong container Flexbox bị bóp méo (`squish`), dẫn đến nội dung chữ bị bẻ xuống nhiều dòng (ví dụ "Tải\nảnh\ntừ\nmáy") khi màn hình hoặc container bị giới hạn độ rộng.

### Giải pháp chuẩn mực
1. **Bảo Vệ Nút Trong Flexbox:**
   - Luôn áp dụng bộ class CSS:
     ```css
     inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 select-none
     ```
   - Container chứa nhóm các nút hành động cũng cần được gắn thuộc tính `shrink-0` để ngăn cha Flexbox ép co hẹp nhóm hành động.
2. **Tuân thủ Design System `@cardealer/ui`:**
   - Ưu tiên sử dụng component `<Button>` chuẩn hóa thay cho các thẻ HTML thô (`<button>`, `<input type="button">`) để đảm bảo padding, font size, hover effects và tính nhất quán đồng bộ toàn hệ thống.

---

## 3. Quản Lý Media & Hiệu Năng Lưu Trữ (Direct CDN Upload vs. Base64)

### Vấn đề gặp phải
- Việc đọc file ảnh trực tiếp qua `FileReader` thành Base64 DataURL để lưu trữ vào cơ sở dữ liệu làm kích thước JSON payload phình to hàng chục MB, gây chậm truy vấn cơ sở dữ liệu và làm nghẽn băng thông mạng.

### Giải pháp chuẩn mực
1. **Trực tiếp Stream Lên Cloudinary CDN:**
   - Mọi thao tác tải ảnh từ máy tính (dù là ảnh đơn lẻ hay tải hàng loạt) đều phải qua pipeline upload trực tiếp lên Cloudinary thông qua service tập trung:
     ```typescript
     const mediaItem = await mediaService.uploadSingleMedia(file, folder);
     const cdnUrl = mediaItem.url;
     ```
   - Chỉ lưu trữ đường link HTTPS CDN (`url`) vào cấu trúc dữ liệu của bài viết hoặc xe.
2. **UX Trạng Thái Tải Lên Phản Hồi Tức Thì:**
   - Trong quá trình stream ảnh lên CDN:
     - Khóa (disable) nút bấm hoặc input tương ứng để chống spam/double click.
     - Hiển thị spinner trạng thái loading: `<Loader2 className="animate-spin" />` và thông báo tiến trình rõ ràng ("Đang đẩy lên Cloudinary...").
     - Bắn Toast thông báo thành công hoặc báo lỗi cụ thể nếu upload gặp sự cố mạng.

---

## 4. Kiểm Thử & Kiểm Chứng Hệ Thống Tự Động (Verification Gate)

### Quy tắc bất biến
1. **Kiểm tra Type-Check toàn Monorepo:**
   - Luôn kích hoạt Node.js v24: `source "$HOME/.nvm/nvm.sh" && nvm use 24`.
   - Chạy `pnpm turbo run check-types` đảm bảo 100% 8/8 packages không có bất kỳ lỗi TypeScript nào.
2. **Kịch bản tự động khép kín (End-to-End Verification):**
   - Viết và duy trì các bash script tự động (như `scripts/verify_car_image_integration.sh`) để kiểm tra cú pháp, sự hiện diện của component và bảo đảm nguyên tắc Zero Raw HTML Controls.

---

## 5. Kiến Trúc Routing Tĩnh & SEO Landing Pages (Next.js 15 App Router & Segment Whitelist)

### 1. Bối cảnh & Thách thức Kỹ thuật
* **Mô tả bài toán:** Chuyển đổi toàn bộ cấu trúc URL lọc xe bằng query params (`/xe?kieuDang=...`) sang các URL tĩnh chuẩn SEO chuyên sâu (`/dong-xe/[slug]`), tích hợp vào hệ thống Menu điều hướng và Footer đa cấp.
* **Mức độ nghiêm trọng tiềm ẩn:** 🔴 HIGH
* **Phân loại bài học:** Architecture Pattern & Security Defense

### 2. Phân Tích Nguyên Nhân Gốc Rễ & Giải Pháp Khắc Phục
* **Root Cause 1 (Next.js 15 Async Params Breaking Change):** Trong Next.js 15, `params` của Server Component Page và hàm `generateMetadata` đã chuyển thành một `Promise<{ slug: string }>`. Việc truy cập đồng bộ trực tiếp `params.slug` sẽ ném cảnh báo runtime hoặc crash quá trình build.
* **Root Cause 2 (Soft-404 & XSS qua Dynamic Slugs):** Nếu chấp nhận slug bất kỳ và render thẻ H1, Title hay chèn vào JSON-LD script, kẻ tấn công có thể chèn mã độc (XSS) hoặc bot tìm kiếm tạo ra hàng triệu URL rác làm giảm PageRank (Soft-404).
* **Root Cause 3 (DB Overload nếu Query Riêng Lẻ):** Tạo query mới riêng vào database cho từng phân khúc sẽ làm tăng tải DB pool và phá vỡ cơ chế Next.js Data Cache đã tối ưu cho danh mục xe.

### Solution Patterns Đã Áp Dụng Thành Công:
1. **Next.js 15 Async Params Invariant:**
   Luôn khai báo kiểu `params: Promise<{ slug: string }>` và sử dụng `const { slug } = await params;` ở cả `Page` lẫn `generateMetadata`.
2. **Segment Whitelist Registry (SSOT Guard):**
   Tập trung quản lý phân khúc tại `apps/web/config/segments.ts` với `VALID_SEGMENT_SLUGS = ['sedan', 'suv', 'mpv'] as const`. Mọi slug không khớp đều kích hoạt ngay `notFound()` của Next.js trả về HTTP 404 thực thụ.
3. **In-Memory Pure Filter kết hợp ISR Cache Tag:**
   Tái sử dụng hàm `getCatalogCars()` vốn đã được cache ngầm với tag `'catalog-cars'` (ISR 60s), sau đó lọc in-memory bằng pure function `filterCarsBySegment` với Set lookup O(1) đạt hiệu năng < 1ms, không làm biến đổi mảng gốc.
4. **Dual Schema JSON-LD Injection:**
   Bơm đồng thời cả `BreadcrumbList` và `ItemList` (chứa `AggregateOffer` giá thấp nhất/cao nhất) trực tiếp vào Server Component HTML cho Google Search và Merchant Center.
5. **Next.js `usePathname` Active Matching:**
   Sử dụng hook chính thức `usePathname()` để so khớp active link trên cả Desktop Navbar và Mobile Drawer, loại bỏ hoàn toàn hydration warning.

### 3. Cấu Trúc Nén Cho AI (Compressed Machine Metadata)
```json
{
  "date": "2026-10-01",
  "feature": "ROUTING-URL-ARCHITECTURE",
  "category": "routing-seo-architecture",
  "patterns_discovered": [
    "NextJs15AsyncParamsPattern",
    "SegmentWhitelistGuardPattern",
    "InMemoryISRFilterPattern",
    "DualJsonLdSchemaPattern"
  ],
  "impact_scope": ["apps/web", "packages/types", "packages/database"],
  "actionable_invariant": "Luon await params trong Next.js 15 RSC, chan soft-404 bang Whitelist Registry + notFound(), va loc in-memory tu getCatalogCars() cache tag",
  "tags": ["nextjs-15", "async-params", "routing", "seo", "json-ld", "whitelist", "soft-404", "cwe-79"]
}
```

---

## 6. Chuẩn Hóa GSC Indexing, SSR Bailout & `apiClient` Internal URL (Next.js 16 App Router)

### 1. Bối cảnh & Thách thức Kỹ thuật
* **Mô tả bài toán:** Báo cáo Google Search Console Coverage Drilldown ghi nhận 29 URL rơi vào trạng thái *"Trang thay thế có thẻ chính tắc thích hợp"* (`/gia-lan-banh?...`, `/tin-tuc?...`, `/xe?kieuDang=...`), đồng thời kiểm tra SSR thực tế phát hiện trang `/` và `/xe` bị rỗng thẻ xe trong HTML thô (`<!--$!-->`), và `sitemap.ts` bị giới hạn 50 bài viết.
* **Mức độ nghiêm trọng tiềm ẩn:** 🔴 HIGH
* **Phân loại bài học:** Technical SEO, SSR Hydration & Monorepo Runtime Config

### 2. Phân Tích Nguyên Nhân Gốc Rễ & Giải Pháp Khắc Phục
* **Root Cause 1 (Static Route `useSearchParams()` + `Suspense fallback={null}` CSR Bailout):** Trong Next.js App Router, gọi `useSearchParams()` ở Client Component nằm dưới `<React.Suspense fallback={null}>` trên trang tĩnh (`/`, `/xe`) khiến server xuất marker `<!--$!-->` và đẩy toàn bộ lưới xe + thẻ `<a>` nội bộ sang Client JS render. Bot và trình thu thập không thấy được `<article>` hoặc internal link ở HTML SSR thô.
* **Root Cause 2 (`apiClient` bỏ qua `INTERNAL_API_URL` khi truyền constructor argument):** Khởi tạo `new HttpClient(clientEnv.NEXT_PUBLIC_API_URL)` làm ghi đè `baseUrl`, khiến `resolveBaseUrl()` không fallback sang `getServerApiUrl()` khi chạy SSR trên server.
* **Root Cause 3 (RootLayout Canonical Leak & Split URL Signals):** Khai báo `alternates.canonical: '/'` ở `RootLayout` làm rò rỉ canonical sang trang con `(main)/[slug]`; link nội bộ dùng query param (`?xe=`, `?model=`, `?chuyenMuc=`, `?category=`, `?kieuDang=`) hoặc redirect `/tra-gop` cạnh tranh trực tiếp với clean route và JSON-LD Breadcrumb.
* **Root Cause 4 (Pagination Cap & Build-Time Sitemap Freeze):** `sitemap.ts` gọi endpoint `/api/posts` phân trang mặc định (tối đa 50 bài) và thiếu `export const dynamic = 'force-dynamic'`, dễ đóng băng sitemap rỗng khi build offline.

### Solution Patterns Đã Áp Dụng Thành Công:
1. **Post-Mount URL Filter Sync Thay Cho `useSearchParams()` Trên Static Pages:** `HomeFilterContext.tsx` và `useCatalogFilters.ts` khởi tạo state an toàn `'all'` khi SSR, đọc `window.location.search` và lắng nghe `popstate` trong `useEffect`, đồng thời gỡ `<React.Suspense fallback={null}>` ở `/` và `/xe` để HTML SSR chứa 100% `<article>` và clean links.
2. **Environment-Aware HttpClient Initialization:** Dùng `export const apiClient = new HttpClient()` (không hardcode `baseUrl`) để Server Components tự dùng `INTERNAL_API_URL`.
3. **Canonical Consolidation + 301/308 Permanent Redirects:** Tách `/tra-gop` thành SEO Landing Page HTTP 200; xây `/tin-tuc/danh-muc/[slug]` khớp `BreadcrumbList`; redirect vĩnh viễn toàn bộ legacy query URL hợp lệ (Middleware 301 cho `/xe?kieuDang=...`, App Router `permanentRedirect` 308 cho `/gia-lan-banh?...` và `/tin-tuc?category|chuyenMuc=`); đặt `noindex, follow` cho tìm kiếm nội bộ (`?q=`/`?search=`).
4. **Dedicated Uncapped Sitemap Endpoint + Canonical Filtering:** Tạo `GET /api/posts/sitemap` bỏ giới hạn 50 bài, kết hợp `isSelfCanonicalUrl()` và kiểm tra `!noIndex` trong `sitemap.ts` (`force-dynamic`).

### 3. Cấu Trúc Nén Cho AI (Compressed Machine Metadata)
```json
{
  "date": "2026-12-02",
  "feature": "SEO-INDEXING-NORMALIZATION",
  "category": "technical-seo-ssr",
  "patterns_discovered": [
    "PostMountUrlSyncNoBailoutPattern",
    "EnvAwareServerHttpClientPattern",
    "CleanCanonicalPermanentRedirectPattern",
    "UncappedDynamicSitemapFilteringPattern"
  ],
  "impact_scope": ["apps/web", "apps/api", "apps/admin", "packages/core", "packages/types"],
  "actionable_invariant": "Khong dung useSearchParams ben trong Suspense fallback={null} tren route tinh; khong dat canonical='/' trong RootLayout; sitemap phai force-dynamic, khong gioi han 50 bai, va loc noIndex + non-self canonical",
  "tags": ["gsc", "canonical", "ssr-bailout", "suspense", "sitemap", "redirect-301", "redirect-308", "nextjs-16"]
}
```
