// 🧠 Mental Model: Sinh Title & Description cho các trang bán xe theo đúng ý định tìm kiếm (giá bán, ưu đãi, lăn bánh).
// - Trang /xe/[slug] trước đây lấy metaTitle của BÀI ĐÁNH GIÁ nên hiện title sai mục đích (vd "Khoang hành lý Tucson...").
// - Thứ tự ưu tiên: giá trị admin nhập riêng cho trang xe (seoTitle/seoDescription) → template theo tên xe.
// - Không gắn năm vào title để không bị lỗi thời khi sang năm mới.

const BRAND = 'Hyundai';

/** H1 trang chủ khi admin để trống tiêu đề banner. */
export const DEFAULT_HOMEPAGE_H1 = 'Hyundai Vinh – Bảng giá xe Hyundai tại Nghệ An & Hà Tĩnh';

export interface CarMetadataInput {
  tenXe: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  versions?: Array<{ giaNiemYet?: number | null }> | null;
}

export interface PageMetadataText {
  title: string;
  description: string;
}

/**
 * Chuẩn hóa tên xe luôn có đúng một chữ "Hyundai" ở đầu.
 * Admin có thể nhập "Tucson" hoặc "Hyundai Tucson"; cả hai đều trả về "Hyundai Tucson".
 */
export function formatCarFullName(tenXe: string): string {
  const withoutBrand = tenXe.trim().replace(/\s+/g, ' ').replace(/^(?:hyundai\s+)+/i, '');
  return withoutBrand ? `${BRAND} ${withoutBrand}` : BRAND;
}

/** Rút gọn giá theo cách nói quen thuộc: 769000000 → "769 triệu", 1069000000 → "1,069 tỷ". */
function formatShortPrice(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} tỷ`;
  }
  return `${Math.round(amount / 1_000_000).toLocaleString('vi-VN')} triệu`;
}

/** Title & Description cho trang bán xe /xe/[slug]. */
export function buildCarPageMetadata(car: CarMetadataInput): PageMetadataText {
  const name = formatCarFullName(car.tenXe);
  const prices = (car.versions || [])
    .map((v) => Number(v.giaNiemYet || 0))
    .filter((price) => price > 0);

  const priceText = prices.length > 0 ? ` từ ${formatShortPrice(Math.min(...prices))}` : '';
  const versionText = prices.length > 1 ? `so sánh ${prices.length} phiên bản, ` : '';

  return {
    title: car.seoTitle?.trim() || `${name} tại Vinh, Nghệ An – Giá xe & Ưu đãi`,
    description:
      car.seoDescription?.trim() ||
      `Giá xe ${name} tại Nghệ An, Hà Tĩnh${priceText}: ${versionText}xem hình ảnh, ưu đãi và dự toán lăn bánh. Đăng ký lái thử, nhận báo giá.`,
  };
}

/** Title & Description cho trang dự toán lăn bánh /gia-lan-banh/[slug]. */
export function buildRollingCostMetadata(car: Pick<CarMetadataInput, 'tenXe'>): PageMetadataText {
  const name = formatCarFullName(car.tenXe);
  return {
    title: `Giá lăn bánh ${name} tại Nghệ An & Hà Tĩnh`,
    description: `Dự toán giá lăn bánh ${name} từng phiên bản tại Nghệ An & Hà Tĩnh: giá niêm yết, lệ phí trước bạ, biển số, đăng kiểm, bảo hiểm và phương án trả góp.`,
  };
}
