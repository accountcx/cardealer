import { eq } from 'drizzle-orm';
import { db } from '../client';
import { posts } from '../schema/posts';
import { carArticles } from '../schema/car_articles';
import { staticPages } from '../schema/static-pages';
import { cars } from '../schema/cars';

// 🧠 Mental Model: Thay một số điện thoại cũ bằng số mới trong NỘI DUNG bài viết (posts, bài đánh giá xe, trang tĩnh).
// - Mặc định DRY-RUN: chỉ liệt kê đúng từng chỗ sẽ đổi. Phải truyền --apply mới ghi vào DB.
// - Chỉ thay đúng chuỗi số cũ (kể cả dạng có dấu chấm/khoảng trắng), không đụng phần nội dung khác.
// - Không đụng system_settings và users: hai nơi đó admin tự sửa trong trang quản trị.
//
// Cách dùng:
//   pnpm --filter @cardealer/database exec tsx src/scripts/replace-contact-number.ts --from 0942398688 --to 0931367767
//   ... thêm --apply sau khi đã xem danh sách và đã chạy backup-admin-data.ts

interface Match {
  path: string;
  before: string;
  after: string;
}

function readArg(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const digits = (index === -1 ? '' : process.argv[index + 1] || '').replace(/\D/g, '');
  if (!/^0\d{9}$/.test(digits)) {
    throw new Error(`Cần --${name} là số điện thoại 10 chữ số, vd --${name} 0931367767`);
  }
  return digits;
}

/** Khớp 0942398688, 0942.398.688, 0942 398 688; không khớp khi nằm trong một dãy số dài hơn. */
function buildPhonePattern(digits: string): RegExp {
  const parts = [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)];
  return new RegExp(`(?<!\\d)${parts[0]}([. ]?)${parts[1]}([. ]?)${parts[2]}(?!\\d)`, 'g');
}

function replaceDeep(value: unknown, pattern: RegExp, to: string, path: string, matches: Match[]): unknown {
  if (typeof value === 'string') {
    const next = value.replace(
      pattern,
      (_full, sep1: string, sep2: string) => `${to.slice(0, 4)}${sep1}${to.slice(4, 7)}${sep2}${to.slice(7)}`
    );
    if (next !== value) matches.push({ path, before: value, after: next });
    return next;
  }
  if (Array.isArray(value)) {
    return value.map((item, i) => replaceDeep(item, pattern, to, `${path}[${i}]`, matches));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replaceDeep(item, pattern, to, path ? `${path}.${key}` : key, matches),
      ])
    );
  }
  return value;
}

const shorten = (text: string) => (text.length > 90 ? `${text.slice(0, 90)}…` : text);

async function main() {
  const from = readArg('from');
  const to = readArg('to');
  const apply = process.argv.includes('--apply');
  const pattern = buildPhonePattern(from);
  console.log(`🔧 Thay ${from} → ${to} | ${apply ? 'APPLY (ghi vào DB)' : 'DRY-RUN (chỉ xem trước)'}\n`);

  const [allPosts, allArticles, allPages] = await Promise.all([
    db.select({ id: posts.id, label: posts.slug, content: posts.noiDung }).from(posts),
    db
      .select({ id: carArticles.id, label: cars.slug, content: carArticles.noiDung })
      .from(carArticles)
      .innerJoin(cars, eq(cars.id, carArticles.carId)),
    db.select({ id: staticPages.id, label: staticPages.slug, content: staticPages.content }).from(staticPages),
  ]);

  let documents = 0;
  let replacements = 0;

  // Một transaction duy nhất: hoặc đổi hết, hoặc không đổi gì
  await db.transaction(async (tx) => {
    const process = async (
      kind: string,
      row: { id: string; label: string; content: unknown },
      save: (content: any) => Promise<unknown>
    ) => {
      const matches: Match[] = [];
      const next = replaceDeep(row.content, pattern, to, '', matches);
      if (matches.length === 0) return;
      documents++;
      replacements += matches.length;
      console.log(`📄 [${kind}] ${row.label}`);
      for (const match of matches) {
        console.log(`   ${match.path}\n     - ${shorten(match.before)}\n     + ${shorten(match.after)}`);
      }
      if (apply) await save(next);
    };

    for (const row of allPosts) {
      await process('bài viết', row, (noiDung) => tx.update(posts).set({ noiDung }).where(eq(posts.id, row.id)));
    }
    for (const row of allArticles) {
      await process('đánh giá xe', row, (noiDung) =>
        tx.update(carArticles).set({ noiDung }).where(eq(carArticles.id, row.id))
      );
    }
    for (const row of allPages) {
      await process('trang tĩnh', row, (content) =>
        tx.update(staticPages).set({ content }).where(eq(staticPages.id, row.id))
      );
    }
  });

  console.log(
    `\n${apply ? '✅ Đã ghi' : 'ℹ️  Sẽ đổi'} ${replacements} chỗ trong ${documents} nội dung.` +
      (apply ? '' : ' Chưa ghi gì vào DB; thêm --apply để thực hiện.')
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌', err instanceof Error ? err.message : err);
    process.exit(1);
  });
