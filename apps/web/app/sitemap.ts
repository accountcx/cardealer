import type { MetadataRoute } from 'next';
import { getStorefrontSettings } from '../services/settings.service';
import { carsService } from '../services/cars.service';
import { pagesService } from '../services/pages.service';
import { postsService } from '../services/posts.service';
import { getAllSegmentSlugs } from '../config/segments';
import { isSelfCanonicalUrl } from '../lib/seo-redirects';

export const dynamic = 'force-dynamic';

// 🧠 Mental Model: Dynamic Sitemap Generator theo chuẩn Google Search Central 2026.
// Tự động thu thập và đồng bộ hóa toàn bộ cây URL HTTP 200 & Indexable của Storefront:
// 1. Static Core Routes (Trang chủ, Bảng giá xe, Tin tức, Dự toán lăn bánh, Mua trả góp, Liên hệ fallback).
// 2. Segment Landing Pages (/dong-xe/sedan, /dong-xe/suv, /dong-xe/mpv, /dong-xe/hatchback, /dong-xe/xe-dien).
// 3. Dynamic Car Detail Pages (/xe/[slug]) & Programmatic Rolling Cost Pages (/gia-lan-banh/[carSlug]).
// 4. News Category Pages (/tin-tuc/danh-muc/[slug]) cho các chuyên mục có bài viết.
// 5. Dynamic News & Article Pages (/tin-tuc/[slug]) không giới hạn 50 bài & lọc bỏ noIndex.
// 6. Dynamic CMS Static Pages (/[slug]) lọc bỏ noIndex & canonical ngoại lai.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const settings = await getStorefrontSettings();
  const baseUrl = (settings.site?.siteUrl || 'https://xehyundaivinh.com').replace(/\/$/, '');

  const now = new Date();

  // 1. Static Core Landing Pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/xe`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/tin-tuc`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/gia-lan-banh`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/tra-gop`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
  ];

  // 2. Segment Landing Pages (/dong-xe/[slug])
  const segmentRoutes: MetadataRoute.Sitemap = getAllSegmentSlugs().map((slug) => ({
    url: `${baseUrl}/dong-xe/${slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.85,
  }));

  // 3. Dynamic Car Detail Pages (/xe/[slug]) & Programmatic Rolling Cost Pages (/gia-lan-banh/[carSlug])
  let carRoutes: MetadataRoute.Sitemap = [];
  try {
    const cars = await carsService.getCatalogCars();
    const publishedCars = cars.filter((c) => c.status === 'published' || !c.status);

    const carDetailRoutes: MetadataRoute.Sitemap = publishedCars.map((car) => ({
      url: `${baseUrl}/xe/${car.slug}`,
      lastModified: car.updatedAt ? new Date(car.updatedAt) : now,
      changeFrequency: 'weekly',
      priority: 0.9,
    }));

    const rollingCostRoutes: MetadataRoute.Sitemap = publishedCars.map((car) => ({
      url: `${baseUrl}/gia-lan-banh/${car.slug}`,
      lastModified: car.updatedAt ? new Date(car.updatedAt) : now,
      changeFrequency: 'weekly',
      priority: 0.85,
    }));

    carRoutes = [...carDetailRoutes, ...rollingCostRoutes];
  } catch (err) {
    console.warn('[Sitemap] Không thể nạp danh sách xe:', err);
  }

  // 4. News Category Pages (/tin-tuc/danh-muc/[slug])
  let categoryRoutes: MetadataRoute.Sitemap = [];
  try {
    const { categories, fromApi } = await postsService.getCategories();
    if (fromApi) {
      categoryRoutes = categories
        .filter((cat) => Boolean(cat.slug) && (cat.postCount ?? 0) > 0)
        .map((cat) => ({
          url: `${baseUrl}/tin-tuc/danh-muc/${cat.slug}`,
          lastModified: cat.updatedAt ? new Date(cat.updatedAt) : now,
          changeFrequency: 'weekly',
          priority: 0.75,
        }));
    }
  } catch (err) {
    console.warn('[Sitemap] Không thể nạp chuyên mục bài viết:', err);
  }

  // 5. Dynamic News & Article Pages (/tin-tuc/[slug]) — Không bị giới hạn 50 bài và lọc bỏ noIndex / canonical ngoại lai
  let postRoutes: MetadataRoute.Sitemap = [];
  try {
    const postsList = await postsService.getSitemapPosts();
    postRoutes = postsList
      .filter(
        (p) =>
          p.slug &&
          !p.noIndex &&
          isSelfCanonicalUrl(p.canonicalUrl, `/tin-tuc/${p.slug}`, baseUrl)
      )
      .map((post) => ({
        url: `${baseUrl}/tin-tuc/${post.slug}`,
        lastModified: post.updatedAt
          ? new Date(post.updatedAt)
          : post.publishedAt
            ? new Date(post.publishedAt)
            : post.createdAt
              ? new Date(post.createdAt)
              : now,
        changeFrequency: 'weekly',
        priority: 0.8,
      }));
  } catch (err) {
    console.warn('[Sitemap] Không thể nạp danh sách bài viết:', err);
  }

  // 6. Dynamic CMS Static Pages (/[slug]) — Lọc bỏ noIndex và canonical ngoại lai
  let staticPageRoutes: MetadataRoute.Sitemap = [];
  let hasCmsLienHe = false;
  try {
    const pages = await pagesService.getPublishedPages();
    hasCmsLienHe = pages.some((p) => p.slug === 'lien-he');
    staticPageRoutes = pages
      .filter(
        (p) =>
          p.isPublished &&
          !p.noIndex &&
          p.slug &&
          !['trang-chu', 'home', 'index', 'tra-gop'].includes(p.slug) &&
          isSelfCanonicalUrl(p.canonicalUrl, `/${p.slug}`, baseUrl)
      )
      .map((page) => ({
        url: `${baseUrl}/${page.slug}`,
        lastModified: page.updatedAt ? new Date(page.updatedAt) : now,
        changeFrequency: 'monthly',
        priority: 0.7,
      }));
  } catch (err) {
    console.warn('[Sitemap] Không thể nạp danh sách trang tĩnh:', err);
  }

  const fallbackLienHe: MetadataRoute.Sitemap = hasCmsLienHe
    ? []
    : [
        {
          url: `${baseUrl}/lien-he`,
          lastModified: now,
          changeFrequency: 'monthly',
          priority: 0.8,
        },
      ];

  const allRoutes = [
    ...staticRoutes,
    ...segmentRoutes,
    ...carRoutes,
    ...categoryRoutes,
    ...postRoutes,
    ...staticPageRoutes,
    ...fallbackLienHe,
  ];

  // Khử trùng lặp URL tuyệt đối bằng Map theo chuẩn Google Search Central
  const uniqueRoutesMap = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const route of allRoutes) {
    if (route.url && !uniqueRoutesMap.has(route.url)) {
      uniqueRoutesMap.set(route.url, route);
    }
  }

  return Array.from(uniqueRoutesMap.values());
}
