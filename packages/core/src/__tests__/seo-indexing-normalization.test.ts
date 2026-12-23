import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCalculatorRedirectTarget,
  findCarSlugAlias,
  findExactPublishedCarSlug,
  isSelfCanonicalUrl,
  resolveCanonicalAfterSlugChange,
  resolveSegmentSlugFromEntries,
} from '../seo/indexing-urls';

describe('SEO Indexing & Canonical Normalization Suite (GSC Coverage Drilldown Remediation)', () => {
  describe('1. Pure SEO URL Helpers', () => {
    const sampleCars = [
      { slug: 'tucson' },
      { slug: 'santa-fe' },
      { slug: 'grand-i10' },
      { slug: 'ioniq-5' },
    ];

    it('findExactPublishedCarSlug chỉ khớp slug tồn tại, tránh redirect nhầm sang 404', () => {
      expect(findExactPublishedCarSlug(sampleCars, 'tucson')).toBe('tucson');
      expect(findExactPublishedCarSlug(sampleCars, '  SANTA-FE ')).toBe('santa-fe');
      expect(findExactPublishedCarSlug(sampleCars, 'tuc')).toBeNull();
      expect(findExactPublishedCarSlug(sampleCars, 'xe-khong-ton-tai')).toBeNull();
      expect(findExactPublishedCarSlug(sampleCars, '')).toBeNull();
    });

    it('buildCalculatorRedirectTarget tạo URL sạch /gia-lan-banh/[slug] kèm hash khi cần tab trả góp', () => {
      expect(buildCalculatorRedirectTarget('tucson')).toBe('/gia-lan-banh/tucson');
      expect(buildCalculatorRedirectTarget('accent', 'tra-gop', '1-5-at-cao-cap')).toBe(
        '/gia-lan-banh/accent#tra-gop&phien-ban=1-5-at-cao-cap'
      );
      expect(buildCalculatorRedirectTarget('venue', 'installment')).toBe('/gia-lan-banh/venue#tra-gop');
      expect(buildCalculatorRedirectTarget('creta', 'lan-banh', 'cao-cap')).toBe(
        '/gia-lan-banh/creta#phien-ban=cao-cap'
      );
    });

    it('resolveSegmentSlugFromEntries ánh xạ ?kieuDang= cũ sang slug /dong-xe/[slug]', () => {
      const entries = [
        { slug: 'sedan', kieuDangMapping: ['Sedan', 'sedan'] },
        { slug: 'suv', kieuDangMapping: ['SUV', 'suv', 'Crossover', 'crossover'] },
        { slug: 'mpv', kieuDangMapping: ['MPV', 'mpv'] },
        { slug: 'hatchback', kieuDangMapping: ['Hatchback', 'hatchback'] },
        { slug: 'xe-dien', kieuDangMapping: ['Xe điện', 'xe-dien', 'Electric', 'EV', 'ev'] },
      ] as const;

      expect(resolveSegmentSlugFromEntries(entries, 'SUV')).toBe('suv');
      expect(resolveSegmentSlugFromEntries(entries, 'Crossover')).toBe('suv');
      expect(resolveSegmentSlugFromEntries(entries, 'MPV')).toBe('mpv');
      expect(resolveSegmentSlugFromEntries(entries, 'Sedan')).toBe('sedan');
      expect(resolveSegmentSlugFromEntries(entries, 'EV')).toBe('xe-dien');
      expect(resolveSegmentSlugFromEntries(entries, 'all')).toBeNull();
      expect(resolveSegmentSlugFromEntries(entries, 'invalid')).toBeNull();
    });

    it('isSelfCanonicalUrl phân biệt chính xác self-canonical và canonical ngoại lai cho sitemap.ts', () => {
      const base = 'https://xehyundaivinh.com';
      expect(isSelfCanonicalUrl(null, '/tin-tuc/bai-1', base)).toBe(true);
      expect(isSelfCanonicalUrl('', '/tin-tuc/bai-1', base)).toBe(true);
      expect(isSelfCanonicalUrl('/tin-tuc/bai-1', '/tin-tuc/bai-1', base)).toBe(true);
      expect(isSelfCanonicalUrl('https://xehyundaivinh.com/tin-tuc/bai-1/', '/tin-tuc/bai-1', base)).toBe(true);
      expect(isSelfCanonicalUrl('/tin-tuc/bai-khac', '/tin-tuc/bai-1', base)).toBe(false);
      expect(isSelfCanonicalUrl('https://external.example.com/post', '/tin-tuc/bai-1', base)).toBe(false);
    });

    it('findCarSlugAlias khớp alias phổ biến (santafe, hyundai-santa-fe, grandi10) và bỏ qua xe chưa published', () => {
      const carsWithStatus = [
        { slug: 'santa-fe', status: 'published' },
        { slug: 'grand-i10', status: 'published' },
        { slug: 'creta', status: 'published' },
        { slug: 'draft-car', status: 'draft' },
      ];
      expect(findCarSlugAlias(carsWithStatus, 'santafe')).toBe('santa-fe');
      expect(findCarSlugAlias(carsWithStatus, 'hyundai-santa-fe')).toBe('santa-fe');
      expect(findCarSlugAlias(carsWithStatus, 'hyundai-creta')).toBe('creta');
      expect(findCarSlugAlias(carsWithStatus, 'grandi10')).toBe('grand-i10');
      expect(findCarSlugAlias(carsWithStatus, 'xe-creta')).toBe('creta');
      expect(findCarSlugAlias(carsWithStatus, 'hyundai-xe-creta')).toBe('creta');
      expect(findCarSlugAlias(carsWithStatus, 'draft-car')).toBeNull();
      expect(findCarSlugAlias(carsWithStatus, 'ford-everest')).toBeNull();
    });

    it('resolveCanonicalAfterSlugChange xóa canonical cũ khi trỏ về slug cũ nhưng giữ canonical ngoại lai', () => {
      expect(
        resolveCanonicalAfterSlugChange(
          'https://xehyundaivinh.com/tin-tuc/slug-cu',
          'slug-cu',
          'slug-moi'
        )
      ).toBeNull();
      expect(
        resolveCanonicalAfterSlugChange('/tin-tuc/slug-cu/', 'slug-cu', 'slug-moi')
      ).toBeNull();
      expect(
        resolveCanonicalAfterSlugChange(
          'https://external.example.com/tin-tuc/slug-cu',
          'slug-cu',
          'slug-moi'
        )
      ).toBe('https://external.example.com/tin-tuc/slug-cu');
    });
  });

  describe('2. Storefront & API SEO Architecture Contracts', () => {
    const rootDir = path.resolve(__dirname, '../../../..');

    it('Internal links không còn trỏ vào /gia-lan-banh?xe= hay /gia-lan-banh?model=', () => {
      const showcaseCard = fs.readFileSync(
        path.join(rootDir, 'apps/web/components/home/CarShowcaseCard.tsx'),
        'utf-8'
      );
      const smartCarCard = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/xe/components/SmartCarCard.tsx'),
        'utf-8'
      );
      const carDetailView = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/xe/[carSlug]/components/CarDetailView.tsx'),
        'utf-8'
      );
      const quickLoanTeaser = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/xe/[carSlug]/components/QuickLoanTeaser.tsx'),
        'utf-8'
      );

      expect(showcaseCard).toContain('/gia-lan-banh/${car.slug}');
      expect(showcaseCard).not.toContain('/gia-lan-banh?model=');

      expect(smartCarCard).toContain('/gia-lan-banh/${car.slug}');
      expect(smartCarCard).not.toContain('/gia-lan-banh?xe=');

      expect(carDetailView).toContain('/gia-lan-banh/${car.slug}#tra-gop');
      expect(carDetailView).not.toContain('/gia-lan-banh?tab=tra-gop');

      expect(quickLoanTeaser).toContain('/gia-lan-banh/${carSlug}#tra-gop');
      expect(quickLoanTeaser).not.toContain('/gia-lan-banh?tab=tra-gop');
    });

    it('Route /tin-tuc/danh-muc/[slug] tồn tại và bài viết không còn link tới ?chuyenMuc=', () => {
      const categoryPagePath = path.join(rootDir, 'apps/web/app/tin-tuc/danh-muc/[slug]/page.tsx');
      expect(fs.existsSync(categoryPagePath)).toBe(true);

      const postDetail = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/tin-tuc/[slug]/page.tsx'),
        'utf-8'
      );
      expect(postDetail).toContain('/tin-tuc/danh-muc/');
      expect(postDetail).not.toContain('?chuyenMuc=');
      expect(postDetail).toContain('post.noIndex');
      expect(postDetail).toContain('post.canonicalUrl');
    });

    it('Route /tra-gop là Landing Page HTTP 200 độc lập thay cho route.ts redirect', () => {
      expect(fs.existsSync(path.join(rootDir, 'apps/web/app/tra-gop/page.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(rootDir, 'apps/web/app/tra-gop/route.ts'))).toBe(false);
    });

    it('RootLayout không còn hardcode canonical: / và trang chủ + static pages có self-canonical riêng', () => {
      const layout = fs.readFileSync(path.join(rootDir, 'apps/web/app/layout.tsx'), 'utf-8');
      const home = fs.readFileSync(path.join(rootDir, 'apps/web/app/page.tsx'), 'utf-8');
      const staticPage = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/(main)/[slug]/page.tsx'),
        'utf-8'
      );

      expect(layout).not.toContain("canonical: '/'");
      expect(home).toContain("canonical: '/'");
      expect(staticPage).toContain('page.canonicalUrl?.trim() || `/${slug}`');
    });

    it('Sitemap dùng /api/posts/sitemap (vượt giới hạn 50 bài), lọc noIndex, và có danh mục + /tra-gop', () => {
      const sitemap = fs.readFileSync(path.join(rootDir, 'apps/web/app/sitemap.ts'), 'utf-8');
      const postsRoute = fs.readFileSync(path.join(rootDir, 'apps/api/src/routes/posts.ts'), 'utf-8');

      expect(postsRoute).toContain('/api/posts/sitemap');
      expect(sitemap).toContain('getSitemapPosts');
      expect(sitemap).toContain('/tin-tuc/danh-muc/');
      expect(sitemap).toContain('/tra-gop');
      expect(sitemap).toContain('!p.noIndex');
      expect(sitemap).toContain('isSelfCanonicalUrl');
    });

    it('Trang chủ (/) và catalog (/xe) không dùng useSearchParams + Suspense fallback={null} gây mất SSR HTML', () => {
      const homeFilterContext = fs.readFileSync(
        path.join(rootDir, 'apps/web/components/home/HomeFilterContext.tsx'),
        'utf-8'
      );
      const homePage = fs.readFileSync(path.join(rootDir, 'apps/web/app/page.tsx'), 'utf-8');
      const catalogFilters = fs.readFileSync(
        path.join(rootDir, 'apps/web/app/xe/components/useCatalogFilters.ts'),
        'utf-8'
      );
      const catalogPage = fs.readFileSync(path.join(rootDir, 'apps/web/app/xe/page.tsx'), 'utf-8');

      expect(homeFilterContext).not.toContain('useSearchParams');
      expect(homePage).not.toContain('<React.Suspense fallback={null}>');

      expect(catalogFilters).not.toContain('useSearchParams');
      expect(catalogPage).not.toContain('<React.Suspense fallback={null}>');
    });
  });
});
