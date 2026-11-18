import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions, TextInput, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
const AnyWebView = WebView as any;
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { Book } from '../types';
import { api } from '../lib/api';
import { colors, radius, spacing } from '../lib/theme';
import { CommentsModal } from '../components/CommentsModal';
import { ReviewModal } from '../components/ReviewModal';
import { Ionicons } from '@expo/vector-icons';

interface ReaderScreenProps {
  book: Book;
  onBack: () => void;
}

export const ReaderScreen: React.FC<ReaderScreenProps> = ({ book, onBack }) => {
  const initialPage = book.reading_progress?.[0]?.current_page || 1;
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [totalPages, setTotalPages] = useState<number>(book.total_pages || 1);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  // PDF State
  const [pdfSource, setPdfSource] = useState<string | null>(book.pdf_url);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [statusText, setStatusText] = useState('Loading document...');
  const [isReadable, setIsReadable] = useState(true);
  const webViewRef = useRef<WebView>(null);
  const isSending = useRef<boolean>(false);

  // Manual Page Input
  const [manualPageInput, setManualPageInput] = useState(String(currentPage));

  // Session Tracking
  const sessionStartTime = useRef<number>(Date.now());
  const startPage = useRef<number>(currentPage);

  useEffect(() => {
    return () => {
      const durationSeconds = Math.round((Date.now() - sessionStartTime.current) / 1000);
      const pagesRead = Math.max(0, currentPage - startPage.current);
      api.recordSession(book.id, durationSeconds, pagesRead);
    };
  }, [book.id, currentPage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      // Auto-dismiss loading spinner after 4 seconds to never trap the user
      setLoadingPdf(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  const sendPdfToWebView = async () => {
    if (!webViewRef.current || isSending.current) return;

    if (!pdfSource) {
      setLoadingPdf(false);
      setIsReadable(false);
      setStatusText('No PDF attached.');
      return;
    }

    isSending.current = true;
    try {
      setStatusText('Reading PDF file...');
      if (pdfSource.startsWith('http://') || pdfSource.startsWith('https://')) {
        webViewRef.current.postMessage(JSON.stringify({
          type: 'LOAD_URL',
          url: pdfSource,
          initialPage: currentPage,
        }));
      } else {
        const base64 = await FileSystem.readAsStringAsync(pdfSource, {
          encoding: FileSystem.EncodingType.Base64,
        });
        setIsReadable(true);
        setStatusText('Rendering page ' + currentPage + '...');
        webViewRef.current.postMessage(JSON.stringify({
          type: 'LOAD_BASE64',
          base64: base64,
          initialPage: currentPage,
        }));
      }
    } catch (err: any) {
      console.warn('sendPdfToWebView error:', err);
      setIsReadable(false);
      setStatusText('The cached PDF file was cleared by Android. Please re-attach the file below.');
      setLoadingPdf(false);
    } finally {
      isSending.current = false;
    }
  };

  const handleOpenInNativeViewer = async () => {
    if (!pdfSource || !isReadable) {
      Alert.alert('File Expired', 'Please re-attach the PDF file first.');
      return;
    }

    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdfSource, {
          mimeType: 'application/pdf',
          dialogTitle: 'Buka Buku: ' + book.title,
        });
      } else {
        Alert.alert('Notice', 'Native viewer sharing is not available.');
      }
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Cannot open PDF in native viewer');
    }
  };

  const handlePickNewPdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];

        // 1. Read base64 immediately
        const base64 = await FileSystem.readAsStringAsync(file.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });

        // 2. Save permanently to documentDirectory
        const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
        const permanentUri = `${FileSystem.documentDirectory}${safeName}`;
        await FileSystem.writeAsStringAsync(permanentUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });

        setPdfSource(permanentUri);
        setIsReadable(true);
        setLoadingPdf(true);
        setStatusText('Rendering PDF...');

        await api.createBook({
          title: book.title,
          author: book.author || undefined,
          description: book.description || undefined,
          pdf_url: permanentUri,
          total_pages: totalPages,
        });

        setTimeout(() => {
          sendPdfToWebView();
        }, 300);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to pick PDF');
    }
  };

  const handlePageChange = async (page: number, total: number) => {
    setCurrentPage(page);
    setTotalPages(total);
    setManualPageInput(String(page));

    webViewRef.current?.injectJavaScript(`
      if (window.goToPage) { window.goToPage(${page}); }
      true;
    `);

    try {
      const res = await api.updateProgress(book.id, page, total);
      if (res.status === 'completed' && book.reading_progress?.[0]?.status !== 'completed') {
        setReviewVisible(true);
      }
    } catch (err) {
      console.error('Failed to sync progress:', err);
    }
  };

  const handleManualJump = () => {
    const p = parseInt(manualPageInput, 10);
    if (!isNaN(p) && p >= 1 && p <= totalPages) {
      handlePageChange(p, totalPages);
    } else {
      setManualPageInput(String(currentPage));
    }
  };

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes">
      <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js"></script>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          background-color: #0a0a0a;
          color: #f4f4f5;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          display: flex;
          flex-direction: column;
          align-items: center;
          justifyContent: flex-start;
          min-height: 100vh;
          padding: 8px;
        }
        #canvas-wrapper {
          width: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          margin-top: 4px;
        }
        #pdf-canvas {
          max-width: 100%;
          height: auto;
          border-radius: 4px;
          box-shadow: 0 4px 16px rgba(0,0,0,0.8);
          background-color: #ffffff;
        }
        #status-box {
          font-size: 13px;
          color: #a1a1aa;
          text-align: center;
          padding: 24px 16px;
          line-height: 1.5;
        }
      </style>
    </head>
    <body>
      <div id="status-box">Menyiapkan Engine PDF...</div>
      <div id="canvas-wrapper">
        <canvas id="pdf-canvas" style="display: none;"></canvas>
      </div>

      <script>
        let pdfInstance = null;
        let activePage = ${currentPage};
        const canvas = document.getElementById('pdf-canvas');
        const statusBox = document.getElementById('status-box');
        const ctx = canvas.getContext('2d');

        function setStatus(text) {
          if (statusBox) {
            statusBox.style.display = 'block';
            statusBox.innerText = text;
          }
        }

        function renderPage(num) {
          if (!pdfInstance) {
            setStatus('PDF belum siap.');
            return;
          }
          setStatus('Memuat halaman ' + num + '...');

          pdfInstance.getPage(num).then(page => {
            const viewport = page.getViewport({ scale: 1.5 });
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            canvas.style.display = 'block';
            if (statusBox) statusBox.style.display = 'none';

            page.render({
              canvasContext: ctx,
              viewport: viewport
            }).promise.then(function() {
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'RENDER_SUCCESS', page: num }));
              }
            }).catch(function(renderErr) {
              setStatus('Gagal render halaman: ' + (renderErr ? renderErr.message : ''));
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'RENDER_ERROR', message: renderErr ? renderErr.message : '' }));
              }
            });
          }).catch(err => {
            setStatus('Gagal menampilkan halaman ' + num + ': ' + (err ? err.message : ''));
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'RENDER_ERROR', message: err ? err.message : '' }));
            }
          });
        }

        window.goToPage = function(num) {
          activePage = num;
          renderPage(num);
        };

        function processPdfData(bytesOrUrl, targetPage) {
          if (typeof pdfjsLib === 'undefined') {
            setStatus('Menyiapkan viewer PDF...');
            setTimeout(function() { processPdfData(bytesOrUrl, targetPage); }, 400);
            return;
          }

          try {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
          } catch(e) {}

          setStatus('Membaca struktur dokumen...');
          pdfjsLib.getDocument(bytesOrUrl).promise.then(pdf => {
            pdfInstance = pdf;
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PAGES', total: pdf.numPages }));
            }
            renderPage(targetPage || activePage);
          }).catch(err => {
            setStatus('Catatan: ' + (err ? err.message : 'Gagal memproses file PDF'));
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', message: err ? err.message : '' }));
            }
          });
        }

        function handleIncomingMessage(event) {
          try {
            const payload = JSON.parse(event.data);
            if (payload.type === 'LOAD_BASE64') {
              setStatus('Mengonversi file...');
              const raw = atob(payload.base64);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) {
                bytes[i] = raw.charCodeAt(i);
              }
              processPdfData({ data: bytes }, payload.initialPage);
            } else if (payload.type === 'LOAD_URL') {
              setStatus('Mengunduh PDF online...');
              processPdfData(payload.url, payload.initialPage);
            }
          } catch(e) {
            setStatus('Format data error: ' + e.message);
          }
        }

        window.addEventListener('message', handleIncomingMessage);
        document.addEventListener('message', handleIncomingMessage);

        function notifyAppReady() {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'WEBVIEW_READY' }));
          } else {
            setTimeout(notifyAppReady, 100);
          }
        }
        notifyAppReady();
      </script>
    </body>
    </html>
  `;

  return (
    <SafeAreaView style={styles.safe}>
      {/* Top Navbar */}
      {controlsVisible && (
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onBack} style={styles.navBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.titleContainer}>
            <Text style={styles.bookTitle} numberOfLines={1}>{book.title}</Text>
            <Text style={styles.bookAuthor} numberOfLines={1}>{book.author || 'Unknown Author'}</Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {pdfSource && isReadable && (
              <TouchableOpacity onPress={handleOpenInNativeViewer} style={styles.actionBtn}>
                <Ionicons name="open-outline" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setCommentsVisible(true)} style={styles.navBtn}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Main Reader Content */}
      <View style={styles.readerContainer}>
        <AnyWebView
          ref={webViewRef}
          source={{ html: htmlContent, baseUrl: 'https://localhost' }}
          style={styles.webview}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          allowUniversalAccessFromFileURLs
          mixedContentMode="always"
          onLoadEnd={() => {
            setTimeout(() => {
              sendPdfToWebView();
            }, 300);
          }}
          onMessage={(event: any) => {
            try {
              const data = JSON.parse(event.nativeEvent.data);
              if (data.type === 'WEBVIEW_READY') {
                sendPdfToWebView();
              } else if (data.type === 'PAGES' && data.total) {
                setTotalPages(data.total);
                setLoadingPdf(false);
              } else if (data.type === 'RENDER_SUCCESS') {
                setLoadingPdf(false);
              } else if (data.type === 'ERROR' || data.type === 'RENDER_ERROR') {
                setLoadingPdf(false);
                if (data.message) {
                  setStatusText(data.message);
                }
              }
            } catch {}
          }}
        />

        {/* Quick Launch Banner for Native App Reader */}
        {pdfSource && isReadable && (
          <View style={styles.nativePromptBar}>
            <TouchableOpacity 
              style={styles.nativeLaunchBtn} 
              onPress={handleOpenInNativeViewer}
              activeOpacity={0.8}
            >
              <Ionicons name="eye" size={16} color="#ffffff" />
              <Text style={styles.nativeLaunchText}>Buka di PDF Viewer HP (Drive/Acrobat)</Text>
            </TouchableOpacity>
          </View>
        )}

        {(!isReadable || loadingPdf) && (
          <View style={styles.loadingOverlay}>
            {loadingPdf && isReadable && <ActivityIndicator size="large" color={colors.primary} />}
            <Text style={styles.loadingText}>{statusText}</Text>
            
            <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.md }}>
              <TouchableOpacity style={styles.attachBtn} onPress={handlePickNewPdf}>
                <Ionicons name="attach" size={16} color="#ffffff" />
                <Text style={styles.attachBtnText}>{isReadable ? "Ganti File PDF" : "Lampirkan Ulang File PDF"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Bottom Progress Bar */}
      {controlsVisible && (
        <View style={styles.bottomBar}>
          <TouchableOpacity 
            style={[styles.pageNavBtn, currentPage <= 1 && styles.btnDisabled]} 
            onPress={() => currentPage > 1 && handlePageChange(currentPage - 1, totalPages)}
            disabled={currentPage <= 1}
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.progressInfo}>
            <Text style={styles.progressText}>Page {currentPage} of {totalPages}</Text>
            <Text style={styles.progressPercentText}>
              {Math.round((currentPage / (totalPages || 1)) * 100)}%
            </Text>
          </View>

          <TouchableOpacity 
            style={[styles.pageNavBtn, currentPage >= totalPages && styles.btnDisabled]} 
            onPress={() => currentPage < totalPages && handlePageChange(currentPage + 1, totalPages)}
            disabled={currentPage >= totalPages}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>
      )}

      {/* Modals */}
      <CommentsModal
        visible={commentsVisible}
        bookId={book.id}
        currentPage={currentPage}
        onClose={() => setCommentsVisible(false)}
      />

      <ReviewModal
        visible={reviewVisible}
        bookId={book.id}
        bookTitle={book.title}
        onClose={() => setReviewVisible(false)}
        onSuccess={() => {}}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  navBtn: {
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  actionBtn: {
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
  },
  titleContainer: {
    flex: 1,
    marginHorizontal: spacing.md,
  },
  bookTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  bookAuthor: {
    fontSize: 11,
    color: colors.textMuted,
  },
  readerContainer: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    position: 'relative',
  },
  webview: {
    flex: 1,
    width: Dimensions.get('window').width,
    height: '100%',
    backgroundColor: '#0a0a0a',
  },
  nativePromptBar: {
    position: 'absolute',
    top: 10,
    left: 16,
    right: 16,
    zIndex: 10,
  },
  nativeLaunchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(24, 24, 27, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.4)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  nativeLaunchText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 10, 10, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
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
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pageNavBtn: {
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  btnDisabled: {
    opacity: 0.3,
  },
  progressInfo: {
    alignItems: 'center',
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  progressPercentText: {
    fontSize: 10,
    color: colors.primary,
    fontWeight: '700',
  },
});
