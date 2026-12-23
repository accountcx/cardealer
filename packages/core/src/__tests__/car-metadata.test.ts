import { describe, expect, it } from 'vitest';
import { buildCarPageMetadata, buildRollingCostMetadata, formatCarFullName } from '../seo/car-metadata';

describe('formatCarFullName', () => {
  it('luôn có đúng một chữ Hyundai', () => {
    expect(formatCarFullName('Tucson')).toBe('Hyundai Tucson');
    expect(formatCarFullName('Hyundai Tucson')).toBe('Hyundai Tucson');
    expect(formatCarFullName('  hyundai  Hyundai Santa  Fe ')).toBe('Hyundai Santa Fe');
  });
});

describe('buildCarPageMetadata', () => {
  const versions = [{ giaNiemYet: 1_069_000_000 }, { giaNiemYet: 769_000_000 }];

  it('dùng template theo tên xe và giá thấp nhất khi admin để trống', () => {
    const meta = buildCarPageMetadata({ tenXe: 'Hyundai Tucson', seoTitle: '  ', versions });
    expect(meta.title).toBe('Hyundai Tucson tại Vinh, Nghệ An – Giá xe & Ưu đãi');
    expect(meta.description).toContain('từ 769 triệu');
    expect(meta.description).toContain('so sánh 2 phiên bản');
  });

  it('ưu tiên giá trị admin nhập, từng field độc lập', () => {
    const meta = buildCarPageMetadata({ tenXe: 'Tucson', seoTitle: 'Tiêu đề của admin', versions });
    expect(meta.title).toBe('Tiêu đề của admin');
    expect(meta.description).toContain('Hyundai Tucson');
  });

  it('không nhắc giá khi chưa có giá niêm yết', () => {
    const meta = buildCarPageMetadata({ tenXe: 'Ioniq 5', versions: [{ giaNiemYet: 0 }] });
    expect(meta.description).not.toMatch(/triệu|tỷ|phiên bản/);
  });
});

describe('buildRollingCostMetadata', () => {
  it('không lặp chữ Hyundai', () => {
    expect(buildRollingCostMetadata({ tenXe: 'Hyundai Accent' }).title).toBe(
      'Giá lăn bánh Hyundai Accent tại Nghệ An & Hà Tĩnh'
    );
  });
});
