import { normalizeZaloUrl, type BulkSettings } from '@cardealer/types';

// 🧠 Mental Model: Nguồn duy nhất quyết định hotline & Zalo hiển thị trên Storefront.
// - "0981.234.567" là số MẪU trong schema/seed/placeholder, không phải số thật của showroom. Trước đây nó còn sót trong
//   settings.contact.sellerZalo và được ưu tiên hơn zaloNumber thật, khiến khách bấm Zalo tới số lạ.
// - Vì vậy số mẫu được coi như "chưa nhập", rồi lần lượt thử các trường admin khác.
// - Không ghi/sửa gì trong settings: chỉ chọn giá trị để hiển thị.

/** Chỉ dùng khi API lỗi hoặc admin chưa nhập bất kỳ số nào. */
export const DEFAULT_HOTLINE = '0931.367.767';
export const DEFAULT_HOTLINE_DIGITS = DEFAULT_HOTLINE.replace(/\D/g, '');
export const DEFAULT_ZALO_URL = `https://zalo.me/${DEFAULT_HOTLINE_DIGITS}`;

const PLACEHOLDER_DIGITS = '0981234567';

/** true nếu giá trị là số/link Zalo mẫu của hệ thống. */
export function isPlaceholderContact(value?: string | null): boolean {
  return Boolean(value) && value!.replace(/\D/g, '') === PLACEHOLDER_DIGITS;
}

function firstConfigured(...values: Array<string | null | undefined>): string | undefined {
  return values.find((value) => value?.trim() && !isPlaceholderContact(value))?.trim();
}

export interface StorefrontContact {
  /** Số để hiển thị, giữ nguyên định dạng admin nhập (vd "0931.367.767"). */
  hotline: string;
  /** Số chỉ gồm chữ số, dùng cho href="tel:". */
  hotlineDigits: string;
  zaloUrl: string;
}

type ContactSource = {
  contact?: Partial<BulkSettings['contact']>;
  site?: Partial<Pick<BulkSettings['site'], 'phone'>>;
  floatingSeller?: Partial<BulkSettings['floatingSeller']>;
  stickyBar?: Partial<BulkSettings['stickyBar']>;
};

export function resolveStorefrontContact(settings?: ContactSource | null): StorefrontContact {
  const contact = settings?.contact;
  const seller = settings?.floatingSeller;

  const hotline =
    firstConfigured(
      contact?.hotlineKinhDoanh,
      contact?.sellerPhone,
      settings?.stickyBar?.hotline,
      seller?.sellerPhone,
      settings?.site?.phone
    ) || DEFAULT_HOTLINE;

  const zalo =
    firstConfigured(
      contact?.sellerZalo,
      contact?.zaloNumber,
      seller?.sellerZalo,
      contact?.socialMedia?.zaloUrl
    ) || hotline;

  return {
    hotline,
    hotlineDigits: hotline.replace(/\D/g, ''),
    zaloUrl: normalizeZaloUrl(zalo),
  };
}

/**
 * Thay mọi số/link mẫu trong settings bằng liên hệ thật đã phân giải, để header, footer, trang liên hệ và JSON-LD
 * cùng hiển thị một thông tin. Ô admin để trống vẫn giữ trống; giá trị admin nhập thật không bị đổi.
 */
export function replacePlaceholderContacts(settings: BulkSettings): BulkSettings {
  const resolved = resolveStorefrontContact(settings);
  const phone = (value: string) => (isPlaceholderContact(value) ? resolved.hotline : value);
  const zalo = (value: string) => (isPlaceholderContact(value) ? resolved.zaloUrl : value);

  const { contact, site, author, floatingSeller, stickyBar } = settings;
  return {
    ...settings,
    site: { ...site, phone: phone(site.phone) },
    author: { ...author, phone: phone(author.phone), zaloPhone: phone(author.zaloPhone) },
    floatingSeller: {
      ...floatingSeller,
      sellerPhone: phone(floatingSeller.sellerPhone),
      sellerZalo: zalo(floatingSeller.sellerZalo),
    },
    stickyBar: { ...stickyBar, hotline: phone(stickyBar.hotline) },
    contact: {
      ...contact,
      sellerPhone: phone(contact.sellerPhone),
      hotlineKinhDoanh: phone(contact.hotlineKinhDoanh),
      hotlineDichVu: phone(contact.hotlineDichVu),
      zaloNumber: phone(contact.zaloNumber),
      sellerZalo: zalo(contact.sellerZalo),
      socialMedia: { ...contact.socialMedia, zaloUrl: zalo(contact.socialMedia.zaloUrl) },
    },
  };
}
