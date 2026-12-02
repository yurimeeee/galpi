import { describe, expect, it } from '@jest/globals';
import { buildMarkdownExport } from '../markdown-export';
import { book, sentence } from './fixtures';

describe('buildMarkdownExport', () => {
  it('groups 갈피 by book in shelf order and sorts them by page', () => {
    const a = book({ title: '첫 책', author: '가', status: 'done', rating: 4, completedAt: '2026.03.01' });
    const b = book({ title: '둘째 책', author: '나' });
    const md = buildMarkdownExport(
      [a, b],
      [
        sentence('2026.02.01', { bookId: b.id, page: 3, quote: '둘째 문장' }),
        sentence('2026.01.02', { bookId: a.id, page: 40, quote: '뒤쪽' }),
        sentence('2026.01.01', { bookId: a.id, page: 12, quote: '앞쪽' }),
      ],
      '2026.12.02',
    );

    expect(md.startsWith('# 나의 갈피\n\n2026.12.02 내보냄 · 책 2권 · 갈피 3개')).toBe(true);
    expect(md.indexOf('## 첫 책')).toBeLessThan(md.indexOf('## 둘째 책'));
    expect(md.indexOf('> 앞쪽')).toBeLessThan(md.indexOf('> 뒤쪽'));
    expect(md).toContain('가 · 완독 2026.03.01 · ★ 4');
    expect(md).toContain('p.12 · 2026.01.01');
  });

  it('keeps multi-line quotes inside the blockquote and adds memo, tags and favorite', () => {
    const a = book();
    const md = buildMarkdownExport(
      [a],
      [sentence('2026.01.01', { bookId: a.id, quote: '첫 줄\n둘째 줄', memo: '메모', tags: ['위로 문장'], favorite: true })],
      '2026.12.02',
    );
    expect(md).toContain('> 첫 줄\n> 둘째 줄');
    expect(md).toContain('p.1 · 2026.01.01 · ★ · #위로_문장\n\n메모');
  });

  it('skips books without 갈피', () => {
    const a = book({ title: '빈 책' });
    const b = book({ title: '있는 책' });
    const md = buildMarkdownExport([a, b], [sentence('2026.01.01', { bookId: b.id })], '2026.12.02');
    expect(md).not.toContain('빈 책');
    expect(md).toContain('책 1권 · 갈피 1개');
  });
});
