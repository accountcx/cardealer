// 🧠 Mental Model: Nhận biết bài khuyến mãi/bảng giá theo tháng đã hết hạn để không đưa lên trang chủ.
// Bài viết vẫn được giữ nguyên trong /tin-tuc và sitemap; hàm này chỉ phục vụ việc chọn bài hiển thị.

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface PromotionPostRef {
  slug?: string | null;
  tieuDe?: string | null;
  expiredPromoDate?: string | Date | null;
}

/** Thời điểm kết thúc tháng (theo giờ Việt Nam), hoặc null nếu bài không gắn với tháng cụ thể. */
function getPromotionMonthEnd(post: PromotionPostRef): number | null {
  const match =
    post.slug?.match(/(?:^|-)thang-(\d{1,2})-(\d{4})(?:-|$)/) ||
    post.tieuDe?.match(/tháng\s*(\d{1,2})\s*[/-]\s*(\d{4})/i);
  if (!match) return null;

  const month = Number(match[1]);
  if (month < 1 || month > 12) return null;
  // Date.UTC nhận tháng từ 0, nên truyền `month` chính là ngày 1 của tháng KẾ TIẾP
  return Date.UTC(Number(match[2]), month, 1) - VIETNAM_OFFSET_MS;
}

export function isPromotionExpired(post: PromotionPostRef, now: Date = new Date()): boolean {
  if (post.expiredPromoDate) {
    const expiresAt = new Date(post.expiredPromoDate).getTime();
    if (!Number.isNaN(expiresAt)) return expiresAt <= now.getTime();
  }
  const monthEnd = getPromotionMonthEnd(post);
  return monthEnd !== null && monthEnd <= now.getTime();
}
