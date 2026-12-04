import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, ChevronRight } from 'lucide-react';
import { getCarBySlug, getCatalogCars } from '@/services/cars.service';
import { SmartCarCard } from '@/app/xe/components/SmartCarCard';
import { getStorefrontSettings } from '@/services/settings.service';
import { findCarSlugAlias, generateCarJsonLd, sanitizeJsonLd } from '@cardealer/core';
import { getSiteUrl } from '@cardealer/env';
import { BulkSettingsSchema, type CarCatalogItem } from '@cardealer/types';
import { CarDetailView, type ConsultantInfo } from './components/CarDetailView';
import { CarDetailSkeleton } from './components/CarDetailSkeleton';
import { CarDetailErrorState } from './components/CarDetailErrorState';

export const revalidate = 60; // Next.js Incremental Static Regeneration: 60s

interface PageProps {
  params: Promise<{ carSlug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

// 🧠 Mental Model: Dynamic SEO Metadata Generator cho trang chi tiết dòng xe (/xe/[carSlug]).
// Ưu tiên nạp Meta Title, Meta Description & Focus Keyword trực tiếp từ bài viết đánh giá chuyên sâu (car.article).
// Cố định Canonical URL tuyệt đối tại `/xe/[slug]` nhằm bảo toàn 100% PageRank theo Google Guidelines.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { carSlug } = await params;

  try {
    const car = await getCarBySlug(carSlug);

    if (!car || car.status !== 'published') {
      return {
        title: '404 - Không tìm thấy dòng xe | Hyundai',
        description: 'Dòng xe hiện chưa được phát hành hoặc đã ngừng kinh doanh.',
        robots: {
          index: false,
          follow: false,
        },
      };
    }

    const title =
      car.article?.metaTitle ||
      `Bảng Giá Xe ${car.tenXe} 2026 Lăn Bánh & Ưu Đãi Mới Nhất`;
    const description =
      car.article?.metaDescription ||
      car.article?.tomTat ||
      car.promotionSummary ||
      car.moTaChung ||
      `Đánh giá chi tiết xe ${car.tenXe}, bảng giá niêm yết, dự toán lăn bánh, thông số kỹ thuật và ưu đãi trả góp tốt nhất từ chuyên viên tư vấn bán hàng chính hãng.`;

    const keywords = car.article?.focusKeyword
      ? [car.article.focusKeyword, car.tenXe, `giá xe ${car.tenXe}`, `đánh giá ${car.tenXe}`]
      : undefined;

    return {
      title,
      description,
      keywords,
      alternates: {
        canonical: `/xe/${car.slug}`, // Cố định Canonical URL không dính query params
      },
      openGraph: {
        title,
        description,
        url: `/xe/${car.slug}`,
        type: 'website',
        images: [
          {
            url: car.anhDaiDienUrl,
            width: 1200,
            height: 630,
            alt: car.tenXe,
          },
        ],
      },
    };
  } catch (error) {
    console.error('[CarDetailPage generateMetadata] Lỗi:', error);
    return {
      title: 'Chi Tiết Dòng Xe Hyundai Chính Hãng 2026',
      description: 'Khám phá thông số kỹ thuật và ưu đãi dòng xe Hyundai mới nhất.',
    };
  }
}

// 🧠 Mental Model: Next.js App Router Server Component (RSC) cho trang Chi Tiết Dòng Xe.
// 1. Nạp chi tiết xe theo slug qua carsService.getCarBySlug (kèm car.article 1-1).
// 2. Nạp cấu hình Showroom & Thông tin Saler tư vấn từ settingsService.
// 3. Sinh và nhúng dữ liệu có cấu trúc Google Schema đa tầng (@graph: Product, Car, Article, FAQPage, VideoObject).
// 4. Bọc Suspense với CarDetailSkeleton đảm bảo CLS = 0 khi truyền dữ liệu sang Client Island CarDetailView.
export default async function CarDetailPage({ params, searchParams }: PageProps) {
  const { carSlug } = await params;
  const resolvedSearchParams = await searchParams;

  const versionParam =
    typeof resolvedSearchParams['phien-ban'] === 'string'
      ? resolvedSearchParams['phien-ban']
      : null;
  const colorParam =
    typeof resolvedSearchParams['mau'] === 'string'
      ? resolvedSearchParams['mau']
      : null;

  let car = null;
  let settings = null;
  let allCars: CarCatalogItem[] = [];

  try {
    const [fetchedCar, fetchedSettings, fetchedAllCars] = await Promise.all([
      getCarBySlug(carSlug),
      getStorefrontSettings(),
      getCatalogCars(),
    ]);
    car = fetchedCar;
    settings = fetchedSettings;
    allCars = fetchedAllCars || [];
  } catch (err) {
    console.error(`[CarDetailPage] Lỗi nạp dữ liệu xe slug "${carSlug}":`, err);
  }

  // Đảm bảo settings luôn có đầy đủ cấu hình theo schema chuẩn
  const safeSettings = settings || BulkSettingsSchema.parse({});

  // 404 Guard: Nếu không khớp trực tiếp nhưng khớp alias (vd /xe/santafe, /xe/hyundai-santa-fe) -> 308 về slug chuẩn; ngược lại -> 404
  if (!car || car.status !== 'published') {
    const aliasedSlug = findCarSlugAlias(allCars, carSlug);
    if (aliasedSlug && aliasedSlug !== carSlug) {
      permanentRedirect(`/xe/${aliasedSlug}`);
    }
    notFound();
  }

  const siteUrl =
    safeSettings.site.siteUrl ||
    (process.env.NEXT_PUBLIC_SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_SITE_URL
      : 'https://xehyundaivinh.com');

  // 🧠 Mental Model: Lấy trực tiếp thông tin Chuyên Viên Tư Vấn từ cấu hình "Chuyên Viên Nổi" (floatingSeller)
  const consultant: ConsultantInfo = {
    name: safeSettings.floatingSeller.sellerName,
    phone: safeSettings.floatingSeller.sellerPhone,
    hotline: safeSettings.stickyBar.hotline || safeSettings.floatingSeller.sellerPhone,
    zaloUrl: safeSettings.floatingSeller.sellerZalo,
    avatar: safeSettings.floatingSeller.sellerAvatar,
    statusText: safeSettings.floatingSeller.statusText,
    showroomName: safeSettings.contact.showroomName || safeSettings.site.businessName,
    showroomAddress:
      safeSettings.contact.sellerAddress ||
      safeSettings.contact.diaChi ||
      safeSettings.site.address,
  };

  // Sinh dữ liệu cấu trúc Schema JSON-LD đa tầng
  const schemaJsonLd = generateCarJsonLd(car, siteUrl, {
    consultant: {
      name: consultant.name,
      phone: consultant.phone,
      showroomName: consultant.showroomName,
      showroomAddress: consultant.showroomAddress,
    },
  });

  // Tìm các dòng xe cùng phân khúc hoặc dòng xe tương đương (Internal Linking Architecture)
  const sameSegmentCars = allCars
    .filter((c) => c.slug !== carSlug && (c.status === 'published' || !c.status))
    .filter((c) => (car.segment ? c.segment === car.segment : true))
    .slice(0, 3);

  const displayRelatedCars =
    sameSegmentCars.length >= 2
      ? sameSegmentCars
      : [
          ...sameSegmentCars,
          ...allCars.filter(
            (c) => c.slug !== carSlug && !sameSegmentCars.some((sc) => sc.id === c.id)
          ),
        ].slice(0, 3);

  return (
    <>
      {/* 📊 Schema JSON-LD Đa Tầng cho Google Rich Snippets (M-07 Sanitization) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(schemaJsonLd) }}
      />

      {/* 🚗 Trải Nghiệm Tương Tác Chi Tiết Xe */}
      <Suspense fallback={<CarDetailSkeleton />}>
        <CarDetailView
          car={car}
          initialVersionSlug={versionParam}
          initialColorSlug={colorParam}
          consultant={consultant}
        />
      </Suspense>



      {/* 🔗 Các Dòng Xe Cùng Phân Khúc (Internal Linking Architecture) */}
      {displayRelatedCars.length > 0 && (
        <section className="bg-slate-100/70 border-t border-slate-200/80 py-12 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#0072CE]" />
                  Các Dòng Xe Cùng Phân Khúc &amp; Lựa Chọn Khác
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Khám phá thêm các mẫu xe Hyundai {car.segment ? `phân khúc ${car.segment.toUpperCase()}` : 'chính hãng'} đang được quan tâm nhiều nhất
                </p>
              </div>
              <Link
                href="/xe"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0072CE] hover:text-[#005BA4] transition-colors"
              >
                Xem toàn bộ bảng giá xe <ChevronRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayRelatedCars.map((relatedCar) => (
                <SmartCarCard key={relatedCar.id} car={relatedCar} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 🛡️ Disclaimer Minh Bạch Về Website Cá Nhân Của Saler */}
      <footer className="border-t border-slate-200/80 bg-slate-100/70 py-6 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto px-4 space-y-1">
          <p className="font-semibold text-slate-700">
            Trang thông tin &amp; tư vấn bán hàng chính hãng
            {consultant.name ? ` của Chuyên viên tư vấn ${consultant.name}` : ''}
            {consultant.showroomName ? ` (${consultant.showroomName})` : ''}
          </p>
          <p className="text-[11px] text-slate-400">
            Thông số kỹ thuật, hình ảnh và giá niêm yết được cập nhật theo tiêu chuẩn mới nhất.
            Giá bán thực tế và chương trình ưu đãi tiền mặt có thể thay đổi tùy thời điểm.
          </p>
        </div>
      </footer>
    </>
  );
}
