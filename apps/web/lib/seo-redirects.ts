import {
  buildCalculatorRedirectTarget,
  findExactPublishedCarSlug,
  isSelfCanonicalUrl,
  resolveSegmentSlugFromEntries,
} from '@cardealer/core';
import { SEGMENT_REGISTRY, type SegmentSlug } from '@/config/segments';

export { buildCalculatorRedirectTarget, findExactPublishedCarSlug, isSelfCanonicalUrl };

/**
 * Ánh xạ tham số legacy `?kieuDang=...` (hoặc `?segment=...`) sang SegmentSlug chuẩn của `/dong-xe/[slug]`.
 */
export function resolveSegmentSlugFromLegacyParam(rawParam?: string | null): SegmentSlug | null {
  return resolveSegmentSlugFromEntries(Object.values(SEGMENT_REGISTRY), rawParam);
}
