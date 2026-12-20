// SPDX-License-Identifier: GPL-3.0-or-later
// Ngày đặt tên file nhật ký theo giờ máy (giờ Việt Nam), không theo UTC: trước 7:00 sáng không lệch về hôm qua.
import { describe, expect, it } from 'vitest';
import { localDay } from '../apps/server/src/application/backup.ts';

describe('Ngày của file nhật ký máy chủ', () => {
  it('dùng ngày theo giờ máy', () => {
    expect(localDay(new Date(2026, 11, 20, 6, 30))).toBe('20261220');
  });
  it('0:15 sáng ngày đầu năm vẫn là ngày mới (UTC còn là năm cũ)', () => {
    expect(localDay(new Date(2026, 0, 1, 0, 15))).toBe('20260101');
  });
});
