import { calculateRollingCost } from '../pricing/calculate-rolling-cost';

// 🧠 Mental Model: Chuẩn hóa dữ liệu khối "Bảng giá" (priceTableBlock) trước khi hiển thị.
// Dữ liệu trong DB có 2 dạng:
// 1. Dạng số: { version, listedPrice, discount, rollingPrice } — từ trình soạn thảo hiện tại.
// 2. Dạng chữ (bài cũ): { name, note, price: "Lăn bánh ~ 402 triệu" } — trước đây bị ép về số nên ra "Liên hệ".
// Nguyên tắc: giá trị admin đã nhập luôn giữ nguyên; danh mục xe chỉ dùng để bù ô TRỐNG. Không ghi gì vào DB.

export interface PriceCatalogVersion {
  tenPhienBan: string;
  giaNiemYet: number;
  giaKhuyenMai?: number | null;
  seatCount?: number | null;
}

export interface PriceCatalogCar {
  tenXe: string;
  slug: string;
  updatedAt?: string | Date | null;
  versions?: PriceCatalogVersion[] | null;
}

export interface NumericPriceRow {
  label: string;
  listedPrice: number;
  discount: number;
  rollingPrice: number;
}

export interface TextPriceRow {
  label: string;
  note: string;
  value: string;
}

export interface OnRoadEstimateRow {
  label: string;
  listedPrice: number;
  discount: number;
  vinh: number;
  ngheAnKhac: number;
  haTinh: number;
}

export interface OnRoadEstimateGroup {
  carName: string;
  carSlug: string;
  rows: OnRoadEstimateRow[];
}

export interface OnRoadEstimate {
  groups: OnRoadEstimateGroup[];
  /** Lần gần nhất admin lưu một trong các dòng xe trong bảng. */
  updatedAt: Date | null;
}

export type ResolvedPriceTable =
  | { kind: 'empty' }
  | { kind: 'numeric'; rows: NumericPriceRow[] }
  | { kind: 'text'; rows: TextPriceRow[]; onRoadEstimate: OnRoadEstimate | null };

type RawPriceRow = Record<string, unknown>;

function toAmount(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Chuỗi có chữ (không đổi ra số được), vd "550.000 - 850.000 VNĐ". */
function isTextPrice(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && !Number.isFinite(Number(value));
}

function onRoadTotal(giaXe: number, tinhThanhCode: string, seatCount?: number | null): number {
  // Chỉ gồm các khoản bắt buộc; bảo hiểm thân vỏ và phí dịch vụ là tùy chọn của khách
  return calculateRollingCost({
    giaXe,
    tinhThanhCode,
    soChoNgoi: seatCount ?? 5,
    hasBaoHiemThanVo: false,
    hasPhiDichVu: false,
  }).tongGiaLanBanh;
}

function versionDiscount(version: PriceCatalogVersion): number {
  const listed = toAmount(version.giaNiemYet);
  const promo = toAmount(version.giaKhuyenMai);
  return promo > 0 && promo < listed ? listed - promo : 0;
}

/** Tìm phiên bản khớp CHÍNH XÁC tên đầy đủ, để không bao giờ gán nhầm giá của phiên bản khác. */
function findExactVersion(label: string, catalog: PriceCatalogCar[]): PriceCatalogVersion | null {
  const target = normalizeName(label);
  for (const car of catalog) {
    for (const version of car.versions || []) {
      const versionName = normalizeName(version.tenPhienBan);
      if (target === versionName || target === `${normalizeName(car.tenXe)} ${versionName}`) {
        return version;
      }
    }
  }
  return null;
}

/** Tìm dòng xe được nhắc trong tên hàng; ưu tiên tên dài nhất để "Stargazer X" không khớp nhầm tên ngắn hơn. */
function findMentionedCar(label: string, catalog: PriceCatalogCar[]): PriceCatalogCar | null {
  const target = normalizeName(label);
  return (
    catalog
      .filter((car) => target.includes(normalizeName(car.tenXe)))
      .sort((a, b) => b.tenXe.length - a.tenXe.length)[0] || null
  );
}

function resolveNumericRow(raw: RawPriceRow, catalog: PriceCatalogCar[]): NumericPriceRow {
  const label = toText(raw.version) || toText(raw.name) || 'Phiên bản';
  let listedPrice = toAmount(raw.listedPrice) || toAmount(raw.price);
  const promoPrice = toAmount(raw.promotionalPrice);
  let discount =
    toAmount(raw.discount) ||
    (promoPrice > 0 && promoPrice < listedPrice ? listedPrice - promoPrice : 0);
  let rollingPrice = toAmount(raw.rollingPrice) || toAmount(raw.onRoadPriceEstimate);

  if (listedPrice === 0 || rollingPrice === 0) {
    const version = findExactVersion(label, catalog);
    if (version && listedPrice === 0) {
      listedPrice = toAmount(version.giaNiemYet);
      discount = discount || versionDiscount(version);
    }
    // Có giá niêm yết của phiên bản xe đã xác định thì mới tính được lăn bánh
    if (version && rollingPrice === 0 && listedPrice > discount) {
      rollingPrice = onRoadTotal(listedPrice - discount, 'nghe_an_vinh', version.seatCount);
    }
  }

  return { label, listedPrice, discount, rollingPrice };
}

/** Bảng lăn bánh tính từ giá niêm yết hiện hành cho mọi phiên bản của các dòng xe được nhắc tới. */
export function buildOnRoadEstimate(
  labels: string[],
  catalog: PriceCatalogCar[]
): OnRoadEstimate | null {
  const cars = new Map<string, PriceCatalogCar>();
  for (const label of labels) {
    const car = findMentionedCar(label, catalog);
    if (car) cars.set(car.slug, car);
  }

  const groups: OnRoadEstimateGroup[] = [];
  let updatedAt: Date | null = null;

  for (const car of cars.values()) {
    const rows = (car.versions || [])
      .filter((version) => toAmount(version.giaNiemYet) > 0)
      .sort((a, b) => a.giaNiemYet - b.giaNiemYet)
      .map((version) => ({
        label: version.tenPhienBan,
        listedPrice: version.giaNiemYet,
        discount: versionDiscount(version),
        vinh: onRoadTotal(version.giaNiemYet, 'nghe_an_vinh', version.seatCount),
        ngheAnKhac: onRoadTotal(version.giaNiemYet, 'nghe_an_huyen', version.seatCount),
        haTinh: onRoadTotal(version.giaNiemYet, 'ha_tinh', version.seatCount),
      }));
    if (rows.length === 0) continue;

    groups.push({ carName: car.tenXe, carSlug: car.slug, rows });

    const carUpdatedAt = car.updatedAt ? new Date(car.updatedAt) : null;
    if (carUpdatedAt && !Number.isNaN(carUpdatedAt.getTime()) && (!updatedAt || carUpdatedAt > updatedAt)) {
      updatedAt = carUpdatedAt;
    }
  }

  return groups.length > 0 ? { groups, updatedAt } : null;
}

export function resolvePriceTable(
  rawRows: unknown,
  catalog: PriceCatalogCar[] = []
): ResolvedPriceTable {
  const rows = (Array.isArray(rawRows) ? rawRows : []).filter(
    (row): row is RawPriceRow => Boolean(row) && typeof row === 'object'
  );
  if (rows.length === 0) return { kind: 'empty' };

  if (!rows.some((row) => isTextPrice(row.price))) {
    return { kind: 'numeric', rows: rows.map((row) => resolveNumericRow(row, catalog)) };
  }

  const textRows = rows.map((row) => {
    const numericPrice = toAmount(row.price);
    return {
      label: toText(row.version) || toText(row.name) || 'Hạng mục',
      note: toText(row.note),
      value: isTextPrice(row.price)
        ? row.price.trim()
        : numericPrice > 0
          ? `${numericPrice.toLocaleString('vi-VN')} ₫`
          : 'Liên hệ',
    };
  });

  // Chỉ bảng nói về giá lăn bánh mới kèm bảng tính tự động; bảng bảo dưỡng/trả góp thì không.
  const isOnRoadTable = textRows.some((row) => /lăn bánh/i.test(row.value));

  return {
    kind: 'text',
    rows: textRows,
    onRoadEstimate: isOnRoadTable
      ? buildOnRoadEstimate(textRows.map((row) => row.label), catalog)
      : null,
  };
}
