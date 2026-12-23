export interface Book {
  id: string;
  user_id: string;
  title: string;
  author: string | null;
  description: string | null;
  cover_url: string | null;
  pdf_url: string | null;
  total_pages: number;
  is_favorite: boolean;
  status: 'draft' | 'published';
  created_at: string;
  updated_at: string;
  reading_progress?: ReadingProgress[];
}

export interface ReadingProgress {
  id?: string;
  user_id?: string;
  book_id: string;
  current_page: number;
  total_pages: number;
  status: 'not_started' | 'reading' | 'completed';
  last_read_at?: string | null;
}

export interface PageComment {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  content: string;
  source_text?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface BookReview {
  id?: string;
  user_id: string;
  book_id: string;
  rating: number;
  review_text?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface Highlight {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  text_content: string;
  start_offset?: number;
  end_offset?: number;
  color: HighlightColor | string;
  note?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ReadingSession {
  id?: string;
  user_id: string;
  book_id: string;
  started_at: string;
  ended_at?: string | null;
  duration_seconds: number;
  pages_read: number;
}

export interface ExternalBookResult {
  id: string;
  iaId: string;
  title: string;
  author: string;
  year?: number | string;
  coverUrl: string;
  source: 'Open Library' | 'Internet Archive';
}

export interface DailyStat {
  date: string;
  minutes: number;
  sessions: number;
  pages: number;
}

export interface BookActivityStat {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  minutes: number;
  pages: number;
  sessions: number;
  lastRead: string;
}

export interface ReadingStatsResponse {
  daily: DailyStat[];
  totals: {
    minutes: number;
    sessions: number;
    pages: number;
    averageMinutesPerDay: number;
  };
  wrapped: {
    periodLabel: string;
    topBook: BookActivityStat | null;
    recentActivity: BookActivityStat[];
    archetype: string;
    funFacts: {
      readingAnimal: string;
      pagesPerHour: number;
      bookEquivalent: string;
      currentStreak: number;
      milestone: string;
    };
    stats: {
      totalBooks: number;
      totalMinutes: number;
      totalPages: number;
    };
  };
}

export type EbookTheme = 'dark' | 'sepia' | 'light';
export type EbookFont = 'serif' | 'sans';

export interface ReaderSettings {
  zoom: number;
  isDarkPdf: boolean;
  rotation: number;
  ebookFontSize?: number;
  ebookTheme?: EbookTheme;
  ebookFont?: EbookFont;
}

export interface BookReaderPrefs {
  readingMode: 'page' | 'scroll' | 'ebook';
  scrollGap: number;
  lastScrollPage?: number;
  lastScrollRatio?: number;
}
