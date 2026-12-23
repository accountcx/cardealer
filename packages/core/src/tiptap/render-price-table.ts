import { escapeHtml } from './html-escape';
import {
  resolvePriceTable,
  type NumericPriceRow,
  type OnRoadEstimate,
  type PriceCatalogCar,
  type TextPriceRow,
} from './price-table';

// 🧠 Mental Model: Render khối bảng giá sang HTML string cho bài viết. Phần quyết định "hiện số nào" nằm ở price-table.ts;
// file này chỉ lo trình bày. Mọi chuỗi từ admin đều đi qua escapeHtml.

export interface RenderPriceTableOptions {
  zalo: string;
  catalog?: PriceCatalogCar[];
}

const TH = 'py-3.5 px-4 whitespace-nowrap';
const TD_MONEY = 'py-3.5 px-4 text-right whitespace-nowrap font-mono text-sm align-middle';
const NUMERIC_NOTE =
  '* Giá lăn bánh tạm tính đã bao gồm VAT, lệ phí trước bạ, biển số và phí đường bộ. Giá thực tế có thể giảm sâu hơn tùy chính sách ưu đãi tháng.';

function money(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} ₫`;
}

function moneyOrContact(amount: number): string {
  return amount > 0 ? money(amount) : 'Liên hệ';
}

function discountCell(amount: number): string {
  return amount > 0
    ? `-${money(amount)}`
    : '<span class="text-slate-400 font-normal">Liên hệ</span>';
}

function tableShell(head: string, body: string): string {
  return `
    <div class="overflow-x-auto my-4 rounded-xl border border-slate-200 shadow-sm bg-white">
      <table class="w-full text-sm border-collapse">
        <thead class="bg-slate-50 border-b border-slate-200 text-xs uppercase font-bold text-slate-700">
          <tr>${head}</tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function quoteButton(version: string, zalo: string): string {
  const zaloUrl = zalo.startsWith('http') ? zalo : `https://zalo.me/${zalo}`;
  // JSON.stringify sinh dấu " nên phải escape lần nữa, nếu không thuộc tính onclick="..." bị cắt giữa chừng
  const versionJs = escapeHtml(JSON.stringify(version.slice(0, 100)));
  const zaloJs = escapeHtml(JSON.stringify(zaloUrl));
  return `
    <button
      type="button"
      data-version="${escapeHtml(version)}"
      onclick="(function(){var f=document.getElementById('lead-form')||document.querySelector('[data-role=\\'lead-form\\']')||document.querySelector('form');if(f){f.scrollIntoView({behavior:'smooth',block:'center'});var i=f.querySelector('input[type=\\'tel\\'],input[name=\\'phone\\'],input');if(i){setTimeout(function(){i.focus();i.setAttribute('placeholder','Nhận báo giá ' + ${versionJs} + '...');},400);}}else{window.open(${zaloJs},'_blank');}})()"
      class="inline-flex items-center justify-center px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 rounded-lg shadow-xs hover:shadow transition-all cursor-pointer whitespace-nowrap"
      title="Nhận báo giá lăn bánh chi tiết"
    >
      Báo giá
    </button>`;
}

function renderNumericRows(rows: NumericPriceRow[], zalo: string): string {
  const head = `
    <th class="py-3.5 px-4 text-left w-[36%] min-w-[200px]">Phiên Bản Xe</th>
    <th class="${TH} text-right">Giá Niêm Yết</th>
    <th class="${TH} text-right">Ưu Đãi Đại Lý</th>
    <th class="${TH} text-right">Giá Lăn Bánh Tạm Tính</th>
    <th class="${TH} text-center w-[110px]">Hành Động</th>`;
  const body = rows
    .map(
      (row) => `
        <tr class="border-b border-slate-100 hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-semibold text-slate-900 text-left align-middle">
            <div class="leading-snug">${escapeHtml(row.label)}</div>
          </td>
          <td class="${TD_MONEY} text-slate-600">${moneyOrContact(row.listedPrice)}</td>
          <td class="${TD_MONEY} text-emerald-600 font-semibold">${discountCell(row.discount)}</td>
          <td class="${TD_MONEY} text-blue-700 font-bold">${moneyOrContact(row.rollingPrice)}</td>
          <td class="py-3.5 px-4 text-center whitespace-nowrap align-middle">${quoteButton(row.label, zalo)}</td>
        </tr>`
    )
    .join('');
  return tableShell(head, body);
}

// Cột chi phí đứng ngay sau tên để điện thoại thấy được số tiền mà không cần kéo ngang
function renderTextRows(rows: TextPriceRow[]): string {
  const hasNote = rows.some((row) => row.note);
  const head = `
    <th class="py-3.5 px-4 text-left min-w-[150px]">Hạng Mục</th>
    <th class="${TH} text-left">Chi Phí Tham Khảo</th>
    ${hasNote ? '<th class="py-3.5 px-4 text-left min-w-[180px]">Chi Tiết</th>' : ''}`;
  const body = rows
    .map(
      (row) => `
        <tr class="border-b border-slate-100 hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-semibold text-slate-900 text-left align-middle">${escapeHtml(row.label)}</td>
          <td class="py-3.5 px-4 text-left whitespace-nowrap text-blue-700 font-bold align-middle">${escapeHtml(row.value)}</td>
          ${hasNote ? `<td class="py-3.5 px-4 text-slate-600 text-left align-middle">${escapeHtml(row.note)}</td>` : ''}
        </tr>`
    )
    .join('');
  return tableShell(head, body);
}

function renderOnRoadEstimate(estimate: OnRoadEstimate): string {
  const head = `
    <th class="py-3.5 px-4 text-left min-w-[200px]">Phiên Bản Xe</th>
    <th class="${TH} text-right">Giá Niêm Yết</th>
    <th class="${TH} text-right">Ưu Đãi</th>
    <th class="${TH} text-right">Lăn Bánh TP. Vinh</th>
    <th class="${TH} text-right">Nghệ An (Ngoài Vinh)</th>
    <th class="${TH} text-right">Lăn Bánh Hà Tĩnh</th>`;
  const body = estimate.groups
    .map((group) => {
      const slug = encodeURIComponent(group.carSlug);
      const rows = group.rows
        .map(
          (row) => `
            <tr class="border-b border-slate-100 hover:bg-blue-50/40 transition-colors">
              <td class="py-3 px-4 text-slate-800 text-left align-middle">${escapeHtml(row.label)}</td>
              <td class="${TD_MONEY} text-slate-600">${money(row.listedPrice)}</td>
              <td class="${TD_MONEY} text-emerald-600 font-semibold">${discountCell(row.discount)}</td>
              <td class="${TD_MONEY} text-blue-700 font-bold">${money(row.vinh)}</td>
              <td class="${TD_MONEY} text-blue-700 font-bold">${money(row.ngheAnKhac)}</td>
              <td class="${TD_MONEY} text-blue-700 font-bold">${money(row.haTinh)}</td>
            </tr>`
        )
        .join('');
      return `
        <tr class="bg-slate-50 border-b border-slate-200">
          <th colspan="6" scope="colgroup" class="py-2.5 px-4 text-left font-bold text-slate-900">
            <a href="/gia-lan-banh/${slug}" class="text-blue-700 hover:underline">Giá lăn bánh ${escapeHtml(group.carName)}</a>
          </th>
        </tr>${rows}`;
    })
    .join('');

  const updated = estimate.updatedAt
    ? ` Dữ liệu xe cập nhật ngày ${estimate.updatedAt.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh',
      })}.`
    : '';

  return `
    <h4 class="text-base sm:text-lg font-bold text-slate-900 mt-6">Giá lăn bánh tham khảo từng phiên bản</h4>
    ${tableShell(head, body)}
    <p class="text-xs text-slate-500 mt-2">* Bảng này tính tự động từ giá niêm yết hiện hành, gồm lệ phí trước bạ, biển số, đăng kiểm, phí đường bộ 12 tháng và bảo hiểm TNDS bắt buộc; chưa gồm bảo hiểm thân vỏ, phí dịch vụ đăng ký và chưa trừ ưu đãi.${updated}</p>`;
}

export function renderPriceTableBlock(
  attrs: Record<string, unknown> | undefined,
  { zalo, catalog = [] }: RenderPriceTableOptions
): string {
  const title = typeof attrs?.title === 'string' ? escapeHtml(attrs.title.trim()) : '';
  const table = resolvePriceTable(attrs?.prices, catalog);

  let content = '';
  if (table.kind === 'numeric') {
    content = `${renderNumericRows(table.rows, zalo)}
      <p class="text-xs text-slate-500 mt-2">${NUMERIC_NOTE}</p>`;
  } else if (table.kind === 'text') {
    content = `${renderTextRows(table.rows)}
      ${table.onRoadEstimate ? renderOnRoadEstimate(table.onRoadEstimate) : ''}`;
  }

  // Nhãn "cập nhật mới nhất" chỉ đúng với bảng giá xe, không gắn cho bảng chi phí nhập tay
  const badge =
    table.kind === 'text'
      ? ''
      : `
        <span class="text-xs text-blue-700 font-semibold flex items-center gap-1">
          <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Báo giá cập nhật mới nhất
        </span>`;
  const header = title
    ? `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
        <h3 class="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">${title}</h3>${badge}
      </div>`
    : '';

  return `
    <div class="my-8 not-prose ignore-toc p-4 sm:p-6 rounded-2xl border border-blue-200/80 bg-blue-50/40 shadow-xs" data-toc="ignore">
      ${header}
      ${content}
    </div>`;
}
