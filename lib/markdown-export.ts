import { STATUS_LABEL, type Book } from './data/books';
import type { Sentence } from './data/sentences';
import { parseDotDate } from './date-utils';

/** Prefixes every line so multi-line quotes and memos stay inside their block. */
function prefixLines(text: string, prefix: string): string {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line ? `${prefix}${line}` : prefix.trimEnd()))
    .join('\n');
}

function byPageThenDate(a: Sentence, b: Sentence): number {
  if (a.page !== b.page) return a.page - b.page;
  return (parseDotDate(a.date)?.getTime() ?? 0) - (parseDotDate(b.date)?.getTime() ?? 0);
}

function bookMeta(book: Book): string {
  const status =
    book.status === 'done' && book.completedAt ? `완독 ${book.completedAt}` : STATUS_LABEL[book.status];
  return book.rating > 0 ? `${status} · ★ ${book.rating}` : status;
}

function sentenceBlock(s: Sentence): string {
  const meta = [`p.${s.page}`, s.date];
  if (s.favorite) meta.push('★');
  if (s.tags?.length) meta.push(s.tags.map((t) => `#${t.replace(/\s+/g, '_')}`).join(' '));
  const lines = [prefixLines(s.quote, '> '), '', meta.join(' · ')];
  if (s.memo?.trim()) lines.push('', prefixLines(s.memo, ''));
  return lines.join('\n');
}

/**
 * A human-readable Markdown export of every 갈피, grouped by book in shelf
 * order — for pasting into Notion/Obsidian, unlike the JSON backup which is
 * only meant to be restored. Books without any 갈피 are left out.
 */
export function buildMarkdownExport(books: Book[], sentences: Sentence[], exportedOn: string): string {
  const byBook = new Map<string, Sentence[]>();
  for (const s of sentences) {
    const list = byBook.get(s.bookId);
    if (list) list.push(s);
    else byBook.set(s.bookId, [s]);
  }

  const sections: string[] = [];
  let count = 0;
  for (const book of books) {
    const list = byBook.get(book.id);
    if (!list?.length) continue;
    count += list.length;
    const header = [`## ${book.title}`, '', `${book.author} · ${bookMeta(book)}`];
    if (book.review?.trim()) header.push('', prefixLines(book.review, ''));
    const body = [...list].sort(byPageThenDate).map(sentenceBlock);
    sections.push([header.join('\n'), ...body].join('\n\n'));
  }

  const intro = `# 나의 갈피\n\n${exportedOn} 내보냄 · 책 ${sections.length}권 · 갈피 ${count}개`;
  return [intro, ...sections].join('\n\n---\n\n') + '\n';
}
