import { describe, it, expect } from 'vitest';
import {
  isScannerProbePath,
  hasUnexpectedServerActionHeader,
  isScannerProbeRequest,
  isValidStaticPageSlug,
} from '../seo/bot-guard';

describe('Bot & Vulnerability Scanner Guard', () => {
  it('phát hiện đường dẫn quét file ẩn và file kịch bản nguy hiểm', () => {
    expect(isScannerProbePath('/.env')).toBe(true);
    expect(isScannerProbePath('/.env.production')).toBe(true);
    expect(isScannerProbePath('/.git/config')).toBe(true);
    expect(isScannerProbePath('/403.php')).toBe(true);
    expect(isScannerProbePath('/wp-login.php')).toBe(true);
    expect(isScannerProbePath('/wp-admin/install.php')).toBe(true);
    expect(isScannerProbePath('/xmlrpc.php')).toBe(true);
    expect(isScannerProbePath('/%2eenv')).toBe(true);
    expect(isScannerProbePath('/%ZZ')).toBe(true);
  });

  it('không chặn nhầm các route hợp lệ của website và well-known', () => {
    expect(isScannerProbePath('/')).toBe(false);
    expect(isScannerProbePath('/xe/hyundai-santa-fe')).toBe(false);
    expect(isScannerProbePath('/dong-xe/suv')).toBe(false);
    expect(isScannerProbePath('/tin-tuc/gia-xe-thang-11')).toBe(false);
    expect(isScannerProbePath('/gia-lan-banh')).toBe(false);
    expect(isScannerProbePath('/sitemap.xml')).toBe(false);
    expect(isScannerProbePath('/robots.txt')).toBe(false);
    expect(isScannerProbePath('/feed.xml')).toBe(false);
    expect(isScannerProbePath('/.well-known/acme-challenge/abc')).toBe(false);
  });

  it('phát hiện header giả mạo Next-Action (dò Server Actions)', () => {
    const withProbeHeader = new Headers({ 'Next-Action': 'x' });
    const normalHeaders = new Headers({ 'Content-Type': 'application/json' });

    expect(hasUnexpectedServerActionHeader(withProbeHeader)).toBe(true);
    expect(hasUnexpectedServerActionHeader(normalHeaders)).toBe(false);
    expect(isScannerProbeRequest('/', withProbeHeader)).toBe(true);
    expect(isScannerProbeRequest('/', normalHeaders)).toBe(false);
  });

  it('xác thực slug trang tĩnh khớp chuẩn backend', () => {
    expect(isValidStaticPageSlug('gioi-thieu')).toBe(true);
    expect(isValidStaticPageSlug('chinh-sach-bao-hanh-2026')).toBe(true);
    expect(isValidStaticPageSlug('.env')).toBe(false);
    expect(isValidStaticPageSlug('403.php')).toBe(false);
    expect(isValidStaticPageSlug('')).toBe(false);
  });
});
