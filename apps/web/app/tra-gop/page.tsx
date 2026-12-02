import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { permanentRedirect } from 'next/navigation';
import { getSiteUrl } from '@cardealer/env';
import { sanitizeJsonLd } from '@cardealer/core';
import CalculatorMasterView from '../../components/calculator/CalculatorMasterView';
import { ModelCalculatorLinks } from '../../components/calculator/ModelCalculatorLinks';
import { Breadcrumbs } from '../../components/layout/Breadcrumbs';
import { getCarsList } from '../../services/cars.service';
import { getStorefrontSettings } from '../../services/settings.service';
import {
  buildCalculatorRedirectTarget,
  findExactPublishedCarSlug,
} from '../../lib/seo-redirects';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Mua Xe Hyundai Trả Góp 2026 | Lãi Suất 7.9% & Bảng Tính Dự Toán',
  description:
    'Tư vấn thủ tục mua xe Hyundai trả góp vay tối đa 85% trong 8 năm tại Nghệ An & Hà Tĩnh. Tính nhanh số tiền trả trước và lịch trả nợ gốc lãi hàng tháng.',
  alternates: {
    canonical: '/tra-gop',
  },
  openGraph: {
    title: 'Mua Xe Hyundai Trả Góp Lãi Suất Ưu Đãi 7.9%/Năm | Xe Hyundai Vinh',
    description:
      'Dự toán trả góp xe Hyundai Accent, Creta, Tucson, Santa Fe, Grand i10: Hỗ trợ vay 85%, duyệt hồ sơ nhanh trong 24 giờ.',
    url: '/tra-gop',
    type: 'website',
  },
};

interface TraGopPageProps {
  searchParams?: Promise<{
    xe?: string;
    car?: string;
    model?: string;
    segment?: string;
    'phien-ban'?: string;
    version?: string;
  }>;
}

export default async function TraGopPage(props: TraGopPageProps) {
  const resolvedParams = props.searchParams ? await props.searchParams : {};
  const rawCarSlug = resolvedParams?.model || resolvedParams?.xe || resolvedParams?.car;
  const versionParam = resolvedParams?.['phien-ban'] || resolvedParams?.version;

  const [cars, settings] = await Promise.all([
    getCarsList(),
    getStorefrontSettings(),
  ]);

  // Chuyển hướng vĩnh viễn /tra-gop?xe=... sang trang SEO từng dòng xe kèm hash #tra-gop
  const matchedCarSlug = findExactPublishedCarSlug(cars, rawCarSlug);
  if (matchedCarSlug) {
    permanentRedirect(buildCalculatorRedirectTarget(matchedCarSlug, 'tra-gop', versionParam));
  }

  const hotline = settings.contact.hotlineKinhDoanh || '0981.234.567';
  const zaloUrl = settings.contact.sellerZalo || 'https://zalo.me/0981234567';
  const siteUrl = getSiteUrl();

  const jsonLdSchema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${siteUrl}/tra-gop#app`,
        url: `${siteUrl}/tra-gop`,
        name: 'Công Cụ Tính Trả Góp Mua Xe Ô Tô Hyundai - Hyundai Vinh',
        description:
          'Ước tính số tiền trả trước và lịch trả gốc lãi hàng tháng theo dư nợ giảm dần khi mua xe Hyundai trả góp.',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'VND',
        },
        author: {
          '@type': 'AutoDealer',
          name: settings.site.businessName || 'Xe Hyundai Vinh',
          url: siteUrl,
        },
      },
      {
        '@type': 'BreadcrumbList',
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
            name: 'Mua Xe Trả Góp',
            item: `${siteUrl}/tra-gop`,
          },
        ],
      },
    ],
  };

  return (
    <div className="w-full pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(jsonLdSchema) }}
      />

      <section className="bg-gradient-to-b from-[#002C6C] to-[#041a3d] text-white py-3 sm:pt-8 sm:pb-10 px-3.5 sm:px-6 relative overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-sky-400/10 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-4xl mx-auto relative z-10 text-left">
          <div className="hidden sm:block">
            <Breadcrumbs
              items={[
                { label: 'Trang chủ', href: '/' },
                { label: 'Mua xe trả góp' },
              ]}
            />
          </div>

          <h1 className="text-base sm:text-3xl md:text-5xl font-black tracking-tight text-white leading-tight">
            Mua Xe Hyundai Trả Góp Lãi Suất Ưu Đãi
          </h1>
          <p className="hidden sm:block text-xs sm:text-base md:text-lg text-slate-200 mt-1.5 sm:mt-3 max-w-2xl leading-relaxed font-normal">
            Dự toán số tiền trả trước tối thiểu từ 15%, vay ngân hàng đến 85% giá trị xe trong tối đa 8 năm và bảng tính gốc lãi hàng tháng minh bạch.
          </p>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 relative z-20 space-y-10">
        <Suspense fallback={<div className="h-96 w-full rounded-3xl bg-white/50 animate-pulse" />}>
          <CalculatorMasterView
            cars={cars}
            initialSegment={resolvedParams?.segment}
            initialTab="installment"
            defaultHotline={hotline}
            defaultZaloUrl={zaloUrl}
          />
        </Suspense>

        {/* Hướng dẫn thủ tục & điều kiện vay trả góp */}
        <section className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#0072CE]">
              Giải Pháp Tài Chính Linh Hoạt
            </span>
            <h2 className="text-lg sm:text-2xl font-black text-slate-900 mt-1">
              Điều Kiện &amp; Quy Trình Mua Xe Hyundai Trả Góp Tại Nghệ An – Hà Tĩnh
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm text-slate-700">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="font-extrabold text-slate-900">1. Hồ sơ cá nhân tối giản</div>
              <p className="text-slate-600 leading-relaxed">
                Chỉ cần CCCD gắn chip, giấy đăng ký kết hôn hoặc xác nhận độc thân và sao kê thu nhập/hồ sơ kinh doanh.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="font-extrabold text-slate-900">2. Hạn mức vay đến 85%</div>
              <p className="text-slate-600 leading-relaxed">
                Trả trước chỉ từ 15% giá trị xe, thời hạn vay linh hoạt 3 – 8 năm, không phạt trả nợ trước hạn theo từng gói ưu đãi.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="font-extrabold text-slate-900">3. Duyệt hồ sơ trong 24 giờ</div>
              <p className="text-slate-600 leading-relaxed">
                Liên kết trực tiếp Vietcombank, BIDV, Techcombank, VPBank, TPBank; hỗ trợ hoàn thiện thủ tục tận nhà.
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              href="/gia-lan-banh"
              className="px-4 py-2.5 rounded-xl bg-[#002C6C] hover:bg-[#001D47] text-white text-xs sm:text-sm font-bold transition-colors"
            >
              Dự toán tổng giá lăn bánh →
            </Link>
            <Link
              href="/xe"
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold transition-colors"
            >
              Xem bảng giá các dòng xe Hyundai
            </Link>
          </div>
        </section>

        <ModelCalculatorLinks
          cars={cars}
          mode="installment"
          title="Tính Trả Góp & Lăn Bánh Theo Từng Mẫu Xe"
        />
      </main>
    </div>
  );
}
