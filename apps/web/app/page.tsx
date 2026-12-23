import React from "react";
import type { Metadata } from "next";
import {
  getHomepageSettings,
  getStorefrontSettings,
} from "../services/settings.service";
import { getFeaturedCars, getCatalogCars } from "../services/cars.service";
import { getLatestPromotions } from "../services/posts.service";
import { HeroEventBanner } from "../components/home/HeroEventBanner";
import { LeadMagnetFilter } from "../components/home/LeadMagnetFilter";
import { FeaturedCarsSection } from "../components/home/FeaturedCarsSection";
import { RollingEstimateCalloutBanner } from "../components/home/RollingEstimateCalloutBanner";
import { SalerProfileSection } from "../components/home/SalerProfileSection";
import { DeliveryStoriesSection } from "../components/home/DeliveryStoriesSection";
import { LatestNewsSection } from "../components/home/LatestNewsSection";
import { HomeFilterProvider } from "../components/home/HomeFilterContext";
import { DEFAULT_HOMEPAGE_H1, resolveStorefrontContact } from "@cardealer/core";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getStorefrontSettings();
  return {
    title: `${settings.site.siteTitle} ${settings.site.titleSuffix}`,
    description: settings.site.defaultDescription,
    alternates: {
      canonical: '/',
    },
    openGraph: {
      title: settings.site.siteTitle,
      description: settings.site.defaultDescription,
      url: '/',
      images: [settings.site.defaultImage],
    },
  };
}

// 🧠 Mental Model: Trang Chủ Phễu Chuyển Đổi 6 Phân Khu (Homepage Conversion Funnel - `/`).
// 1. Server-Side Rendering (RSC) nạp song song Promise.all dữ liệu settings, catalog xe và bài viết mới nhất, triệt tiêu CLS = 0.
// 2. Mọi phân khu đều tuân thủ cơ chế Graceful Degradation: Tự động ẩn nếu bị tắt hoặc rỗng dữ liệu.
// 3. Phân Khu 2 (LeadMagnetFilter) và Phân Khu 4 (FeaturedCarsSection) liên kết qua HomeFilterProvider để lọc xe tức thì.
export default async function HomePage() {
  const [homepage, settings, featuredCars, allCars, latestPosts] =
    await Promise.all([
      getHomepageSettings(),
      getStorefrontSettings(),
      getFeaturedCars(),
      getCatalogCars(),
      getLatestPromotions(6),
    ]);

  const { hotline } = resolveStorefrontContact(settings);
  const zalo = settings.contact.zaloNumber || hotline;
  const maxFeaturedDisplay = homepage.featuredCars?.maxDisplay ?? 6;
  const limitedFeaturedCars = (featuredCars || []).slice(0, maxFeaturedDisplay);
  // Đợt ưu đãi đã qua ngày kết thúc: ẩn đồng hồ đếm ngược và nhãn "chỉ còn N suất"
  const countdown = homepage.heroBanner?.countdown;
  const isCampaignExpired = Boolean(
    countdown?.enabled && new Date(countdown.targetDate).getTime() <= Date.now(),
  );
  const maxNewsDisplay = homepage.latestPromotions?.maxPosts ?? 3;
  // Không có bài viết phù hợp thì LatestNewsSection tự ẩn, không hiện bài mẫu trỏ tới URL 404
  const displayPosts = latestPosts.slice(0, maxNewsDisplay);

  return (
    <div className="w-full bg-white text-slate-900 selection:bg-[#0072CE] selection:text-white min-h-screen">
      {/* Phân Khu 1: Hero Event Banner & Countdown Timer (Có Fallback H1 bảo vệ On-page SEO) */}
      {homepage.heroBanner?.enabled ? (
        <HeroEventBanner
          config={homepage.heroBanner}
          hotline={hotline}
          isCampaignExpired={isCampaignExpired}
        />
      ) : (
        <section className="bg-gradient-to-r from-[#002C6C] via-[#003882] to-[#041a3d] text-white py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200">
          <div className="max-w-7xl mx-auto space-y-3">
            <span className="inline-block px-3 py-1 bg-sky-500/20 text-sky-300 font-bold text-xs uppercase tracking-widest rounded-full border border-sky-400/30">
              Đại Lý Ủy Quyền Chính Hãng
            </span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight uppercase">
              {settings.site.businessName || settings.site.siteTitle || DEFAULT_HOMEPAGE_H1}
            </h1>
            <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
              {settings.site.defaultDescription || "Bảng giá xe Hyundai mới nhất 2026, dự toán chi phí lăn bánh và chương trình hỗ trợ trả góp lãi suất ưu đãi."}
            </p>
          </div>
        </section>
      )}

      <HomeFilterProvider
          allCars={allCars}
          defaultFeaturedCars={limitedFeaturedCars}
          priceRanges={homepage.leadFilter.priceRanges}
          bodyStyles={homepage.leadFilter.bodyStyles}
        >
          {/* Vị trí 2: Khối Bộ Lọc Xe (Filter) */}
          <LeadMagnetFilter
            config={homepage.leadFilter}
            totalCars={allCars.length || featuredCars.length || 8}
          />

          {/* Vị trí 3: Danh Sách Xe Bán Chạy (Hiển thị ngay dưới Filter để khách lọc xong thấy xe ngay) */}
          <FeaturedCarsSection
            config={homepage.featuredCars}
            cars={limitedFeaturedCars}
          />

          {/* Vị trí 4: BANNER MỒI CÂU DẪN VỀ TRANG TÍNH GIÁ (Lead Magnet Banner) */}
          <RollingEstimateCalloutBanner
            config={homepage.rollingEstimateCallout}
            hotline={hotline}
          />
      </HomeFilterProvider>

      {/* Vị trí 5: Khối Cam kết đại lý 3S & Uy tín chuyên viên */}
      <SalerProfileSection
        config={homepage.salerShowroom}
        hotline={hotline}
        zalo={zalo}
      />

      {/* Vị trí 6: Khoảnh khắc bàn giao xe thực tế (Social Proof tạo lòng tin) */}
      <DeliveryStoriesSection config={homepage.deliveryStories} />

      {/* Vị trí 7: Tin tức SEO & Footer */}
      <LatestNewsSection
        config={homepage.latestPromotions}
        posts={displayPosts}
      />
    </div>
  );
}
