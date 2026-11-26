// 🧠 Mental Model: Edge/Server Guard phát hiện và chặn sớm request quét lỗ hổng tự động
// (file ẩn .env/.git, shell PHP/WordPress, header giả mạo Next-Action).

const HIDDEN_DOTFILE_RE = /(?:^|\/)\.(?!well-known(?:\/|$))/i;
const PROBE_EXTENSION_RE =
  /\.(?:php\d*|phtml|phar|asp|aspx|jsp|jspx|cgi|pl|py|rb|sh|bash|sql|sqlite|bak|backup|old|orig|save|swp|swo|env|ini|conf|log|yml|yaml|toml)$/i;
const PROBE_PATH_SEGMENT_RE =
  /(?:^|\/)(?:wp-admin|wp-login|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma|adminer|cgi-bin)(?:\/|$)/i;
const VALID_STATIC_SLUG_RE = /^[a-zA-Z0-9-]+$/;

/**
 * Kiểm tra đường dẫn có dấu hiệu bot dò file nhạy cảm hoặc CMS không tồn tại hay không.
 */
export function isScannerProbePath(pathname: string): boolean {
  if (!pathname || typeof pathname !== 'string') return false;

  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // URL decode lỗi (chuỗi % không hợp lệ) thường là payload dò path traversal
    return true;
  }

  return (
    HIDDEN_DOTFILE_RE.test(decoded) ||
    PROBE_EXTENSION_RE.test(decoded) ||
    PROBE_PATH_SEGMENT_RE.test(decoded)
  );
}

/**
 * Kiểm tra request có mang header `Next-Action` giả mạo (dò Server Actions) hay không.
 */
export function hasUnexpectedServerActionHeader(headers: { get(name: string): string | null }): boolean {
  return headers.get('next-action') !== null;
}

/**
 * Tổng hợp kiểm tra request quét lỗ hổng tại Next.js Middleware.
 */
export function isScannerProbeRequest(
  pathname: string,
  headers: { get(name: string): string | null }
): boolean {
  return hasUnexpectedServerActionHeader(headers) || isScannerProbePath(pathname);
}

/**
 * Xác thực slug trang tĩnh khớp đúng ràng buộc backend `[a-zA-Z0-9-]+`,
 * tránh gửi request vô nghĩa tới API khi gặp URL rác như `.env`, `403.php`.
 */
export function isValidStaticPageSlug(slug: string): boolean {
  return Boolean(slug) && VALID_STATIC_SLUG_RE.test(slug);
}
