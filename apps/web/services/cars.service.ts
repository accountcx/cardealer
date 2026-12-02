import { apiClient } from '../lib/api-client';
import type { CarItem } from '../components/calculator/SmartCalculator';
import type { CarCatalogItem, CarDetail } from '@cardealer/types';
import type { PostArticle } from '../app/tin-tuc/page';

// 🧠 Mental Model: Typed Service Layer quản lý danh sách xe cho Storefront (Web).
// Thay thế toàn bộ lời gọi fetch() trực tiếp bằng apiClient trung tâm.
// Hỗ trợ Server-Side Rendering (ISR revalidate 60s) và Client-side calls.
export const carsService = {
  /**
   * Lấy danh sách xe phục vụ bộ tính lăn bánh & trả góp
   */
  getCarsList: async (): Promise<CarItem[]> => {
    try {
      const data = await apiClient.get<any[]>('/api/cars', undefined, {
        next: {
          tags: ['catalog-cars'],
          revalidate: 60,
        },
      });

      if (Array.isArray(data) && data.length > 0) {
        return data.map((c: any) => ({
          id: c.id,
          tenXe: c.tenXe,
          slug: c.slug,
          segment: c.segment || c.kieuDang,
          versions: (c.versions || []).map((v: any) => ({
            id: v.id,
            tenPhienBan: v.tenPhienBan,
            slug: v.slug,
            giaNiemYet: Number(v.giaNiemYet || 0),
          })),
        }));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Cars Service] Không thể nạp danh sách xe từ API: ${msg}`);
    }

    return [];
  },

  /**
   * Nạp danh sách các dòng xe bán chạy ghim nổi bật cho Khu 4 Trang Chủ
   */
  getFeaturedCars: async (): Promise<any[]> => {
    try {
      const data = await apiClient.get<any[]>('/api/cars', { isFeatured: true, limit: 6 }, {
        next: {
          tags: ['catalog-cars'],
          revalidate: 60,
        },
      });

      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Featured Cars Service] Không thể nạp xe nổi bật từ API: ${msg}`);
    }

    return [];
  },

  /**
   * Nạp đầy đủ danh sách dòng xe phục vụ trang danh mục và bộ lọc đa chiều (/xe).
   */
  getCatalogCars: async (): Promise<CarCatalogItem[]> => {
    try {
      const data = await apiClient.get<CarCatalogItem[]>('/api/cars', undefined, {
        next: {
          tags: ['catalog-cars'],
          revalidate: 60,
        },
      });

      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Catalog Service] Không thể nạp danh mục xe từ API: ${msg}`);
    }

    return [];
  },

  /**
   * 🧠 Mental Model: Nạp thông tin chi tiết đầy đủ của dòng xe (/xe/[carSlug])
   * Bao gồm danh sách phiên bản, thông số kỹ thuật (specGroups), màu sắc swatch phẳng và thư viện ảnh.
   * Sử dụng ISR Next.js với revalidate 60s và On-demand Cache Tag 'car-detail'.
   */
  getCarBySlug: async (slug: string): Promise<CarDetail | null> => {
    try {
      const data = await apiClient.get<CarDetail>(`/api/cars/${slug}`, undefined, {
        next: {
          tags: ['car-detail', `car-${slug}`],
          revalidate: 60,
        },
      });

      if (data && data.slug) {
        return data;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Cars Service] Không thể nạp chi tiết xe '${slug}' từ API: ${msg}`);
    }

    return null;
  },

  /**
   * 🚗 @deprecated Đã chuyển đổi sang cấu trúc bài viết đánh giá 1-1 trực tiếp trong car.article
   */
  getPostsByCarSlug: async (_carSlug: string, _limit = 6): Promise<PostArticle[]> => {
    return [];
  },
};

// Aliases duy trì tương thích ngược cho các import hiện hữu
export const getCarsList = carsService.getCarsList;
export const getFeaturedCars = carsService.getFeaturedCars;
export const getCatalogCars = carsService.getCatalogCars;
export const getCarBySlug = carsService.getCarBySlug;
export const getPostsByCarSlug = carsService.getPostsByCarSlug;
