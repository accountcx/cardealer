import React from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  postsService,
  type NewsArticleSummary,
} from '../../services/posts.service';
import { FALLBACK_ARTICLES, NewsHubView } from './components/NewsHubView';

// 🧠 Mental Model: Trang Danh Sách Tin Tức, Bảng Giá & Inbound Hub Storefront (/tin-tuc).
// - Chuyển hướng vĩnh viễn các URL chuyên mục query cũ (/tin-tuc?category={slug}, ?chuyenMuc={slug})
//   sang tuyến đường dẫn sạch chuẩn SEO `/tin-tuc/danh-muc/{slug}` (khớp JSON-LD BreadcrumbList).
// - Hỗ trợ `noindex, follow` cho trang kết quả tìm kiếm nội bộ (`?q=` / `?search=`).
// - Hỗ trợ phân trang `?trang=` với self-canonical và Zero Soft-404 guard.

export const revalidate = 60; // Next.js ISR: 60s

export type PostArticle = NewsArticleSummary;

interface NewsPageProps {
  searchParams: Promise<{
    trang?: string;
    page?: string;
    chuyenMuc?: string;
    category?: string;
    q?: string;
    search?: string;
  }>;
}

export async function generateMetadata({ searchParams }: NewsPageProps): Promise<Metadata> {
  const search = await searchParams;
  const pageNum = Math.max(1, parseInt(search?.trang || search?.page || '1', 10) || 1);
  const searchQuery = search?.search?.trim() || search?.q?.trim() || '';
  const pageSuffix = pageNum > 1 ? ` - Trang ${pageNum}` : '';
  const canonicalUrl = pageNum > 1 ? `/tin-tuc?trang=${pageNum}` : '/tin-tuc';

  const baseTitle = searchQuery
    ? `Tìm kiếm: ${searchQuery} | Tin Tức Xe Hyundai Vinh`
    : 'Tin Tức, Bảng Giá & Ưu Đãi Lăn Bánh Xe Hyundai Mới Nhất 2026';
  const title = `${baseTitle}${pageSuffix}`;
  const description = `Cập nhật tin tức thị trường ô tô Hyundai, khuyến mãi giảm 50% - 100% lệ phí trước bạ, hướng dẫn mua xe trả góp và đánh giá chi tiết các dòng xe Tucson, Santa Fe, Accent tại TP. Vinh, Nghệ An.${pageSuffix}`;

  return {
    title,
    description,
    alternates: searchQuery
      ? undefined
      : {
          canonical: canonicalUrl,
        },
    robots: searchQuery ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      images: [
        {
          url: '/images/banners/hero-event.webp',
          width: 1200,
          height: 630,
          alt: `Tin tức & Khuyến mãi Hyundai Vinh${pageSuffix}`,
        },
      ],
    },
  };
}

export default async function NewsListingPage({ searchParams }: NewsPageProps) {
  const resolvedParams = await searchParams;
  const currentPage = Math.max(
    1,
    Number(resolvedParams.trang || resolvedParams.page || 1) || 1
  );
  const selectedCategorySlug =
    resolvedParams.category?.trim() || resolvedParams.chuyenMuc?.trim() || '';
  const searchQuery = resolvedParams.search?.trim() || resolvedParams.q?.trim() || '';

  const { categories, fromApi: categoriesFromApi } = await postsService.getCategories();

  // Điều hướng vĩnh viễn URL bộ lọc chuyên mục cũ (/tin-tuc?category={slug} / ?chuyenMuc={slug}) sang /tin-tuc/danh-muc/[slug]
  if (selectedCategorySlug && !searchQuery) {
    const matchedCategory = categories.find((c) => c.slug === selectedCategorySlug);
    if (matchedCategory) {
      const target =
        currentPage > 1
          ? `/tin-tuc/danh-muc/${encodeURIComponent(matchedCategory.slug)}?trang=${currentPage}`
          : `/tin-tuc/danh-muc/${encodeURIComponent(matchedCategory.slug)}`;
      permanentRedirect(target);
    }

    // Nếu danh mục cũ không còn tồn tại trong DB thực tế -> quy về /tin-tuc gốc để dọn tham số rác
    if (categoriesFromApi) {
      permanentRedirect('/tin-tuc');
    }
  }

  const postsResult = await postsService.getPostsPage({
    page: currentPage,
    limit: 12,
    category: selectedCategorySlug || undefined,
    search: searchQuery || undefined,
  });

  if (
    postsResult.fromApi &&
    postsResult.pagination.totalItems > 0 &&
    currentPage > postsResult.pagination.totalPages
  ) {
    notFound();
  }

  // Chỉ sử dụng FALLBACK_ARTICLES khi API không thể kết nối (graceful degradation), không dùng đè lên kết quả lọc rỗng hợp lệ
  const displayArticles = postsResult.fromApi
    ? postsResult.articles
    : currentPage === 1 && !searchQuery && !selectedCategorySlug
      ? FALLBACK_ARTICLES
      : [];

  return (
    <NewsHubView
      articles={displayArticles}
      categories={categories}
      activeCategory={null}
      searchQuery={searchQuery}
      pagination={postsResult.pagination}
      basePath="/tin-tuc"
    />
  );
}
