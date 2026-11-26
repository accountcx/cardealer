import { apiClient, AppError } from '../lib/api-client';
import { isValidStaticPageSlug } from '@cardealer/core';
import type { StaticPage } from '@cardealer/types';

// WHY: Typed Service Layer truy xuất trang tĩnh công khai cho Storefront (apps/web).
// Hỗ trợ Next.js ISR (Incremental Static Regeneration) cache 60s và on-demand revalidation qua Cache Tags.
export const pagesService = {
  /**
   * Lấy chi tiết trang tĩnh theo slug ngoài Storefront.
   * Backend đảm bảo cơ chế Fail-Closed (chỉ trả về khi isPublished = true).
   */
  /**
   * Lấy danh sách toàn bộ trang tĩnh đã xuất bản phục vụ Sitemap XML.
   */
  async getPublishedPages(): Promise<StaticPage[]> {
    try {
      const response = await apiClient.get<StaticPage[]>('/api/public/pages', undefined, {
        next: {
          tags: ['static-pages'],
          revalidate: 60,
        },
      });
      return Array.isArray(response) ? response : [];
    } catch (err: unknown) {
      console.warn('[pagesService] Lỗi khi truy vấn danh sách trang tĩnh:', err);
      return [];
    }
  },

  async getPageBySlug(slug: string): Promise<StaticPage | null> {
    if (!isValidStaticPageSlug(slug)) {
      return null;
    }

    try {
      const response = await apiClient.get<StaticPage>(`/api/public/pages/${slug}`, undefined, {
        next: {
          tags: ['static-page', `static-page-${slug}`],
          revalidate: 60,
        },
      });
      return response || null;
    } catch (err: unknown) {
      if (err instanceof AppError && err.statusCode === 404) {
        return null;
      }
      console.warn('[pagesService] Lỗi khi truy vấn trang tĩnh theo slug:', slug, err);
      return null;
    }
  },
};
