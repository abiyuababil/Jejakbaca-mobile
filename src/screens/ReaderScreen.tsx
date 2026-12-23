import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Image,
  AppState,
  Switch,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
const AnyWebView = WebView as any;
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { PDFDocument } from 'pdf-lib';
import { Book, EbookTheme, EbookFont } from '../types';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { pickFileAndSavePermanently, readUriAsBase64 } from '../lib/fileUtils';
import { colors, radius, spacing } from '../lib/theme';
import { CommentsModal } from '../components/CommentsModal';
import { HighlightsModal } from '../components/HighlightsModal';
import { ReviewModal } from '../components/ReviewModal';
import { BottomSheet } from '../components/BottomSheet';
import { useDialog } from '../components/AppDialog';
import { Ionicons } from '@expo/vector-icons';

interface ReaderScreenProps {
  book: Book;
  isActive?: boolean;
  onBack: () => void;
}

type FitMode = 'fit-screen' | 'fit-width' | 'custom';
type ReadingMode = 'page' | 'scroll' | 'ebook';

/** Isolated timer so Physical Tracker ticks without ever re-rendering PDFReader */
const SessionTimer: React.FC<{ startTime: number }> = ({ startTime }) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startTime]);

  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return (
    <Text style={styles.timerBadgeText}>
      {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
    </Text>
  );
};

export const ReaderScreen: React.FC<ReaderScreenProps> = ({
  book,
  isActive = true,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const { showDialog } = useDialog();

  const initialPage = Math.max(1, book.reading_progress?.[0]?.current_page || 1);
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [totalPages, setTotalPages] = useState<number>(Math.max(1, book.total_pages || 1));

  // Modals & Floating UI
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [highlightsVisible, setHighlightsVisible] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [isCompletionReview, setIsCompletionReview] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [displayOptionsOpen, setDisplayOptionsOpen] = useState(false);
  const [jumpInputVisible, setJumpInputVisible] = useState(false);
  const [manualPageInput, setManualPageInput] = useState(String(initialPage));

  // Reader settings (readingMode & scrollGap are stored per book)
  const [readingMode, setReadingMode] = useState<ReadingMode>('page');
  const [scrollGap, setScrollGap] = useState<number>(6);
  const [fitMode, setFitMode] = useState<FitMode>('fit-screen');
  const [zoom, setZoom] = useState<number>(1.0);
  const [isDarkPdf, setIsDarkPdf] = useState<boolean>(false);
  const [rotation, setRotation] = useState<number>(0);
  const [ebookFontSize, setEbookFontSize] = useState<number>(18);
  const [ebookTheme, setEbookTheme] = useState<EbookTheme>('dark');
  const [ebookFont, setEbookFont] = useState<EbookFont>('serif');
  const readingModeRef = useRef<ReadingMode>('page');
  const scrollGapRef = useRef<number>(6);
  const savedScrollRatioRef = useRef<number>(0);
  const ebookFontSizeRef = useRef<number>(18);
  const ebookThemeRef = useRef<EbookTheme>('dark');
  const ebookFontRef = useRef<EbookFont>('serif');
  const progressSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // PDF State
  const [pdfSource, setPdfSource] = useState<string | null>(book.pdf_url);
  const [localPdfPath, setLocalPdfPath] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(!!book.pdf_url);
  const [statusText, setStatusText] = useState('Loading document...');
  const [isReadable, setIsReadable] = useState<boolean>(!!book.pdf_url);
  const webViewRef = useRef<WebView>(null);
  const isSending = useRef<boolean>(false);
  const hasLoadedPdf = useRef<boolean>(false);

  // Session Tracking (refs only — zero re-renders during reading)
  const sessionStartRef = useRef<number>(Date.now());
  const startPageRef = useRef<number>(initialPage);
  const currentPageRef = useRef<number>(initialPage);
  const visitedPagesRef = useRef<Set<number>>(new Set([initialPage]));
  const totalPagesRef = useRef<number>(Math.max(1, book.total_pages || 1));
  const sessionRecordedRef = useRef<boolean>(false);
  const reviewShownRef = useRef<boolean>(book.reading_progress?.[0]?.status === 'completed');

  useEffect(() => {
    currentPageRef.current = currentPage;
    visitedPagesRef.current.add(currentPage);
  }, [currentPage]);

  useEffect(() => {
    totalPagesRef.current = totalPages;
  }, [totalPages]);

  // Load global reader settings once (book-specific prefs are loaded inside sendPdfToWebView to avoid double rebuild)
  useEffect(() => {
    api.getReaderSettings().then((s) => {
      setZoom(s.zoom && s.zoom <= 3 ? s.zoom : 1.0);
      setIsDarkPdf(!!s.isDarkPdf);
      setRotation(s.rotation || 0);
      const fs = s.ebookFontSize || 18;
      const et = s.ebookTheme || 'dark';
      const ef = s.ebookFont || 'serif';
      setEbookFontSize(fs);
      setEbookTheme(et);
      setEbookFont(ef);
      ebookFontSizeRef.current = fs;
      ebookThemeRef.current = et;
      ebookFontRef.current = ef;
    });
  }, [book.id]);

  // Flush session & scroll position whenever user navigates back to Home (while staying mounted)
  useEffect(() => {
    if (!isActive) {
      flushSession();
    } else if (sessionRecordedRef.current) {
      sessionStartRef.current = Date.now();
      startPageRef.current = currentPageRef.current;
      visitedPagesRef.current = new Set([currentPageRef.current]);
      sessionRecordedRef.current = false;
    }
  }, [isActive]);

  const flushSession = () => {
    if (readingModeRef.current === 'scroll' || readingModeRef.current === 'ebook') {
      api.saveBookReaderPrefs(book.id, {
        lastScrollPage: currentPageRef.current,
        lastScrollRatio: savedScrollRatioRef.current,
      });
    }
    if (sessionRecordedRef.current) return;
    const durationSeconds = Math.round((Date.now() - sessionStartRef.current) / 1000);
    const visitedDelta = Math.max(0, visitedPagesRef.current.size - 1);
    const linearDelta = Math.max(0, currentPageRef.current - startPageRef.current);
    const pagesRead = Math.max(visitedDelta, linearDelta);
    if (durationSeconds >= 5) {
      sessionRecordedRef.current = true;
      api.recordSession(book.id, durationSeconds, pagesRead);
    }
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushSession();
      } else if (nextState === 'active' && sessionRecordedRef.current) {
        sessionStartRef.current = Date.now();
        startPageRef.current = currentPageRef.current;
        sessionRecordedRef.current = false;
      }
    });
    return () => {
      sub.remove();
      flushSession();
    };
  }, [book.id]);

  const persistSettings = (
    nextZoom: number,
    nextDark: boolean,
    nextRot: number,
    nextEbookSize: number = ebookFontSizeRef.current,
    nextEbookTheme: EbookTheme = ebookThemeRef.current,
    nextEbookFont: EbookFont = ebookFontRef.current
  ) => {
    api.saveReaderSettings({
      zoom: nextZoom,
      isDarkPdf: nextDark,
      rotation: nextRot,
      ebookFontSize: nextEbookSize,
      ebookTheme: nextEbookTheme,
      ebookFont: nextEbookFont,
    });
  };

  const applyEbookFontSize = (delta: number) => {
    const nextSize = Math.min(28, Math.max(14, ebookFontSize + delta));
    setEbookFontSize(nextSize);
    ebookFontSizeRef.current = nextSize;
    persistSettings(zoom, isDarkPdf, rotation, nextSize, ebookThemeRef.current, ebookFontRef.current);
    webViewRef.current?.injectJavaScript(`
      if (window.setEbookStyle) { window.setEbookStyle(${nextSize}, "${ebookThemeRef.current}", "${ebookFontRef.current}"); }
      true;
    `);
  };

  const applyEbookTheme = (theme: EbookTheme) => {
    setEbookTheme(theme);
    ebookThemeRef.current = theme;
    persistSettings(zoom, isDarkPdf, rotation, ebookFontSizeRef.current, theme, ebookFontRef.current);
    webViewRef.current?.injectJavaScript(`
      if (window.setEbookStyle) { window.setEbookStyle(${ebookFontSizeRef.current}, "${theme}", "${ebookFontRef.current}"); }
      true;
    `);
  };

  const applyEbookFont = (font: EbookFont) => {
    setEbookFont(font);
    ebookFontRef.current = font;
    persistSettings(zoom, isDarkPdf, rotation, ebookFontSizeRef.current, ebookThemeRef.current, font);
    webViewRef.current?.injectJavaScript(`
      if (window.setEbookStyle) { window.setEbookStyle(${ebookFontSizeRef.current}, "${ebookThemeRef.current}", "${font}"); }
      true;
    `);
  };

  const applyReadingMode = (mode: ReadingMode) => {
    setReadingMode(mode);
    readingModeRef.current = mode;
    api.saveBookReaderPrefs(book.id, { readingMode: mode, scrollGap: scrollGapRef.current });
    webViewRef.current?.injectJavaScript(`
      if (window.setScrollGap) { window.setScrollGap(${scrollGapRef.current}); }
      if (window.setReadingMode) { window.setReadingMode("${mode}"); }
      true;
    `);
  };

  const applyScrollGap = (gap: number) => {
    setScrollGap(gap);
    scrollGapRef.current = gap;
    api.saveBookReaderPrefs(book.id, { readingMode: readingModeRef.current, scrollGap: gap });
    webViewRef.current?.injectJavaScript(`
      if (window.setScrollGap) { window.setScrollGap(${gap}); }
      true;
    `);
  };

  const applyFitMode = (mode: FitMode) => {
    setFitMode(mode);
    if (mode !== 'custom') {
      setZoom(1.0);
      persistSettings(1.0, isDarkPdf, rotation);
    }
    webViewRef.current?.injectJavaScript(`
      if (window.setFitMode) { window.setFitMode("${mode}", 1.0); }
      true;
    `);
  };

  const applyZoomDelta = (delta: number) => {
    const nextZoom = Math.min(3.0, Math.max(0.5, Number((zoom + delta).toFixed(2))));
    setFitMode('custom');
    setZoom(nextZoom);
    persistSettings(nextZoom, isDarkPdf, rotation);
    webViewRef.current?.injectJavaScript(`
      if (window.setFitMode) { window.setFitMode("custom", ${nextZoom}); }
      true;
    `);
  };

  const toggleDarkPdf = (val?: boolean) => {
    const nextDark = typeof val === 'boolean' ? val : !isDarkPdf;
    setIsDarkPdf(nextDark);
    persistSettings(zoom, nextDark, rotation);
    webViewRef.current?.injectJavaScript(`
      if (window.setDarkMode) { window.setDarkMode(${nextDark}); }
      true;
    `);
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    persistSettings(zoom, isDarkPdf, nextRot);
    webViewRef.current?.injectJavaScript(`
      if (window.setRotation) { window.setRotation(${nextRot}); }
      true;
    `);
  };

  const handleSaveCoverThumbnail = async (dataUrl: string) => {
    if (book.cover_url && !book.cover_url.startsWith('data:')) {
      return;
    }
    try {
      const base64Data = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
      const coverPath = `${FileSystem.documentDirectory}cover_${book.id}.jpg`;
      await FileSystem.writeAsStringAsync(coverPath, base64Data, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await api.updateBookCover(book.id, coverPath);
    } catch {}
  };

  const resolveLocalPdfUri = async (source: string): Promise<string> => {
    const cachedPath = `${FileSystem.cacheDirectory}pdf_${book.id}.pdf`;

    if (source.startsWith('http://') || source.startsWith('https://')) {
      const cachedInfo = await FileSystem.getInfoAsync(cachedPath);
      if (cachedInfo.exists && 'size' in cachedInfo && (cachedInfo.size || 0) > 100) {
        return cachedPath;
      }

      setStatusText('Downloading PDF...');
      const headers: Record<string, string> = {};
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token && source.includes('supabase.co')) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
      } catch {}

      const res = await FileSystem.downloadAsync(source, cachedPath, { headers });
      if (res.status < 200 || res.status >= 300) {
        await FileSystem.deleteAsync(cachedPath, { idempotent: true }).catch(() => {});
        throw new Error(`Download failed (HTTP ${res.status})`);
      }
      return cachedPath;
    }

    try {
      const info = await FileSystem.getInfoAsync(source);
      if (info.exists) return source;
    } catch {}
    try {
      const cachedInfo = await FileSystem.getInfoAsync(cachedPath);
      if (cachedInfo.exists) return cachedPath;
    } catch {}
    return source;
  };

  const sendLocalPdfChunked = async (
    localUri: string,
    resolvedPage: number,
    resolvedMode: ReadingMode,
    resolvedGap: number,
    resolvedRatio: number
  ) => {
    setStatusText('Reading PDF...');
    const base64 = await readUriAsBase64(localUri);

    if (!base64 || base64.length < 20) {
      throw new Error('PDF file is empty or unreadable.');
    }

    // 256 KB chunks stay safely under Android Binder IPC limits even on large PDFs
    const CHUNK_SIZE = 256 * 1024;
    const totalChunks = Math.ceil(base64.length / CHUNK_SIZE);

    webViewRef.current?.injectJavaScript(`if (window.__pdfReset) window.__pdfReset(); true;`);

    for (let i = 0; i < totalChunks; i++) {
      const chunk = base64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      if (totalChunks > 2) {
        const pct = Math.round(((i + 1) / totalChunks) * 100);
        setStatusText(`Loading PDF (${pct}%)...`);
      }
      webViewRef.current?.injectJavaScript(
        `if (window.__pdfChunk) window.__pdfChunk("${chunk}"); true;`
      );
      if (i % 2 === 1) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }

    setStatusText(`Rendering page ${resolvedPage}...`);
    hasLoadedPdf.current = true;
    webViewRef.current?.injectJavaScript(`
      if (window.__pdfCommit) {
        window.__pdfCommit(${resolvedPage}, "${fitMode}", ${zoom}, ${rotation}, ${isDarkPdf}, "${resolvedMode}", ${resolvedGap}, ${resolvedRatio}, ${ebookFontSizeRef.current}, "${ebookThemeRef.current}", "${ebookFontRef.current}");
      } else if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', message: 'Viewer script not ready. Tap Retry.' }));
      }
      true;
    `);
  };

  const sendPdfToWebView = async (force = false, forceLocalFallback = false) => {
    if (!webViewRef.current || isSending.current || !pdfSource) return;
    if (hasLoadedPdf.current && !force) return;

    isSending.current = true;
    setLoadingPdf(true);
    setIsReadable(true);
    try {
      // Load local per-book prefs immediately (zero network latency when already cached)
      const bookPrefs = await api.getBookReaderPrefs(book.id);

      const resolvedMode: ReadingMode =
        bookPrefs.readingMode === 'scroll'
          ? 'scroll'
          : bookPrefs.readingMode === 'ebook'
            ? 'ebook'
            : 'page';
      const resolvedGap = typeof bookPrefs.scrollGap === 'number' ? bookPrefs.scrollGap : 6;
      const resolvedRatio =
        typeof bookPrefs.lastScrollRatio === 'number' ? bookPrefs.lastScrollRatio : 0;

      // Determine target page immediately from book props + per-book prefs (no network wait!)
      let resolvedPage = currentPageRef.current;
      if ((resolvedMode === 'scroll' || resolvedMode === 'ebook') && bookPrefs.lastScrollPage && bookPrefs.lastScrollPage >= 1) {
        resolvedPage = bookPrefs.lastScrollPage;
      } else if (!bookPrefs.lastScrollPage) {
        const latestProgress = await api.getProgress(book.id);
        if (latestProgress?.current_page && latestProgress.current_page >= 1) {
          resolvedPage = latestProgress.current_page;
        }
      }

      setReadingMode(resolvedMode);
      setScrollGap(resolvedGap);
      readingModeRef.current = resolvedMode;
      scrollGapRef.current = resolvedGap;
      savedScrollRatioRef.current = resolvedRatio;
      setCurrentPage(resolvedPage);
      currentPageRef.current = resolvedPage;
      setManualPageInput(String(resolvedPage));

      // Fast Path:
      // - Small local cache (<= 3 MB): load locally (~200ms, instant offline)
      // - Large remote PDF (> 3 MB or not cached): HTTP Range Streaming (fetches ONLY ~128KB xref + targetPage!)
      const cachedPath = `${FileSystem.cacheDirectory}pdf_${book.id}.pdf`;
      const isRemote = pdfSource.startsWith('http://') || pdfSource.startsWith('https://');
      let localCacheSize = 0;
      if (isRemote) {
        try {
          const info = await FileSystem.getInfoAsync(cachedPath);
          if (info.exists && 'size' in info && typeof info.size === 'number') {
            localCacheSize = info.size;
          }
        } catch {}
      }

      const useSmallLocalCache = localCacheSize > 100 && localCacheSize <= 3 * 1024 * 1024;

      if (isRemote && !useSmallLocalCache && !forceLocalFallback) {
        setStatusText(`Opening page ${resolvedPage}...`);
        hasLoadedPdf.current = true;
        const safeUrl = JSON.stringify(pdfSource);
        webViewRef.current?.injectJavaScript(`
          if (window.__pdfLoadRemote) {
            window.__pdfLoadRemote(${safeUrl}, ${resolvedPage}, "${fitMode}", ${zoom}, ${rotation}, ${isDarkPdf}, "${resolvedMode}", ${resolvedGap}, ${resolvedRatio}, ${ebookFontSizeRef.current}, "${ebookThemeRef.current}", "${ebookFontRef.current}");
          }
          true;
        `);
        return;
      }

      setStatusText('Preparing PDF...');
      const localUri = await resolveLocalPdfUri(pdfSource);
      setLocalPdfPath(localUri);
      await sendLocalPdfChunked(
        localUri,
        resolvedPage,
        resolvedMode,
        resolvedGap,
        resolvedRatio
      );
    } catch (err: any) {
      hasLoadedPdf.current = false;
      setIsReadable(false);
      setStatusText(err?.message || 'Could not load PDF file. Please retry or re-attach.');
      setLoadingPdf(false);
    } finally {
      isSending.current = false;
    }
  };

  const handleOpenExternal = async () => {
    if (!localPdfPath) return;
    try {
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(localPdfPath, { mimeType: 'application/pdf' });
      }
    } catch (err: any) {
      showDialog({
        title: 'Cannot Open Externally',
        message: err?.message || 'Could not open PDF externally.',
        variant: 'error',
      });
    }
  };

  const handlePickNewPdf = async () => {
    setDisplayOptionsOpen(false);
    try {
      const picked = await pickFileAndSavePermanently('application/pdf', 'book', 'pdf');
      if (picked.canceled || !picked.base64 || !picked.permanentUri) {
        return;
      }

      let detectedPages = totalPages;
      try {
        const doc = await PDFDocument.load(picked.base64, { ignoreEncryption: true });
        detectedPages = doc.getPageCount();
        setTotalPages(detectedPages);
      } catch {}

      setPdfSource(picked.permanentUri);
      hasLoadedPdf.current = false;
      setIsReadable(true);
      setLoadingPdf(true);
      setStatusText('Rendering PDF...');

      await api.updateBook(book.id, {
        pdf_url: picked.permanentUri,
        total_pages: detectedPages,
      });

      setTimeout(() => {
        sendPdfToWebView(true);
      }, 300);
    } catch (err: any) {
      showDialog({
        title: 'PDF Error',
        message: err?.message || 'Failed to attach PDF.',
        variant: 'error',
      });
    }
  };

  const saveScrollPositionDebounced = (page: number, ratio: number) => {
    savedScrollRatioRef.current = ratio;
    if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current);
    scrollSaveTimerRef.current = setTimeout(() => {
      api.saveBookReaderPrefs(book.id, {
        lastScrollPage: page,
        lastScrollRatio: ratio,
      });
    }, 350);
  };

  const syncProgressDebounced = (page: number, total: number) => {
    if (progressSyncTimerRef.current) clearTimeout(progressSyncTimerRef.current);
    progressSyncTimerRef.current = setTimeout(async () => {
      try {
        const res = await api.updateProgress(book.id, page, total);
        if (res.status === 'completed' && !reviewShownRef.current) {
          reviewShownRef.current = true;
          setIsCompletionReview(true);
          setReviewVisible(true);
        }
      } catch {}
    }, 500);
  };

  const handlePageChange = async (page: number, total: number = totalPagesRef.current) => {
    const safeTotal = Math.max(1, total);
    const safePage = Math.max(1, Math.min(page, safeTotal));
    setCurrentPage(safePage);
    setTotalPages(safeTotal);
    setManualPageInput(String(safePage));
    savedScrollRatioRef.current = 0;

    if (readingModeRef.current === 'scroll' || readingModeRef.current === 'ebook') {
      api.saveBookReaderPrefs(book.id, {
        lastScrollPage: safePage,
        lastScrollRatio: 0,
      });
    }

    if (pdfSource) {
      webViewRef.current?.injectJavaScript(`
        if (window.goToPage) { window.goToPage(${safePage}); }
        true;
      `);
    }

    try {
      const res = await api.updateProgress(book.id, safePage, safeTotal);
      if (res.status === 'completed' && !reviewShownRef.current) {
        reviewShownRef.current = true;
        setIsCompletionReview(true);
        setReviewVisible(true);
      }
    } catch {}
  };

  const handleManualJump = () => {
    const p = parseInt(manualPageInput, 10);
    if (!isNaN(p) && p >= 1 && p <= totalPages) {
      handlePageChange(p, totalPages);
    } else {
      setManualPageInput(String(currentPage));
    }
    setJumpInputVisible(false);
  };

  const htmlContent = useMemo(
    () => String.raw`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes">
      <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js" integrity="sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W" crossorigin="anonymous" onerror="var s=document.createElement('script');s.src='https://unpkg.com/pdfjs-dist@2.16.105/build/pdf.min.js';s.integrity='sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W';s.crossOrigin='anonymous';document.head.appendChild(s);"></script>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
        html, body {
          width: 100%;
          min-height: 100%;
          height: auto;
          background-color: #0b140f;
          color: #f4faf6;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          overflow-x: hidden;
          overflow-y: auto;
        }
        #stage {
          width: 100%;
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        #scroll-container {
          display: none;
          width: 100%;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding-top: ${Math.max(insets.top, 28) + 58}px;
          padding-bottom: ${Math.max(insets.bottom, 20) + 78}px;
        }
        .page-slot {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          background-color: #141f1a;
          overflow: hidden;
        }
        .page-slot canvas {
          display: block;
          background-color: #ffffff;
          transition: filter 0.18s ease;
        }
        .page-slot .slot-num {
          position: absolute;
          font-size: 12px;
          color: #6a8275;
          font-weight: 600;
          pointer-events: none;
        }
        #pdf-canvas {
          display: none;
          background-color: #ffffff;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.65);
          transition: filter 0.18s ease;
        }
        body.dark-pdf #pdf-canvas,
        body.dark-pdf .page-slot canvas {
          filter: invert(0.92) hue-rotate(180deg);
        }
        /* ─── EBOOK CONTINUOUS SCROLL MODE ───────────────────────────── */
        #ebook-container {
          display: none;
          width: 100%;
          min-height: 100vh;
          padding-top: ${Math.max(insets.top, 28) + 64}px;
          padding-bottom: ${Math.max(insets.bottom, 20) + 92}px;
          padding-left: 22px;
          padding-right: 22px;
          transition: background-color 0.2s ease, color 0.2s ease;
        }
        #ebook-inner {
          max-width: 680px;
          margin: 0 auto;
        }
        .ebook-page {
          min-height: 180px;
          padding-bottom: 20px;
          margin-bottom: 22px;
          border-bottom: 1px solid rgba(128, 128, 128, 0.16);
        }
        .ebook-page:last-child {
          border-bottom: none;
        }
        .ebook-page-label {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.8px;
          text-transform: uppercase;
          opacity: 0.45;
          margin-bottom: 14px;
        }
        .ebook-body {
          font-size: 18px;
          line-height: 1.78;
          letter-spacing: 0.01em;
          word-spacing: 0.02em;
          text-align: left;
          font-family: Georgia, "Times New Roman", serif;
        }
        .ebook-body p {
          margin-bottom: 1.0em;
        }
        #ebook-inner.ebook-sans .ebook-body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          line-height: 1.72;
        }
        body.ebook-dark { background-color: #0b140f; color: #e6f0ea; }
        body.ebook-sepia { background-color: #f4ecd8; color: #2c2219; }
        body.ebook-light { background-color: #fafafa; color: #18181b; }
        .ebook-empty {
          padding: 24px 16px;
          border-radius: 12px;
          border: 1px dashed rgba(128, 128, 128, 0.3);
          text-align: center;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 13px;
          line-height: 1.6;
          opacity: 0.78;
        }
      </style>
    </head>
    <body>
      <div id="stage">
        <canvas id="pdf-canvas"></canvas>
      </div>
      <div id="scroll-container"></div>
      <div id="ebook-container">
        <div id="ebook-inner"></div>
      </div>
      <script>
        let pdfInstance = null;
        let activePage = ${initialPage};
        let currentRotation = 0;
        let currentFitMode = 'fit-screen';
        let currentCustomZoom = 1.0;
        let currentReadingMode = 'page';
        let savedScrollRatio = 0;
        let currentEbookSize = 18;
        let currentEbookTheme = 'dark';
        let currentEbookFont = 'serif';
        let currentRenderTask = null;
        let scrollObserver = null;
        let renderedScrollPages = new Set();
        let renderingScrollPages = new Set();
        let ebookObserver = null;
        let renderedEbookPages = new Set();
        let renderingEbookPages = new Set();
        let pageBitmapCache = new Map();
        let ebookTextCache = new Map();
        let pdfByteChunks = [];
        let pdfTotalBytes = 0;
        const stage = document.getElementById('stage');
        const scrollContainer = document.getElementById('scroll-container');
        const ebookContainer = document.getElementById('ebook-container');
        const ebookInner = document.getElementById('ebook-inner');
        const canvas = document.getElementById('pdf-canvas');
        const ctx = canvas.getContext('2d', { alpha: false });

        function post(obj) {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(obj));
          }
        }

        window.onerror = function(msg, src, line, col) {
          post({ type: 'ERROR', message: 'Viewer JS error: ' + msg + ' (line ' + line + ')' });
        };

        window.addEventListener('unhandledrejection', function(e) {
          var reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unknown promise error';
          post({ type: 'ERROR', message: 'Viewer async error: ' + reason });
        });

        function clearPageCache() {
          pageBitmapCache.forEach(function(item) {
            if (item && item.canvas) {
              item.canvas.width = 0;
              item.canvas.height = 0;
            }
          });
          pageBitmapCache.clear();
        }

        window.__pdfReset = function() {
          pdfByteChunks = [];
          pdfTotalBytes = 0;
          clearPageCache();
          ebookTextCache.clear();
        };

        // Decode each 256KB chunk immediately into Uint8Array to avoid massive string concatenation
        window.__pdfChunk = function(chunk) {
          try {
            const raw = atob(chunk);
            const len = raw.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = raw.charCodeAt(i);
            pdfByteChunks.push(bytes);
            pdfTotalBytes += len;
          } catch (e) {
            post({ type: 'ERROR', message: 'Chunk decode error: ' + (e ? e.message : '') });
          }
        };

        window.__pdfCommit = function(targetPage, fitMode, customZoom, rot, darkMode, mode, gap, scrollRatio, ebSize, ebTheme, ebFont) {
          try {
            if (fitMode) currentFitMode = fitMode;
            if (customZoom) currentCustomZoom = customZoom;
            if (typeof rot === 'number') currentRotation = rot;
            if (typeof darkMode === 'boolean') window.setDarkMode(darkMode);
            if (mode) currentReadingMode = mode;
            if (typeof gap === 'number') scrollContainer.style.gap = gap + 'px';
            if (typeof scrollRatio === 'number') savedScrollRatio = scrollRatio;
            if (ebSize || ebTheme || ebFont) window.setEbookStyle(ebSize || 18, ebTheme || 'dark', ebFont || 'serif');

            const merged = new Uint8Array(pdfTotalBytes);
            let offset = 0;
            for (let i = 0; i < pdfByteChunks.length; i++) {
              merged.set(pdfByteChunks[i], offset);
              offset += pdfByteChunks[i].length;
            }
            pdfByteChunks = [];
            pdfTotalBytes = 0;

            post({ type: 'STATUS', text: 'Opening PDF (' + Math.round(merged.length / 1024) + ' KB)...' });
            loadPdf({ data: merged, disableWorker: true, disableAutoFetch: true }, targetPage, false);
          } catch (e) {
            post({ type: 'ERROR', message: e ? e.message : 'Decode failed' });
          }
        };

        // Fast Path: HTTP Range Streaming for large remote PDFs (downloads ONLY xref + targetPage!)
        window.__pdfLoadRemote = function(url, targetPage, fitMode, customZoom, rot, darkMode, mode, gap, scrollRatio, ebSize, ebTheme, ebFont) {
          if (fitMode) currentFitMode = fitMode;
          if (customZoom) currentCustomZoom = customZoom;
          if (typeof rot === 'number') currentRotation = rot;
          if (typeof darkMode === 'boolean') window.setDarkMode(darkMode);
          if (mode) currentReadingMode = mode;
          if (typeof gap === 'number') scrollContainer.style.gap = gap + 'px';
          if (typeof scrollRatio === 'number') savedScrollRatio = scrollRatio;
          if (ebSize || ebTheme || ebFont) window.setEbookStyle(ebSize || 18, ebTheme || 'dark', ebFont || 'serif');
          clearPageCache();
          ebookTextCache.clear();

          loadPdf({
            url: url,
            disableWorker: true,
            disableAutoFetch: true,
            disableRange: false,
            disableStream: false,
            rangeChunkSize: 131072
          }, targetPage, true);
        };

        window.setEbookStyle = function(size, theme, font) {
          if (size) currentEbookSize = size;
          if (theme) currentEbookTheme = theme;
          if (font) currentEbookFont = font;

          const bodies = ebookInner.querySelectorAll('.ebook-body');
          for (let i = 0; i < bodies.length; i++) {
            bodies[i].style.fontSize = currentEbookSize + 'px';
          }
          if (currentEbookFont === 'sans') ebookInner.classList.add('ebook-sans');
          else ebookInner.classList.remove('ebook-sans');

          document.body.classList.remove('ebook-dark', 'ebook-sepia', 'ebook-light');
          if (currentReadingMode === 'ebook') {
            document.body.classList.add('ebook-' + currentEbookTheme);
          }
        };

        window.setScrollGap = function(gap) {
          scrollContainer.style.gap = gap + 'px';
        };

        window.setSavedScrollRatio = function(ratio) {
          if (typeof ratio === 'number') savedScrollRatio = ratio;
        };

        window.setReadingMode = function(mode, targetPage, ratio) {
          currentReadingMode = mode;
          if (typeof targetPage === 'number' && targetPage >= 1) activePage = targetPage;
          if (typeof ratio === 'number') savedScrollRatio = ratio;
          document.body.classList.remove('ebook-dark', 'ebook-sepia', 'ebook-light');
          if (!pdfInstance) return;
          if (mode === 'scroll') {
            teardownEbookView();
            buildScrollView(activePage, savedScrollRatio);
          } else if (mode === 'ebook') {
            teardownScrollView();
            stage.style.display = 'none';
            buildEbookScrollView(activePage, savedScrollRatio);
          } else {
            teardownScrollView();
            teardownEbookView();
            stage.style.display = 'flex';
            renderPage(activePage);
          }
        };

        window.setRotation = function(rot) {
          currentRotation = rot;
          clearPageCache();
          if (currentReadingMode === 'scroll') buildScrollView(activePage, savedScrollRatio);
          else renderPage(activePage);
        };

        window.setFitMode = function(mode, zoom) {
          currentFitMode = mode;
          if (zoom) currentCustomZoom = zoom;
          clearPageCache();
          if (currentReadingMode === 'scroll') buildScrollView(activePage, savedScrollRatio);
          else renderPage(activePage);
        };

        window.setDarkMode = function(enabled) {
          if (enabled) document.body.classList.add('dark-pdf');
          else document.body.classList.remove('dark-pdf');
        };

        window.goToPage = function(num) {
          activePage = num;
          if (currentReadingMode === 'scroll') {
            if (num === 1) {
              window.scrollTo({ top: 0, behavior: 'auto' });
            }
            const slot = scrollContainer.querySelector('.page-slot[data-page="' + num + '"]');
            if (slot) {
              if (num > 1) slot.scrollIntoView({ behavior: 'auto', block: 'start' });
              renderScrollSlot(slot, num);
            }
          } else if (currentReadingMode === 'ebook') {
            if (num === 1) {
              window.scrollTo({ top: 0, behavior: 'auto' });
            }
            const sec = ebookInner.querySelector('.ebook-page[data-page="' + num + '"]');
            if (sec) {
              if (num > 1) sec.scrollIntoView({ behavior: 'auto', block: 'start' });
              renderEbookSlot(sec, num);
            }
          } else {
            renderPage(num);
          }
        };

        // Tap to toggle controls, horizontal swipe to flip pages (Page mode only)
        let touchStartX = 0;
        let touchStartY = 0;
        let touchStartTime = 0;

        document.addEventListener('touchstart', function(e) {
          if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchStartTime = Date.now();
          }
        }, { passive: true });

        document.addEventListener('touchend', function(e) {
          if (e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          const dt = Date.now() - touchStartTime;

          if (currentReadingMode === 'page') {
            const isZoomedIn = document.documentElement.scrollWidth > window.innerWidth + 16;
            if (!isZoomedIn && dt < 450 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0) post({ type: 'SWIPE_NEXT' });
              else post({ type: 'SWIPE_PREV' });
              return;
            }
          }

          if (dt < 260 && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
            post({ type: 'TOGGLE_CONTROLS' });
          }
        }, { passive: true });

        // ─── SCROLL / WEBTOON MODE ENGINE ─────────────────────────────
        function teardownScrollView() {
          if (scrollObserver) {
            scrollObserver.disconnect();
            scrollObserver = null;
          }
          renderedScrollPages.clear();
          renderingScrollPages.clear();
          scrollContainer.innerHTML = '';
          scrollContainer.style.display = 'none';
        }

        function releaseDistantScrollCanvases(centerPage) {
          // For typical PDFs (<= 30 pages), keep ALL rendered pages in DOM so fast scrolling never reloads!
          if (!pdfInstance || pdfInstance.numPages <= 30) return;

          // For very large PDFs (30+ pages), keep a generous +-15 page window (31 pages cached)
          renderedScrollPages.forEach(function(p) {
            if (Math.abs(p - centerPage) > 15) {
              const slot = scrollContainer.querySelector('.page-slot[data-page="' + p + '"]');
              if (slot) {
                const c = slot.querySelector('canvas');
                if (c) {
                  c.width = 0;
                  c.height = 0;
                  c.remove();
                }
                const label = slot.querySelector('.slot-num');
                if (label) label.style.display = 'block';
              }
              renderedScrollPages.delete(p);
            }
          });
        }

        let bgWarmupTimer = null;
        function scheduleScrollWarmup(centerPage) {
          if (bgWarmupTimer) clearTimeout(bgWarmupTimer);
          bgWarmupTimer = setTimeout(function() {
            if (!pdfInstance || currentReadingMode !== 'scroll') return;
            const maxAhead = Math.min(pdfInstance.numPages, centerPage + 6);
            const minBehind = Math.max(1, centerPage - 3);
            // Warm up next unrendered page one-by-one in the background
            for (let p = centerPage; p <= maxAhead; p++) {
              if (!renderedScrollPages.has(p) && !renderingScrollPages.has(p)) {
                const slot = scrollContainer.querySelector('.page-slot[data-page="' + p + '"]');
                if (slot) {
                  renderScrollSlot(slot, p, true);
                  return;
                }
              }
            }
            for (let p = centerPage - 1; p >= minBehind; p--) {
              if (!renderedScrollPages.has(p) && !renderingScrollPages.has(p)) {
                const slot = scrollContainer.querySelector('.page-slot[data-page="' + p + '"]');
                if (slot) {
                  renderScrollSlot(slot, p, true);
                  return;
                }
              }
            }
          }, 80);
        }

        function renderScrollSlot(slot, num, continueWarmup) {
          if (!pdfInstance || renderedScrollPages.has(num) || renderingScrollPages.has(num)) return;
          renderingScrollPages.add(num);

          pdfInstance.getPage(num).then(function(page) {
            const rot = (page.rotate + currentRotation) % 360;
            const baseVp = page.getViewport({ scale: 1.0, rotation: rot });
            const vw = window.innerWidth || 360;
            const zoomFactor = currentFitMode === 'custom' ? currentCustomZoom : 1.0;
            const cssScale = (vw / baseVp.width) * zoomFactor;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const renderVp = page.getViewport({ scale: cssScale * dpr, rotation: rot });

            const targetW = Math.floor(baseVp.width * cssScale);
            const targetH = Math.floor(baseVp.height * cssScale);
            slot.style.width = targetW + 'px';
            slot.style.height = targetH + 'px';

            const c = document.createElement('canvas');
            c.width = Math.floor(renderVp.width);
            c.height = Math.floor(renderVp.height);
            c.style.width = targetW + 'px';
            c.style.height = targetH + 'px';
            const cCtx = c.getContext('2d', { alpha: false });

            page.render({ canvasContext: cCtx, viewport: renderVp }).promise.then(function() {
              renderingScrollPages.delete(num);
              if (!slot.isConnected) return;
              const existing = slot.querySelector('canvas');
              if (existing) existing.remove();
              slot.appendChild(c);
              const label = slot.querySelector('.slot-num');
              if (label) label.style.display = 'none';
              renderedScrollPages.add(num);

              if (num === activePage) {
                post({ type: 'RENDER_SUCCESS', page: num });
              }
              if (num === 1) {
                try {
                  const thumb = c.toDataURL('image/jpeg', 0.65);
                  post({ type: 'PAGE_1_THUMBNAIL', thumbnail: thumb });
                } catch (e) {}
              }
              if (continueWarmup) {
                scheduleScrollWarmup(activePage);
              }
            }).catch(function() {
              renderingScrollPages.delete(num);
            });
          }).catch(function() {
            renderingScrollPages.delete(num);
          });
        }

        let isRestoringScroll = false;
        function buildScrollView(targetPage, restoreRatio) {
          if (!pdfInstance) return;
          teardownScrollView();
          stage.style.display = 'none';
          scrollContainer.style.display = 'flex';
          isRestoringScroll = true;

          // Fetch targetPage FIRST (never Page 1 first!) so Page N renders immediately
          pdfInstance.getPage(targetPage).then(function(targetPdfPage) {
            const rot = (targetPdfPage.rotate + currentRotation) % 360;
            const baseVp = targetPdfPage.getViewport({ scale: 1.0, rotation: rot });
            const vw = window.innerWidth || 360;
            const zoomFactor = currentFitMode === 'custom' ? currentCustomZoom : 1.0;
            const cssScale = (vw / baseVp.width) * zoomFactor;
            const estW = Math.floor(baseVp.width * cssScale);
            const estH = Math.floor(baseVp.height * cssScale);

            const frag = document.createDocumentFragment();
            for (let i = 1; i <= pdfInstance.numPages; i++) {
              const slot = document.createElement('div');
              slot.className = 'page-slot';
              slot.dataset.page = String(i);
              slot.style.width = estW + 'px';
              slot.style.height = estH + 'px';
              const numLabel = document.createElement('span');
              numLabel.className = 'slot-num';
              numLabel.innerText = 'Page ' + i;
              slot.appendChild(numLabel);
              frag.appendChild(slot);
            }
            scrollContainer.appendChild(frag);

            scrollObserver = new IntersectionObserver(function(entries) {
              entries.forEach(function(entry) {
                if (entry.isIntersecting) {
                  const p = parseInt(entry.target.dataset.page, 10);
                  renderScrollSlot(entry.target, p);
                }
              });
            }, { rootMargin: '1100px 0px' });

            const slots = scrollContainer.querySelectorAll('.page-slot');
            slots.forEach(function(s) { scrollObserver.observe(s); });

            const ratio = typeof restoreRatio === 'number' ? Math.max(0, Math.min(0.98, restoreRatio)) : 0;
            const startSlot = scrollContainer.querySelector('.page-slot[data-page="' + targetPage + '"]');

            requestAnimationFrame(function() {
              requestAnimationFrame(function() {
                if (startSlot) {
                  if (targetPage === 1 && ratio < 0.02) {
                    window.scrollTo(0, 0);
                  } else {
                    const targetY = Math.max(0, startSlot.offsetTop + Math.round(startSlot.offsetHeight * ratio));
                    window.scrollTo(0, targetY);
                  }
                  renderScrollSlot(startSlot, targetPage, true);
                  if (targetPage + 1 <= pdfInstance.numPages) {
                    const nextSlot = scrollContainer.querySelector('.page-slot[data-page="' + (targetPage + 1) + '"]');
                    if (nextSlot) renderScrollSlot(nextSlot, targetPage + 1, false);
                  }
                  if (targetPage - 1 >= 1) {
                    const prevSlot = scrollContainer.querySelector('.page-slot[data-page="' + (targetPage - 1) + '"]');
                    if (prevSlot) renderScrollSlot(prevSlot, targetPage - 1, false);
                  }
                }
                setTimeout(function() { isRestoringScroll = false; }, 250);
                post({ type: 'RENDER_SUCCESS', page: targetPage });
              });
            });
          });
        }

        let scrollTicking = false;
        let lastPostedRatio = -1;
        window.addEventListener('scroll', function() {
          if ((currentReadingMode !== 'scroll' && currentReadingMode !== 'ebook') || isRestoringScroll || scrollTicking) return;
          scrollTicking = true;
          requestAnimationFrame(function() {
            scrollTicking = false;
            const scrollY = window.scrollY || 0;
            const midY = window.innerHeight * 0.35;
            const selector = currentReadingMode === 'ebook' ? '.ebook-page' : '.page-slot';
            const rootEl = currentReadingMode === 'ebook' ? ebookInner : scrollContainer;
            const slots = rootEl.querySelectorAll(selector);
            let closestPage = activePage;
            let bestDist = Infinity;
            let activeSlot = null;

            for (let i = 0; i < slots.length; i++) {
              const rect = slots[i].getBoundingClientRect();
              const dist = Math.abs((rect.top + rect.bottom) / 2 - midY);
              if (dist < bestDist) {
                bestDist = dist;
                closestPage = i + 1;
                activeSlot = slots[i];
              }
            }

            let ratio = 0;
            if (activeSlot && activeSlot.offsetHeight > 0) {
              ratio = Math.max(0, Math.min(0.98, (scrollY - activeSlot.offsetTop) / activeSlot.offsetHeight));
              ratio = Math.round(ratio * 100) / 100;
            }

            if (closestPage !== activePage) {
              activePage = closestPage;
              lastPostedRatio = ratio;
              post({ type: 'SCROLL_PAGE_CHANGED', page: closestPage, ratio: ratio });
              if (currentReadingMode === 'scroll') {
                releaseDistantScrollCanvases(closestPage);
                scheduleScrollWarmup(closestPage);
              }
            } else if (Math.abs(ratio - lastPostedRatio) >= 0.03) {
              lastPostedRatio = ratio;
              post({ type: 'SCROLL_POSITION', page: closestPage, ratio: ratio });
            }
          });
        }, { passive: true });

        // Pre-render adjacent page into offscreen bitmap cache for instant 2ms page flips
        function prefetchPageBitmap(num) {
          if (!pdfInstance || num < 1 || num > pdfInstance.numPages || pageBitmapCache.has(num)) return;
          pdfInstance.getPage(num).then(function(page) {
            const rot = (page.rotate + currentRotation) % 360;
            const baseVp = page.getViewport({ scale: 1.0, rotation: rot });
            const vw = window.innerWidth || 360;
            const vh = window.innerHeight || 640;

            let cssScale = vw / baseVp.width;
            if (currentFitMode === 'fit-screen') {
              cssScale = Math.min(vw / baseVp.width, vh / baseVp.height);
            } else if (currentFitMode === 'fit-width') {
              cssScale = vw / baseVp.width;
            } else {
              cssScale = (vw / baseVp.width) * currentCustomZoom;
            }

            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const renderVp = page.getViewport({ scale: cssScale * dpr, rotation: rot });
            const off = document.createElement('canvas');
            off.width = Math.floor(renderVp.width);
            off.height = Math.floor(renderVp.height);
            const offCtx = off.getContext('2d', { alpha: false });

            page.render({ canvasContext: offCtx, viewport: renderVp }).promise.then(function() {
              pageBitmapCache.set(num, {
                canvas: off,
                cssW: Math.floor(baseVp.width * cssScale),
                cssH: Math.floor(baseVp.height * cssScale),
              });
              // Keep cache compact (max 4 pages around activePage)
              pageBitmapCache.forEach(function(val, key) {
                if (Math.abs(key - activePage) > 2) {
                  val.canvas.width = 0;
                  val.canvas.height = 0;
                  pageBitmapCache.delete(key);
                }
              });
            }).catch(function() {});
          }).catch(function() {});
        }

        function renderPage(num) {
          if (!pdfInstance) return;

          if (currentRenderTask) {
            try { currentRenderTask.cancel(); } catch (e) {}
            currentRenderTask = null;
          }

          // Instant blit from pre-rendered bitmap cache (~2ms!)
          const cached = pageBitmapCache.get(num);
          if (cached && cached.canvas && cached.canvas.width > 0) {
            canvas.width = cached.canvas.width;
            canvas.height = cached.canvas.height;
            canvas.style.width = cached.cssW + 'px';
            canvas.style.height = cached.cssH + 'px';
            canvas.style.display = 'block';
            ctx.drawImage(cached.canvas, 0, 0);
            post({ type: 'RENDER_SUCCESS', page: num });
            prefetchPageBitmap(num + 1);
            prefetchPageBitmap(num - 1);
            return;
          }

          pdfInstance.getPage(num).then(function(page) {
            const rot = (page.rotate + currentRotation) % 360;
            const baseVp = page.getViewport({ scale: 1.0, rotation: rot });
            const vw = window.innerWidth || 360;
            const vh = window.innerHeight || 640;

            let cssScale = vw / baseVp.width;
            if (currentFitMode === 'fit-screen') {
              cssScale = Math.min(vw / baseVp.width, vh / baseVp.height);
            } else if (currentFitMode === 'fit-width') {
              cssScale = vw / baseVp.width;
            } else {
              cssScale = (vw / baseVp.width) * currentCustomZoom;
            }

            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const renderVp = page.getViewport({ scale: cssScale * dpr, rotation: rot });

            canvas.width = Math.floor(renderVp.width);
            canvas.height = Math.floor(renderVp.height);
            canvas.style.width = Math.floor(baseVp.width * cssScale) + 'px';
            canvas.style.height = Math.floor(baseVp.height * cssScale) + 'px';
            canvas.style.display = 'block';

            currentRenderTask = page.render({
              canvasContext: ctx,
              viewport: renderVp
            });

            currentRenderTask.promise.then(function() {
              currentRenderTask = null;
              post({ type: 'RENDER_SUCCESS', page: num });

              // Pre-render next & prev pages into offscreen bitmap cache
              prefetchPageBitmap(num + 1);
              prefetchPageBitmap(num - 1);

              if (num === 1) {
                try {
                  const thumb = canvas.toDataURL('image/jpeg', 0.65);
                  post({ type: 'PAGE_1_THUMBNAIL', thumbnail: thumb });
                } catch (e) {}
              }
            }).catch(function(err) {
              if (err && err.name === 'RenderingCancelledException') return;
              post({ type: 'RENDER_ERROR', message: err ? err.message : 'Render failed' });
            });
          }).catch(function(err) {
            post({ type: 'RENDER_ERROR', message: err ? err.message : 'Page load failed' });
          });
        }

        // ─── EBOOK CONTINUOUS SCROLL & CLEAN TEXT EXTRACTION ENGINE ───
        function escapeHtml(str) {
          return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        }

        function cleanLineArtifacts(text) {
          // Strip raw URLs (http/https/www) that come from PDF link annotations or web footers
          let cleaned = text.replace(/https?:\/\/\S+/gi, '').replace(/\bwww\.\S+/gi, '');
          // Strip leftover empty brackets or trailing "Link:" / "Source:" prefixes when URL was removed
          cleaned = cleaned.replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+/g, ' ').trim();
          if (/^(link|url|source|sumber|read more|visit|click here)\s*[:\-–]?$/i.test(cleaned)) {
            return '';
          }
          return cleaned;
        }

        function extractParagraphsFromTextContent(textContent, pageHeight) {
          const items = (textContent && textContent.items) || [];
          const spans = [];
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!it || typeof it.str !== 'string') continue;
            const rawStr = it.str;
            if (!rawStr.trim() && !it.hasEOL) continue;
            const tr = it.transform || [1, 0, 0, 1, 0, 0];
            const h = Math.abs(it.height || Math.hypot(tr[2], tr[3]) || 12);
            const w = Math.abs(it.width || 0);
            spans.push({
              text: rawStr,
              x: tr[4],
              y: tr[5],
              w: w,
              h: h > 0 ? h : 12,
              hasEOL: !!it.hasEOL
            });
          }
          if (spans.length === 0) return [];

          // 1. Strict transitive sort by numeric Y descending (top-to-bottom)
          spans.sort(function(a, b) {
            return b.y - a.y;
          });

          // 2. Cluster into visual lines using running anchorY, then sort strictly by X within each line
          const rawLines = [];
          let curCluster = [spans[0]];
          let anchorY = spans[0].y;
          let anchorH = spans[0].h;

          for (let i = 1; i < spans.length; i++) {
            const s = spans[i];
            const tol = Math.max(4, Math.min(anchorH, s.h) * 0.5);
            if (Math.abs(s.y - anchorY) <= tol) {
              curCluster.push(s);
            } else {
              rawLines.push({ y: anchorY, h: anchorH, spans: curCluster });
              curCluster = [s];
              anchorY = s.y;
              anchorH = s.h;
            }
          }
          if (curCluster.length > 0) {
            rawLines.push({ y: anchorY, h: anchorH, spans: curCluster });
          }

          const lines = [];
          const topMargin = pageHeight ? pageHeight * 0.935 : Infinity;
          const bottomMargin = pageHeight ? pageHeight * 0.065 : -Infinity;

          for (let i = 0; i < rawLines.length; i++) {
            const ln = rawLines[i];
            ln.spans.sort(function(a, b) { return a.x - b.x; });

            let lineText = '';
            for (let j = 0; j < ln.spans.length; j++) {
              const sp = ln.spans[j];
              const chunk = sp.text;
              if (!chunk) continue;
              if (j === 0) {
                lineText = chunk;
              } else {
                const prev = ln.spans[j - 1];
                const gapX = sp.x - (prev.x + prev.w);
                const needsSpace = gapX > Math.max(1.5, ln.h * 0.14) &&
                  !lineText.endsWith(' ') && !chunk.startsWith(' ');
                lineText += (needsSpace ? ' ' : '') + chunk;
              }
            }

            lineText = cleanLineArtifacts(lineText);
            if (!lineText) continue;

            // Filter running header/footer page numbers & short margin noise
            if (ln.y > topMargin || ln.y < bottomMargin) {
              if (/^\d{1,4}$/.test(lineText) || /^page\s+\d+(\s*(of|\/)\s*\d+)?$/i.test(lineText)) {
                continue;
              }
            }

            lines.push({ y: ln.y, h: ln.h, text: lineText });
          }

          // 3. Reconstruct full paragraphs without dropping words
          const paragraphs = [];
          let curPara = '';
          for (let i = 0; i < lines.length; i++) {
            const lineText = lines[i].text;
            if (i > 0) {
              const gap = lines[i - 1].y - lines[i].y;
              const avgH = (lines[i - 1].h + lines[i].h) / 2 || 12;
              if (gap > avgH * 1.65) {
                if (curPara) paragraphs.push(curPara.trim());
                curPara = lineText;
                continue;
              }
            }

            if (curPara.endsWith('-') && !curPara.endsWith(' -')) {
              curPara = curPara.slice(0, -1) + lineText;
            } else if (curPara) {
              curPara += ' ' + lineText;
            } else {
              curPara = lineText;
            }
          }
          if (curPara) paragraphs.push(curPara.trim());
          return paragraphs;
        }

        function teardownEbookView() {
          if (ebookObserver) {
            ebookObserver.disconnect();
            ebookObserver = null;
          }
          renderedEbookPages.clear();
          renderingEbookPages.clear();
          ebookInner.innerHTML = '';
          ebookContainer.style.display = 'none';
        }

        function renderEbookSlot(sec, num) {
          if (!pdfInstance || renderedEbookPages.has(num) || renderingEbookPages.has(num)) return;
          renderingEbookPages.add(num);

          const bodyEl = sec.querySelector('.ebook-body');
          const applyParas = function(paras) {
            renderingEbookPages.delete(num);
            if (!sec.isConnected) return;
            renderedEbookPages.add(num);
            if (paras.length === 0) {
              bodyEl.innerHTML = '<div class="ebook-empty">Image / scanned page with no selectable text. Switch to <b>Page</b> or <b>Webtoon</b> to view original layout.</div>';
            } else {
              bodyEl.innerHTML = paras.map(function(p) { return '<p>' + escapeHtml(p) + '</p>'; }).join('');
            }
            if (num === activePage) post({ type: 'RENDER_SUCCESS', page: num });
          };

          const cached = ebookTextCache.get(num);
          if (cached) {
            applyParas(cached);
            return;
          }

          pdfInstance.getPage(num).then(function(page) {
            const vp = page.getViewport({ scale: 1.0 });
            return page.getTextContent().then(function(tc) {
              const paras = extractParagraphsFromTextContent(tc, vp.height);
              ebookTextCache.set(num, paras);
              applyParas(paras);
            });
          }).catch(function() {
            renderingEbookPages.delete(num);
          });
        }

        function buildEbookScrollView(targetPage, restoreRatio) {
          if (!pdfInstance) return;
          teardownEbookView();
          ebookContainer.style.display = 'block';
          isRestoringScroll = true;
          window.setEbookStyle(currentEbookSize, currentEbookTheme, currentEbookFont);

          const frag = document.createDocumentFragment();
          for (let i = 1; i <= pdfInstance.numPages; i++) {
            const sec = document.createElement('section');
            sec.className = 'ebook-page';
            sec.dataset.page = String(i);

            const label = document.createElement('div');
            label.className = 'ebook-page-label';
            label.innerText = 'Page ' + i + ' / ' + pdfInstance.numPages;

            const body = document.createElement('div');
            body.className = 'ebook-body';
            body.style.fontSize = currentEbookSize + 'px';
            body.innerHTML = '<div class="ebook-empty" style="border:none;">Loading text...</div>';

            sec.appendChild(label);
            sec.appendChild(body);
            frag.appendChild(sec);
          }
          ebookInner.appendChild(frag);

          ebookObserver = new IntersectionObserver(function(entries) {
            entries.forEach(function(entry) {
              if (entry.isIntersecting) {
                const p = parseInt(entry.target.dataset.page, 10);
                renderEbookSlot(entry.target, p);
              }
            });
          }, { rootMargin: '900px 0px' });

          const sections = ebookInner.querySelectorAll('.ebook-page');
          sections.forEach(function(s) { ebookObserver.observe(s); });

          const ratio = typeof restoreRatio === 'number' ? Math.max(0, Math.min(0.98, restoreRatio)) : 0;
          const startSec = ebookInner.querySelector('.ebook-page[data-page="' + targetPage + '"]');

          requestAnimationFrame(function() {
            requestAnimationFrame(function() {
              if (startSec) {
                renderEbookSlot(startSec, targetPage);
                if (targetPage + 1 <= pdfInstance.numPages) {
                  const nextSec = ebookInner.querySelector('.ebook-page[data-page="' + (targetPage + 1) + '"]');
                  if (nextSec) renderEbookSlot(nextSec, targetPage + 1);
                }
                if (targetPage - 1 >= 1) {
                  const prevSec = ebookInner.querySelector('.ebook-page[data-page="' + (targetPage - 1) + '"]');
                  if (prevSec) renderEbookSlot(prevSec, targetPage - 1);
                }
                if (targetPage === 1 && ratio < 0.02) {
                  window.scrollTo(0, 0);
                } else {
                  const targetY = Math.max(0, startSec.offsetTop + Math.round(startSec.offsetHeight * ratio));
                  window.scrollTo(0, targetY);
                }
              }
              setTimeout(function() { isRestoringScroll = false; }, 250);
              post({ type: 'RENDER_SUCCESS', page: targetPage });
            });
          });
        }

        function loadPdf(params, targetPage, isRemoteStream, retryCount) {
          const retries = retryCount || 0;
          if (typeof pdfjsLib === 'undefined') {
            if (retries > 35) {
              post({ type: 'ERROR', message: 'PDF engine failed to load. Check internet connection and tap Retry.' });
              return;
            }
            if (retries === 4) {
              post({ type: 'STATUS', text: 'Loading PDF engine...' });
            }
            setTimeout(function() { loadPdf(params, targetPage, isRemoteStream, retries + 1); }, 250);
            return;
          }

          let settled = false;
          let streamTimer = null;
          if (isRemoteStream) {
            streamTimer = setTimeout(function() {
              if (!settled) {
                settled = true;
                post({ type: 'REMOTE_STREAM_FAILED' });
              }
            }, 10000);
          }

          pdfjsLib.getDocument(params).promise.then(function(pdf) {
            if (settled) return;
            settled = true;
            if (streamTimer) clearTimeout(streamTimer);
            pdfInstance = pdf;
            post({ type: 'PAGES', total: pdf.numPages });
            const safePage = Math.max(1, Math.min(targetPage || activePage || 1, pdf.numPages));
            activePage = safePage;
            post({ type: 'STATUS', text: 'Preparing page ' + safePage + ' of ' + pdf.numPages + '...' });
            if (currentReadingMode === 'scroll') {
              teardownEbookView();
              buildScrollView(safePage, savedScrollRatio);
            } else if (currentReadingMode === 'ebook') {
              teardownScrollView();
              stage.style.display = 'none';
              buildEbookScrollView(safePage, savedScrollRatio);
            } else {
              teardownEbookView();
              renderPage(safePage);
            }
          }).catch(function(err) {
            if (settled) return;
            settled = true;
            if (streamTimer) clearTimeout(streamTimer);
            if (isRemoteStream) {
              // Seamless fallback to native download + local chunked streaming
              post({ type: 'REMOTE_STREAM_FAILED' });
            } else {
              post({ type: 'ERROR', message: err ? err.message : 'Could not open PDF' });
            }
          });
        }

        window.addEventListener('resize', function() {
          if (!pdfInstance) return;
          if (currentReadingMode === 'scroll') buildScrollView(activePage);
          else renderPage(activePage);
        });

        function notifyReady() {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            post({ type: 'WEBVIEW_READY' });
          } else {
            setTimeout(notifyReady, 80);
          }
        }
        notifyReady();
      </script>
    </body>
    </html>
  `,
    [initialPage]
  );

  const percentage = Math.min(100, Math.round((currentPage / Math.max(1, totalPages)) * 100));
  const isCompleted = currentPage >= totalPages;

  // ─── PHYSICAL / MANUAL TRACKER MODE ──────────────────────────────────
  if (!pdfSource) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <View style={styles.physicalTopBar}>
          <TouchableOpacity onPress={onBack} style={styles.floatingIconBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.timerPill}>
            <Ionicons name="time-outline" size={13} color={colors.primary} />
            <SessionTimer startTime={sessionStartRef.current} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={() => setHighlightsVisible(true)}
              style={styles.floatingIconBtn}
            >
              <Ionicons name="color-wand-outline" size={18} color={colors.yellow} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setCommentsVisible(true)}
              style={styles.floatingIconBtn}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setIsCompletionReview(false);
                setReviewVisible(true);
              }}
              style={styles.floatingIconBtn}
            >
              <Ionicons name="star-outline" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.physicalContainer}>
          <View style={styles.physicalCard}>
            {book.cover_url ? (
              <Image
                source={{ uri: book.cover_url }}
                style={styles.physicalCover}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.physicalCoverPlaceholder}>
                <Ionicons name="book" size={44} color={colors.primary} />
              </View>
            )}

            <View style={styles.physicalBadge}>
              <Text style={styles.physicalBadgeText}>PHYSICAL / MANUAL TRACKER</Text>
            </View>

            <Text style={styles.physicalTitle}>{book.title}</Text>
            <Text style={styles.physicalAuthor}>{book.author || 'Unknown Author'}</Text>

            <View style={styles.physicalProgressBox}>
              <View style={styles.physicalProgressHeader}>
                <Text style={styles.physicalPercent}>{percentage}%</Text>
                <Text style={styles.physicalPageStat}>
                  Page {currentPage} of {totalPages}
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${percentage}%`, backgroundColor: colors.primary },
                  ]}
                />
              </View>
            </View>

            <View style={styles.stepperRow}>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => handlePageChange(currentPage - 10, totalPages)}
              >
                <Text style={styles.stepBtnText}>-10</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => handlePageChange(currentPage - 1, totalPages)}
              >
                <Text style={styles.stepBtnText}>-1</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.stepBtn, styles.stepBtnPrimary]}
                onPress={() => handlePageChange(currentPage + 1, totalPages)}
              >
                <Text style={styles.stepBtnPrimaryText}>+1</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.stepBtn, styles.stepBtnPrimary]}
                onPress={() => handlePageChange(currentPage + 10, totalPages)}
              >
                <Text style={styles.stepBtnPrimaryText}>+10</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.manualJumpRow}>
              <TextInput
                style={styles.manualJumpInput}
                value={manualPageInput}
                onChangeText={setManualPageInput}
                keyboardType="numeric"
                placeholder="Page #"
                placeholderTextColor={colors.textMuted}
                onSubmitEditing={handleManualJump}
              />
              <TouchableOpacity style={styles.manualJumpBtn} onPress={handleManualJump}>
                <Text style={styles.manualJumpBtnText}>Update Page</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.physicalFooterActions}>
              {!isCompleted && (
                <TouchableOpacity
                  style={styles.completeBtn}
                  onPress={() => handlePageChange(totalPages, totalPages)}
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={18}
                    color={colors.primaryForeground}
                  />
                  <Text style={styles.completeBtnText}>Mark as Completed</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.attachOutlineBtn} onPress={handlePickNewPdf}>
                <Ionicons name="attach" size={16} color={colors.textSecondary} />
                <Text style={styles.attachOutlineText}>Attach PDF File</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        <CommentsModal
          visible={commentsVisible}
          bookId={book.id}
          currentPage={currentPage}
          onClose={() => setCommentsVisible(false)}
          onJumpToPage={(page) => handlePageChange(page, totalPages)}
        />
        <HighlightsModal
          visible={highlightsVisible}
          bookId={book.id}
          currentPage={currentPage}
          onClose={() => setHighlightsVisible(false)}
          onJumpToPage={(page) => handlePageChange(page, totalPages)}
        />
        <ReviewModal
          visible={reviewVisible}
          bookId={book.id}
          bookTitle={book.title}
          isCompletionCelebration={isCompletionReview}
          onClose={() => setReviewVisible(false)}
          onSuccess={() => {}}
        />
      </SafeAreaView>
    );
  }

  // ─── FULL-SCREEN IMMERSIVE PDF READER (WEB PARITY) ───────────────────
  return (
    <View style={styles.fullScreenRoot}>
      <StatusBar style="light" hidden={isActive && !controlsVisible} />

      {/* Edge-to-Edge Full-Screen WebView */}
      <AnyWebView
        ref={webViewRef}
        source={{ html: htmlContent, baseUrl: 'https://localhost' }}
        style={styles.fullWebview}
        originWhitelist={['https://localhost', 'about:blank', 'https://*.supabase.co']}
        javaScriptEnabled
        domStorageEnabled
        bounces={false}
        overScrollMode="never"
        onShouldStartLoadWithRequest={(req: any) =>
          !req?.url ||
          req.url.startsWith('https://localhost') ||
          req.url.startsWith('about:blank') ||
          req.url.startsWith('data:')
        }
        onLoadEnd={() => {
          setTimeout(() => sendPdfToWebView(), 180);
        }}
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'WEBVIEW_READY') {
              sendPdfToWebView();
            } else if (data.type === 'STATUS' && data.text) {
              setStatusText(data.text);
            } else if (data.type === 'PAGES' && data.total) {
              setTotalPages(data.total);
            } else if (data.type === 'RENDER_SUCCESS') {
              setLoadingPdf(false);
            } else if (data.type === 'PAGE_1_THUMBNAIL' && data.thumbnail) {
              handleSaveCoverThumbnail(data.thumbnail);
            } else if (data.type === 'TOGGLE_CONTROLS') {
              setJumpInputVisible(false);
              setControlsVisible((v) => !v);
            } else if (data.type === 'SCROLL_PAGE_CHANGED' && data.page) {
              setCurrentPage(data.page);
              setManualPageInput(String(data.page));
              syncProgressDebounced(data.page, totalPagesRef.current);
              saveScrollPositionDebounced(data.page, typeof data.ratio === 'number' ? data.ratio : 0);
            } else if (data.type === 'SCROLL_POSITION' && data.page) {
              saveScrollPositionDebounced(data.page, typeof data.ratio === 'number' ? data.ratio : 0);
            } else if (data.type === 'SWIPE_NEXT') {
              if (currentPageRef.current < totalPagesRef.current) {
                handlePageChange(currentPageRef.current + 1, totalPagesRef.current);
              }
            } else if (data.type === 'SWIPE_PREV') {
              if (currentPageRef.current > 1) {
                handlePageChange(currentPageRef.current - 1, totalPagesRef.current);
              }
            } else if (data.type === 'REMOTE_STREAM_FAILED') {
              hasLoadedPdf.current = false;
              sendPdfToWebView(true, true);
            } else if (data.type === 'ERROR' || data.type === 'RENDER_ERROR') {
              setLoadingPdf(false);
              setIsReadable(false);
              if (data.message) setStatusText(data.message);
            }
          } catch {}
        }}
      />

      {/* Loading / Error Overlay */}
      {(!isReadable || loadingPdf) && (
        <View style={styles.loadingOverlay}>
          {loadingPdf && isReadable && <ActivityIndicator size="large" color={colors.primary} />}
          <Text style={styles.loadingText}>{statusText}</Text>

          <View style={styles.errorActions}>
            <TouchableOpacity style={styles.attachBtn} onPress={() => sendPdfToWebView(true)}>
              <Ionicons name="refresh" size={16} color={colors.primaryForeground} />
              <Text style={styles.attachBtnText}>Retry</Text>
            </TouchableOpacity>
            {!loadingPdf && (
              <>
                <TouchableOpacity style={styles.attachBtn} onPress={handlePickNewPdf}>
                  <Ionicons name="attach" size={16} color={colors.primaryForeground} />
                  <Text style={styles.attachBtnText}>Re-attach PDF</Text>
                </TouchableOpacity>
                {localPdfPath && (
                  <TouchableOpacity
                    style={[
                      styles.attachBtn,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        borderWidth: 1,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={handleOpenExternal}
                  >
                    <Ionicons name="open-outline" size={16} color={colors.text} />
                    <Text style={[styles.attachBtnText, { color: colors.text }]}>Open External</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </View>
      )}

      {/* Floating Translucent Top Overlay (matching web read/[bookId]/page.tsx) */}
      {controlsVisible && (
        <View
          pointerEvents="box-none"
          style={[styles.floatingTopBar, { top: Math.max(insets.top, 12) + 6 }]}
        >
          <View style={styles.floatingTopLeft}>
            <TouchableOpacity onPress={onBack} style={styles.glassCircleBtn} activeOpacity={0.8}>
              <Ionicons name="arrow-back" size={20} color="#ffffff" />
            </TouchableOpacity>

            <View style={styles.glassTitlePill}>
              <Text style={styles.glassBookTitle} numberOfLines={1}>
                {book.title}
              </Text>
              <Text style={styles.glassBookAuthor} numberOfLines={1}>
                {book.author || 'Unknown Author'} • {percentage}%
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => setControlsVisible(false)}
            style={styles.glassCircleBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="expand-outline" size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>
      )}

      {/* Floating Translucent Bottom Pill (matching web mobile controls) */}
      {controlsVisible && (
        <View
          pointerEvents="box-none"
          style={[styles.floatingBottomWrap, { bottom: Math.max(insets.bottom, 16) + 8 }]}
        >
          <View style={styles.floatingPill}>
            {/* Prev Page */}
            <TouchableOpacity
              style={[styles.pillIconBtn, currentPage <= 1 && styles.btnDisabled]}
              onPress={() => currentPage > 1 && handlePageChange(currentPage - 1, totalPages)}
              disabled={currentPage <= 1}
            >
              <Ionicons name="chevron-back" size={20} color="#ffffff" />
            </TouchableOpacity>

            {/* Page Counter / Inline Jump */}
            {jumpInputVisible ? (
              <View style={styles.inlineJumpRow}>
                <TextInput
                  style={styles.inlineJumpInput}
                  value={manualPageInput}
                  onChangeText={setManualPageInput}
                  keyboardType="numeric"
                  autoFocus
                  onSubmitEditing={handleManualJump}
                  onBlur={() => setJumpInputVisible(false)}
                />
                <Text style={styles.inlineJumpTotal}>/ {totalPages}</Text>
                <TouchableOpacity style={styles.inlineJumpGo} onPress={handleManualJump}>
                  <Text style={styles.inlineJumpGoText}>Go</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.pagePillChip}
                onPress={() => {
                  setManualPageInput(String(currentPage));
                  setJumpInputVisible(true);
                }}
              >
                <Text style={styles.pagePillCurrent}>{currentPage}</Text>
                <Text style={styles.pagePillSlash}>/</Text>
                <Text style={styles.pagePillTotal}>{totalPages}</Text>
              </TouchableOpacity>
            )}

            {/* Next Page */}
            <TouchableOpacity
              style={[styles.pillIconBtn, currentPage >= totalPages && styles.btnDisabled]}
              onPress={() =>
                currentPage < totalPages && handlePageChange(currentPage + 1, totalPages)
              }
              disabled={currentPage >= totalPages}
            >
              <Ionicons name="chevron-forward" size={20} color="#ffffff" />
            </TouchableOpacity>

            <View style={styles.pillDivider} />

            {/* Highlights */}
            <TouchableOpacity
              style={styles.pillIconBtn}
              onPress={() => setHighlightsVisible(true)}
            >
              <Ionicons name="color-wand-outline" size={18} color={colors.yellow} />
            </TouchableOpacity>

            {/* Comments */}
            <TouchableOpacity style={styles.pillIconBtn} onPress={() => setCommentsVisible(true)}>
              <Ionicons name="chatbubble-ellipses-outline" size={18} color="#ffffff" />
            </TouchableOpacity>

            {/* Display Options */}
            <TouchableOpacity
              style={[styles.pillIconBtn, displayOptionsOpen && styles.pillIconBtnActive]}
              onPress={() => setDisplayOptionsOpen(true)}
            >
              <Ionicons
                name="options-outline"
                size={18}
                color={displayOptionsOpen ? colors.primaryForeground : colors.primary}
              />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Display Options Bottom Sheet (Web Parity + Swipe-Down) */}
      <BottomSheet
        visible={displayOptionsOpen}
        onClose={() => setDisplayOptionsOpen(false)}
        header={
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Display Options</Text>
            <TouchableOpacity onPress={() => setDisplayOptionsOpen(false)}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        }
      >
        <View style={styles.optionsList}>
          {/* Reading Mode (Per-book: Page Swipe vs Webtoon Scroll vs Ebook Text) */}
          <View style={styles.optionSection}>
            <View style={styles.optionSectionHeader}>
              <Text style={styles.optionSectionTitle}>Reading Mode</Text>
              <Text style={styles.perBookBadge}>Per Book</Text>
            </View>
            <View style={styles.fitRow}>
              <TouchableOpacity
                style={[styles.fitBtn, readingMode === 'page' && styles.fitBtnActive]}
                onPress={() => applyReadingMode('page')}
              >
                <Text
                  style={[styles.fitBtnText, readingMode === 'page' && styles.fitBtnTextActive]}
                >
                  Page
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fitBtn, readingMode === 'scroll' && styles.fitBtnActive]}
                onPress={() => applyReadingMode('scroll')}
              >
                <Text
                  style={[styles.fitBtnText, readingMode === 'scroll' && styles.fitBtnTextActive]}
                >
                  Webtoon
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fitBtn, readingMode === 'ebook' && styles.fitBtnActive]}
                onPress={() => applyReadingMode('ebook')}
              >
                <Text
                  style={[styles.fitBtnText, readingMode === 'ebook' && styles.fitBtnTextActive]}
                >
                  Ebook (Text)
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Ebook Typography & Theme Controls */}
          {readingMode === 'ebook' && (
            <>
              <View style={styles.optionRow}>
                <View style={styles.optionLabelGroup}>
                  <Ionicons name="text-outline" size={18} color={colors.primary} />
                  <Text style={styles.optionLabel}>Font Size</Text>
                </View>
                <View style={styles.zoomControlRow}>
                  <TouchableOpacity style={styles.zoomBtn} onPress={() => applyEbookFontSize(-2)}>
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.zoomValue}>{ebookFontSize}px</Text>
                  <TouchableOpacity style={styles.zoomBtn} onPress={() => applyEbookFontSize(2)}>
                    <Ionicons name="add" size={16} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.optionSection}>
                <Text style={styles.optionSectionTitle}>Paper Theme</Text>
                <View style={styles.fitRow}>
                  {(
                    [
                      { id: 'dark', label: 'Dark' },
                      { id: 'sepia', label: 'Sepia' },
                      { id: 'light', label: 'Light' },
                    ] as const
                  ).map((t) => (
                    <TouchableOpacity
                      key={t.id}
                      style={[styles.fitBtn, ebookTheme === t.id && styles.fitBtnActive]}
                      onPress={() => applyEbookTheme(t.id)}
                    >
                      <Text
                        style={[
                          styles.fitBtnText,
                          ebookTheme === t.id && styles.fitBtnTextActive,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.optionSection}>
                <Text style={styles.optionSectionTitle}>Font Style</Text>
                <View style={styles.fitRow}>
                  <TouchableOpacity
                    style={[styles.fitBtn, ebookFont === 'serif' && styles.fitBtnActive]}
                    onPress={() => applyEbookFont('serif')}
                  >
                    <Text
                      style={[
                        styles.fitBtnText,
                        ebookFont === 'serif' && styles.fitBtnTextActive,
                      ]}
                    >
                      Serif (Book)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.fitBtn, ebookFont === 'sans' && styles.fitBtnActive]}
                    onPress={() => applyEbookFont('sans')}
                  >
                    <Text
                      style={[styles.fitBtnText, ebookFont === 'sans' && styles.fitBtnTextActive]}
                    >
                      Sans (Clean)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          {/* Webtoon Page Gap (shown when Scroll mode is active) */}
          {readingMode === 'scroll' && (
            <View style={styles.optionSection}>
              <View style={styles.optionSectionHeader}>
                <Text style={styles.optionSectionTitle}>Page Gap</Text>
                <Text style={styles.perBookBadge}>{scrollGap}px</Text>
              </View>
              <View style={styles.fitRow}>
                {[
                  { label: 'None', value: 0 },
                  { label: 'Tight', value: 6 },
                  { label: 'Normal', value: 16 },
                  { label: 'Wide', value: 28 },
                ].map((opt) => (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.fitBtn, scrollGap === opt.value && styles.fitBtnActive]}
                    onPress={() => applyScrollGap(opt.value)}
                  >
                    <Text
                      style={[
                        styles.fitBtnText,
                        scrollGap === opt.value && styles.fitBtnTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {readingMode !== 'ebook' && (
            <>
              {/* Night / Dark PDF Mode */}
              <View style={styles.optionRow}>
                <View style={styles.optionLabelGroup}>
                  <Ionicons name="moon-outline" size={18} color={colors.primary} />
                  <Text style={styles.optionLabel}>Dark reading mode</Text>
                </View>
                <Switch
                  value={isDarkPdf}
                  onValueChange={(val) => toggleDarkPdf(val)}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor="#ffffff"
                />
              </View>

              {/* Fit Mode */}
              <View style={styles.optionSection}>
                <Text style={styles.optionSectionTitle}>Page Fit</Text>
                <View style={styles.fitRow}>
                  <TouchableOpacity
                    style={[styles.fitBtn, fitMode === 'fit-screen' && styles.fitBtnActive]}
                    onPress={() => applyFitMode('fit-screen')}
                  >
                    <Text
                      style={[styles.fitBtnText, fitMode === 'fit-screen' && styles.fitBtnTextActive]}
                    >
                      Fit Screen
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.fitBtn, fitMode === 'fit-width' && styles.fitBtnActive]}
                    onPress={() => applyFitMode('fit-width')}
                  >
                    <Text
                      style={[styles.fitBtnText, fitMode === 'fit-width' && styles.fitBtnTextActive]}
                    >
                      Fit Width
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Zoom & Rotate */}
              <View style={styles.optionRow}>
                <View style={styles.optionLabelGroup}>
                  <Ionicons name="search-outline" size={18} color={colors.primary} />
                  <Text style={styles.optionLabel}>Zoom</Text>
                </View>
                <View style={styles.zoomControlRow}>
                  <TouchableOpacity style={styles.zoomBtn} onPress={() => applyZoomDelta(-0.25)}>
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text>
                  <TouchableOpacity style={styles.zoomBtn} onPress={() => applyZoomDelta(0.25)}>
                    <Ionicons name="add" size={16} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          {/* Quick Actions */}
          <View style={styles.quickActionRow}>
            <TouchableOpacity style={styles.quickActionBtn} onPress={handleRotate}>
              <Ionicons name="refresh" size={16} color={colors.text} />
              <Text style={styles.quickActionText}>Rotate ({rotation}°)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickActionBtn}
              onPress={() => {
                setDisplayOptionsOpen(false);
                setIsCompletionReview(false);
                setReviewVisible(true);
              }}
            >
              <Ionicons name="star-outline" size={16} color={colors.yellow} />
              <Text style={styles.quickActionText}>Rate Book</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickActionBtn} onPress={handlePickNewPdf}>
              <Ionicons name="attach" size={16} color={colors.primary} />
              <Text style={styles.quickActionText}>Replace PDF</Text>
            </TouchableOpacity>
          </View>
        </View>
      </BottomSheet>

      {/* Modals */}
      <CommentsModal
        visible={commentsVisible}
        bookId={book.id}
        currentPage={currentPage}
        onClose={() => setCommentsVisible(false)}
        onJumpToPage={(page) => handlePageChange(page, totalPages)}
      />

      <HighlightsModal
        visible={highlightsVisible}
        bookId={book.id}
        currentPage={currentPage}
        onClose={() => setHighlightsVisible(false)}
        onJumpToPage={(page) => handlePageChange(page, totalPages)}
      />

      <ReviewModal
        visible={reviewVisible}
        bookId={book.id}
        bookTitle={book.title}
        isCompletionCelebration={isCompletionReview}
        onClose={() => setReviewVisible(false)}
        onSuccess={() => {}}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  // Full-Screen Immersive PDF Reader
  fullScreenRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  fullWebview: {
    flex: 1,
    backgroundColor: colors.background,
  },
  floatingTopBar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    zIndex: 20,
  },
  floatingTopLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  glassCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(11, 20, 15, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  glassTitlePill: {
    flex: 1,
    maxWidth: 230,
    backgroundColor: 'rgba(11, 20, 15, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  glassBookTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  glassBookAuthor: {
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 1,
  },
  floatingBottomWrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center',
    zIndex: 20,
  },
  floatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(11, 20, 15, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  pillIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillIconBtnActive: {
    backgroundColor: colors.primary,
  },
  pillDivider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginHorizontal: 2,
  },
  pagePillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  pagePillCurrent: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff',
  },
  pagePillSlash: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.45)',
  },
  pagePillTotal: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  btnDisabled: {
    opacity: 0.3,
  },
  inlineJumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  inlineJumpInput: {
    width: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 3,
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  inlineJumpTotal: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  inlineJumpGo: {
    backgroundColor: colors.primary,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  inlineJumpGoText: {
    color: colors.primaryForeground,
    fontSize: 11,
    fontWeight: '700',
  },
  // Display Options Sheet
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  optionsList: {
    gap: spacing.md,
  },
  optionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  optionSection: {
    gap: spacing.xs,
  },
  optionSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionSectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  perBookBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryMuted,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  fitRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  fitBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  fitBtnActive: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
  fitBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  fitBtnTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  zoomControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  zoomBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    minWidth: 44,
    textAlign: 'center',
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
  },
  // Loading / Error Overlay
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 20, 15, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
    zIndex: 15,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: spacing.md,
  },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  attachBtnText: {
    color: colors.primaryForeground,
    fontSize: 12,
    fontWeight: '700',
  },
  // Physical Book Tracker
  physicalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  floatingIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  timerBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  physicalContainer: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  physicalCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
  },
  physicalCover: {
    width: 130,
    height: 190,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  physicalCoverPlaceholder: {
    width: 130,
    height: 190,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  physicalBadge: {
    backgroundColor: colors.warningMuted,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
    marginBottom: spacing.sm,
  },
  physicalBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warning,
  },
  physicalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  physicalAuthor: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.lg,
  },
  physicalProgressBox: {
    width: '100%',
    marginBottom: spacing.lg,
  },
  physicalProgressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  physicalPercent: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  physicalPageStat: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginBottom: spacing.md,
  },
  stepBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  stepBtnPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  stepBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  stepBtnPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primaryForeground,
  },
  manualJumpRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginBottom: spacing.lg,
  },
  manualJumpInput: {
    flex: 1,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    textAlign: 'center',
  },
  manualJumpBtn: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  manualJumpBtnText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  physicalFooterActions: {
    width: '100%',
    gap: spacing.sm,
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  completeBtnText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 14,
  },
  attachOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  attachOutlineText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
});
