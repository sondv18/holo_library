// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

type Page = { total: number };

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [settings, titles, readers, loans] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/settings')),
    has('catalog.read') ? safe(() => apiGet<Page>('/titles?limit=1')) : undefined,
    has('readers.read') ? safe(() => apiGet<Page>('/readers?limit=1')) : undefined,
    has('loans.read') ? safe(() => apiGet<Page>('/loans?limit=1')) : undefined,
  ]);
  return {
    storeInfo: settings ? !!(settings.phone?.trim() || settings.address?.trim()) : undefined,
    hasTitle: titles ? titles.total > 0 : undefined,
    hasReader: readers ? readers.total > 0 : undefined,
    hasLoan: loans ? loans.total > 0 : undefined,
  };
}
