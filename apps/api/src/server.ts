import http from 'node:http';
import { checkDatabaseHealth } from '@cardealer/database';
import { handleAuthRoutes } from './routes/auth';
import { handleCatalogRoutes } from './routes/catalog';
import { handleLeadRoutes } from './routes/leads';
import { handleAdminRoutes } from './routes/admin';
import { handleRedirectRoutes } from './routes/redirects';
import { handlePostRoutes } from './routes/posts';
import { handlePublicPageRoutes } from './routes/pages';
import { autoPostSchedulerService } from './services/auto-post-scheduler.service';

// 🧠 Mental Model: Micro REST API Server & Central Dispatcher.
// Thiết kế theo chuẩn Router Delegation Pattern, phân tách routes thành các module con (< 100 dòng mỗi file).
// Áp dụng bảo vệ Logging Sanitization (CWE-117) và Zero Hardcode thông qua biến môi trường API_PORT.
// Updated relations for posts and categories.

const defaultAllowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3002',
  'https://xehyundaivinh.com',
  'https://www.xehyundaivinh.com',
  'https://cms.xehyundaivinh.com',
];

function isAllowedOrigin(origin?: string): boolean {
  if (!origin) return false;
  const envAllowed = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    : [];
  const extra = [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_ADMIN_URL].filter(
    Boolean
  ) as string[];
  const allowedSet = new Set([...defaultAllowedOrigins, ...envAllowed, ...extra]);
  return allowedSet.has(origin);
}

const PORT = Number(process.env.API_PORT) || 4000;

const server = http.createServer(async (req, res) => {
  // CORS & Security Headers with strict allowlist check (CWE-346 / CWE-942)
  const requestOrigin = req.headers.origin;
  if (requestOrigin && isAllowedOrigin(requestOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Cookie');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost:4000'}`);

  // Phòng thủ: Khử duplicate prefix /api/api nếu client hoặc proxy gửi lặp
  if (url.pathname.startsWith('/api/api/')) {
    url.pathname = url.pathname.replace(/^\/api\/api\//, '/api/');
  }

  // Chuẩn hóa: Loại bỏ trailing slash nếu pathname dài hơn 1 ký tự
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.replace(/\/+$/, '');
  }

  // An toàn Logging: Khử ký tự \r\n chống Log Injection (CWE-117), không log Auth Token/PII (CWE-200)
  const safeMethod = (req.method || 'GET').replace(/[\r\n]/g, '');
  const safePath = url.pathname.replace(/[\r\n]/g, '');
  const reqStartTime = Date.now();
  console.log(`[API] ${safeMethod} ${safePath}`);

  req.on('close', () => {
    if (!res.writableEnded) {
      console.warn(`[API] ⚠️ Client đã ngắt kết nối socket sớm: ${safeMethod} ${safePath} (sau ${Date.now() - reqStartTime}ms)`);
    }
  });

  // Helper response
  const sendJson = (statusCode: number, data: unknown, headers: Record<string, string> = {}) => {
    if (res.writableEnded) {
      console.warn(`[API] Cảnh báo: res đã kết thúc, không thể gửi lại sendJson ${statusCode} cho ${safePath}`);
      return;
    }
    console.log(`[API] Trả về response ${statusCode} cho ${safeMethod} ${safePath} (sau ${Date.now() - reqStartTime}ms)`);
    res.writeHead(statusCode, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(data));
  };

  // Helper đọc body (có cache và guard stream chống treo promise)
  let cachedBody: Record<string, unknown> | null = null;
  const readBody = async (): Promise<Record<string, unknown>> => {
    if (cachedBody !== null) return cachedBody;
    return new Promise((resolve) => {
      if (req.readableEnded) {
        console.log(`[API Body] Stream đã kết thúc trước khi đọc body cho ${safePath}`);
        cachedBody = {};
        return resolve({});
      }
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          cachedBody = body ? JSON.parse(body) : {};
          console.log(`[API Body] Đã đọc xong body cho ${safePath} (${body.length} bytes)`);
          resolve(cachedBody || {});
        } catch (err) {
          console.error(`[API Body] Lỗi parse JSON body cho ${safePath}:`, err);
          cachedBody = {};
          resolve({});
        }
      });
      req.on('error', (err) => {
        console.error(`[API Body] Lỗi stream req cho ${safePath}:`, err);
        cachedBody = {};
        resolve({});
      });
    });
  };

  // 1. Healthcheck Endpoint
  if (url.pathname === '/api/health' && req.method === 'GET') {
    const dbHealth = await checkDatabaseHealth();
    sendJson(200, {
      status: 'ok',
      service: 'cardealer-api',
      version: '1.0.0',
      database: dbHealth.ok ? 'connected' : 'disconnected',
      databaseMessage: dbHealth.message,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // 2. Auth Routes
  if (await handleAuthRoutes(req, res, url, readBody, sendJson)) return;

  // 3. Catalog Routes
  if (await handleCatalogRoutes(req, res, url, sendJson)) return;

  // 3.5. Public Lead Routes (POST /api/leads)
  if (await handleLeadRoutes(req, res, url, readBody, sendJson)) return;

  // 3.6. 301 Redirects Lookup Route (GET /api/redirects)
  if (await handleRedirectRoutes(req, res, url, sendJson)) return;

  // 3.7. Posts Management & Inbound Leads (REST CRUD, Preview, Honeypot)
  if (await handlePostRoutes(req, res, url, readBody, sendJson)) return;

  // 3.8. Public Static Pages Lookup (GET /api/public/pages/:slug)
  if (await handlePublicPageRoutes(req, res, url, sendJson)) return;

  // 4. Admin Protected Routes
  if (await handleAdminRoutes(req, res, url, readBody, sendJson)) return;

  // Fallback 404
  sendJson(404, {
    success: false,
    error: { code: 'NOT_FOUND', message: `Route không tồn tại: ${safePath}` },
  });
});

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, '0.0.0.0', async () => {
    console.log(`🚀 [CarDealer API] Server đang chạy tại http://localhost:${PORT}`);
    try {
      const health = await checkDatabaseHealth();
      if (health.ok) {
        console.log('✅ [CarDealer API] Kết nối Database thành công và sẵn sàng phục vụ!');
      } else {
        console.warn('⚠️ [CarDealer API] Không thể kết nối tới Database:', health.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('💥 [CarDealer API] Lỗi kiểm tra kết nối DB:', msg);
    }
    // Luôn khởi động In-Process Auto Post Scheduler (tự động retry nếu DB chưa sẵn sàng lúc boot)
    await autoPostSchedulerService.init({ retryOnFailure: true });
  });

  const handleShutdown = () => {
    console.log('[API] Đang dừng server an toàn...');
    autoPostSchedulerService.stop();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
}

export default server;
