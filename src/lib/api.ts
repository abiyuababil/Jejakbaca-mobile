import { supabase } from './supabase';
import {
  Book,
  PageComment,
  Highlight,
  BookReview,
  ReadingProgress,
  ExternalBookResult,
  ReadingStatsResponse,
  BookActivityStat,
  DailyStat,
  ReaderSettings,
  BookReaderPrefs,
} from '../types';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import { readUriAsBase64 } from './fileUtils';

const CACHE_DIR = `${FileSystem.documentDirectory || ''}jejakbaca_cache/`;

const KEYS = {
  BOOKS: 'books',
  COMMENTS: 'comments',
  HIGHLIGHTS: 'highlights',
  REVIEWS: 'reviews',
  SESSIONS: 'sessions',
  READER_SETTINGS: 'reader_settings',
  BOOK_READER_PREFS: 'book_reader_prefs',
} as const;

const LEGACY_SECURE_KEYS: Record<string, string> = {
  [KEYS.BOOKS]: 'jejakbaca_local_books',
  [KEYS.COMMENTS]: 'jejakbaca_local_comments',
  [KEYS.SESSIONS]: 'jejakbaca_local_sessions',
};

const ensureCacheDir = async () => {
  if (!FileSystem.documentDirectory) return;
  const info = await FileSystem.getInfoAsync(CACHE_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
  }
};

const getLocalJson = async <T>(key: string, fallback: T): Promise<T> => {
  try {
    await ensureCacheDir();
    const filePath = `${CACHE_DIR}${key}.json`;
    const info = await FileSystem.getInfoAsync(filePath);
    if (info.exists) {
      const raw = await FileSystem.readAsStringAsync(filePath);
      return JSON.parse(raw) as T;
    }

    // One-time migration from legacy SecureStore if present
    const legacyKey = LEGACY_SECURE_KEYS[key];
    if (legacyKey) {
      const legacyRaw = await SecureStore.getItemAsync(legacyKey).catch(() => null);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as T;
        await saveLocalJson(key, parsed);
        await SecureStore.deleteItemAsync(legacyKey).catch(() => {});
        return parsed;
      }
    }
  } catch (e) {
    console.warn(`Cache read error (${key}):`, e);
  }
  return fallback;
};

const saveLocalJson = async (key: string, data: any) => {
  try {
    await ensureCacheDir();
    const filePath = `${CACHE_DIR}${key}.json`;
    await FileSystem.writeAsStringAsync(filePath, JSON.stringify(data));
  } catch (e) {
    console.warn(`Cache write error (${key}):`, e);
  }
};

const uploadLocalFileToBucket = async (
  bucket: string,
  localUri: string,
  fileName: string,
  contentType: string,
  maxBytes: number
): Promise<string | null> => {
  try {
    const info = await FileSystem.getInfoAsync(localUri);
    if (info.exists && 'size' in info && typeof info.size === 'number' && info.size > maxBytes) {
      throw new Error(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`);
    }
  } catch (e: any) {
    if (e?.message?.includes('MB limit')) throw e;
  }

  const base64 = await readUriAsBase64(localUri);
  const binaryString = atob(base64);
  if (binaryString.length > maxBytes) {
    throw new Error(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`);
  }
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const { data: uploadData, error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(fileName, bytes.buffer, {
      contentType,
      upsert: false,
    });

  if (uploadErr || !uploadData?.path) {
    return null;
  }

  const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(uploadData.path);
  return publicUrlData?.publicUrl || null;
};

const isLocalUri = (uri?: string | null) =>
  !!uri && (uri.startsWith('file://') || uri.startsWith('content://'));

const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export const api = {
  // ─── Books ───────────────────────────────────────────────────────────
  async getBooks(): Promise<Book[]> {
    let localBooks = await getLocalJson<Book[]>(KEYS.BOOKS, []);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: remoteBooks, error } = await supabase
          .from('books')
          .select('*, reading_progress(current_page, total_pages, status, last_read_at)')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (!error && remoteBooks) {
          // Keep any unsynced local-only books (non-UUID IDs) alongside remote books
          const remoteIds = new Set(remoteBooks.map((b: Book) => b.id));
          const unsyncedLocal = localBooks.filter(
            (b) => !remoteIds.has(b.id) && !isUuid(b.id) && b.id !== 'starter-1'
          );
          const merged = [...unsyncedLocal, ...(remoteBooks as Book[])];
          await saveLocalJson(KEYS.BOOKS, merged);
          return merged;
        }
      } else {
        // Guest Demo Mode: seed starter book only if completely empty
        if (localBooks.length === 0) {
          localBooks = [
            {
              id: 'starter-1',
              user_id: 'guest',
              title: 'Filosofi Teras',
              author: 'Henry Manampiring',
              description: 'Penerapan filsafat Stoisisme dalam kehidupan sehari-hari.',
              cover_url:
                'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
              pdf_url: null,
              total_pages: 346,
              is_favorite: true,
              status: 'published',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              reading_progress: [
                {
                  book_id: 'starter-1',
                  current_page: 120,
                  total_pages: 346,
                  status: 'reading',
                },
              ],
            },
          ];
          await saveLocalJson(KEYS.BOOKS, localBooks);
        }
      }
    } catch {
      // Offline fallback
    }

    return localBooks;
  },

  async createBook(params: {
    title: string;
    author?: string;
    description?: string;
    cover_url?: string | null;
    pdf_url?: string | null;
    total_pages: number;
    is_favorite?: boolean;
  }): Promise<Book> {
    const tempId = 'book_' + Date.now();
    let finalPdfUrl = params.pdf_url || null;
    let finalCoverUrl = params.cover_url || null;

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        if (isLocalUri(params.pdf_url)) {
          const safeName = `${user.id}/${Date.now()}_${params.title.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
          const uploadedPdf = await uploadLocalFileToBucket(
            'book-pdfs',
            params.pdf_url!,
            safeName,
            'application/pdf',
            50 * 1024 * 1024
          );
          if (uploadedPdf) finalPdfUrl = uploadedPdf;
        }

        if (isLocalUri(params.cover_url)) {
          const ext = params.cover_url!.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
          const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
          const safeCoverName = `${user.id}/${Date.now()}_cover.${ext}`;
          const uploadedCover = await uploadLocalFileToBucket(
            'book-covers',
            params.cover_url!,
            safeCoverName,
            mime,
            10 * 1024 * 1024
          );
          if (uploadedCover) finalCoverUrl = uploadedCover;
        }
      }
    } catch (err) {
      console.warn('Storage upload skipped, keeping local URI:', err);
    }

    const newBook: Book = {
      id: tempId,
      user_id: 'local_user',
      title: params.title,
      author: params.author || null,
      description: params.description || null,
      cover_url: finalCoverUrl,
      pdf_url: finalPdfUrl,
      total_pages: params.total_pages,
      is_favorite: params.is_favorite ?? false,
      status: 'published',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      reading_progress: [
        {
          book_id: tempId,
          current_page: 0,
          total_pages: params.total_pages,
          status: 'not_started',
        },
      ],
    };

    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    await saveLocalJson(KEYS.BOOKS, [newBook, ...local]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        newBook.user_id = user.id;
        const { data: dbData } = await supabase
          .from('books')
          .insert({
            user_id: user.id,
            title: params.title,
            author: params.author || null,
            description: params.description || null,
            cover_url: finalCoverUrl,
            pdf_url: finalPdfUrl,
            total_pages: params.total_pages,
            is_favorite: params.is_favorite ?? false,
            status: 'published',
          })
          .select()
          .single();

        if (dbData) {
          newBook.id = dbData.id;
          if (newBook.reading_progress?.[0]) {
            newBook.reading_progress[0].book_id = dbData.id;
          }
          // Keep a local cached copy under the final book ID for instant offline/reader opening
          if (isLocalUri(params.pdf_url) && FileSystem.cacheDirectory) {
            const cachedPdf = `${FileSystem.cacheDirectory}pdf_${dbData.id}.pdf`;
            await FileSystem.copyAsync({ from: params.pdf_url!, to: cachedPdf }).catch(() => {});
          }
          const updatedLocal = await getLocalJson<Book[]>(KEYS.BOOKS, []);
          const idx = updatedLocal.findIndex((b) => b.id === tempId);
          if (idx !== -1) {
            updatedLocal[idx] = newBook;
            await saveLocalJson(KEYS.BOOKS, updatedLocal);
          }
        }
      }
    } catch (e) {
      console.warn('Supabase DB sync skipped (offline):', e);
    }

    return newBook;
  },

  async updateBook(
    bookId: string,
    updates: {
      title?: string;
      author?: string | null;
      description?: string | null;
      cover_url?: string | null;
      pdf_url?: string | null;
      total_pages?: number;
    }
  ): Promise<Book | null> {
    let finalCoverUrl = updates.cover_url;
    let finalPdfUrl = updates.pdf_url;

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        if (isLocalUri(updates.cover_url)) {
          const ext = updates.cover_url!.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
          const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
          const safeCoverName = `${user.id}/${Date.now()}_cover.${ext}`;
          const uploadedCover = await uploadLocalFileToBucket(
            'book-covers',
            updates.cover_url!,
            safeCoverName,
            mime,
            10 * 1024 * 1024
          );
          if (uploadedCover) finalCoverUrl = uploadedCover;
        }

        if (isLocalUri(updates.pdf_url)) {
          const safePdfName = `${user.id}/${Date.now()}_attached.pdf`;
          const uploadedPdf = await uploadLocalFileToBucket(
            'book-pdfs',
            updates.pdf_url!,
            safePdfName,
            'application/pdf',
            50 * 1024 * 1024
          );
          if (uploadedPdf) finalPdfUrl = uploadedPdf;
        }
      }
    } catch (err) {
      console.warn('Update file upload skipped:', err);
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (updates.title !== undefined) patch.title = updates.title;
    if (updates.author !== undefined) patch.author = updates.author;
    if (updates.description !== undefined) patch.description = updates.description;
    if (finalCoverUrl !== undefined) patch.cover_url = finalCoverUrl;
    if (finalPdfUrl !== undefined) patch.pdf_url = finalPdfUrl;
    if (updates.total_pages !== undefined) patch.total_pages = updates.total_pages;

    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    let updatedBook: Book | null = null;
    const nextLocal = local.map((b) => {
      if (b.id === bookId) {
        updatedBook = { ...b, ...patch };
        return updatedBook;
      }
      return b;
    });
    await saveLocalJson(KEYS.BOOKS, nextLocal);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        const { data } = await supabase
          .from('books')
          .update(patch)
          .eq('id', bookId)
          .eq('user_id', user.id)
          .select()
          .single();
        if (data) {
          updatedBook = { ...(updatedBook || {}), ...data } as Book;
        }
      }
    } catch (e) {
      console.warn('Supabase updateBook sync failed:', e);
    }

    return updatedBook;
  },

  async deleteBook(bookId: string): Promise<void> {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        // Delete dependent records first (matching web API)
        await supabase.from('reading_progress').delete().eq('book_id', bookId).eq('user_id', user.id);
        await supabase.from('page_comments').delete().eq('book_id', bookId).eq('user_id', user.id);
        await supabase.from('highlights').delete().eq('book_id', bookId).eq('user_id', user.id);
        await supabase.from('books').delete().eq('id', bookId).eq('user_id', user.id);
      }
    } catch {}
    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    await saveLocalJson(
      KEYS.BOOKS,
      local.filter((b) => b.id !== bookId)
    );
  },

  async toggleFavorite(bookId: string, isFavorite: boolean): Promise<void> {
    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    await saveLocalJson(
      KEYS.BOOKS,
      local.map((b) => (b.id === bookId ? { ...b, is_favorite: isFavorite } : b))
    );

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        await supabase
          .from('books')
          .update({ is_favorite: isFavorite })
          .eq('id', bookId)
          .eq('user_id', user.id);
      }
    } catch {}
  },

  async updateBookCover(bookId: string, coverUrl: string): Promise<void> {
    await this.updateBook(bookId, { cover_url: coverUrl });
  },

  // ─── External Book Search & Import (Open Library + Internet Archive) ──
  async searchExternalBooks(query: string): Promise<ExternalBookResult[]> {
    const q = query.trim();
    if (!q) return [];

    const headers = { 'User-Agent': 'JejakBaca-Mobile/1.0' };
    const olFields = 'key,title,author_name,cover_i,first_publish_year,ia';

    const olPromise = fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${olFields}&limit=15`,
      { headers }
    )
      .then((res) => (res.ok ? res.json() : { docs: [] }))
      .catch(() => ({ docs: [] }));

    const iaQuery = `(${q}) AND mediatype:texts AND format:pdf`;
    const iaPromise = fetch(
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(iaQuery)}&fl[]=identifier,title,creator,date&rows=15&output=json`,
      { headers }
    )
      .then((res) => (res.ok ? res.json() : { response: { docs: [] } }))
      .catch(() => ({ response: { docs: [] } }));

    const [olData, iaData] = await Promise.all([olPromise, iaPromise]);
    const merged = new Map<string, ExternalBookResult>();

    (olData.docs || []).forEach((doc: any) => {
      if (doc.ia && doc.ia.length > 0) {
        const iaId = doc.ia[0];
        merged.set(iaId, {
          id: iaId,
          iaId,
          title: doc.title,
          author: doc.author_name?.[0] || 'Unknown Author',
          year: doc.first_publish_year,
          coverUrl: doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
            : `https://archive.org/services/img/${iaId}`,
          source: 'Open Library',
        });
      }
    });

    (iaData.response?.docs || []).forEach((doc: any) => {
      if (doc.identifier && !merged.has(doc.identifier)) {
        const parsedYear = doc.date ? new Date(doc.date).getFullYear() : undefined;
        merged.set(doc.identifier, {
          id: doc.identifier,
          iaId: doc.identifier,
          title: doc.title,
          author: Array.isArray(doc.creator)
            ? doc.creator[0]
            : doc.creator || 'Unknown Author',
          year: Number.isFinite(parsedYear) ? parsedYear : undefined,
          coverUrl: `https://archive.org/services/img/${doc.identifier}`,
          source: 'Internet Archive',
        });
      }
    });

    return Array.from(merged.values());
  },

  async importExternalBook(params: {
    iaId: string;
    title: string;
    author: string;
    coverUrl?: string | null;
    forceMetadataOnly?: boolean;
  }): Promise<{ book?: Book; restricted?: boolean; totalPages?: number; message?: string }> {
    const { iaId, title, author, coverUrl, forceMetadataOnly } = params;
    if (!iaId || !/^[a-zA-Z0-9._-]+$/.test(iaId)) {
      throw new Error('Invalid Internet Archive identifier');
    }

    const metaRes = await fetch(`https://archive.org/metadata/${iaId}`);
    if (!metaRes.ok) {
      throw new Error('Could not retrieve metadata from Internet Archive');
    }
    const metadata = await metaRes.json();
    const totalPages = Math.max(1, parseInt(metadata.metadata?.imagecount || '0', 10) || 100);

    if (forceMetadataOnly) {
      const book = await this.createBook({
        title,
        author: author || 'Unknown',
        cover_url: coverUrl || null,
        pdf_url: null,
        total_pages: totalPages,
      });
      return { book };
    }

    const isRestricted =
      metadata.metadata?.['access-restricted-item'] === 'true' ||
      metadata.metadata?.collection?.includes('printdisabled') ||
      metadata.metadata?.collection?.includes('inlibrary');

    const pdfFile = metadata.files?.find(
      (f: any) =>
        typeof f.name === 'string' &&
        f.name.toLowerCase().endsWith('.pdf') &&
        f.format?.toLowerCase().includes('pdf')
    );

    if (!pdfFile || pdfFile.private === 'true' || isRestricted) {
      return {
        restricted: true,
        totalPages,
        message:
          'This book is restricted or has no direct PDF. You can still add it without the PDF for manual progress tracking.',
      };
    }

    const remotePdfUrl = `https://archive.org/download/${iaId}/${encodeURIComponent(pdfFile.name)}`;
    const localPdfPath = `${FileSystem.documentDirectory}ia_${iaId}_${Date.now()}.pdf`;
    const downloadResult = await FileSystem.downloadAsync(remotePdfUrl, localPdfPath);

    if (downloadResult.status !== 200) {
      await FileSystem.deleteAsync(localPdfPath, { idempotent: true }).catch(() => {});
      return {
        restricted: true,
        totalPages,
        message: 'PDF could not be downloaded directly. Add as manual tracking instead?',
      };
    }

    const book = await this.createBook({
      title,
      author: author || 'Unknown',
      cover_url: coverUrl || null,
      pdf_url: localPdfPath,
      total_pages: totalPages,
    });
    return { book };
  },

  // ─── Reading Progress ────────────────────────────────────────────────
  async getProgress(bookId: string): Promise<ReadingProgress | null> {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        const { data, error } = await supabase
          .from('reading_progress')
          .select('*')
          .eq('user_id', user.id)
          .eq('book_id', bookId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && data) {
          return data as ReadingProgress;
        }
      }
    } catch {}

    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    const found = local.find((b) => b.id === bookId);
    return found?.reading_progress?.[0] || null;
  },

  async updateProgress(
    bookId: string,
    currentPage: number,
    totalPages: number
  ): Promise<ReadingProgress> {
    const safeTotal = Math.max(1, totalPages);
    const safePage = Math.max(0, Math.min(currentPage, safeTotal));
    const status: ReadingProgress['status'] =
      safePage >= safeTotal ? 'completed' : safePage > 0 ? 'reading' : 'not_started';
    const now = new Date().toISOString();

    const progress: ReadingProgress = {
      book_id: bookId,
      current_page: safePage,
      total_pages: safeTotal,
      status,
      last_read_at: now,
    };

    const local = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    await saveLocalJson(
      KEYS.BOOKS,
      local.map((b) =>
        b.id === bookId ? { ...b, total_pages: safeTotal, reading_progress: [progress] } : b
      )
    );

    // Sync to Supabase using select -> update/insert (matching web /api/progress,
    // because reading_progress table does not have a UNIQUE(user_id, book_id) constraint)
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        const { data: existing } = await supabase
          .from('reading_progress')
          .select('id, status, completed_at')
          .eq('user_id', user.id)
          .eq('book_id', bookId)
          .limit(1)
          .maybeSingle();

        if (existing?.id) {
          await supabase
            .from('reading_progress')
            .update({
              current_page: safePage,
              total_pages: safeTotal,
              status,
              last_read_at: now,
              updated_at: now,
              completed_at: status === 'completed' ? now : existing.completed_at,
            })
            .eq('id', existing.id);
        } else {
          await supabase.from('reading_progress').insert({
            user_id: user.id,
            book_id: bookId,
            current_page: safePage,
            total_pages: safeTotal,
            status,
            last_read_at: now,
            started_at: now,
            ...(status === 'completed' ? { completed_at: now } : {}),
          });
        }
      }
    } catch (e) {
      console.warn('Supabase updateProgress sync failed:', e);
    }

    return progress;
  },

  // ─── Comments ────────────────────────────────────────────────────────
  async getComments(bookId: string, pageNumber?: number): Promise<PageComment[]> {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        let query = supabase
          .from('page_comments')
          .select('*')
          .eq('book_id', bookId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (pageNumber !== undefined) {
          query = query.eq('page_number', pageNumber);
        }

        const { data, error } = await query;
        if (!error && data) return data as PageComment[];
      }
    } catch {}

    const local = await getLocalJson<PageComment[]>(KEYS.COMMENTS, []);
    let filtered = local.filter((c) => c.book_id === bookId);
    if (pageNumber !== undefined) {
      filtered = filtered.filter((c) => c.page_number === pageNumber);
    }
    return filtered;
  },

  async createComment(
    bookId: string,
    pageNumber: number,
    content: string,
    sourceText?: string
  ): Promise<PageComment> {
    const tempId = 'cmt_' + Date.now();
    const newComment: PageComment = {
      id: tempId,
      user_id: 'local_user',
      book_id: bookId,
      page_number: pageNumber,
      content,
      source_text: sourceText || null,
      created_at: new Date().toISOString(),
    };

    const local = await getLocalJson<PageComment[]>(KEYS.COMMENTS, []);
    await saveLocalJson(KEYS.COMMENTS, [newComment, ...local]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        newComment.user_id = user.id;
        const { data } = await supabase
          .from('page_comments')
          .insert({
            user_id: user.id,
            book_id: bookId,
            page_number: pageNumber,
            content,
            source_text: sourceText || null,
          })
          .select()
          .single();

        if (data) {
          newComment.id = data.id;
          const updated = await getLocalJson<PageComment[]>(KEYS.COMMENTS, []);
          await saveLocalJson(
            KEYS.COMMENTS,
            updated.map((c) => (c.id === tempId ? (data as PageComment) : c))
          );
          return data as PageComment;
        }
      }
    } catch {}

    return newComment;
  },

  async updateComment(commentId: string, content: string): Promise<void> {
    const now = new Date().toISOString();
    const local = await getLocalJson<PageComment[]>(KEYS.COMMENTS, []);
    await saveLocalJson(
      KEYS.COMMENTS,
      local.map((c) => (c.id === commentId ? { ...c, content, updated_at: now } : c))
    );

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(commentId)) {
        await supabase
          .from('page_comments')
          .update({ content, updated_at: now })
          .eq('id', commentId)
          .eq('user_id', user.id);
      }
    } catch {}
  },

  async deleteComment(commentId: string): Promise<void> {
    const local = await getLocalJson<PageComment[]>(KEYS.COMMENTS, []);
    await saveLocalJson(
      KEYS.COMMENTS,
      local.filter((c) => c.id !== commentId)
    );

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(commentId)) {
        await supabase.from('page_comments').delete().eq('id', commentId).eq('user_id', user.id);
      }
    } catch {}
  },

  // ─── Highlights ──────────────────────────────────────────────────────
  async getHighlights(bookId: string, pageNumber?: number): Promise<Highlight[]> {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        let query = supabase
          .from('highlights')
          .select('*')
          .eq('book_id', bookId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (pageNumber !== undefined) {
          query = query.eq('page_number', pageNumber);
        }

        const { data, error } = await query;
        if (!error && data) return data as Highlight[];
      }
    } catch {}

    const local = await getLocalJson<Highlight[]>(KEYS.HIGHLIGHTS, []);
    let filtered = local.filter((h) => h.book_id === bookId);
    if (pageNumber !== undefined) {
      filtered = filtered.filter((h) => h.page_number === pageNumber);
    }
    return filtered;
  },

  async createHighlight(params: {
    bookId: string;
    pageNumber: number;
    textContent: string;
    color?: string;
    note?: string;
  }): Promise<Highlight> {
    const tempId = 'hl_' + Date.now();
    const newHighlight: Highlight = {
      id: tempId,
      user_id: 'local_user',
      book_id: params.bookId,
      page_number: params.pageNumber,
      text_content: params.textContent,
      start_offset: 0,
      end_offset: params.textContent.length,
      color: params.color || 'yellow',
      note: params.note || null,
      created_at: new Date().toISOString(),
    };

    const local = await getLocalJson<Highlight[]>(KEYS.HIGHLIGHTS, []);
    await saveLocalJson(KEYS.HIGHLIGHTS, [newHighlight, ...local]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(params.bookId)) {
        const { data } = await supabase
          .from('highlights')
          .insert({
            user_id: user.id,
            book_id: params.bookId,
            page_number: params.pageNumber,
            text_content: params.textContent,
            start_offset: 0,
            end_offset: params.textContent.length,
            color: params.color || 'yellow',
            note: params.note || null,
          })
          .select()
          .single();

        if (data) {
          const updated = await getLocalJson<Highlight[]>(KEYS.HIGHLIGHTS, []);
          await saveLocalJson(
            KEYS.HIGHLIGHTS,
            updated.map((h) => (h.id === tempId ? (data as Highlight) : h))
          );
          return data as Highlight;
        }
      }
    } catch {}

    return newHighlight;
  },

  async updateHighlight(
    highlightId: string,
    updates: { color?: string; note?: string | null }
  ): Promise<void> {
    const now = new Date().toISOString();
    const local = await getLocalJson<Highlight[]>(KEYS.HIGHLIGHTS, []);
    await saveLocalJson(
      KEYS.HIGHLIGHTS,
      local.map((h) => (h.id === highlightId ? { ...h, ...updates, updated_at: now } : h))
    );

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(highlightId)) {
        await supabase
          .from('highlights')
          .update({ ...updates, updated_at: now })
          .eq('id', highlightId)
          .eq('user_id', user.id);
      }
    } catch {}
  },

  async deleteHighlight(highlightId: string): Promise<void> {
    const local = await getLocalJson<Highlight[]>(KEYS.HIGHLIGHTS, []);
    await saveLocalJson(
      KEYS.HIGHLIGHTS,
      local.filter((h) => h.id !== highlightId)
    );

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(highlightId)) {
        await supabase.from('highlights').delete().eq('id', highlightId).eq('user_id', user.id);
      }
    } catch {}
  },

  // ─── Reviews ─────────────────────────────────────────────────────────
  async getReview(bookId: string): Promise<BookReview | null> {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        const { data } = await supabase
          .from('book_reviews')
          .select('*')
          .eq('book_id', bookId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (data) return data as BookReview;
      }
    } catch {}

    const local = await getLocalJson<BookReview[]>(KEYS.REVIEWS, []);
    return local.find((r) => r.book_id === bookId) || null;
  },

  async submitReview(bookId: string, rating: number, reviewText?: string): Promise<BookReview> {
    const review: BookReview = {
      id: 'rev_' + Date.now(),
      user_id: 'local_user',
      book_id: bookId,
      rating,
      review_text: reviewText || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const local = await getLocalJson<BookReview[]>(KEYS.REVIEWS, []);
    const filtered = local.filter((r) => r.book_id !== bookId);
    await saveLocalJson(KEYS.REVIEWS, [review, ...filtered]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        review.user_id = user.id;
        await supabase.from('book_reviews').upsert(
          {
            user_id: user.id,
            book_id: bookId,
            rating,
            review_text: reviewText || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,book_id' }
        );
      }
    } catch {}

    return review;
  },

  // ─── Reading Sessions & Aggregated Stats (Parity with /api/stats) ────
  async recordSession(bookId: string, durationSeconds: number, pagesRead: number) {
    if (durationSeconds < 5) return;

    const endedAt = new Date().toISOString();
    const startedAt = new Date(Date.now() - durationSeconds * 1000).toISOString();

    const local = await getLocalJson<any[]>(KEYS.SESSIONS, []);
    await saveLocalJson(KEYS.SESSIONS, [
      {
        book_id: bookId,
        started_at: startedAt,
        ended_at: endedAt,
        duration_seconds: durationSeconds,
        pages_read: pagesRead,
      },
      ...local,
    ]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && isUuid(bookId)) {
        await supabase.from('reading_sessions').insert({
          user_id: user.id,
          book_id: bookId,
          started_at: startedAt,
          ended_at: endedAt,
          duration_seconds: durationSeconds,
          pages_read: pagesRead,
        });
      }
    } catch {}
  },

  async getStats(options?: {
    days?: number;
    startDate?: Date;
    endDate?: Date;
  }): Promise<ReadingStatsResponse> {
    const toLocalDateKey = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const endDate = options?.endDate ? new Date(options.endDate) : new Date();
    const days = options?.days ?? 7;
    const startDate = options?.startDate
      ? new Date(options.startDate)
      : new Date(endDate.getTime() - (days - 1) * 86400000);

    // Normalize start/end to full local day boundaries
    const rangeStart = new Date(startDate);
    rangeStart.setHours(0, 0, 0, 0);
    const rangeEnd = new Date(endDate);
    rangeEnd.setHours(23, 59, 59, 999);

    let sessions: any[] = [];
    const localBooks = await getLocalJson<Book[]>(KEYS.BOOKS, []);
    const bookLookup = new Map<string, Book>();
    localBooks.forEach((b) => bookLookup.set(b.id, b));

    let fetchedRemote = false;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        // Also ensure bookLookup has remote books in case cache was cleared
        if (bookLookup.size === 0) {
          const { data: rBooks } = await supabase
            .from('books')
            .select('id, title, author, cover_url')
            .eq('user_id', user.id);
          (rBooks || []).forEach((b: any) => bookLookup.set(b.id, b));
        }

        const { data, error } = await supabase
          .from('reading_sessions')
          .select('*, books(id, title, author, cover_url)')
          .eq('user_id', user.id)
          .gte('started_at', rangeStart.toISOString())
          .lte('started_at', rangeEnd.toISOString())
          .not('ended_at', 'is', null);

        if (!error && data) {
          sessions = data;
          fetchedRemote = true;
        } else {
          // Fallback without relational join in case FK relationship isn't exposed
          const { data: plainData, error: plainErr } = await supabase
            .from('reading_sessions')
            .select('*')
            .eq('user_id', user.id)
            .gte('started_at', rangeStart.toISOString())
            .lte('started_at', rangeEnd.toISOString());

          if (!plainErr && plainData) {
            sessions = plainData;
            fetchedRemote = true;
          }
        }
      }
    } catch {}

    if (!fetchedRemote) {
      const localSessions = await getLocalJson<any[]>(KEYS.SESSIONS, []);
      sessions = localSessions.filter((s) => {
        if (!s.started_at) return false;
        const t = new Date(s.started_at).getTime();
        return t >= rangeStart.getTime() && t <= rangeEnd.getTime();
      });
    }

    // Build daily buckets using LOCAL dates (fixes UTC+7 off-by-one day bug)
    const dailySeconds: Record<string, { date: string; seconds: number; sessions: number; pages: number }> = {};
    const cursor = new Date(rangeStart);
    while (cursor <= rangeEnd) {
      const key = toLocalDateKey(cursor);
      dailySeconds[key] = { date: key, seconds: 0, sessions: 0, pages: 0 };
      cursor.setDate(cursor.getDate() + 1);
    }

    const bookSeconds: Record<
      string,
      {
        id: string;
        title: string;
        author: string;
        coverUrl: string | null;
        seconds: number;
        pages: number;
        sessions: number;
        lastRead: string;
      }
    > = {};

    let nightSessions = 0;
    let morningSessions = 0;
    let afternoonSessions = 0;

    sessions.forEach((session) => {
      const startedAt = new Date(session.started_at || Date.now());
      if (isNaN(startedAt.getTime())) return;
      const dateKey = toLocalDateKey(startedAt);
      const secs = Math.max(0, Number(session.duration_seconds) || 0);
      const pages = Math.max(0, Number(session.pages_read) || 0);

      if (dailySeconds[dateKey]) {
        dailySeconds[dateKey].seconds += secs;
        dailySeconds[dateKey].sessions += 1;
        dailySeconds[dateKey].pages += pages;
      }

      const bookId = session.book_id;
      const bookMeta = session.books || (bookId ? bookLookup.get(bookId) : null);
      if (bookId && bookMeta) {
        if (!bookSeconds[bookId]) {
          bookSeconds[bookId] = {
            id: bookId,
            title: bookMeta.title,
            author: bookMeta.author || 'Unknown Author',
            coverUrl: bookMeta.cover_url || null,
            seconds: 0,
            pages: 0,
            sessions: 0,
            lastRead: session.started_at,
          };
        }
        bookSeconds[bookId].seconds += secs;
        bookSeconds[bookId].pages += pages;
        bookSeconds[bookId].sessions += 1;
        if (new Date(session.started_at) > new Date(bookSeconds[bookId].lastRead)) {
          bookSeconds[bookId].lastRead = session.started_at;
        }
      }

      const hour = startedAt.getHours();
      if (hour >= 22 || hour < 5) nightSessions++;
      else if (hour >= 5 && hour < 12) morningSessions++;
      else afternoonSessions++;
    });

    // Convert accumulated seconds to minutes (prevents short sessions from rounding individually to 0)
    const dailyValues: DailyStat[] = Object.values(dailySeconds)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        minutes: d.seconds > 0 ? Math.max(1, Math.round(d.seconds / 60)) : 0,
        sessions: d.sessions,
        pages: d.pages,
      }));

    const totalSecondsAll = Object.values(dailySeconds).reduce((sum, d) => sum + d.seconds, 0);
    const totalMinutes = totalSecondsAll > 0 ? Math.max(1, Math.round(totalSecondsAll / 60)) : 0;
    const totalSessions = dailyValues.reduce((sum, d) => sum + d.sessions, 0);
    const totalPages = dailyValues.reduce((sum, d) => sum + d.pages, 0);
    const actualDays = Math.max(1, dailyValues.length);

    let archetype = 'The Consistent Reader';
    if (nightSessions > morningSessions && nightSessions > afternoonSessions)
      archetype = 'The Midnight Owl';
    else if (morningSessions > nightSessions && morningSessions > afternoonSessions)
      archetype = 'The Early Bird';
    else if (afternoonSessions > nightSessions && afternoonSessions > morningSessions)
      archetype = 'The Afternoon Voyager';

    const pagesPerHour = totalSecondsAll > 0 ? totalPages / (totalSecondsAll / 3600) : 0;
    let readingAnimal = 'Turtle';
    if (pagesPerHour > 60) readingAnimal = 'Cheetah';
    else if (pagesPerHour > 40) readingAnimal = 'Rabbit';
    else if (pagesPerHour > 20) readingAnimal = 'Deer';

    const bookEquivalent = (totalPages / 180).toFixed(1);

    const sortedDates = dailyValues
      .filter((d) => d.sessions > 0)
      .map((d) => d.date)
      .sort((a, b) => b.localeCompare(a));

    let currentStreak = 0;
    if (sortedDates.length > 0) {
      const todayKey = toLocalDateKey(new Date());
      const yesterdayKey = toLocalDateKey(new Date(Date.now() - 86400000));
      const checkStart =
        sortedDates[0] === todayKey || sortedDates[0] === yesterdayKey ? sortedDates[0] : null;

      if (checkStart) {
        currentStreak = 1;
        const [y, m, d] = checkStart.split('-').map(Number);
        const activeDate = new Date(y, m - 1, d);
        for (let i = 1; i < sortedDates.length; i++) {
          activeDate.setDate(activeDate.getDate() - 1);
          const prevDateStr = toLocalDateKey(activeDate);
          if (sortedDates[i] === prevDateStr) {
            currentStreak++;
          } else {
            break;
          }
        }
      }
    }

    const sortedBooks: BookActivityStat[] = Object.values(bookSeconds)
      .sort((a, b) => b.seconds - a.seconds)
      .map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        coverUrl: b.coverUrl,
        minutes: b.seconds > 0 ? Math.max(1, Math.round(b.seconds / 60)) : 0,
        pages: b.pages,
        sessions: b.sessions,
        lastRead: b.lastRead,
      }));

    const topBook = sortedBooks[0] || null;
    const months = [
      'JANUARY',
      'FEBRUARY',
      'MARCH',
      'APRIL',
      'MAY',
      'JUNE',
      'JULY',
      'AUGUST',
      'SEPTEMBER',
      'OCTOBER',
      'NOVEMBER',
      'DECEMBER',
    ];
    const periodLabel =
      days > 31
        ? `YEAR ${rangeStart.getFullYear()}`
        : `${months[rangeStart.getMonth()]} ${rangeStart.getFullYear()}`;

    const milestone =
      totalPages > 1000
        ? 'The Thousand-Page Titan'
        : totalPages > 500
          ? 'The Half-Marathoner'
          : totalPages > 100
            ? 'The Curious Explorer'
            : 'A Fresh Start';

    return {
      daily: dailyValues,
      totals: {
        minutes: totalMinutes,
        sessions: totalSessions,
        pages: totalPages,
        averageMinutesPerDay: Math.round(totalMinutes / actualDays),
      },
      wrapped: {
        periodLabel,
        topBook,
        recentActivity: sortedBooks.slice(0, 9),
        archetype,
        funFacts: {
          readingAnimal,
          pagesPerHour: Math.round(pagesPerHour),
          bookEquivalent,
          currentStreak,
          milestone,
        },
        stats: {
          totalBooks: sortedBooks.length,
          totalMinutes,
          totalPages,
        },
      },
    };
  },

  // ─── Reader Settings ─────────────────────────────────────────────────
  async getReaderSettings(): Promise<ReaderSettings> {
    return getLocalJson<ReaderSettings>(KEYS.READER_SETTINGS, {
      zoom: 1.5,
      isDarkPdf: false,
      rotation: 0,
      ebookFontSize: 18,
      ebookTheme: 'dark',
      ebookFont: 'serif',
    });
  },

  async saveReaderSettings(settings: ReaderSettings): Promise<void> {
    await saveLocalJson(KEYS.READER_SETTINGS, settings);
  },

  async getBookReaderPrefs(bookId: string): Promise<BookReaderPrefs> {
    const localMap = await getLocalJson<Record<string, BookReaderPrefs>>(KEYS.BOOK_READER_PREFS, {});
    if (localMap[bookId]) {
      return localMap[bookId];
    }

    // Fallback to Supabase user_metadata so prefs & exact scroll position survive cache/data clear
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const remoteMap = (user?.user_metadata?.book_reader_prefs || {}) as Record<
        string,
        BookReaderPrefs
      >;
      if (remoteMap[bookId]) {
        localMap[bookId] = remoteMap[bookId];
        await saveLocalJson(KEYS.BOOK_READER_PREFS, localMap);
        return remoteMap[bookId];
      }
    } catch {}

    return { readingMode: 'page', scrollGap: 6 };
  },

  async saveBookReaderPrefs(bookId: string, prefs: Partial<BookReaderPrefs>): Promise<void> {
    const map = await getLocalJson<Record<string, BookReaderPrefs>>(KEYS.BOOK_READER_PREFS, {});
    const existing = map[bookId] || { readingMode: 'page', scrollGap: 6 };
    const merged: BookReaderPrefs = { ...existing, ...prefs };
    map[bookId] = merged;
    await saveLocalJson(KEYS.BOOK_READER_PREFS, map);

    // Persist to Supabase user_metadata so exact scroll position & mode survive clearing app cache
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const remoteMap = (user.user_metadata?.book_reader_prefs || {}) as Record<
          string,
          BookReaderPrefs
        >;
        await supabase.auth.updateUser({
          data: {
            book_reader_prefs: {
              ...remoteMap,
              [bookId]: merged,
            },
          },
        });
      }
    } catch {}
  },
};
