import { IncomingMessage, ServerResponse } from 'node:http';
import { db, schema } from '@cardealer/database';
import { eq, inArray, desc } from 'drizzle-orm';
import {
  SiteSettingsSchema,
  NavigationSettingsSchema,
  ContactSettingsSchema,
  FloatingSellerSettingsSchema,
  StickyBarSettingsSchema,
  SlideInBannerSettingsSchema,
  AuthorSettingsSchema,
  FooterSettingsSchema,
  HomepageSettingsSchema,
  CarArticleInputSchema,
} from '@cardealer/types';
import { calculateReadingTimeAndWordCount } from '@cardealer/core';
import { verifyToken, parseCookies } from '../auth';
import { handleUserManagementRoutes } from './admin/users';
import { handleProfileRoutes } from './admin/profile';
import { handleAdminLeadRoutes } from './admin/leads';
import { handleMediaRoutes } from './admin/media';
import { handleAdminPageRoutes } from './admin/pages';
import { handleAdminAiRoutes } from './admin/ai';
import { handleAdminAutoPostRoutes } from './admin/auto-posts';
import { authenticateAdmin, checkPermission } from '../middleware/rbac';

/** Chuỗi rỗng từ form nghĩa là "dùng mặc định", nên lưu NULL thay vì ''. */
function toNullableText(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || null;
}

// 🧠 Mental Model: Tuyến đường Quản trị CMS được bảo vệ (Protected Admin Routes).
// Kiểm tra JWT token từ HttpOnly Cookie hoặc Bearer Header trước khi cho phép thao tác ghi dữ liệu.
// Thực thi toàn bộ thao tác CRUD cho Dòng xe, Bảng màu Master và Bảng màu Phiên bản (SCHEMA.md).

export async function handleAdminRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  readBody: () => Promise<Record<string, unknown>>,
  sendJson: (status: number, data: unknown, headers?: Record<string, string>) => void
): Promise<boolean> {
  // 0. Phân luồng Quản trị Nhân sự (RBAC), Hồ sơ Cá nhân, Khách hàng CRM, Thư Viện Media, Trang Tĩnh & Trợ Lý AI
  if (await handleUserManagementRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleProfileRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleAdminLeadRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleMediaRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleAdminPageRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleAdminAiRoutes(req, res, url, readBody, sendJson)) return true;
  if (await handleAdminAutoPostRoutes(req, res, url, readBody, sendJson)) return true;

  // Middleware guard Zero-Trust cho mọi route /api/admin/* còn lại
  // Xác thực token, kiểm tra trạng thái active và tokenVersion revocation trong DB
  let authUser: import('@cardealer/database').UserRow;
  if (url.pathname.startsWith('/api/admin')) {
    const auth = await authenticateAdmin(req);
    if (auth.error || !auth.user) {
      sendJson(auth.error?.statusCode || 401, {
        success: false,
        error: auth.error || { code: 'UNAUTHORIZED', message: 'Bạn không có quyền truy cập khu vực quản trị' },
      });
      return true;
    }
    authUser = auth.user;
  }

  // 1. GET /api/admin/cars (Danh sách xe quản trị đầy đủ mọi trạng thái: draft, published, archived)
  if (url.pathname === '/api/admin/cars' && req.method === 'GET') {
    if (!checkPermission(authUser!.role, 'cars:read')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xem danh sách dòng xe' } });
      return true;
    }
    const segment = url.searchParams.get('segment');
    try {
      const dbCars = await db.query.cars.findMany({
        orderBy: [desc(schema.cars.isFeatured), schema.cars.sortOrder],
        with: { versions: true },
      });

      const formatted = dbCars.map((c) => {
        const seats = c.versions.map((v) => v.seatCount).filter((s) => typeof s === 'number' && s > 0);
        const minSeat = seats.length > 0 ? Math.min(...seats) : 5;
        const maxSeat = seats.length > 0 ? Math.max(...seats) : 5;
        const seatRange = minSeat === maxSeat ? `${minSeat} chỗ` : `${minSeat} - ${maxSeat} chỗ`;

        return {
          id: c.id,
          tenXe: c.tenXe,
          slug: c.slug,
          anhDaiDienUrl: c.anhDaiDienUrl,
          segment: c.segment,
          fuelType: c.fuelType || null,
          seatRange,
          traTruocTu: c.traTruocTu,
          promotionSummary: c.promotionSummary,
          minPrice: c.versions.length > 0 ? Math.min(...c.versions.map((v) => Number(v.giaKhuyenMai || v.giaNiemYet))) : 0,
          maxPrice: c.versions.length > 0 ? Math.max(...c.versions.map((v) => Number(v.giaNiemYet))) : 0,
          versionCount: c.versions.length,
          status: c.status,
          isFeatured: c.isFeatured,
          sortOrder: c.sortOrder,
          versions: (c.versions || []).map((v) => ({
            id: v.id,
            tenPhienBan: v.tenPhienBan,
            slug: v.slug,
            giaNiemYet: Number(v.giaNiemYet),
            giaKhuyenMai: v.giaKhuyenMai ? Number(v.giaKhuyenMai) : null,
            seatCount: v.seatCount,
            dongCo: v.dongCo,
            hopSo: v.hopSo,
            danDong: v.danDong,
            anhDaiDienUrl: v.anhDaiDienUrl,
            sortOrder: v.sortOrder,
          })),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        };
      });

      sendJson(200, {
        success: true,
        data: segment ? formatted.filter((c) => c.segment === segment) : formatted,
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi truy vấn danh sách xe quản trị';
      sendJson(500, { success: false, error: { code: 'DATABASE_QUERY_ERROR', message: msg } });
      return true;
    }
  }

  // 2. GET /api/admin/cars/:slug (Chi tiết xe quản trị kèm toàn bộ phiên bản và màu sắc)
  if (url.pathname.startsWith('/api/admin/cars/') && !url.pathname.endsWith('/version-colors') && !url.pathname.endsWith('/article') && req.method === 'GET') {
    if (!checkPermission(authUser!.role, 'cars:read')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xem chi tiết dòng xe' } });
      return true;
    }
    const slugOrId = url.pathname.replace('/api/admin/cars/', '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    try {
      const car = await db.query.cars.findFirst({
        where: (t: any, { eq }: any) => (isUuid ? eq(t.id, slugOrId) : eq(t.slug, slugOrId)),
        with: {
          versions: {
            // WHY: Form admin ghi lại sortOrder theo đúng thứ tự nhận được; thiếu orderBy thì mỗi lần Lưu sẽ xáo thứ tự phiên bản.
            orderBy: [schema.carVersions.sortOrder],
            with: {
              versionColors: {
                with: { color: true },
              },
            },
          },
        },
      });

      if (!car) {
        sendJson(404, { success: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy dòng xe' } });
        return true;
      }

      sendJson(200, { success: true, data: car });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi truy vấn chi tiết dòng xe quản trị';
      sendJson(500, { success: false, error: { code: 'DATABASE_QUERY_ERROR', message: msg } });
      return true;
    }
  }

  // 3. POST /api/admin/cars (Tạo mới dòng xe kèm phiên bản với giao dịch Transaction Atomic)
  if (url.pathname === '/api/admin/cars' && req.method === 'POST') {
    if (!checkPermission(authUser!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền tạo dòng xe mới' } });
      return true;
    }
    const body = await readBody();
    try {
      const tenXe = String(body.tenXe || '').trim();
      if (!tenXe) {
        sendJson(400, { success: false, error: { code: 'VALIDATION_ERROR', message: 'Tên dòng xe không được để trống' } });
        return true;
      }

      const slug = String(body.slug || '').trim() || tenXe.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const anhDaiDienUrl = String(body.anhDaiDienUrl || `/images/cars/${slug}.webp`);

      const inserted = await db.transaction(async (tx) => {
        const [newCar] = await tx.insert(schema.cars).values({
          tenXe,
          slug,
          anhDaiDienUrl,
          catalogFileUrl: body.catalogFileUrl ? String(body.catalogFileUrl) : null,
          segment: (body.segment as 'sedan' | 'suv' | 'mpv' | 'hatchback' | 'ev') || 'suv',
          taxRate: body.taxRate ? String(body.taxRate) : '0.10',
          traTruocTu: body.traTruocTu ? Number(body.traTruocTu) : null,
          promotionSummary: body.promotionSummary ? String(body.promotionSummary) : null,
          fuelType: body.fuelType ? String(body.fuelType) : null,
          highlightFeatures: Array.isArray(body.highlightFeatures) ? body.highlightFeatures : [],
          moTaChung: body.moTaChung ? String(body.moTaChung) : null,
          seoTitle: toNullableText(body.seoTitle),
          seoDescription: toNullableText(body.seoDescription),
          isFeatured: Boolean(body.isFeatured),
          status: (body.status as 'draft' | 'published' | 'archived') || 'draft',
          sortOrder: body.sortOrder ? Number(body.sortOrder) : 0,
        }).returning();

        // Nếu có phiên bản gửi kèm khi tạo dòng xe
        if (Array.isArray(body.versions) && body.versions.length > 0) {
          for (const [idx, v] of body.versions.entries()) {
            const vName = String(v.tenPhienBan || `Phiên bản ${idx + 1}`).trim();
            const vSlug = String(v.slug || vName).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
            const isUuid = v.id && typeof v.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.id);
            const versionGallery = Array.isArray(v.boSuuTapAnh) && v.boSuuTapAnh.length > 0
              ? v.boSuuTapAnh
              : (Array.isArray(body.galleryImages) ? body.galleryImages : (Array.isArray(body.boSuuTapAnh) ? body.boSuuTapAnh : []));
            await tx.insert(schema.carVersions).values({
              ...(isUuid ? { id: v.id } : {}),
              carId: newCar.id,
              tenPhienBan: vName,
              slug: vSlug,
              giaNiemYet: Number(v.giaNiemYet || 0),
              giaKhuyenMai: v.giaKhuyenMai ? Number(v.giaKhuyenMai) : null,
              seatCount: Number(v.seatCount || 5),
              dongCo: v.dongCo ? String(v.dongCo) : null,
              hopSo: v.hopSo ? String(v.hopSo) : null,
              danDong: v.danDong ? String(v.danDong) : null,
              boSuuTapAnh: versionGallery,
              sortOrder: idx + 1,
            }).onConflictDoNothing();
          }
        }

        return newCar;
      });

      sendJson(201, { success: true, data: inserted });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi tạo xe mới';
      sendJson(400, { success: false, error: { code: 'INSERT_ERROR', message: msg } });
      return true;
    }
  }

  // 4. PUT /api/admin/cars/:slugOrId (Cập nhật thông tin dòng xe và các phiên bản với Transaction Atomic)
  if (
    url.pathname.startsWith('/api/admin/cars/') &&
    !url.pathname.endsWith('/version-colors') &&
    !url.pathname.endsWith('/article') &&
    req.method === 'PUT'
  ) {
    if (!checkPermission(authUser!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền cập nhật dòng xe' } });
      return true;
    }
    const slugOrId = url.pathname.replace('/api/admin/cars/', '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const body = await readBody();
    try {
      const existing = await db.query.cars.findFirst({
        where: (t: any, { eq }: any) => (isUuid ? eq(t.id, slugOrId) : eq(t.slug, slugOrId)),
      });

      if (!existing) {
        sendJson(404, { success: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy dòng xe để cập nhật' } });
        return true;
      }

      const updateData: Partial<typeof schema.cars.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (body.tenXe !== undefined) updateData.tenXe = String(body.tenXe).trim();
      if (body.slug !== undefined) updateData.slug = String(body.slug).trim();
      if (body.anhDaiDienUrl !== undefined) updateData.anhDaiDienUrl = String(body.anhDaiDienUrl);
      if (body.catalogFileUrl !== undefined) updateData.catalogFileUrl = body.catalogFileUrl ? String(body.catalogFileUrl) : null;
      if (body.segment !== undefined) updateData.segment = body.segment as any;
      if (body.traTruocTu !== undefined) updateData.traTruocTu = body.traTruocTu ? Number(body.traTruocTu) : null;
      if (body.promotionSummary !== undefined) updateData.promotionSummary = body.promotionSummary ? String(body.promotionSummary) : null;
      if (body.fuelType !== undefined) updateData.fuelType = body.fuelType ? String(body.fuelType) : null;
      if (body.highlightFeatures !== undefined) updateData.highlightFeatures = body.highlightFeatures as any;
      if (body.moTaChung !== undefined) updateData.moTaChung = body.moTaChung ? String(body.moTaChung) : null;
      if (body.seoTitle !== undefined) updateData.seoTitle = toNullableText(body.seoTitle);
      if (body.seoDescription !== undefined) updateData.seoDescription = toNullableText(body.seoDescription);
      if (body.isFeatured !== undefined) updateData.isFeatured = Boolean(body.isFeatured);
      if (body.status !== undefined) updateData.status = body.status as any;
      if (body.sortOrder !== undefined) updateData.sortOrder = Number(body.sortOrder);

      const updated = await db.transaction(async (tx) => {
        const [resCar] = await tx
          .update(schema.cars)
          .set(updateData)
          .where(eq(schema.cars.id, existing.id))
          .returning();

        // Cập nhật hoặc bổ sung các phiên bản
        if (Array.isArray(body.versions)) {
          const existingVersions = await tx.select().from(schema.carVersions).where(eq(schema.carVersions.carId, existing.id));
          const existingVersionIds = new Set(existingVersions.map((v) => v.id));

          for (const [idx, v] of body.versions.entries()) {
            const vName = String(v.tenPhienBan || '').trim();
            const vSlug = String(v.slug || vName).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
            const isUuid = v.id && typeof v.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.id);
            const isExisting = isUuid && existingVersionIds.has(v.id);

            const versionGallery = Array.isArray(v.boSuuTapAnh) && v.boSuuTapAnh.length > 0
              ? v.boSuuTapAnh
              : (Array.isArray(body.galleryImages) ? body.galleryImages : (Array.isArray(body.boSuuTapAnh) ? body.boSuuTapAnh : undefined));

            if (isExisting) {
              await tx
                .update(schema.carVersions)
                .set({
                  tenPhienBan: vName,
                  slug: vSlug,
                  giaNiemYet: Number(v.giaNiemYet || 0),
                  giaKhuyenMai: v.giaKhuyenMai ? Number(v.giaKhuyenMai) : null,
                  seatCount: Number(v.seatCount || 5),
                  dongCo: v.dongCo ? String(v.dongCo) : null,
                  hopSo: v.hopSo ? String(v.hopSo) : null,
                  danDong: v.danDong ? String(v.danDong) : null,
                  ...(versionGallery !== undefined ? { boSuuTapAnh: versionGallery } : {}),
                  sortOrder: idx + 1,
                  updatedAt: new Date(),
                })
                .where(eq(schema.carVersions.id, v.id));
            } else {
              await tx.insert(schema.carVersions).values({
                ...(isUuid ? { id: v.id } : {}),
                carId: existing.id,
                tenPhienBan: vName || `Phiên bản ${idx + 1}`,
                slug: vSlug || `ver-${Date.now()}-${idx}`,
                giaNiemYet: Number(v.giaNiemYet || 0),
                giaKhuyenMai: v.giaKhuyenMai ? Number(v.giaKhuyenMai) : null,
                seatCount: Number(v.seatCount || 5),
                dongCo: v.dongCo ? String(v.dongCo) : null,
                hopSo: v.hopSo ? String(v.hopSo) : null,
                danDong: v.danDong ? String(v.danDong) : null,
                ...(versionGallery !== undefined ? { boSuuTapAnh: versionGallery } : {}),
                sortOrder: idx + 1,
              }).onConflictDoNothing();
            }
          }

          // Xóa các phiên bản không còn nằm trong danh sách gửi lên
          const incomingVersionIds = new Set(
            body.versions
              .map((v: any) => v.id)
              .filter((id: any): id is string => typeof id === 'string' && existingVersionIds.has(id))
          );
          const toDeleteVersionIds = existingVersions
            .map((v) => v.id)
            .filter((id) => !incomingVersionIds.has(id));
          if (toDeleteVersionIds.length > 0) {
            await tx.delete(schema.carVersions).where(inArray(schema.carVersions.id, toDeleteVersionIds));
          }
        }

        return resCar;
      });

      sendJson(200, { success: true, data: updated });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi cập nhật dòng xe';
      sendJson(400, { success: false, error: { code: 'UPDATE_ERROR', message: msg } });
      return true;
    }
  }

  // 5. DELETE /api/admin/cars/:id
  if (url.pathname.startsWith('/api/admin/cars/') && req.method === 'DELETE') {
    if (!checkPermission(authUser!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xóa dòng xe' } });
      return true;
    }
    const id = url.pathname.replace('/api/admin/cars/', '');
    try {
      await db.delete(schema.cars).where(eq(schema.cars.id, id));
      sendJson(200, { success: true, id });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi xóa dòng xe';
      sendJson(400, { success: false, error: { code: 'DELETE_ERROR', message: msg } });
      return true;
    }
  }

  // 4.5. GET /api/admin/cars/:slugOrId/article (Lấy bài viết dòng xe)
  if (url.pathname.startsWith('/api/admin/cars/') && url.pathname.endsWith('/article') && req.method === 'GET') {
    if (!checkPermission(authUser!.role, 'cars:read')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xem bài viết dòng xe' } });
      return true;
    }
    const slugOrId = url.pathname.replace('/api/admin/cars/', '').replace('/article', '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    try {
      const car = await db.query.cars.findFirst({
        where: (t: any, { eq }: any) => (isUuid ? eq(t.id, slugOrId) : eq(t.slug, slugOrId)),
      });

      if (!car) {
        sendJson(404, { success: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy dòng xe' } });
        return true;
      }

      const article = await db.query.carArticles.findFirst({
        where: eq(schema.carArticles.carId, car.id),
        with: {
          author: {
            columns: {
              id: true,
              fullName: true,
              role: true,
              avatarUrl: true,
              phone: true,
            },
          },
        },
      });

      sendJson(200, { success: true, data: article || null });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi truy vấn bài viết dòng xe';
      sendJson(500, { success: false, error: { code: 'DATABASE_QUERY_ERROR', message: msg } });
      return true;
    }
  }

  // 4.6. PUT /api/admin/cars/:slugOrId/article (Cập nhật hoặc tạo mới bài viết dòng xe)
  if (url.pathname.startsWith('/api/admin/cars/') && url.pathname.endsWith('/article') && req.method === 'PUT') {
    if (!checkPermission(authUser!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền cập nhật bài viết dòng xe' } });
      return true;
    }
    const slugOrId = url.pathname.replace('/api/admin/cars/', '').replace('/article', '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const body = await readBody();
    try {
      const car = await db.query.cars.findFirst({
        where: (t: any, { eq }: any) => (isUuid ? eq(t.id, slugOrId) : eq(t.slug, slugOrId)),
      });

      if (!car) {
        sendJson(404, { success: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy dòng xe' } });
        return true;
      }

      const parseResult = CarArticleInputSchema.safeParse(body);
      if (!parseResult.success) {
        sendJson(400, {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parseResult.error.issues.map((e) => e.message).join(', '),
            details: parseResult.error.format(),
          },
        });
        return true;
      }

      const data = parseResult.data;

      // 🧠 Publish Gatekeeper: Chặn xuất bản nếu còn ký tự giữ chỗ [...] hoặc [todo]
      if (data.status === 'published') {
        const contentStr = JSON.stringify(data.noiDung).toLowerCase();
        if (contentStr.includes('[...]') || contentStr.includes('[todo]')) {
          sendJson(400, {
            success: false,
            error: {
              code: 'UNFINISHED_CONTENT',
              message: 'Không thể xuất bản bài viết khi nội dung còn chứa ký tự giữ chỗ chưa hoàn thành [...] hoặc [todo]',
            },
          });
          return true;
        }
      }

      const { readingTime, wordCount } = calculateReadingTimeAndWordCount(data.noiDung);
      const auth = await authenticateAdmin(req);
      const authorId = data.authorId || (auth.user ? auth.user.id : null);

      const existingArticle = await db.query.carArticles.findFirst({
        where: eq(schema.carArticles.carId, car.id),
      });

      let customPublishedAt: Date | null = null;
      if (data.publishedAt) {
        customPublishedAt = new Date(data.publishedAt);
      } else if (data.status === 'published' && (!existingArticle || !existingArticle.publishedAt)) {
        customPublishedAt = new Date();
      } else if (existingArticle?.publishedAt) {
        customPublishedAt = existingArticle.publishedAt;
      }

      let savedArticle;
      if (existingArticle) {
        const [updated] = await db
          .update(schema.carArticles)
          .set({
            tieuDe: data.tieuDe,
            tomTat: data.tomTat || null,
            noiDung: data.noiDung,
            status: data.status,
            authorId,
            focusKeyword: data.focusKeyword || null,
            metaTitle: data.metaTitle || null,
            metaDescription: data.metaDescription || null,
            readingTime,
            wordCount,
            publishedAt: customPublishedAt,
            updatedAt: new Date(),
          })
          .where(eq(schema.carArticles.id, existingArticle.id))
          .returning();
        savedArticle = updated;
      } else {
        const [inserted] = await db
          .insert(schema.carArticles)
          .values({
            carId: car.id,
            authorId,
            tieuDe: data.tieuDe,
            tomTat: data.tomTat || null,
            noiDung: data.noiDung,
            status: data.status,
            focusKeyword: data.focusKeyword || null,
            metaTitle: data.metaTitle || null,
            metaDescription: data.metaDescription || null,
            readingTime,
            wordCount,
            publishedAt: customPublishedAt,
          })
          .returning();
        savedArticle = inserted;
      }

      sendJson(200, { success: true, data: savedArticle });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi lưu bài viết dòng xe';
      sendJson(500, { success: false, error: { code: 'SAVE_ERROR', message: msg } });
      return true;
    }
  }

  // 5. GET /api/admin/colors (Lấy danh mục bảng màu Master cho quản trị)
  if (url.pathname === '/api/admin/colors' && req.method === 'GET') {
    if (!checkPermission(authUser!.role, 'cars:read')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xem danh sách màu xe' } });
      return true;
    }
    try {
      const colors = await db.query.colors.findMany({
        orderBy: [desc(schema.colors.createdAt)],
      });
      sendJson(200, { success: true, data: colors });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi truy vấn bảng màu quản trị';
      sendJson(500, { success: false, error: { code: 'DATABASE_QUERY_ERROR', message: msg } });
      return true;
    }
  }

  // 3. POST /api/admin/colors (Tạo mã màu Master)
  if (url.pathname === '/api/admin/colors' && req.method === 'POST') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền tạo mã màu' } });
      return true;
    }

    const body = await readBody();
    try {
      const [inserted] = await db.insert(schema.colors).values({
        tenMau: String(body.tenMau || '').trim(),
        hexCode: String(body.hexCode || '#000000').trim(),
        isTwoTone: Boolean(body.isTwoTone),
        secondaryHexCode: body.secondaryHexCode ? String(body.secondaryHexCode).trim() : null,
        swatchUrl: body.swatchUrl ? String(body.swatchUrl).trim() : null,
      }).returning();

      sendJson(201, { success: true, data: inserted });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi tạo mã màu mới';
      sendJson(400, { success: false, error: { code: 'INSERT_COLOR_ERROR', message: msg } });
      return true;
    }
  }

  // 4. PUT /api/admin/colors/:id (Cập nhật mã màu Master)
  if (url.pathname.startsWith('/api/admin/colors/') && req.method === 'PUT') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền cập nhật mã màu' } });
      return true;
    }

    const id = url.pathname.replace('/api/admin/colors/', '');
    const body = await readBody();
    try {
      const [updated] = await db.update(schema.colors).set({
        tenMau: String(body.tenMau || '').trim(),
        hexCode: String(body.hexCode || '').trim(),
        isTwoTone: Boolean(body.isTwoTone),
        secondaryHexCode: body.secondaryHexCode ? String(body.secondaryHexCode).trim() : null,
        swatchUrl: body.swatchUrl ? String(body.swatchUrl).trim() : null,
      }).where(eq(schema.colors.id, id)).returning();

      sendJson(200, { success: true, data: updated });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi cập nhật mã màu';
      sendJson(400, { success: false, error: { code: 'UPDATE_COLOR_ERROR', message: msg } });
      return true;
    }
  }

  // 5. DELETE /api/admin/colors/:id (Xóa mã màu Master)
  if (url.pathname.startsWith('/api/admin/colors/') && req.method === 'DELETE') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xóa mã màu' } });
      return true;
    }

    const id = url.pathname.replace('/api/admin/colors/', '');
    try {
      await db.delete(schema.colors).where(eq(schema.colors.id, id));
      sendJson(200, { success: true, id });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi xóa mã màu';
      sendJson(400, { success: false, error: { code: 'DELETE_COLOR_ERROR', message: msg } });
      return true;
    }
  }

  // 6. POST /api/admin/cars/:slug/version-colors (Lưu cấu hình màu cho phiên bản xe)
  if (url.pathname.startsWith('/api/admin/cars/') && url.pathname.endsWith('/version-colors') && req.method === 'POST') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'cars:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền gán màu phiên bản xe' } });
      return true;
    }

    const slug = url.pathname.replace('/api/admin/cars/', '').replace('/version-colors', '');
    const body = await readBody();
    const items = (body.items || []) as Array<{
      versionId: string;
      colorId: string;
      anhXeTheoMauUrl?: string;
      isDefault?: boolean;
    }>;

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
    try {
      const car = await db.query.cars.findFirst({
        where: isUuid ? eq(schema.cars.id, slug) : eq(schema.cars.slug, slug),
        with: { versions: true },
      });

      if (!car) {
        sendJson(404, { success: false, error: { code: 'CAR_NOT_FOUND', message: 'Không tìm thấy xe' } });
        return true;
      }

      const versionIds = car.versions.map((v) => v.id);
      const validVersionIds = new Set(versionIds);
      const isUuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      // Lọc các item hợp lệ (versionId thuộc xe này và đúng định dạng UUID)
      const validItems = items.filter(
        (it) =>
          it.versionId &&
          isUuidRegex.test(it.versionId) &&
          validVersionIds.has(it.versionId) &&
          it.colorId &&
          isUuidRegex.test(it.colorId)
      );

      // Thực thi đồng bộ trong transaction nguyên tử chống race condition mất dữ liệu (M-03)
      await db.transaction(async (tx) => {
        if (versionIds.length > 0) {
          // Xóa cấu hình màu cũ của các phiên bản thuộc dòng xe này
          await tx.delete(schema.versionColors).where(inArray(schema.versionColors.versionId, versionIds));
        }

        // Batch insert cấu hình màu mới
        if (validItems.length > 0) {
          await tx.insert(schema.versionColors).values(
            validItems.map((it) => ({
              versionId: it.versionId,
              colorId: it.colorId,
              anhXeTheoMauUrl: it.anhXeTheoMauUrl ? String(it.anhXeTheoMauUrl).trim() : null,
              isDefault: Boolean(it.isDefault),
            }))
          );
        }
      });

      sendJson(200, { success: true, savedCount: validItems.length });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi lưu bảng màu phiên bản';
      sendJson(400, { success: false, error: { code: 'SAVE_VERSION_COLORS_ERROR', message: msg } });
      return true;
    }
  }

  // 7. GET /api/admin/settings hoặc GET /api/admin/settings/:key
  if (url.pathname.startsWith('/api/admin/settings') && req.method === 'GET') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'system:read')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền xem cấu hình hệ thống' } });
      return true;
    }

    const key = url.pathname.replace('/api/admin/settings', '').replace(/^\//, '');

    try {
      if (key) {
        // Lấy riêng 1 key cấu hình
        const row = await db.query.systemSettings.findFirst({
          where: eq(schema.systemSettings.key, key),
        });

        if (!row) {
          // Fallback schema defaults nếu chưa tồn tại
          if (key === 'site_settings') return sendJson(200, { success: true, data: SiteSettingsSchema.parse({}) }), true;
          if (key === 'navigation_settings') return sendJson(200, { success: true, data: NavigationSettingsSchema.parse({}) }), true;
          if (key === 'contact_settings') return sendJson(200, { success: true, data: ContactSettingsSchema.parse({}) }), true;
          if (key === 'floating_seller_settings') return sendJson(200, { success: true, data: FloatingSellerSettingsSchema.parse({}) }), true;
          if (key === 'sticky_bar_settings') return sendJson(200, { success: true, data: StickyBarSettingsSchema.parse({}) }), true;
          if (key === 'author_settings') return sendJson(200, { success: true, data: AuthorSettingsSchema.parse({}) }), true;
          if (key === 'slide_in_banner_settings') return sendJson(200, { success: true, data: SlideInBannerSettingsSchema.parse({}) }), true;
          if (key === 'footer_settings') return sendJson(200, { success: true, data: FooterSettingsSchema.parse({}) }), true;

          sendJson(404, { success: false, error: { code: 'SETTING_NOT_FOUND', message: `Không tìm thấy key "${key}"` } });
          return true;
        }

        sendJson(200, { success: true, data: row.data });
        return true;
      }

      // Không truyền key: trả về toàn bộ map settings cho Admin Dashboard
      const allRows = await db.query.systemSettings.findMany();
      const settingsMap: Record<string, unknown> = {};
      for (const r of allRows) {
        settingsMap[r.key] = r.data;
      }

      // Đảm bảo có sẵn showroom_settings cho Phase 1 admin
      if (!settingsMap.showroom_settings) {
        settingsMap.showroom_settings = {
          showroomName: 'Xe Hyundai Vinh',
          hotlineKinhDoanh: '0981.234.567',
          hotlineDichVu: '0987.654.321',
          zaloNumber: '0981234567',
          email: 'admin@xehyundaivinh.com',
          diaChi: 'Km 3+500 Đại lộ Lê Nin, TP. Vinh, Nghệ An',
          googleMapsUrl: 'https://maps.google.com/?q=Hyundai+Vinh',
          facebookUrl: 'https://facebook.com/hyundaivinh',
          youtubeUrl: 'https://youtube.com/@hyundaivinh',
        };
      }

      sendJson(200, { success: true, data: settingsMap });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi truy vấn cấu hình hệ thống';
      sendJson(500, { success: false, error: { code: 'DATABASE_ERROR', message: msg } });
      return true;
    }
  }

  // 8. PUT /api/admin/settings hoặc PUT /api/admin/settings/:key
  if (url.pathname.startsWith('/api/admin/settings') && req.method === 'PUT') {
    const auth = await authenticateAdmin(req);
    if (auth.error) {
      sendJson(auth.error.statusCode, { success: false, error: auth.error });
      return true;
    }
    if (!checkPermission(auth.user!.role, 'system:write')) {
      sendJson(403, { success: false, error: { code: 'FORBIDDEN', message: 'Bạn không có quyền cập nhật cấu hình hệ thống' } });
      return true;
    }

    const rawKey = url.pathname.replace('/api/admin/settings', '').replace(/^\//, '');
    const key = rawKey || 'showroom_settings';
    const body = await readBody();

    // Validate payload qua Zod Schema tương ứng (R1 & Type-Safety Defense)
    let validatedData = body;
    try {
      if (key === 'site_settings') validatedData = SiteSettingsSchema.parse(body);
      else if (key === 'navigation_settings') validatedData = NavigationSettingsSchema.parse(body);
      else if (key === 'contact_settings') validatedData = ContactSettingsSchema.parse(body);
      else if (key === 'floating_seller_settings') validatedData = FloatingSellerSettingsSchema.parse(body);
      else if (key === 'sticky_bar_settings') validatedData = StickyBarSettingsSchema.parse(body);
      else if (key === 'author_settings') validatedData = AuthorSettingsSchema.parse(body);
      else if (key === 'slide_in_banner_settings') validatedData = SlideInBannerSettingsSchema.parse(body);
      else if (key === 'footer_settings') validatedData = FooterSettingsSchema.parse(body);
      else if (key === 'homepage_settings') validatedData = HomepageSettingsSchema.parse(body);
    } catch (validationErr: unknown) {
      const msg = validationErr instanceof Error ? validationErr.message : 'Dữ liệu cấu hình không hợp lệ';
      sendJson(400, { success: false, error: { code: 'INVALID_SETTINGS_PAYLOAD', message: msg } });
      return true;
    }

    try {
      await db
        .insert(schema.systemSettings)
        .values({
          key,
          data: validatedData,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.systemSettings.key,
          set: {
            data: validatedData,
            updatedAt: new Date(),
          },
        });

      sendJson(200, { success: true, message: `Cập nhật cấu hình "${key}" thành công`, data: validatedData });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi cập nhật cấu hình hệ thống';
      sendJson(500, { success: false, error: { code: 'UPDATE_SETTINGS_ERROR', message: msg } });
      return true;
    }
  }

  return false;
}
