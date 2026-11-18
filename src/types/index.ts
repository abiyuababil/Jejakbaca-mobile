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
}

export interface BookReview {
  id?: string;
  user_id: string;
  book_id: string;
  rating: number;
  review_text?: string | null;
  created_at?: string;
}

export interface Highlight {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  text_content: string;
  color: string;
  note?: string | null;
  created_at: string;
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
