import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { db } from '../client';

// 🧠 Mental Model: Sao lưu & đối chiếu dữ liệu do Admin nhập (CHỈ ĐỌC, không ghi gì vào DB).
// - Chạy không tham số: xuất toàn bộ các bảng nội dung ra backups/admin-data-<thời gian>.json.
// - Chạy --compare <file>: so DB hiện tại với bản sao lưu, liệt kê bản ghi bị thêm/xóa/đổi và đúng cột nào đổi.
// WHY dùng SQL thô: `select *` không phụ thuộc Drizzle schema, nên chạy được cả trước lẫn sau migration thêm cột.
// Không sao lưu users/leads vì đó là dữ liệu cá nhân của khách hàng và không liên quan tới thay đổi SEO.
const TABLES = [
  'system_settings',
  'cars',
  'car_versions',
  'car_articles',
  'posts',
  'categories',
  'static_pages',
  'redirects',
] as const;

// Các cột tự thay đổi khi có khách truy cập (tăng lượt xem kéo theo updated_at). Admin sửa thật thì cột nội dung đã khác.
const VOLATILE_COLUMNS = new Set(['view_count', 'updated_at']);

type Row = Record<string, unknown>;
type Snapshot = Record<string, Row[]>;

async function readSnapshot(): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const table of TABLES) {
    const rows = await db.execute(sql`select * from ${sql.identifier(table)}`);
    // Chuẩn hóa qua JSON để Date/bigint so sánh được với dữ liệu đọc từ file
    snapshot[table] = JSON.parse(JSON.stringify(Array.from(rows as Iterable<Row>)));
  }
  return snapshot;
}

function rowKey(row: Row): string {
  return String(row.id ?? row.key ?? row.slug);
}

function rowLabel(row: Row): string {
  return String(row.slug ?? row.key ?? row.old_path ?? row.id);
}

// jsonb trả về thứ tự key ổn định, nhưng vẫn sắp xếp để phép so sánh không phụ thuộc thứ tự
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Row)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((value as Row)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function compareSnapshots(before: Snapshot, after: Snapshot): number {
  let differences = 0;
  for (const table of TABLES) {
    const beforeMap = new Map((before[table] || []).map((r) => [rowKey(r), r]));
    const afterMap = new Map((after[table] || []).map((r) => [rowKey(r), r]));

    for (const [key, row] of beforeMap) {
      const current = afterMap.get(key);
      if (!current) {
        console.log(`❌ [${table}] MẤT bản ghi: ${rowLabel(row)}`);
        differences++;
        continue;
      }
      // Chỉ so các cột có trong bản sao lưu: cột mới thêm bởi migration không tính là thay đổi dữ liệu
      const changed = Object.keys(row).filter(
        (col) => !VOLATILE_COLUMNS.has(col) && stable(row[col]) !== stable(current[col])
      );
      if (changed.length > 0) {
        console.log(`✏️  [${table}] ${rowLabel(row)} đổi cột: ${changed.join(', ')}`);
        differences++;
      }
    }
    for (const [key, row] of afterMap) {
      if (!beforeMap.has(key)) {
        console.log(`➕ [${table}] bản ghi mới: ${rowLabel(row)}`);
        differences++;
      }
    }
  }
  return differences;
}

async function main() {
  const compareIndex = process.argv.indexOf('--compare');
  const snapshot = await readSnapshot();
  const counts = TABLES.map((t) => `${t}=${snapshot[t].length}`).join(', ');

  if (compareIndex !== -1) {
    const file = process.argv[compareIndex + 1];
    if (!file) throw new Error('Thiếu đường dẫn file sao lưu sau --compare');
    const before = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')) as Snapshot;
    const differences = compareSnapshots(before, snapshot);
    console.log(
      differences === 0
        ? `✅ Dữ liệu admin không thay đổi (${counts})`
        : `⚠️  Có ${differences} khác biệt so với bản sao lưu (${counts})`
    );
    return;
  }

  // Script nằm ở packages/database/src/scripts → gốc monorepo cách 4 cấp
  const outDir = path.resolve(import.meta.dirname, '../../../../backups');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `admin-data-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2));
  console.log(`✅ Đã sao lưu ${counts}\n   → ${outFile}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Lỗi sao lưu/đối chiếu dữ liệu:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
