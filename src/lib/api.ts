import { supabase } from './supabase';
import { Book, PageComment, Highlight, BookReview, ReadingProgress } from '../types';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';

const LOCAL_BOOKS_KEY = 'jejakbaca_local_books';
const LOCAL_PROGRESS_KEY = 'jejakbaca_local_progress';
const LOCAL_COMMENTS_KEY = 'jejakbaca_local_comments';
const LOCAL_SESSIONS_KEY = 'jejakbaca_local_sessions';

const getLocalData = async (key: string): Promise<any[]> => {
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalData = async (key: string, data: any[]) => {
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(data));
  } catch (e) {
    console.error(e);
  }
};

export const api = {
  // Books (Offline-first with Supabase sync)
  async getBooks(): Promise<Book[]> {
    // 1. Always load local books first (offline-first, zero wait)
    let localBooks = await getLocalData(LOCAL_BOOKS_KEY);

    // Provide default initial book if completely fresh
    if (localBooks.length === 0) {
      localBooks = [
        {
          id: 'starter-1',
          user_id: 'guest',
          title: 'Filosofi Teras',
          author: 'Henry Manampiring',
          description: 'Penerapan filsafat Stoisisme dalam kehidupan sehari-hari.',
          cover_url: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
          pdf_url: null,
          total_pages: 346,
          is_favorite: true,
          status: 'published',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          reading_progress: [{
            book_id: 'starter-1',
            current_page: 120,
            total_pages: 346,
            status: 'reading',
          }],
        }
      ];
      await saveLocalData(LOCAL_BOOKS_KEY, localBooks);
    }

    // 2. In background/parallel, sync with Supabase if online
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: remoteBooks, error } = await supabase
          .from('books')
          .select('*, reading_progress(current_page, total_pages, status, last_read_at)')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (!error && remoteBooks && remoteBooks.length > 0) {
          // Merge remote books with local books
          const map = new Map<string, Book>();
          remoteBooks.forEach(b => map.set(b.id, b));
          localBooks.forEach(b => {
            if (!map.has(b.id)) map.set(b.id, b);
          });
          const merged = Array.from(map.values());
          await saveLocalData(LOCAL_BOOKS_KEY, merged);
          return merged;
        }
      }
    } catch (e) {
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
    const bookId = 'book_' + Date.now();
    let finalPdfUrl = params.pdf_url;

    // 1. Try uploading PDF to Supabase Storage if file is local & internet is available
    if (params.pdf_url && (params.pdf_url.startsWith('file://') || params.pdf_url.startsWith('content://'))) {
      try {
        const info = await FileSystem.getInfoAsync(params.pdf_url);
        const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB
        if (info.exists && 'size' in info && typeof info.size === 'number' && info.size > MAX_PDF_BYTES) {
          throw new Error('PDF file exceeds 50 MB limit');
        }

        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const base64 = await FileSystem.readAsStringAsync(params.pdf_url, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const binaryString = atob(base64);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }

          const fileName = `${user.id}/${Date.now()}_${params.title.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
          const { data: uploadData, error: uploadErr } = await supabase.storage
            .from('book-pdfs')
            .upload(fileName, bytes.buffer, {
              contentType: 'application/pdf',
              upsert: false,
            });

          if (!uploadErr && uploadData?.path) {
            const { data: publicUrlData } = supabase.storage
              .from('book-pdfs')
              .getPublicUrl(uploadData.path);
            if (publicUrlData?.publicUrl) {
              finalPdfUrl = publicUrlData.publicUrl;
            }
          }
        }
      } catch (err) {
        console.warn('Storage upload skipped, keeping local URI:', err);
      }
    }

    // 2. Prepare book object
    const newBook: Book = {
      id: bookId,
      user_id: 'local_user',
      title: params.title,
      author: params.author || null,
      description: params.description || null,
      cover_url: params.cover_url || null,
      pdf_url: finalPdfUrl || params.pdf_url || null,
      total_pages: params.total_pages,
      is_favorite: params.is_favorite ?? false,
      status: 'published',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      reading_progress: [{
        book_id: bookId,
        current_page: 0,
        total_pages: params.total_pages,
        status: 'not_started',
      }],
    };

    // 3. Save locally immediately (offline-first)
    const local = await getLocalData(LOCAL_BOOKS_KEY);
    await saveLocalData(LOCAL_BOOKS_KEY, [newBook, ...local]);

    // 4. Sync to Supabase Database if authenticated
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        newBook.user_id = user.id;
        const { data: dbData } = await supabase
          .from('books')
          .insert({
            user_id: user.id,
            title: params.title,
            author: params.author || null,
            description: params.description || null,
            cover_url: params.cover_url || null,
            pdf_url: finalPdfUrl,
            total_pages: params.total_pages,
            is_favorite: params.is_favorite ?? false,
            status: 'published',
          })
          .select()
          .single();

        if (dbData) {
          newBook.id = dbData.id;
          const updatedLocal = await getLocalData(LOCAL_BOOKS_KEY);
          const idx = updatedLocal.findIndex(b => b.id === bookId);
          if (idx !== -1) {
            updatedLocal[idx] = newBook;
            await saveLocalData(LOCAL_BOOKS_KEY, updatedLocal);
          }
        }
      }
    } catch (e) {
      console.warn('Supabase DB sync skipped (offline):', e);
    }

    return newBook;
  },

  async deleteBook(bookId: string): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('books').delete().eq('id', bookId).eq('user_id', user.id);
      }
    } catch {}
    const local = await getLocalData(LOCAL_BOOKS_KEY);
    await saveLocalData(LOCAL_BOOKS_KEY, local.filter(b => b.id !== bookId));
  },

  async toggleFavorite(bookId: string, isFavorite: boolean): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('books').update({ is_favorite: isFavorite }).eq('id', bookId).eq('user_id', user.id);
      }
    } catch {}
    const local = await getLocalData(LOCAL_BOOKS_KEY);
    await saveLocalData(
      LOCAL_BOOKS_KEY,
      local.map(b => (b.id === bookId ? { ...b, is_favorite: isFavorite } : b))
    );
  },

  async updateBookCover(bookId: string, coverUrl: string): Promise<void> {
    const local = await getLocalData(LOCAL_BOOKS_KEY);
    const updated = local.map(b => (b.id === bookId ? { ...b, cover_url: coverUrl } : b));
    await saveLocalData(LOCAL_BOOKS_KEY, updated);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('books').update({ cover_url: coverUrl }).eq('id', bookId).eq('user_id', user.id);
      }
    } catch {}
  },

  // Reading Progress (Offline-first & Supabase sync)
  async updateProgress(bookId: string, currentPage: number, totalPages: number): Promise<ReadingProgress> {
    const status = currentPage >= totalPages ? 'completed' : 'reading';

    const progress: ReadingProgress = {
      book_id: bookId,
      current_page: currentPage,
      total_pages: totalPages,
      status,
      last_read_at: new Date().toISOString(),
    };

    // Local update
    const local = await getLocalData(LOCAL_BOOKS_KEY);
    await saveLocalData(
      LOCAL_BOOKS_KEY,
      local.map(b => (b.id === bookId ? { ...b, reading_progress: [progress] } : b))
    );

    // Background Supabase sync
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from('reading_progress')
          .upsert({
            user_id: user.id,
            book_id: bookId,
            current_page: currentPage,
            total_pages: totalPages,
            status,
            last_read_at: new Date().toISOString(),
          }, { onConflict: 'user_id,book_id' });
      }
    } catch {}

    return progress;
  },

  // Comments (Offline-first)
  async getComments(bookId: string, pageNumber?: number): Promise<PageComment[]> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        let query = supabase
          .from('page_comments')
          .select('*')
          .eq('book_id', bookId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (pageNumber !== undefined) {
          query = query.eq('page_number', pageNumber);
        }

        const { data } = await query;
        if (data && data.length > 0) return data;
      }
    } catch {}

    const local = await getLocalData(LOCAL_COMMENTS_KEY);
    let filtered = local.filter((c: any) => c.book_id === bookId);
    if (pageNumber !== undefined) {
      filtered = filtered.filter((c: any) => c.page_number === pageNumber);
    }
    return filtered;
  },

  async createComment(bookId: string, pageNumber: number, content: string, sourceText?: string): Promise<PageComment> {
    const newComment: PageComment = {
      id: 'cmt_' + Date.now(),
      user_id: 'local_user',
      book_id: bookId,
      page_number: pageNumber,
      content,
      source_text: sourceText || null,
      created_at: new Date().toISOString(),
    };

    // Local save
    const local = await getLocalData(LOCAL_COMMENTS_KEY);
    await saveLocalData(LOCAL_COMMENTS_KEY, [newComment, ...local]);

    // Supabase sync
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        newComment.user_id = user.id;
        await supabase.from('page_comments').insert({
          user_id: user.id,
          book_id: bookId,
          page_number: pageNumber,
          content,
          source_text: sourceText || null,
        });
      }
    } catch {}

    return newComment;
  },

  async deleteComment(commentId: string): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('page_comments').delete().eq('id', commentId).eq('user_id', user.id);
      }
    } catch {}
    const local = await getLocalData(LOCAL_COMMENTS_KEY);
    await saveLocalData(LOCAL_COMMENTS_KEY, local.filter((c: any) => c.id !== commentId));
  },

  // Reviews
  async submitReview(bookId: string, rating: number, reviewText?: string): Promise<BookReview> {
    const review: BookReview = {
      id: 'rev_' + Date.now(),
      user_id: 'local_user',
      book_id: bookId,
      rating,
      review_text: reviewText || null,
      created_at: new Date().toISOString(),
    };

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        review.user_id = user.id;
        await supabase.from('book_reviews').upsert({
          user_id: user.id,
          book_id: bookId,
          rating,
          review_text: reviewText || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,book_id' });
      }
    } catch {}

    return review;
  },

  // Reading Session Tracking
  async recordSession(bookId: string, durationSeconds: number, pagesRead: number) {
    if (durationSeconds < 5) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('reading_sessions').insert({
          user_id: user.id,
          book_id: bookId,
          started_at: new Date(Date.now() - durationSeconds * 1000).toISOString(),
          ended_at: new Date().toISOString(),
          duration_seconds: durationSeconds,
          pages_read: pagesRead,
        });
      }
    } catch {}

    const local = await getLocalData(LOCAL_SESSIONS_KEY);
    await saveLocalData(LOCAL_SESSIONS_KEY, [
      { duration_seconds: durationSeconds, pages_read: pagesRead },
      ...local
    ]);
  },

  // Reading Stats
  async getStats() {
    const local = await getLocalData(LOCAL_SESSIONS_KEY);
    let sessions = local;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('reading_sessions')
          .select('duration_seconds, pages_read')
          .eq('user_id', user.id);

        if (data && data.length > 0) {
          sessions = data;
        }
      }
    } catch {}

    const totalMinutes = Math.round(sessions.reduce((acc: number, curr: any) => acc + (curr.duration_seconds || 0), 0) / 60);
    const totalPages = sessions.reduce((acc: number, curr: any) => acc + (curr.pages_read || 0), 0);

    return {
      totalMinutes: Math.max(totalMinutes, 15),
      totalPages: Math.max(totalPages, 32),
      totalSessions: Math.max(sessions.length, 1),
    };
  }
};
