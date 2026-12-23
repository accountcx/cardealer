/**
 * Các hàm chuẩn hóa URL SEO & đối chiếu canonical/redirect thuần túy (Pure Functions)
 * giúp gom nhóm toàn bộ tín hiệu lập chỉ mục Google Search Console về URL chính tắc duy nhất.
 */

export interface SegmentAliasEntry {
  slug: string;
  kieuDangMapping: readonly string[];
}

/**
 * Tìm chính xác slug dòng xe đã xuất bản theo tham số query cũ (?xe=..., ?model=..., ?car=...).
 * Chỉ khớp chính xác slug để tránh redirect nhầm sang trang 404.
 */
export function findExactPublishedCarSlug(
  cars: Array<{ slug?: string | null }>,
  rawSlug?: string | null
): string | null {
  if (!rawSlug) return null;
  const clean = rawSlug.trim().toLowerCase();
  if (!clean) return null;

  const matched = cars.find((car) => car.slug?.toLowerCase() === clean);
  return matched?.slug || null;
}

/**
 * Khớp slug dòng xe theo alias phổ biến từ AI/link cũ (vd: `hyundai-santa-fe`, `santafe` -> `santa-fe`, `grandi10` -> `grand-i10`),
 * và tiền tố `xe-` của URL cũ mà Google còn lưu (vd: `xe-creta` -> `creta`).
 * Chỉ khớp với danh sách xe đã xuất bản (nếu có trường status).
 */
export function findCarSlugAlias(
  cars: Array<{ slug?: string | null; status?: string | null }>,
  rawSlug?: string | null
): string | null {
  if (!rawSlug) return null;
  const clean = rawSlug.trim().toLowerCase();
  if (!clean) return null;

  const stripped = clean.replace(/^(?:(?:xe|hyundai)-)+/, '');
  const compact = stripped.replace(/-/g, '');

  const publishedCars = cars.filter((car) => !car.status || car.status === 'published');
  const matched = publishedCars.find((car) => {
    const carSlug = car.slug?.trim().toLowerCase();
    if (!carSlug) return false;
    return (
      carSlug === clean ||
      carSlug === stripped ||
      `hyundai-${carSlug}` === clean ||
      carSlug.replace(/-/g, '') === compact
    );
  });

  return matched?.slug || null;
}

/**
 * Khi đổi slug bài viết, nếu canonicalUrl đang trỏ về chính slug cũ (`/tin-tuc/${oldSlug}`),
 * trả về `null` để bài viết dùng self-canonical mới, tránh vòng lặp `200 -> canonical -> 301`.
 */
export function resolveCanonicalAfterSlugChange(
  currentCanonical: string | null | undefined,
  oldSlug: string,
  newSlug: string,
  siteUrl = 'https://xehyundaivinh.com'
): string | null | undefined {
  if (currentCanonical === undefined || currentCanonical === null) return currentCanonical;
  const trimmed = currentCanonical.trim();
  if (!trimmed || !oldSlug || oldSlug === newSlug) return currentCanonical;

  const cleanBase = siteUrl.replace(/\/+$/, '');
  const oldPath = `/tin-tuc/${oldSlug.replace(/^\/+|\/+$/g, '')}`;

  try {
    const parsed = new URL(trimmed, cleanBase);
    const base = new URL(cleanBase);
    if (parsed.origin === base.origin && parsed.pathname.replace(/\/+$/, '') === oldPath) {
      return null;
    }
  } catch {
    // Giữ nguyên nếu canonical không parse được
  }

  return currentCanonical;
}

/**
 * Sinh URL đích chuẩn SEO `/gia-lan-banh/[carSlug]` kèm hash `#tra-gop` (nếu có),
 * giúp giữ trọn vẹn trải nghiệm Tab & Phiên bản mà không sinh URL query trùng lặp cho Googlebot.
 */
export function buildCalculatorRedirectTarget(
  carSlug: string,
  tab?: string | null,
  versionSlug?: string | null
): string {
  const cleanTab = tab?.trim().toLowerCase();
  const cleanVersion = versionSlug?.trim();
  const hashParts: string[] = [];

  if (cleanTab === 'tra-gop' || cleanTab === 'installment') {
    hashParts.push('tra-gop');
  }
  if (cleanVersion) {
    hashParts.push(`phien-ban=${encodeURIComponent(cleanVersion)}`);
  }

  return hashParts.length > 0
    ? `/gia-lan-banh/${carSlug}#${hashParts.join('&')}`
    : `/gia-lan-banh/${carSlug}`;
}

/**
 * Ánh xạ tham số query legacy `?kieuDang=...` (hoặc `?segment=...`) sang slug chuẩn của `/dong-xe/[slug]`.
 */
export function resolveSegmentSlugFromEntries<T extends string>(
  entries: Iterable<SegmentAliasEntry & { slug: T }>,
  rawParam?: string | null
): T | null {
  if (!rawParam) return null;
  const clean = rawParam.trim().toLowerCase();
  if (!clean || clean === 'all') return null;

  for (const entry of entries) {
    if (entry.slug.toLowerCase() === clean) {
      return entry.slug;
    }
    if (entry.kieuDangMapping.some((alias) => alias.trim().toLowerCase() === clean)) {
      return entry.slug;
    }
  }

  return null;
}

/**
 * Kiểm tra xem canonicalUrl tùy chỉnh có trùng với URL hiện tại (self-canonical) hay trỏ sang URL khác.
 * Phục vụ lọc sitemap.xml nhằm tránh khai báo URL đã gộp canonical ra bên ngoài.
 */
export function isSelfCanonicalUrl(
  canonicalUrl: string | null | undefined,
  expectedPath: string,
  baseUrl: string
): boolean {
  if (!canonicalUrl || !canonicalUrl.trim()) return true;

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const normalizedExpected = expectedPath.startsWith('/') ? expectedPath : `/${expectedPath}`;
  const raw = canonicalUrl.trim();

  try {
    const resolved = new URL(raw, cleanBase);
    const expected = new URL(normalizedExpected, cleanBase);
    return (
      resolved.origin === expected.origin &&
      resolved.pathname.replace(/\/+$/, '') === expected.pathname.replace(/\/+$/, '')
    );
  } catch {
    return false;
  }
}
