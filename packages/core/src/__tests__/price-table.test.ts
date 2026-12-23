import { describe, expect, it } from 'vitest';
import { calculateRollingCost } from '../pricing/calculate-rolling-cost';
import { resolvePriceTable, type PriceCatalogCar } from '../tiptap/price-table';
import { convertTiptapToHtml } from '../tiptap/render-html';

const catalog: PriceCatalogCar[] = [
  {
    tenXe: 'Hyundai Creta',
    slug: 'creta',
    updatedAt: '2026-11-05T10:00:00.000Z',
    versions: [
      { tenPhienBan: 'Creta Cao Cấp', giaNiemYet: 700_000_000, giaKhuyenMai: 680_000_000, seatCount: 5 },
      { tenPhienBan: 'Creta Tiêu Chuẩn', giaNiemYet: 600_000_000, giaKhuyenMai: null, seatCount: 5 },
    ],
  },
];

const render = (prices: unknown[], priceCatalog = catalog) =>
  convertTiptapToHtml(
    { type: 'doc', content: [{ type: 'priceTableBlock', attrs: { title: 'Bảng giá', prices } }] } as never,
    { priceCatalog }
  );

describe('resolvePriceTable', () => {
  it('giữ nguyên số admin đã nhập dù danh mục có giá khác', () => {
    const table = resolvePriceTable(
      [{ version: 'Creta Tiêu Chuẩn', listedPrice: 1, discount: 2, rollingPrice: 3 }],
      catalog
    );
    expect(table).toEqual({
      kind: 'numeric',
      rows: [{ label: 'Creta Tiêu Chuẩn', listedPrice: 1, discount: 2, rollingPrice: 3 }],
    });
  });

  it('chỉ bù ô trống khi tên phiên bản khớp chính xác', () => {
    const table = resolvePriceTable([{ version: 'Creta Cao Cấp' }, { version: 'Creta' }], catalog);
    if (table.kind !== 'numeric') throw new Error('Phải là bảng dạng số');
    const expected = calculateRollingCost({
      giaXe: 680_000_000,
      tinhThanhCode: 'nghe_an_vinh',
      soChoNgoi: 5,
      hasBaoHiemThanVo: false,
      hasPhiDichVu: false,
    }).tongGiaLanBanh;
    expect(table.rows[0]).toMatchObject({
      listedPrice: 700_000_000,
      discount: 20_000_000,
      rollingPrice: expected,
    });
    expect(table.rows[1]).toMatchObject({ listedPrice: 0, rollingPrice: 0 });
  });

  it('giữ nguyên chữ của bài cũ và thêm bảng tính tự động khi nói về lăn bánh', () => {
    const table = resolvePriceTable(
      [{ name: 'Hyundai Creta 1.5', note: 'Trước bạ: 60tr', price: 'Lăn bánh ~ 670 triệu' }],
      catalog
    );
    if (table.kind !== 'text') throw new Error('Phải là bảng dạng chữ');
    expect(table.rows[0]).toEqual({
      label: 'Hyundai Creta 1.5',
      note: 'Trước bạ: 60tr',
      value: 'Lăn bánh ~ 670 triệu',
    });
    expect(table.onRoadEstimate?.groups[0].rows.map((row) => row.label)).toEqual([
      'Creta Tiêu Chuẩn',
      'Creta Cao Cấp',
    ]);
  });

  it('không gắn giá xe vào bảng bảo dưỡng', () => {
    const table = resolvePriceTable(
      [{ name: 'Bảo dưỡng Creta 5.000km', price: '550.000 - 850.000 VNĐ' }],
      catalog
    );
    expect(table).toMatchObject({ kind: 'text', onRoadEstimate: null });
  });

  it('dữ liệu hỏng không làm vỡ trang', () => {
    expect(resolvePriceTable(undefined)).toEqual({ kind: 'empty' });
    expect(resolvePriceTable([null, 'x'])).toEqual({ kind: 'empty' });
  });
});

describe('render priceTableBlock', () => {
  it('hiện giá dạng chữ, link trang lăn bánh và ngày cập nhật thay vì "Liên hệ"', () => {
    const html = render([{ name: 'Hyundai Creta 1.5', price: 'Lăn bánh ~ 670 triệu' }]);
    expect(html).toContain('Lăn bánh ~ 670 triệu');
    expect(html).toContain('href="/gia-lan-banh/creta"');
    expect(html).toContain('05/11/2026');
  });

  it('escape mọi chuỗi do admin nhập', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const html = render([{ name: evil, note: evil, price: `Lăn bánh ${evil}` }]) + render([{ version: evil }]);
    expect(html).not.toContain('<img');
  });

  it('thuộc tính onclick của nút Báo giá không bị cắt bởi dấu nháy', () => {
    const html = render([{ version: 'Creta "N Line"', listedPrice: 600_000_000 }]);
    const onclick = html.match(/onclick="([^"]*)"/)?.[1] || '';
    expect(onclick.endsWith('})()')).toBe(true);
  });
});
