import { db } from '../client';
import { cars } from '../schema/cars';
import { posts } from '../schema/posts';
import { redirects } from '../schema/redirects';
import { systemSettings } from '../schema/system_settings';
import { eq } from 'drizzle-orm';
import { findCarSlugAlias } from '@cardealer/core';

const SEGMENT_SLUGS = new Set(['sedan', 'suv', 'mpv', 'hatchback', 'xe-dien']);
const SEGMENT_MAP: Record<string, string> = {
  sedan: 'sedan',
  suv: 'suv',
  crossover: 'suv',
  mpv: 'mpv',
  hatchback: 'hatchback',
  ev: 'xe-dien',
  electric: 'xe-dien',
  'xe-dien': 'xe-dien',
  'xe điện': 'xe-dien',
};

function normalizeInternalUrl(
  rawUrl: string,
  publishedCars: Array<{ slug: string; status?: string | null }>
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return rawUrl;

  if (/^\/(?:xe\/dong-xe|dong-xe)\/?(?:[?#].*)?$/i.test(trimmed)) {
    return null;
  }

  // Legacy /xe?kieuDang=SUV -> /dong-xe/suv
  const legacySegmentMatch = trimmed.match(/^\/xe\?(?:kieuDang|segment)=([^&#]+)(.*)$/i);
  if (legacySegmentMatch) {
    const mapped = SEGMENT_MAP[decodeURIComponent(legacySegmentMatch[1]).trim().toLowerCase()];
    if (mapped) return `/dong-xe/${mapped}`;
  }

  // /dong-xe/ev hoặc /dong-xe/<carSlug> -> /dong-xe/xe-dien hoặc /xe/<carSlug>
  const dongXeMatch = trimmed.match(/^\/dong-xe\/([^/?#]+)(.*)$/);
  if (dongXeMatch) {
    const slug = dongXeMatch[1].toLowerCase();
    const tail = dongXeMatch[2] || '';
    if (slug === 'ev' || slug === 'electric') {
      return `/dong-xe/xe-dien${tail}`;
    }
    if (SEGMENT_SLUGS.has(slug)) {
      return trimmed;
    }
    const carSlug = findCarSlugAlias(publishedCars, slug);
    return carSlug ? `/xe/${carSlug}${tail}` : null;
  }

  // /xe/santafe hoặc /xe/hyundai-santa-fe -> /xe/santa-fe
  const xeMatch = trimmed.match(/^\/xe\/([^/?#]+)(.*)$/);
  if (xeMatch) {
    const carSlug = findCarSlugAlias(publishedCars, xeMatch[1]);
    return carSlug ? `/xe/${carSlug}${xeMatch[2] || ''}` : null;
  }

  return trimmed;
}

function normalizeTextMarkdownLinks(
  text: string,
  publishedCars: Array<{ slug: string; status?: string | null }>
): { text: string; changed: boolean } {
  let changed = false;
  const next = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (full, anchor, rawUrl) => {
    const normalized = normalizeInternalUrl(String(rawUrl), publishedCars);
    if (normalized === null) {
      changed = true;
      return String(anchor);
    }
    if (normalized !== String(rawUrl).trim()) {
      changed = true;
      return `[${anchor}](${normalized})`;
    }
    return full;
  });
  return { text: next, changed };
}

function walkAndFixTiptapAst(
  node: unknown,
  publishedCars: Array<{ slug: string; status?: string | null }>
): { node: unknown; changed: boolean } {
  if (Array.isArray(node)) {
    let anyChanged = false;
    const mapped = node.map((item) => {
      const res = walkAndFixTiptapAst(item, publishedCars);
      if (res.changed) anyChanged = true;
      return res.node;
    });
    return { node: mapped, changed: anyChanged };
  }

  if (!node || typeof node !== 'object') {
    return { node, changed: false };
  }

  const obj = { ...(node as Record<string, unknown>) };
  let changed = false;

  if (Array.isArray(obj.marks)) {
    const nextMarks: unknown[] = [];
    for (const mark of obj.marks) {
      if (mark && typeof mark === 'object' && (mark as Record<string, unknown>).type === 'link') {
        const mObj = { ...(mark as Record<string, unknown>) };
        const attrs = { ...((mObj.attrs as Record<string, unknown>) || {}) };
        if (typeof attrs.href === 'string') {
          const normalized = normalizeInternalUrl(attrs.href, publishedCars);
          if (normalized === null) {
            changed = true;
            continue; // gỡ bỏ link hỏng, giữ lại text
          }
          if (normalized !== attrs.href) {
            attrs.href = normalized;
            mObj.attrs = attrs;
            changed = true;
          }
        }
        nextMarks.push(mObj);
      } else {
        nextMarks.push(mark);
      }
    }
    if (changed) {
      if (nextMarks.length > 0) {
        obj.marks = nextMarks;
      } else {
        delete obj.marks;
      }
    }
  }

  if (obj.type === 'calloutBlock' && obj.attrs && typeof obj.attrs === 'object') {
    const attrs = { ...(obj.attrs as Record<string, unknown>) };
    if (typeof attrs.content === 'string') {
      const res = normalizeTextMarkdownLinks(attrs.content, publishedCars);
      if (res.changed) {
        attrs.content = res.text;
        obj.attrs = attrs;
        changed = true;
      }
    }
  }

  if (obj.type === 'faqBlock' && obj.attrs && typeof obj.attrs === 'object') {
    const attrs = { ...(obj.attrs as Record<string, unknown>) };
    if (Array.isArray(attrs.questions)) {
      let qChanged = false;
      attrs.questions = attrs.questions.map((q) => {
        if (!q || typeof q !== 'object') return q;
        const qObj = { ...(q as Record<string, unknown>) };
        if (typeof qObj.answer === 'string') {
          const res = normalizeTextMarkdownLinks(qObj.answer, publishedCars);
          if (res.changed) {
            qObj.answer = res.text;
            qChanged = true;
          }
        }
        return qObj;
      });
      if (qChanged) {
        obj.attrs = attrs;
        changed = true;
      }
    }
  }

  if ((obj.type === 'relatedCarBlock' || obj.type === 'priceTableBlock') && obj.attrs && typeof obj.attrs === 'object') {
    const attrs = { ...(obj.attrs as Record<string, unknown>) };
    let rChanged = false;
    for (const key of ['carSlug', 'slug'] as const) {
      if (typeof attrs[key] === 'string' && attrs[key]) {
        const matched = findCarSlugAlias(publishedCars, String(attrs[key]));
        if (matched && matched !== attrs[key]) {
          attrs[key] = matched;
          rChanged = true;
        }
      }
    }
    if (rChanged) {
      obj.attrs = attrs;
      changed = true;
    }
  }

  if ((obj.type === 'ctaButton' || obj.type === 'ctaButtonBlock') && obj.attrs && typeof obj.attrs === 'object') {
    const attrs = { ...(obj.attrs as Record<string, unknown>) };
    if (typeof attrs.customUrl === 'string' && attrs.customUrl.trim()) {
      const normalized = normalizeInternalUrl(attrs.customUrl, publishedCars);
      if (normalized && normalized !== attrs.customUrl) {
        attrs.customUrl = normalized;
        obj.attrs = attrs;
        changed = true;
      }
    }
  }

  if (obj.content !== undefined) {
    const res = walkAndFixTiptapAst(obj.content, publishedCars);
    if (res.changed) {
      obj.content = res.node;
      changed = true;
    }
  }

  return { node: obj, changed };
}

function walkAndFixSettingsLinks(
  val: unknown,
  publishedCars: Array<{ slug: string; status?: string | null }>
): { value: unknown; changed: boolean } {
  if (Array.isArray(val)) {
    let anyChanged = false;
    const mapped = val.map((item) => {
      const res = walkAndFixSettingsLinks(item, publishedCars);
      if (res.changed) anyChanged = true;
      return res.value;
    });
    return { value: mapped, changed: anyChanged };
  }

  if (val && typeof val === 'object') {
    const obj = { ...(val as Record<string, unknown>) };
    let changed = false;
    for (const [k, v] of Object.entries(obj)) {
      if ((k === 'url' || k === 'href') && typeof v === 'string') {
        const normalized = normalizeInternalUrl(v, publishedCars);
        if (normalized && normalized !== v) {
          obj[k] = normalized;
          changed = true;
        }
      } else {
        const res = walkAndFixSettingsLinks(v, publishedCars);
        if (res.changed) {
          obj[k] = res.value;
          changed = true;
        }
      }
    }
    return { value: obj, changed };
  }

  return { value: val, changed: false };
}

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(
    `🔧 [GSC SEO Data Remediation] Mode: ${apply ? 'APPLY (ghi vào DB)' : 'DRY-RUN (chỉ xem trước, truyền --apply để ghi)'}`
  );

  const [allCars, allRedirects, allPosts, allSettings] = await Promise.all([
    db.select({ slug: cars.slug, status: cars.status }).from(cars),
    db.select({ oldPath: redirects.oldPath, newPath: redirects.newPath }).from(redirects),
    db
      .select({
        id: posts.id,
        slug: posts.slug,
        canonicalUrl: posts.canonicalUrl,
        noiDung: posts.noiDung,
      })
      .from(posts),
    db.select().from(systemSettings),
  ]);

  const redirectOldPaths = new Set(
    allRedirects.map((r) => r.oldPath.replace(/\/+$/, '').toLowerCase())
  );

  // 1. Kiểm tra Settings (footer/navigation dùng ?kieuDang=)
  let settingsUpdated = 0;
  for (const row of allSettings) {
    const res = walkAndFixSettingsLinks(row.data, allCars);
    if (res.changed) {
      console.log(`⚙️  [system_settings:${row.key}] Phát hiện link cũ cần chuẩn hóa.`);
      if (apply) {
        await db
          .update(systemSettings)
          .set({ data: res.value })
          .where(eq(systemSettings.key, row.key));
      }
      settingsUpdated++;
    }
  }

  // 2. Kiểm tra Posts (canonical trỏ về redirect cũ + link gãy trong Tiptap AST)
  let postsUpdated = 0;
  for (const post of allPosts) {
    let nextCanonical = post.canonicalUrl;
    let canonicalChanged = false;

    if (post.canonicalUrl && post.canonicalUrl.trim()) {
      try {
        const parsed = new URL(post.canonicalUrl.trim(), 'https://xehyundaivinh.com');
        const canonPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
        if (
          parsed.origin === 'https://xehyundaivinh.com' &&
          (redirectOldPaths.has(canonPath) || canonPath !== `/tin-tuc/${post.slug}`)
        ) {
          if (redirectOldPaths.has(canonPath)) {
            console.log(
              `🔁 [post:${post.slug}] canonicalUrl "${post.canonicalUrl}" trỏ vào path 301 -> reset NULL`
            );
            nextCanonical = null;
            canonicalChanged = true;
          }
        }
      } catch {
        // ignore invalid URL
      }
    }

    const astRes = walkAndFixTiptapAst(post.noiDung, allCars);
    if (astRes.changed) {
      console.log(`🔗 [post:${post.slug}] Đã chuẩn hóa link nội bộ hỏng trong noiDung.`);
    }

    if (canonicalChanged || astRes.changed) {
      if (apply) {
        await db
          .update(posts)
          .set({
            ...(canonicalChanged ? { canonicalUrl: nextCanonical } : {}),
            ...(astRes.changed ? { noiDung: astRes.node } : {}),
          })
          .where(eq(posts.id, post.id));
      }
      postsUpdated++;
    }
  }

  console.log(
    `\n✅ Hoàn tất (${apply ? 'APPLIED' : 'DRY-RUN'}): ${settingsUpdated} settings rows, ${postsUpdated} posts cần cập nhật.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Lỗi khi chạy remediate-gsc-seo-data:', err);
  process.exit(1);
});
