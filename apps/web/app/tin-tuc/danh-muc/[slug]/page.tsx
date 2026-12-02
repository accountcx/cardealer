import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSiteUrl } from '@cardealer/env';
import { sanitizeJsonLd } from '@cardealer/core';
import { postsService } from '../../../../services/posts.service';
import { NewsHubView } from '../../components/NewsHubView';

export const revalidate = 60;

export interface NewsCategoryPageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{
    trang?: string;
    page?: string;
  }>;
}

export async function generateMetadata({
  params,
  searchParams,
}: NewsCategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const search = searchParams ? await searchParams : {};
  const pageNum = Math.max(1, parseInt(search?.trang || search?.page || '1', 10) || 1);

  const [{ categories }, postsData] = await Promise.all([
    postsService.getCategories(),
    postsService.getPostsPage({ page: pageNum, limit: 12, category: slug }),
  ]);

  const category = categories.find((c) => c.slug === slug);

  if (!category) {
    return {
      title: '404 - Không tìm thấy chuyên mục | Hyundai Vinh',
      robots: { index: false, follow: false },
    };
  }

  const pageSuffix = pageNum > 1 ? ` - Trang ${pageNum}` : '';
  const canonicalUrl =
    pageNum > 1
      ? `/tin-tuc/danh-muc/${category.slug}?trang=${pageNum}`
      : `/tin-tuc/danh-muc/${category.slug}`;

  const title = `${category.tenChuyenMuc} Xe Hyundai Mới Nhất 2026${pageSuffix}`;
  const description =
    category.moTa?.trim() ||
    `Cập nhật bài viết ${category.tenChuyenMuc} xe Hyundai chính hãng tại TP. Vinh, Nghệ An và Hà Tĩnh.${pageSuffix}`;

  const hasPosts =
    !postsData.fromApi || postsData.pagination.totalItems > 0 || postsData.articles.length > 0;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: hasPosts ? { index: true, follow: true } : { index: false, follow: true },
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
          alt: `${category.tenChuyenMuc} - Xe Hyundai Vinh`,
        },
      ],
    },
  };
}

export default async function NewsCategoryPage({
  params,
  searchParams,
}: NewsCategoryPageProps) {
  const { slug } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const currentPage = Math.max(
    1,
    parseInt(resolvedSearch?.trang || resolvedSearch?.page || '1', 10) || 1
  );

  const [{ categories }, postsData] = await Promise.all([
    postsService.getCategories(),
    postsService.getPostsPage({ page: currentPage, limit: 12, category: slug }),
  ]);

  const activeCategory = categories.find((c) => c.slug === slug);

  if (!activeCategory) {
    notFound();
  }

  if (
    postsData.fromApi &&
    postsData.pagination.totalItems > 0 &&
    currentPage > postsData.pagination.totalPages
  ) {
    notFound();
  }

  const siteUrl = getSiteUrl().replace(/\/+$/, '');
  const categoryUrl = `${siteUrl}/tin-tuc/danh-muc/${activeCategory.slug}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${categoryUrl}#webpage`,
        url: categoryUrl,
        name: `${activeCategory.tenChuyenMuc} Xe Hyundai`,
        description:
          activeCategory.moTa ||
          `Tổng hợp bài viết chuyên mục ${activeCategory.tenChuyenMuc} tại Xe Hyundai Vinh.`,
        inLanguage: 'vi-VN',
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${categoryUrl}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Trang chủ',
            item: siteUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Tin tức & Khuyến Mãi',
            item: `${siteUrl}/tin-tuc`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: activeCategory.tenChuyenMuc,
            item: categoryUrl,
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(jsonLd) }}
      />
      <NewsHubView
        articles={postsData.articles}
        categories={categories}
        activeCategory={activeCategory}
        pagination={postsData.pagination}
        basePath={`/tin-tuc/danh-muc/${activeCategory.slug}`}
      />
    </>
  );
}
