import { isPromotionExpired } from "@cardealer/core";
import { apiClient } from "../lib/api-client";
import type { ArticlePreview } from "../components/home/LatestNewsSection";

export interface NewsCategoryItem {
  id: string;
  tenChuyenMuc: string;
  slug: string;
  moTa?: string | null;
  sortOrder?: number;
  postCount?: number;
  updatedAt?: string;
}

export interface NewsArticleSummary {
  id: string;
  tieuDe: string;
  slug: string;
  anhDaiDienUrl: string;
  anhDaiDienAlt?: string;
  tomTat?: string | null;
  category?: {
    id: string;
    tenChuyenMuc: string;
    slug: string;
  } | null;
  author?: {
    id: string;
    fullName: string;
    role?: string;
  } | null;
  isFeatured?: boolean;
  featuredOrder?: number;
  readingTime: number;
  wordCount?: number;
  viewCount?: number;
  publishedAt?: string | null;
  createdAt: string;
}

export interface NewsPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface SitemapPostItem {
  id?: string;
  slug: string;
  canonicalUrl?: string | null;
  noIndex?: boolean;
  publishedAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export const DEFAULT_NEWS_CATEGORIES: NewsCategoryItem[] = [
  { id: "bang-gia", tenChuyenMuc: "Bảng Giá & Khuyến Mãi", slug: "bang-gia-khuyen-mai" },
  { id: "danh-gia", tenChuyenMuc: "Đánh Giá Xe", slug: "danh-gia-xe" },
  { id: "cam-nang", tenChuyenMuc: "Cẩm Nang Mua Xe", slug: "cam-nang-mua-xe" },
  { id: "kinh-nghiem", tenChuyenMuc: "Kinh Nghiệm Lái Xe", slug: "kinh-nghiem-lai-xe" },
];

// 🧠 Mental Model: Typed Service Layer nạp tin tức, chuyên mục và sitemap bài viết cho Storefront.
export const postsService = {
  /** Bài mới nhất cho trang chủ, bỏ qua bài khuyến mãi/bảng giá của tháng đã qua. */
  getLatestPromotions: async (limit = 3): Promise<ArticlePreview[]> => {
    try {
      const data = await apiClient.get<any>(
        "/api/posts",
        // Lấy dư để vẫn đủ bài sau khi loại bài đã hết hạn
        { limit: limit + 12 },
        {
          next: {
            tags: ["posts", "latest-posts"],
            revalidate: 60,
          },
        },
      );

      const allItems: any[] = Array.isArray(data) ? data : data?.data || [];
      const items = allItems
        .filter((post) => !isPromotionExpired(post))
        .slice(0, limit);
      if (items.length > 0) {
        return items.map((p) => {
          const dateStr = p.publishedAt || p.createdAt;
          let formattedDate = "";
          if (dateStr) {
            try {
              const d = new Date(dateStr);
              formattedDate = !isNaN(d.getTime())
                ? d.toLocaleDateString("vi-VN", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })
                : String(dateStr);
            } catch {
              formattedDate = String(dateStr);
            }
          }

          return {
            id: p.id,
            title: p.tieuDe,
            slug: p.slug,
            summary: p.tomTat || "",
            thumbnailUrl: p.anhDaiDienUrl || "/images/banners/hero-event.webp",
            publishedAt: formattedDate,
          };
        });
      }
    } catch (err: unknown) {
      console.warn(
        "[Posts Service] Không thể nạp bài viết mới nhất từ API, kích hoạt fallback:",
        err instanceof Error ? err.message : String(err),
      );
    }

    return [];
  },

  getCategories: async (): Promise<{
    categories: NewsCategoryItem[];
    fromApi: boolean;
  }> => {
    try {
      const data = await apiClient.get<NewsCategoryItem[]>(
        "/api/posts/categories",
        undefined,
        {
          next: {
            tags: ["posts", "post-categories"],
            revalidate: 60,
          },
        },
      );
      if (Array.isArray(data)) {
        return { categories: data, fromApi: true };
      }
    } catch (err) {
      console.warn("[Posts Service] Không thể nạp chuyên mục bài viết:", err);
    }

    return { categories: DEFAULT_NEWS_CATEGORIES, fromApi: false };
  },

  getPostsPage: async (params: {
    page?: number;
    limit?: number;
    category?: string;
    search?: string;
  }): Promise<{
    articles: NewsArticleSummary[];
    pagination: NewsPaginationMeta;
    fromApi: boolean;
  }> => {
    const page = Math.max(1, params.page || 1);
    const limit = Math.max(1, params.limit || 12);

    try {
      const res = await apiClient.getWithPagination<NewsArticleSummary[]>(
        "/api/posts",
        {
          page,
          limit,
          category: params.category || undefined,
          search: params.search || undefined,
        },
        {
          next: {
            tags: ["posts"],
            revalidate: 60,
          },
        },
      );

      const articles = Array.isArray(res.data) ? res.data : [];
      const pagination: NewsPaginationMeta = res.pagination || {
        page,
        limit,
        totalItems: articles.length,
        totalPages: 1,
      };

      return { articles, pagination, fromApi: true };
    } catch (err) {
      console.warn("[Posts Service] Lỗi nạp danh sách bài viết:", err);
      return {
        articles: [],
        pagination: { page, limit, totalItems: 0, totalPages: 1 },
        fromApi: false,
      };
    }
  },

  getSitemapPosts: async (): Promise<SitemapPostItem[]> => {
    try {
      const data = await apiClient.get<SitemapPostItem[]>(
        "/api/posts/sitemap",
        undefined,
        {
          next: {
            tags: ["posts"],
            revalidate: 60,
          },
        },
      );
      if (Array.isArray(data)) {
        return data.filter((item) => Boolean(item?.slug));
      }
    } catch {
      // Fallback sang phân trang /api/posts nếu endpoint /api/posts/sitemap chưa sẵn sàng
    }

    const collected: SitemapPostItem[] = [];
    const maxPages = 100;
    for (let page = 1; page <= maxPages; page++) {
      try {
        const res = await apiClient.getWithPagination<SitemapPostItem[]>(
          "/api/posts",
          { page, limit: 50 },
          {
            next: {
              tags: ["posts"],
              revalidate: 60,
            },
          },
        );
        const batch = Array.isArray(res.data) ? res.data : [];
        collected.push(...batch.filter((item) => Boolean(item?.slug)));
        const totalPages = res.pagination?.totalPages || 1;
        if (page >= totalPages || batch.length === 0) {
          break;
        }
      } catch {
        break;
      }
    }
    return collected;
  },
};

export const getLatestPromotions = postsService.getLatestPromotions;
