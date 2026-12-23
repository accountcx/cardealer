import { describe, expect, it } from 'vitest';
import { BulkSettingsSchema } from '@cardealer/types';
import {
  DEFAULT_HOTLINE,
  DEFAULT_ZALO_URL,
  replacePlaceholderContacts,
  resolveStorefrontContact,
} from '../contact/storefront-contact';

const SAMPLE = '0981234567';

describe('resolveStorefrontContact', () => {
  it('bỏ qua Zalo mẫu và dùng số admin đã nhập', () => {
    const result = resolveStorefrontContact({
      contact: {
        hotlineKinhDoanh: '0912.345.678',
        sellerZalo: `https://zalo.me/${SAMPLE}`,
        zaloNumber: '0912345678',
      },
    });
    expect(result).toEqual({
      hotline: '0912.345.678',
      hotlineDigits: '0912345678',
      zaloUrl: 'https://zalo.me/0912345678',
    });
  });

  it('giữ Zalo riêng của tư vấn viên khi admin nhập số thật', () => {
    const result = resolveStorefrontContact({
      contact: { hotlineKinhDoanh: '0912345678', sellerZalo: 'https://zalo.me/0987654321' },
    });
    expect(result.zaloUrl).toBe('https://zalo.me/0987654321');
  });

  it('chỉ dùng mặc định khi không có số nào', () => {
    expect(resolveStorefrontContact(null).hotline).toBe(DEFAULT_HOTLINE);
    expect(resolveStorefrontContact({}).zaloUrl).toBe(DEFAULT_ZALO_URL);
  });
});

describe('replacePlaceholderContacts', () => {
  it('không còn số mẫu ở bất kỳ trường liên hệ nào', () => {
    const settings = replacePlaceholderContacts(BulkSettingsSchema.parse({}));
    const { contact, site, author, floatingSeller, stickyBar } = settings;
    const digits = JSON.stringify({ contact, site, author, floatingSeller, stickyBar }).replace(/[. ]/g, '');
    expect(digits).not.toContain(SAMPLE);
  });

  it('không đổi giá trị thật, không điền ô admin để trống, không sửa object gốc', () => {
    const source = BulkSettingsSchema.parse({});
    source.contact.hotlineKinhDoanh = '0912.345.678';
    source.contact.sellerPhone = '';
    source.contact.hotlineDichVu = '0977.888.999';
    const before = structuredClone(source);

    const result = replacePlaceholderContacts(source);
    expect(result.contact.hotlineKinhDoanh).toBe('0912.345.678');
    expect(result.contact.sellerPhone).toBe('');
    expect(result.contact.hotlineDichVu).toBe('0977.888.999');
    expect(source).toEqual(before);
  });
});
