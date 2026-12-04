import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AiCarSummary } from '@cardealer/types';
import { convertHtmlLinksToMarkdown, normalizeArticleBlock } from '../block-normalizer';
import { convertFullArticleBlocksToTiptap } from '../../auto-post-scheduler.service';

const mockCars: AiCarSummary[] = [
  { tenXe: 'Hyundai Grand i10', slug: 'grand-i10', giaNiemYetTu: 360000000 },
  { tenXe: 'Hyundai Santa Fe', slug: 'santa-fe', giaNiemYetTu: 1069000000 },
];

describe('AI Link Normalization (Markdown vs HTML <a>)', () => {
  it('chuyển đổi thẻ <a href="..."> trong đoạn văn thành cú pháp Markdown [anchor](url)', () => {
    const raw =
      'Tham khảo bảng giá tại <a href="/dong-xe/grand-i10" class="text-blue-600">thời điểm.</a> và công cụ <a href="/gia-lan-banh">dự toán lăn bánh</a>.';
    const result = convertHtmlLinksToMarkdown(raw, mockCars);

    assert.equal(
      result,
      'Tham khảo bảng giá tại [thời điểm.](/xe/grand-i10) và công cụ [dự toán lăn bánh](/gia-lan-banh).'
    );
  });

  it('chuẩn hóa link alias xe (/xe/santafe, /dong-xe/ev) và gỡ link rác (/xe/dong-xe)', () => {
    const raw =
      'Xem <a href="/xe/santafe">Santa Fe</a>, <a href="/dong-xe/ev">xe điện</a> và <a href="/xe/dong-xe">danh mục lỗi</a>.';
    const result = convertHtmlLinksToMarkdown(raw, mockCars);

    assert.equal(
      result,
      'Xem [Santa Fe](/xe/santa-fe), [xe điện](/dong-xe/xe-dien) và danh mục lỗi.'
    );
  });

  it('gỡ bỏ link xe đối thủ không tồn tại trong showroom (ví dụ /xe/ford-everest) thành text thuần', () => {
    const raw =
      'So sánh <a href="/xe/santa-fe">Hyundai Santa Fe</a> với <a href="/xe/ford-everest">thông tin Ford Everest</a> thực tế.';
    const result = convertHtmlLinksToMarkdown(raw, mockCars);

    assert.equal(
      result,
      'So sánh [Hyundai Santa Fe](/xe/santa-fe) với thông tin Ford Everest thực tế.'
    );
  });

  it('giữ nguyên link phân khúc hợp lệ (/dong-xe/suv) và chặn link javascript: XSS', () => {
    const raw =
      'Xem thêm <a href="/dong-xe/suv">xe SUV</a> hoặc <a href="javascript:alert(1)">click lỗi</a>.';
    const result = convertHtmlLinksToMarkdown(raw, mockCars);

    assert.equal(result, 'Xem thêm [xe SUV](/dong-xe/suv) hoặc click lỗi.');
  });

  it('chuẩn hóa cả block paragraph, callout, faq và bóc link khỏi heading', () => {
    const paragraph = normalizeArticleBlock(
      { type: 'paragraph', content: 'Xem <a href="/xe/hyundai-grand-i10">Grand i10</a> ngay.' },
      mockCars
    );
    const heading = normalizeArticleBlock(
      { type: 'heading', level: 2, content: 'Đánh giá <a href="/xe/santa-fe">Santa Fe</a>' },
      mockCars
    );
    const callout = normalizeArticleBlock(
      { type: 'callout', content: 'Tính phí tại <a href="/gia-lan-banh">đây</a>.' },
      mockCars
    );
    const faq = normalizeArticleBlock(
      {
        type: 'faq',
        faqs: [{ question: 'Giá bao nhiêu?', answer: 'Xem <a href="/xe/grand-i10">giá i10</a>.' }],
      },
      mockCars
    );

    assert.equal(paragraph.content, 'Xem [Grand i10](/xe/grand-i10) ngay.');
    assert.equal(heading.content, 'Đánh giá Santa Fe');
    assert.equal(callout.content, 'Tính phí tại [đây](/gia-lan-banh).');
    assert.equal(faq.faqs?.[0]?.answer, 'Xem [giá i10](/xe/grand-i10).');
  });

  it('convertFullArticleBlocksToTiptap chuyển đổi Markdown [anchor](url) thành Tiptap link mark', () => {
    const doc = convertFullArticleBlocksToTiptap([
      {
        type: 'paragraph',
        content: 'Cập nhật giá tại [thời điểm.](/xe/grand-i10) hôm nay.',
      },
    ]);

    const firstParagraph = (doc.content as Array<{ type: string; content: unknown[] }>)[0];
    assert.equal(firstParagraph.type, 'paragraph');
    assert.deepEqual(firstParagraph.content, [
      { type: 'text', text: 'Cập nhật giá tại ' },
      {
        type: 'text',
        text: 'thời điểm.',
        marks: [{ type: 'link', attrs: { href: '/xe/grand-i10' } }],
      },
      { type: 'text', text: ' hôm nay.' },
    ]);
  });
});
