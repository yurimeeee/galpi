import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, listAll, ref, uploadBytes, type StorageReference } from 'firebase/storage';
import { db, storage } from './firebase';
import { todayLabel } from './date-utils';
import { type Book } from './data/books';
import { type Sentence } from './data/sentences';

function booksCol(uid: string) {
  return collection(db, 'users', uid, 'books');
}

function sentencesCol(uid: string) {
  return collection(db, 'users', uid, 'sentences');
}

/**
 * Firestore's set()/update() reject explicit `undefined` field values (unlike
 * a plain omitted key), and the add-sentence form produces `memo: undefined`
 * when left blank — strip those before writing.
 */
function withoutUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

export function subscribeBooks(
  uid: string,
  onChange: (books: Book[]) => void,
  onError?: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    query(booksCol(uid), orderBy('order', 'asc')),
    (snap) => {
      onChange(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Book, 'id'>) })));
    },
    onError,
  );
}

export function subscribeSentences(
  uid: string,
  onChange: (sentences: Sentence[]) => void,
  onError?: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    query(sentencesCol(uid), orderBy('date', 'desc')),
    (snap) => {
      onChange(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sentence, 'id'>) })));
    },
    onError,
  );
}

/**
 * `subscribeBooks` orders by the `order` field, and Firestore's orderBy()
 * silently excludes documents missing that field — so `order` must always
 * be written or the new book would never show up in the library.
 */
export async function addBookDoc(uid: string, book: Omit<Book, 'id'>, order: number): Promise<void> {
  await setDoc(doc(booksCol(uid)), withoutUndefined({ ...book, order }));
}

/**
 * Setting status to 'done' stamps completedAt with today's date so monthly/
 * yearly reports can attribute the book to the period it was actually
 * finished in; moving off 'done' (e.g. back to "읽는 중") clears it.
 */
export async function updateBookDoc(
  uid: string,
  bookId: string,
  patch: Partial<Pick<Book, 'status' | 'rating' | 'totalPages' | 'furthestPage' | 'progress' | 'review'>>,
): Promise<void> {
  const fullPatch: Record<string, unknown> = { ...patch };
  if (patch.status === 'done') {
    fullPatch.completedAt = todayLabel();
  } else if (patch.status) {
    fullPatch.completedAt = deleteField();
  }
  await updateDoc(doc(booksCol(uid), bookId), fullPatch);
}

/**
 * Persists a full manual reordering of the library: writes fresh sequential
 * `order` values (0..n-1) for every id in `orderedBookIds`, in list order.
 */
export async function reorderBooksDoc(uid: string, orderedBookIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  orderedBookIds.forEach((bookId, index) => {
    batch.update(doc(booksCol(uid), bookId), { order: index });
  });
  await batch.commit();
}

/**
 * Deletes a book along with every 갈피 (sentence) written against it —
 * otherwise those sentences would be left dangling, pointing at a bookId
 * that no longer resolves to anything in the library.
 */
export async function deleteBookDoc(uid: string, bookId: string): Promise<void> {
  const orphanedSentences = await getDocs(query(sentencesCol(uid), where('bookId', '==', bookId)));
  const batch = writeBatch(db);
  orphanedSentences.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(booksCol(uid), bookId));
  await batch.commit();
}

/**
 * Re-creates a deleted book and its 갈피 at their original ids — the inverse
 * of deleteBookDoc, powering the "실행취소" snackbar after a book delete.
 */
export async function restoreBookDoc(uid: string, book: Book, sentences: Sentence[]): Promise<void> {
  const { id: bookId, ...bookData } = book;
  const batch = writeBatch(db);
  batch.set(doc(booksCol(uid), bookId), withoutUndefined(bookData));
  sentences.forEach((sentence) => {
    const { id: sentenceId, ...sentenceData } = sentence;
    batch.set(doc(sentencesCol(uid), sentenceId), withoutUndefined(sentenceData));
  });
  await batch.commit();
}

/**
 * Uploads a profile avatar (as a `data:image/jpeg;base64,...` URI) to
 * Firebase Storage and returns its public download URL — mirrors
 * `uploadSentencePhoto`'s fetch()-through-blob approach.
 */
export async function uploadProfilePhoto(uid: string, dataUrl: string): Promise<string> {
  const photoRef = ref(storage, `users/${uid}/profile/${Date.now()}.jpg`);
  const blob = await (await fetch(dataUrl)).blob();
  await uploadBytes(photoRef, blob);
  return getDownloadURL(photoRef);
}

/**
 * Uploads a manually-entered book's cover (as a `data:image/jpeg;base64,...`
 * URI) to Firebase Storage and returns its public download URL — mirrors
 * `uploadSentencePhoto`'s fetch()-through-blob approach.
 */
export async function uploadBookCover(uid: string, dataUrl: string): Promise<string> {
  const coverRef = ref(storage, `users/${uid}/book-covers/${Date.now()}.jpg`);
  const blob = await (await fetch(dataUrl)).blob();
  await uploadBytes(coverRef, blob);
  return getDownloadURL(coverRef);
}

/** Upserts fields on the top-level `users/{uid}` profile document. */
export async function updateUserDoc(
  uid: string,
  patch: { displayName?: string; photoURL?: string | null },
): Promise<void> {
  await setDoc(doc(db, 'users', uid), withoutUndefined(patch), { merge: true });
}

export type NotificationPreferences = {
  dailyReminderEnabled?: boolean;
  dailyReminderTime?: string;
  expoPushToken?: string | null;
  /** "1년 전 오늘의 갈피" reminder — resurfaces a 갈피 saved on this day in a past year. */
  onThisDayEnabled?: boolean;
  /** Evening nudge fired only when today has no activity yet and a streak is still alive. */
  streakRiskReminderEnabled?: boolean;
};

function notificationPreferencesDoc(uid: string) {
  return doc(db, 'users', uid, 'userSettings', 'preferences');
}

export async function getNotificationPreferences(
  uid: string,
): Promise<NotificationPreferences | null> {
  const snap = await getDoc(notificationPreferencesDoc(uid));
  return snap.exists() ? (snap.data() as NotificationPreferences) : null;
}

export async function saveNotificationPreferences(
  uid: string,
  patch: NotificationPreferences,
): Promise<void> {
  await setDoc(notificationPreferencesDoc(uid), withoutUndefined(patch), { merge: true });
}

export type ReadingGoals = {
  dailyMinutes: number;
  monthlyBooks: number;
  yearlyBooks: number;
};

export const DEFAULT_READING_GOALS: ReadingGoals = {
  dailyMinutes: 30,
  monthlyBooks: 3,
  yearlyBooks: 36,
};

function readingGoalsDoc(uid: string) {
  return doc(db, 'users', uid, 'userSettings', 'readingGoals');
}

/** Live — mirrors subscribeBooks/subscribeSentences so every mounted screen sees goal edits immediately instead of only the screen that made them. */
export function subscribeReadingGoals(
  uid: string,
  onChange: (goals: ReadingGoals) => void,
  onError?: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    readingGoalsDoc(uid),
    (snap) => {
      onChange(
        snap.exists()
          ? { ...DEFAULT_READING_GOALS, ...(snap.data() as Partial<ReadingGoals>) }
          : DEFAULT_READING_GOALS,
      );
    },
    onError,
  );
}

export async function saveReadingGoals(uid: string, goals: ReadingGoals): Promise<void> {
  await setDoc(readingGoalsDoc(uid), goals, { merge: true });
}

/** Daily reading-session minutes, keyed by "YYYY.MM.DD" (see todayLabel). Powers the "오늘의 독서" goal on the reading-goal screen. */
function readingLogDoc(uid: string) {
  return doc(db, 'users', uid, 'userSettings', 'readingLog');
}

/** Live — a reading-timer session logged from any screen shows up immediately everywhere readingLog is read (today's progress card, streak-risk reminder, year review), not just on next relaunch. */
export function subscribeReadingLog(
  uid: string,
  onChange: (log: Record<string, number>) => void,
  onError?: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    readingLogDoc(uid),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as Record<string, number>) : {});
    },
    onError,
  );
}

export async function logReadingMinutes(uid: string, minutes: number): Promise<void> {
  if (minutes <= 0) return;
  await setDoc(readingLogDoc(uid), { [todayLabel()]: increment(minutes) }, { merge: true });
}

/**
 * Uploads a page photo (as a `data:image/jpeg;base64,...` URI) to Firebase
 * Storage and returns its public download URL, for embedding in a Sentence.
 *
 * React Native's Blob polyfill can't construct a blob directly from raw
 * bytes/base64 (uploadString/uploadBytes with a Uint8Array throws "Creating
 * blobs from 'ArrayBuffer' and 'ArrayBufferView' are not supported"), but it
 * *can* produce one via fetch() — so route the data URL through fetch first.
 */
export async function uploadSentencePhoto(uid: string, dataUrl: string): Promise<string> {
  const photoRef = ref(storage, `users/${uid}/sentence-photos/${Date.now()}.jpg`);
  const blob = await (await fetch(dataUrl)).blob();
  await uploadBytes(photoRef, blob);
  return getDownloadURL(photoRef);
}

/**
 * `progress` only ever tracks forward: the furthest page a saved 갈피 has
 * referenced, as a % of totalPages. It doesn't recompute from scratch (that
 * would mean scanning every sentence for the book on each write) and doesn't
 * regress on edit-down or delete — "how far you've read" shouldn't drop just
 * because a note was edited or removed.
 */
function furthestPagePatch(book: Book | undefined, page: number): Record<string, unknown> {
  if (!book?.totalPages) return {};
  const furthestPage = Math.max(book.furthestPage ?? 0, page);
  return {
    furthestPage,
    progress: Math.min(100, Math.round((furthestPage / book.totalPages) * 100)),
  };
}

export async function addSentenceDoc(
  uid: string,
  sentence: Omit<Sentence, 'id' | 'date' | 'hour'>,
): Promise<void> {
  const bookRef = doc(booksCol(uid), sentence.bookId);
  const sentenceRef = doc(sentencesCol(uid));
  await runTransaction(db, async (tx) => {
    const bookSnap = await tx.get(bookRef);
    const book = bookSnap.exists() ? (bookSnap.data() as Book) : undefined;

    tx.set(sentenceRef, withoutUndefined({ ...sentence, date: todayLabel(), hour: new Date().getHours() }));
    tx.update(bookRef, { galpiCount: increment(1), ...furthestPagePatch(book, sentence.page) });
  });
}

export async function updateSentenceDoc(
  uid: string,
  sentenceId: string,
  changes: { page: number; quote: string; memo?: string; tags?: string[] },
): Promise<void> {
  const sentenceRef = doc(sentencesCol(uid), sentenceId);
  await runTransaction(db, async (tx) => {
    const sentenceSnap = await tx.get(sentenceRef);
    const bookId = sentenceSnap.exists() ? (sentenceSnap.data() as Sentence).bookId : undefined;
    const bookRef = bookId ? doc(booksCol(uid), bookId) : null;
    const bookSnap = bookRef ? await tx.get(bookRef) : null;
    const book = bookSnap?.exists() ? (bookSnap.data() as Book) : undefined;

    tx.update(sentenceRef, {
      page: changes.page,
      quote: changes.quote,
      memo: changes.memo === undefined ? deleteField() : changes.memo,
      tags: !changes.tags || changes.tags.length === 0 ? deleteField() : changes.tags,
    });
    if (bookRef) {
      const patch = furthestPagePatch(book, changes.page);
      if (Object.keys(patch).length > 0) tx.update(bookRef, patch);
    }
  });
}

export async function setSentenceFavoriteDoc(
  uid: string,
  sentenceId: string,
  favorite: boolean,
): Promise<void> {
  await updateDoc(doc(sentencesCol(uid), sentenceId), favorite ? { favorite: true } : { favorite: deleteField() });
}

/**
 * Deletes a sentence and decrements the parent book's galpiCount to match —
 * the inverse of the increment addSentenceDoc performs on create.
 */
export async function deleteSentenceDoc(uid: string, sentence: Sentence): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(sentencesCol(uid), sentence.id));
  batch.update(doc(booksCol(uid), sentence.bookId), { galpiCount: increment(-1) });
  await batch.commit();
}

/** 갈피 whose bookId doesn't resolve to any book in the library — e.g. left behind by early builds that deleted books without their sentences. */
export function findOrphanSentences(books: Book[], sentences: Sentence[]): Sentence[] {
  const bookIds = new Set(books.map((b) => b.id));
  return sentences.filter((s) => !bookIds.has(s.bookId));
}

/**
 * Deletes orphaned 갈피. Unlike deleteSentenceDoc there's no parent book to
 * decrement galpiCount on — updating a missing doc would fail the batch.
 */
export async function deleteOrphanSentencesDoc(uid: string, orphans: Sentence[]): Promise<void> {
  for (let i = 0; i < orphans.length; i += 450) {
    const batch = writeBatch(db);
    orphans.slice(i, i + 450).forEach((s) => batch.delete(doc(sentencesCol(uid), s.id)));
    await batch.commit();
  }
}

/**
 * Re-creates a deleted 갈피 at its original id and restores the parent book's
 * galpiCount — the inverse of deleteSentenceDoc, powering the "실행취소"
 * snackbar after a sentence delete.
 */
export async function restoreSentenceDoc(uid: string, sentence: Sentence): Promise<void> {
  const { id: sentenceId, ...sentenceData } = sentence;
  const batch = writeBatch(db);
  batch.set(doc(sentencesCol(uid), sentenceId), withoutUndefined(sentenceData));
  batch.update(doc(booksCol(uid), sentence.bookId), { galpiCount: increment(1) });
  await batch.commit();
}

/**
 * Firestore's client SDK has no recursive/subtree delete, so account
 * deletion enumerates every doc in a collection and removes it in batches
 * (chunked under the 500-op batch limit).
 */
async function deleteAllDocs(col: CollectionReference): Promise<void> {
  const snap = await getDocs(col);
  for (let i = 0; i < snap.docs.length; i += 450) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Deletes every Firestore doc under users/{uid} — books, sentences, the
 * userSettings docs (preferences/readingGoals/readingLog), and the profile
 * doc itself. Must run (along with deleteAllUserFiles) before the Firebase
 * Auth account is deleted, since the security rules that allow this access
 * key off request.auth.uid matching the (soon to be gone) account.
 */
export async function deleteAllUserData(uid: string): Promise<void> {
  await deleteAllDocs(booksCol(uid));
  await deleteAllDocs(sentencesCol(uid));
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'userSettings', 'preferences'));
  batch.delete(doc(db, 'users', uid, 'userSettings', 'readingGoals'));
  batch.delete(doc(db, 'users', uid, 'userSettings', 'readingLog'));
  batch.delete(doc(db, 'users', uid));
  await batch.commit();
}

/** Storage has no recursive delete either — walk a folder and remove every object under it, including nested ones. */
async function deleteStorageFolder(folderRef: StorageReference): Promise<void> {
  const { items, prefixes } = await listAll(folderRef);
  await Promise.all([...items.map((item) => deleteObject(item)), ...prefixes.map(deleteStorageFolder)]);
}

/** Deletes every file under users/{uid} in Storage — profile photo, book covers, sentence/page photos. */
export async function deleteAllUserFiles(uid: string): Promise<void> {
  await deleteStorageFolder(ref(storage, `users/${uid}`));
}

export type BackupPayload = {
  version: 1;
  exportedAt: string;
  books: Book[];
  sentences: Sentence[];
};

/** Bundles the caller's already-loaded books/sentences (from the store) into a portable snapshot — no extra Firestore reads needed. */
export function buildBackupPayload(books: Book[], sentences: Sentence[]): BackupPayload {
  return { version: 1, exportedAt: new Date().toISOString(), books, sentences };
}

/** Throws with a user-facing message if `text` isn't a 갈피 backup this app produced. */
export function parseBackupPayload(text: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('올바른 백업 데이터가 아니에요. 전체 내용을 정확히 붙여넣었는지 확인해주세요.');
  }
  const payload = parsed as Partial<BackupPayload> | null;
  if (!payload || payload.version !== 1 || !Array.isArray(payload.books) || !Array.isArray(payload.sentences)) {
    throw new Error('올바른 갈피 백업 데이터가 아니에요.');
  }
  return payload as BackupPayload;
}

/** Normalizes a book's identity for duplicate detection on import — title + author, trimmed/lowercased. */
function bookSignature(book: Pick<Book, 'title' | 'author'>): string {
  return `${book.title.trim().toLowerCase()} ${book.author.trim().toLowerCase()}`;
}

/** Normalizes a sentence's identity for duplicate detection on import — its (remapped) book + page + quote text. */
function sentenceSignature(sentence: Pick<Sentence, 'bookId' | 'page' | 'quote'>): string {
  return `${sentence.bookId} ${sentence.page} ${sentence.quote.trim().toLowerCase()}`;
}

/**
 * Re-creates the book/sentence in `payload` as brand-new docs under
 * users/{uid}, skipping any that already match an entry in `existing` (by
 * title+author for books, book+page+quote for sentences) so re-importing the
 * same backup — or one that overlaps the current library — doesn't duplicate
 * everything. Old ids in the payload only exist to remap a sentence to its
 * book; they're discarded in favor of freshly generated Firestore ids.
 * Batched in chunks of 450 to stay under Firestore's 500-op batch limit, and
 * books are committed before sentences since the sentence batch needs the
 * real (post-commit) book ids to reference.
 */
export async function importBackupData(
  uid: string,
  payload: BackupPayload,
  existing: { books: Book[]; sentences: Sentence[] },
): Promise<{ books: number; sentences: number; skippedBooks: number; skippedSentences: number }> {
  const existingBookIdBySignature = new Map(existing.books.map((b) => [bookSignature(b), b.id]));
  const existingBookCount = existing.books.length;

  // Maps every payload book id (duplicate or not) to the real Firestore id its sentences should attach
  // to — either a freshly created doc, or the matching existing book when the book itself was a duplicate.
  const idMap = new Map<string, string>();
  let skippedBooks = 0;
  const bookRefs: { ref: ReturnType<typeof doc>; book: Book }[] = [];
  payload.books.forEach((book) => {
    const existingId = existingBookIdBySignature.get(bookSignature(book));
    if (existingId) {
      skippedBooks += 1;
      idMap.set(book.id, existingId);
      return;
    }
    const ref = doc(booksCol(uid));
    idMap.set(book.id, ref.id);
    bookRefs.push({ ref, book });
  });

  for (let i = 0; i < bookRefs.length; i += 450) {
    const batch = writeBatch(db);
    bookRefs.slice(i, i + 450).forEach(({ ref, book }, offset) => {
      const { id: _id, ...rest } = book;
      batch.set(ref, withoutUndefined({ ...rest, order: existingBookCount + i + offset }));
    });
    await batch.commit();
  }

  const existingSentenceSignatures = new Set(existing.sentences.map(sentenceSignature));

  let skippedSentences = 0;
  const importableSentences: { bookId: string; rest: Omit<Sentence, 'id' | 'bookId'> }[] = [];
  payload.sentences.forEach((sentence) => {
    const bookId = idMap.get(sentence.bookId);
    if (!bookId) return;
    const { id: _id, bookId: _oldBookId, ...rest } = sentence;
    if (existingSentenceSignatures.has(sentenceSignature({ bookId, page: sentence.page, quote: sentence.quote }))) {
      skippedSentences += 1;
      return;
    }
    importableSentences.push({ bookId, rest });
  });

  for (let i = 0; i < importableSentences.length; i += 450) {
    const batch = writeBatch(db);
    importableSentences.slice(i, i + 450).forEach(({ bookId, rest }) => {
      batch.set(doc(sentencesCol(uid)), withoutUndefined({ ...rest, bookId }));
    });
    await batch.commit();
  }

  return { books: bookRefs.length, sentences: importableSentences.length, skippedBooks, skippedSentences };
}
