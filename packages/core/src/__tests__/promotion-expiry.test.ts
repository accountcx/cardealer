import { describe, expect, it } from 'vitest';
import { isPromotionExpired } from '../seo/promotion-expiry';

const now = new Date('2026-12-23T03:00:00.000Z');

describe('isPromotionExpired', () => {
  it('nhận biết tháng đã qua từ slug hoặc tiêu đề', () => {
    expect(isPromotionExpired({ slug: 'bang-gia-xe-hyundai-thang-10-2026-nghe-an' }, now)).toBe(true);
    expect(isPromotionExpired({ slug: 'uu-dai', tieuDe: 'Ưu đãi tháng 9/2026' }, now)).toBe(true);
    expect(isPromotionExpired({ slug: 'khuyen-mai-thang-12-2026' }, now)).toBe(false);
  });

  it('bài không gắn tháng thì không bao giờ hết hạn', () => {
    expect(isPromotionExpired({ slug: 'chi-phi-lan-banh-2026', tieuDe: 'Chi phí lăn bánh 2026' }, now)).toBe(false);
  });

  it('tính cuối tháng theo giờ Việt Nam', () => {
    const post = { slug: 'khuyen-mai-thang-12-2026' };
    expect(isPromotionExpired(post, new Date('2026-12-31T16:59:59Z'))).toBe(false);
    expect(isPromotionExpired(post, new Date('2026-12-31T17:00:00Z'))).toBe(true);
  });

  it('ngày hết hạn admin nhập được ưu tiên hơn tháng trong slug', () => {
    const slug = 'khuyen-mai-thang-10-2026';
    expect(isPromotionExpired({ slug, expiredPromoDate: '2027-01-15T00:00:00Z' }, now)).toBe(false);
    expect(isPromotionExpired({ slug: 'uu-dai', expiredPromoDate: '2026-12-01T00:00:00Z' }, now)).toBe(true);
  });
});
