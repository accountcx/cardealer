# Báo Cáo Khắc Phục & Chuẩn Hóa Indexing Google Search Console (v2.0.0)

> **Module:** `seo-optimization`  
> **Ngày thực hiện:** `2026-12-02`  
> **Nguồn dữ liệu:** Google Search Console Coverage Drilldown (`xehyundaivinh.com`, giai đoạn `2026-10-17` đến `2026-11-27`)  
> **Trạng thái:** ✅ Đã triển khai và kiểm chứng đầy đủ trên SSR, API, Redirect, Canonical, Sitemap & Build

---

## 1. Tóm Tắt Vấn Đề Từ GSC Coverage Drilldown

Báo cáo phân tích từ Google Search Console ghi nhận **29 URL** rơi vào trạng thái **"Trang thay thế có thẻ chính tắc thích hợp"** (*Alternate page with proper canonical tag*, tăng từ `0` lên `29` trang trong giai đoạn `2026-10-17` – `2026-11-27`):

| Nhóm URL trong GSC Drilldown | Số lượng | Nguyên nhân gốc rễ |
| :--- | :---: | :--- |
| `/gia-lan-banh?...` (`?xe=`, `?model=`, `?tab=tra-gop`) | **15** | Thẻ xe ở trang chủ, danh mục `/xe` và chi tiết `/xe/[carSlug]` từng gắn link query param thay vì canonical route `/gia-lan-banh/[carSlug]` (hoặc `/tra-gop`). Đồng thời route `/tra-gop/route.ts` từng trả về redirect thay vì HTTP 200. |
| `/tin-tuc?...` (`?chuyenMuc=`, `?category=`, `?q=`) | **11** | Hệ thống thiếu route chuyên mục sạch `/tin-tuc/danh-muc/[slug]` trong khi JSON-LD breadcrumb đã trỏ về route này. Link chuyên mục trong bài viết & Admin từng trỏ `?chuyenMuc=` / `?category=`. |
| `/xe?kieuDang=...` | **3** | Internal link/footer cũ dùng tham số `?kieuDang=` thay vì landing page phân khúc `/dong-xe/[slug]` (`sedan`, `suv`, `mpv`, `hatchback`, `xe-dien`). |

Ngoài 29 URL trong drilldown, quá trình rà soát kỹ thuật phát hiện thêm **5 lỗ hổng Technical SEO hệ thống** ảnh hưởng trực tiếp tới khả năng thu thập và lập chỉ mục (crawlability & indexability):

1. **SSR CSR Bailout trên `/` và `/xe`:** `HomeFilterProvider` và `useCatalogFilters` gọi `useSearchParams()` bên trong `<React.Suspense fallback={null}>`, khiến Next.js xuất ra `<!--$!-->` và loại bỏ toàn bộ thẻ xe (`<article>`), link `/xe/[carSlug]`, `/gia-lan-banh/[carSlug]` khỏi HTML SSR thô.
2. **Lỗi `apiClient` bỏ qua `INTERNAL_API_URL` khi SSR:** Singleton `apiClient` trước đây truyền `clientEnv.NEXT_PUBLIC_API_URL` vào constructor, làm SSR trong runtime container/server gọi sai base URL thay vì `getServerApiUrl()`.
3. **Kế thừa Canonical sai từ `RootLayout`:** `apps/web/app/layout.tsx` từng đặt `alternates: { canonical: '/' }` toàn cục; các trang con không override (như `(main)/[slug]`) bị rò rỉ canonical về trang chủ `/`.
4. **Giới hạn 50 bài viết & thiếu lọc trong `sitemap.ts`:** `sitemap.ts` trước đây gọi API phân trang mặc định nên bị trần 50 bài, thiếu `force-dynamic`, thiếu trang danh mục tin tức `/tin-tuc/danh-muc/[slug]`, và chưa lọc triệt để bài viết/trang đặt `noIndex` hoặc `canonicalUrl` ngoại lai.
5. **Tôn trọng `noIndex` & `canonicalUrl` ở chi tiết bài viết & tìm kiếm:** `/tin-tuc/[slug]` chưa đồng bộ `post.noIndex`/`post.canonicalUrl`, còn `/tin-tuc?q=`/`?search=` chưa ép `noindex, follow`.

---

## 2. Kiến Trúc Chuẩn Hóa Đã Triển Khai

### 2.1. Chuẩn Hóa URL Sạch, Canonical & 301/308 Redirect

| Legacy / Non-Canonical URL | Hành vi mới | Canonical đích | Tệp triển khai |
| :--- | :---: | :--- | :--- |
| `/gia-lan-banh?xe=...`, `?model=...`, `?car=...` | `permanentRedirect` (HTTP 308) khi khớp slug xe published | `/gia-lan-banh/[carSlug]` (giữ hash `#tra-gop` / `#phien-ban=...`) | `apps/web/app/gia-lan-banh/page.tsx`, `packages/core/src/seo/indexing-urls.ts` |
| `/gia-lan-banh?tab=tra-gop` (không kèm xe/lọc) | `permanentRedirect` (HTTP 308) | `/tra-gop` | `apps/web/app/gia-lan-banh/page.tsx` |
| `/tra-gop` | **HTTP 200 SEO Landing Page** (xóa `route.ts`) | `/tra-gop` | `apps/web/app/tra-gop/page.tsx` |
| `/tin-tuc?category=...`, `?chuyenMuc=...` | `permanentRedirect` (HTTP 308) sang chuyên mục (hoặc `/tin-tuc` nếu danh mục đã xóa) | `/tin-tuc/danh-muc/[slug]` | `apps/web/app/tin-tuc/page.tsx`, `apps/web/app/tin-tuc/danh-muc/[slug]/page.tsx` |
| `/tin-tuc?q=...` / `?search=...` | HTTP 200 với `robots: { index: false, follow: true }`; link tag gắn `rel="nofollow"` | `/tin-tuc` | `apps/web/app/tin-tuc/page.tsx`, `apps/web/app/tin-tuc/[slug]/page.tsx` |
| `/xe?kieuDang=...` | HTTP 301 Redirect trong Middleware (khi không kèm `price` lọc chéo) | `/dong-xe/[slug]` | `apps/web/middleware.ts`, `apps/web/lib/seo-redirects.ts` |
| `/` và `(main)/[slug]` | Gỡ `canonical: '/'` khỏi `RootLayout`; trang chủ & trang tĩnh tự khai báo self-canonical | `/` và `/${slug}` | `apps/web/app/layout.tsx`, `apps/web/app/page.tsx`, `apps/web/app/(main)/[slug]/page.tsx` |
| `/tin-tuc/[slug]` | Tôn trọng `post.canonicalUrl`, `post.noIndex`, và preview `token` | `post.canonicalUrl` hoặc `/tin-tuc/${post.slug}` | `apps/web/app/tin-tuc/[slug]/page.tsx` |

### 2.2. Chuẩn Hóa Internal Links & SSR Crawlability

* **Thẻ xe & Chi tiết xe:** `CarShowcaseCard.tsx`, `SmartCarCard.tsx`, `CarDetailView.tsx`, `QuickLoanTeaser.tsx` chuyển toàn bộ link dự toán/trả góp từ `?model=` / `?xe=` / `?tab=tra-gop` sang `/gia-lan-banh/${car.slug}` và `/gia-lan-banh/${car.slug}#tra-gop&phien-ban=...`. Bổ sung `ModelCalculatorLinks` liên kết chéo giữa `/gia-lan-banh`, `/gia-lan-banh/[carSlug]` và `/tra-gop`.
* **Chuyên mục tin tức & Admin:** `NewsHubView.tsx` và `apps/admin/app/categories/*` đồng bộ URL chuyên mục sang `/tin-tuc/danh-muc/${slug}` khớp 100% với `generatePostBreadcrumbSchema`. Chuyên mục không tồn tại trả về HTTP 404 (`notFound()`); chuyên mục rỗng phát `noindex, follow`.
* **Phân khúc xe & Footer Admin:** `apps/web/app/xe/page.tsx` gắn liên kết tới 5 landing page phân khúc (`getAllSegmentSlugs()`). `apps/admin/app/settings/components/FooterSection.tsx` cập nhật placeholder mẫu thành `/dong-xe/suv`.
* **Loại bỏ CSR Bailout trên `/` và `/xe`:** Thay `useSearchParams()` trong `HomeFilterContext.tsx` và `useCatalogFilters.ts` bằng đồng bộ `window.location.search` + `popstate` sau khi mount, và gỡ bỏ wrapper `<React.Suspense fallback={null}>` ở `apps/web/app/page.tsx` và `apps/web/app/xe/page.tsx`. Kết quả: HTML SSR chứa trực tiếp thẻ `<article>`, link `/xe/[slug]`, `/gia-lan-banh/[slug]` mà không còn marker `<!--$!-->`.

### 2.3. Chuẩn Hóa API, `apiClient`, Sitemap & Robots

* **API & Types (`packages/types/src/car.ts`, `apps/api/src/routes/catalog.ts`, `apps/api/src/routes/posts.ts`):**
  * `GET /api/cars` trả thêm `updatedAt`.
  * `GET /api/posts/categories` trả thêm `updatedAt` và `postCount` (bài `published`, `noIndex = false`).
  * Bổ sung `GET /api/posts/sitemap` trả toàn bộ bài viết `published` & `noIndex = false` không giới hạn 50 bài, đồng thời bảo vệ route đơn `postSlug !== 'sitemap'`.
* **SSR Data Client (`apps/web/lib/api-client.ts`, `apps/web/services/posts.service.ts`):**
  * `apiClient = new HttpClient()` dùng đúng `getServerApiUrl()` khi chạy server SSR.
  * Bổ sung `requestFull` / `getWithPagination` giữ nguyên `pagination` metadata từ API.
* **Sitemap (`apps/web/app/sitemap.ts`) & `robots.txt` (`apps/web/public/robots.txt`):**
  * Đặt `export const dynamic = 'force-dynamic'` tránh đóng băng sitemap rỗng khi build offline.
  * Bao gồm `/tra-gop`, các `/tin-tuc/danh-muc/[slug]` có bài viết, toàn bộ bài viết từ `getSitemapPosts()`, và lọc sạch mục `noIndex` hoặc `canonicalUrl` trỏ ngoài (`isSelfCanonicalUrl`).
  * `apps/web/public/robots.txt` lặp lại quy tắc `Disallow` đầy đủ dưới `User-agent: Googlebot-Image` và xóa dòng `Host:` không chuẩn.

---

## 3. Bằng Chứng Kiểm Chứng Đã Chạy Sau Sửa Cuối

| Hạng mục kiểm tra | Lệnh thực thi | Kết quả |
| :--- | :--- | :--- |
| Typegen & Typecheck toàn monorepo | `next typegen && pnpm check-types` | ✅ Pass (8/8 packages, exit 0) |
| Unit & Repo Contract Tests (`@cardealer/core`) | `TMPDIR="$PWD/node_modules/.cache/tmp" pnpm test` | ✅ Pass (28/28 files, 239/239 tests — gồm `seo-indexing-normalization.test.ts` mới) |
| API Service & AI Link Tests (`@cardealer/api`) | `pnpm --filter @cardealer/api exec tsx --test src/services/ai/__tests__/block-normalizer.test.ts src/services/__tests__/auto-post-scheduler.service.test.ts` | ✅ Pass (9/9 tests, 2 suites) |
| Production Builds (`api`, `web`, `admin`) | `pnpm --filter @cardealer/api build && pnpm --filter @cardealer/web build && pnpm --filter @cardealer/admin build` | ✅ Pass (exit 0 cả 3 app) |
| Live SSR, Redirect, Canonical & Sitemap Smoke Suite | Stub API HTTP + `next start` + `fetch` script kiểm tra 42 assertions | ✅ Pass (42/42 checks: SSR `#featured-cars` & `<article>` không dính `<!--$!-->`, 301/308 redirects, `/tra-gop` 200, `/tin-tuc/danh-muc/[slug]` 200/404, `(main)/[slug]` self-canonical, `sitemap.xml` >50 bài & lọc `noIndex`/external canonical, `robots.txt`) |

---

## 4. Checklist Vận Hành & Xác Minh Trên Google Search Console Sau Deploy

1. **Cập nhật liên kết CMS hiện có (nếu có lưu URL cũ trong DB):** Rà Footer/Header Navigation trong Admin Settings, thay mọi link `/xe?kieuDang=...`, `/gia-lan-banh?xe=...`, `/tin-tuc?category=...` sang URL sạch tương ứng.
2. **Kiểm tra live URL sau deploy lên Production (`https://xehyundaivinh.com`):**
   * `curl -s https://xehyundaivinh.com/ | grep -E 'featured-cars|gia-lan-banh/tucson'` (đảm bảo có HTML SSR thực, không có `<!--$!-->`).
   * `curl -sI "https://xehyundaivinh.com/xe?kieuDang=SUV"` -> xác nhận `301` về `/dong-xe/suv`.
   * `curl -sI "https://xehyundaivinh.com/gia-lan-banh?xe=tucson"` -> xác nhận `308` về `/gia-lan-banh/tucson`.
   * `curl -s https://xehyundaivinh.com/sitemap.xml | grep -c '<url>'` -> xác nhận có đầy đủ URL sạch, `/tra-gop`, `/tin-tuc/danh-muc/...` và bài viết > 50 (nếu DB có > 50 bài).
3. **Thao tác trong Google Search Console:**
   * Gửi lại `https://xehyundaivinh.com/sitemap.xml` trong mục **Sitemaps**.
   * Dùng **URL Inspection** kiểm tra mẫu đại diện (`/`, `/xe`, `/tra-gop`, `/gia-lan-banh/tucson`, `/tin-tuc/danh-muc/tin-hyundai`, `/dong-xe/suv`) ở chế độ **View Tested Page → HTML** để xác nhận Googlebot đọc được đầy đủ link và canonical.
   * Bấm **Validate Fix** cho nhóm *"Trang thay thế có thẻ chính tắc thích hợp"* (*Alternate page with proper canonical tag*).
