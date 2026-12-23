// WHY: Ngăn chặn triệt để Stored XSS (CWE-79) khi render Tiptap JSON AST sang HTML string.
// Ký tự HTML đặc biệt (&, <, >, ", ') bắt buộc phải được escape trước khi nối chuỗi.
export function escapeHtml(str: unknown): string {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
