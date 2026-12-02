import Link from 'next/link';
import type { CarItem } from './SmartCalculator';

export interface ModelCalculatorLinksProps {
  cars: CarItem[];
  excludeSlug?: string;
  mode?: 'rolling' | 'installment';
  title: string;
  subtitle?: string;
  actionLink?: {
    href: string;
    label: string;
  };
  secondaryActionLink?: {
    href: string;
    label: string;
  };
}

/**
 * Khối liên kết nội bộ chuẩn SEO kết nối tới Landing Page `/gia-lan-banh/[carSlug]`
 * và các công cụ tài chính (`/tra-gop`, `/xe/[carSlug]`) để phân bổ PageRank đồng đều.
 */
export function ModelCalculatorLinks({
  cars,
  excludeSlug,
  mode = 'rolling',
  title,
  subtitle,
  actionLink,
  secondaryActionLink,
}: ModelCalculatorLinksProps) {
  const displayCars = excludeSlug ? cars.filter((c) => c.slug !== excludeSlug) : cars;

  if (displayCars.length === 0 && !actionLink && !secondaryActionLink) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200 shadow-sm space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-xl font-extrabold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        {(actionLink || secondaryActionLink) && (
          <div className="flex flex-wrap items-center gap-2">
            {actionLink && (
              <Link
                href={actionLink.href}
                className="px-3.5 py-2 rounded-xl bg-[#002C6C] hover:bg-[#001D47] text-white text-xs font-bold transition-colors"
              >
                {actionLink.label}
              </Link>
            )}
            {secondaryActionLink && (
              <Link
                href={secondaryActionLink.href}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors"
              >
                {secondaryActionLink.label}
              </Link>
            )}
          </div>
        )}
      </div>

      {displayCars.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {displayCars.map((item) => {
            const href =
              mode === 'installment'
                ? `/gia-lan-banh/${item.slug}#tra-gop`
                : `/gia-lan-banh/${item.slug}`;
            const label =
              mode === 'installment' ? `Trả góp ${item.tenXe}` : `Lăn bánh ${item.tenXe}`;

            return (
              <Link
                key={item.id}
                href={href}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-xs sm:text-sm font-bold text-slate-800 hover:text-[#002C6C] transition-colors truncate"
              >
                {label}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
