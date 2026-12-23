import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Image,
  Switch,
} from 'react-native';
import { WebView } from 'react-native-webview';
const AnyWebView = WebView as any;
import { PDFDocument } from 'pdf-lib';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { pickFileAndSavePermanently, saveBase64ToPermanentFile } from '../lib/fileUtils';
import { useDialog } from './AppDialog';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface UploadModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const COVER_RENDER_HTML = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js" integrity="sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W" crossorigin="anonymous" onerror="var s=document.createElement('script');s.src='https://unpkg.com/pdfjs-dist@2.16.105/build/pdf.min.js';s.integrity='sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W';s.crossOrigin='anonymous';document.head.appendChild(s);"></script>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    let chunks = [];
    window.__reset = function() { chunks = []; };
    window.__chunk = function(c) { chunks.push(c); };
    window.__renderCover = function() {
      if (typeof pdfjsLib === 'undefined') {
        setTimeout(window.__renderCover, 300);
        return;
      }
      try {
        const b64 = chunks.join('');
        chunks = [];
        const raw = atob(b64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

        pdfjsLib.getDocument({ data: bytes, disableWorker: true }).promise.then(function(pdf) {
          const total = pdf.numPages;
          pdf.getPage(1).then(function(page) {
            const viewport = page.getViewport({ scale: 1.0 });
            const canvas = document.getElementById('c');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d');
            page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {
              const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'COVER_DONE',
                totalPages: total,
                dataUrl: dataUrl
              }));
            }).catch(function(err) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'COVER_ERR', message: err.message }));
            });
          });
        }).catch(function(err) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'COVER_ERR', message: err.message }));
        });
      } catch (e) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'COVER_ERR', message: e.message }));
      }
    };
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'READY' }));
  </script>
</body>
</html>
`;

export const UploadModal: React.FC<UploadModalProps> = ({ visible, onClose, onSuccess }) => {
  const { showDialog, showToast } = useDialog();
  const [title, setTitle] = useState('');
  const [titleEditedManually, setTitleEditedManually] = useState(false);
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [isCustomCover, setIsCustomCover] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detectingPages, setDetectingPages] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);

  const coverWebViewRef = useRef<WebView>(null);
  const pendingBase64Ref = useRef<string | null>(null);

  const streamBase64ForCover = async (base64: string) => {
    if (!coverWebViewRef.current) return;
    setGeneratingCover(true);
    try {
      const CHUNK_SIZE = 256 * 1024;
      const totalChunks = Math.ceil(base64.length / CHUNK_SIZE);
      coverWebViewRef.current.injectJavaScript(`if (window.__reset) window.__reset(); true;`);
      for (let i = 0; i < totalChunks; i++) {
        const chunk = base64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        coverWebViewRef.current?.injectJavaScript(
          `if (window.__chunk) window.__chunk("${chunk}"); true;`
        );
        if (i % 4 === 3) {
          await new Promise((r) => setTimeout(r, 15));
        }
      }
      coverWebViewRef.current?.injectJavaScript(
        `if (window.__renderCover) window.__renderCover(); true;`
      );
    } catch {
      setGeneratingCover(false);
    }
  };

  const handlePickDocument = async () => {
    setDetectingPages(true);
    try {
      const picked = await pickFileAndSavePermanently('application/pdf', 'book', 'pdf');
      if (picked.canceled || !picked.base64 || !picked.permanentUri) {
        return;
      }

      const fileName = picked.name || 'document.pdf';
      setPdfName(fileName);
      setPdfUri(picked.permanentUri);

      if (!titleEditedManually || !title.trim()) {
        // Default title matches uploaded PDF filename (without .pdf extension)
        const baseName = fileName.replace(/\.pdf$/i, '').trim();
        setTitle(baseName || fileName);
      }

      // Count exact pages with pdf-lib
      try {
        const doc = await PDFDocument.load(picked.base64, { ignoreEncryption: true });
        const pages = doc.getPageCount();
        if (pages > 0) setTotalPages(String(pages));
      } catch {}

      // Auto-generate cover from Page 1 if user hasn't picked a custom cover
      if (!isCustomCover) {
        pendingBase64Ref.current = picked.base64;
        streamBase64ForCover(picked.base64);
      }
    } catch (err: any) {
      console.error('Pick document error:', err);
      showDialog({
        title: 'PDF Error',
        message: err?.message || 'Could not read the selected PDF file.',
        variant: 'error',
      });
      setPdfUri(null);
      setPdfName(null);
    } finally {
      setDetectingPages(false);
    }
  };

  const handlePickCover = async () => {
    try {
      const picked = await pickFileAndSavePermanently('image/*', 'cover', 'jpg');
      if (!picked.canceled && picked.permanentUri) {
        setCoverUri(picked.permanentUri);
        setIsCustomCover(true);
      }
    } catch (err: any) {
      showDialog({
        title: 'Cover Error',
        message: err?.message || 'Could not pick cover image.',
        variant: 'error',
      });
    }
  };

  const resetForm = () => {
    setTitle('');
    setTitleEditedManually(false);
    setAuthor('');
    setDescription('');
    setTotalPages('');
    setPdfUri(null);
    setPdfName(null);
    setCoverUri(null);
    setIsCustomCover(false);
    setIsFavorite(false);
    setGeneratingCover(false);
    pendingBase64Ref.current = null;
  };

  const handleSubmit = async () => {
    if (!title.trim() || !totalPages.trim()) {
      showDialog({
        title: 'Validation Error',
        message: 'Title and total pages are required.',
        variant: 'warning',
      });
      return;
    }

    const pages = parseInt(totalPages, 10);
    if (isNaN(pages) || pages <= 0) {
      showDialog({
        title: 'Validation Error',
        message: 'Total pages must be a positive number.',
        variant: 'warning',
      });
      return;
    }

    setLoading(true);
    try {
      await api.createBook({
        title: title.trim(),
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        cover_url: coverUri,
        pdf_url: pdfUri,
        total_pages: pages,
        is_favorite: isFavorite,
      });

      resetForm();
      showToast('Book added to library');
      onSuccess();
      onClose();
    } catch {
      showToast('Book saved locally (offline-first)', 'default');
      resetForm();
      onSuccess();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.content}
      header={
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Add New Book</Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >

          {/* Hidden WebView for auto-rendering Page 1 as Cover */}
          <View style={styles.hiddenWebView}>
            <AnyWebView
              ref={coverWebViewRef}
              source={{ html: COVER_RENDER_HTML, baseUrl: 'https://localhost' }}
              originWhitelist={['https://localhost', 'about:blank']}
              javaScriptEnabled
              onMessage={async (event: any) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data.type === 'READY' && pendingBase64Ref.current) {
                    const b64 = pendingBase64Ref.current;
                    pendingBase64Ref.current = null;
                    streamBase64ForCover(b64);
                  } else if (data.type === 'COVER_DONE') {
                    if (data.totalPages && (!totalPages || totalPages === '1')) {
                      setTotalPages(String(data.totalPages));
                    }
                    if (data.dataUrl && !isCustomCover) {
                      const imgBase64 = data.dataUrl.replace(/^data:image\/jpeg;base64,/, '');
                      const coverPath = await saveBase64ToPermanentFile(
                        imgBase64,
                        `cover_pdf_${Date.now()}.jpg`
                      );
                      setCoverUri(coverPath);
                    }
                    setGeneratingCover(false);
                  } else if (data.type === 'COVER_ERR') {
                    setGeneratingCover(false);
                  }
                } catch {
                  setGeneratingCover(false);
                }
              }}
            />
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* PDF & Cover Pickers */}
            <View style={styles.pickerRow}>
              <TouchableOpacity
                style={[styles.coverPicker, coverUri ? styles.pickerActive : null]}
                onPress={handlePickCover}
              >
                {generatingCover ? (
                  <>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.coverPickerLabel}>Page 1...</Text>
                  </>
                ) : coverUri ? (
                  <Image source={{ uri: coverUri }} style={styles.coverPreview} resizeMode="cover" />
                ) : (
                  <>
                    <Ionicons name="image-outline" size={22} color={colors.textMuted} />
                    <Text style={styles.coverPickerLabel}>Auto Cover</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.pdfPicker, pdfUri ? styles.pickerActive : null]}
                onPress={handlePickDocument}
              >
                <Ionicons
                  name={pdfUri ? 'document-text' : 'cloud-upload-outline'}
                  size={26}
                  color={pdfUri ? colors.primary : colors.textMuted}
                />
                <Text style={styles.pdfPickerText} numberOfLines={2}>
                  {pdfName ? pdfName : 'Pick PDF (Auto cover & pages)\nLeave empty for Physical Book'}
                </Text>
                {detectingPages && (
                  <Text style={styles.detectingText}>Reading PDF & counting pages...</Text>
                )}
                {pdfUri && (
                  <TouchableOpacity
                    onPress={() => {
                      setPdfUri(null);
                      setPdfName(null);
                      if (!isCustomCover) setCoverUri(null);
                    }}
                  >
                    <Text style={styles.removePdfText}>Remove PDF</Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Title *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Atomic Habits"
                placeholderTextColor={colors.textMuted}
                value={title}
                onChangeText={(val) => {
                  setTitle(val);
                  setTitleEditedManually(val.trim().length > 0);
                }}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Author</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. James Clear"
                placeholderTextColor={colors.textMuted}
                value={author}
                onChangeText={setAuthor}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Total Pages *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 320"
                placeholderTextColor={colors.textMuted}
                value={totalPages}
                onChangeText={setTotalPages}
                keyboardType="numeric"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Short summary or reading goal..."
                placeholderTextColor={colors.textMuted}
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons
                  name={isFavorite ? 'heart' : 'heart-outline'}
                  size={18}
                  color={isFavorite ? colors.destructive : colors.textSecondary}
                />
                <Text style={styles.switchLabel}>Mark as Favorite</Text>
              </View>
              <Switch
                value={isFavorite}
                onValueChange={setIsFavorite}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#ffffff"
              />
            </View>

            <TouchableOpacity
              style={[styles.submitButton, (loading || detectingPages) && { opacity: 0.6 }]}
              onPress={handleSubmit}
              disabled={loading || detectingPages}
            >
              {loading ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <Text style={styles.submitButtonText}>Save to Library</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  content: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    maxHeight: '88%',
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  hiddenWebView: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    pointerEvents: 'none',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  coverPicker: {
    width: 82,
    height: 112,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    gap: 4,
  },
  coverPreview: {
    width: '100%',
    height: '100%',
  },
  coverPickerLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
  },
  pdfPicker: {
    flex: 1,
    minHeight: 112,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  pickerActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  pdfPickerText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  detectingText: {
    color: colors.primary,
    fontSize: 11,
    marginTop: 4,
    fontWeight: '600',
  },
  removePdfText: {
    color: colors.destructive,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  inputGroup: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
  },
  textArea: {
    height: 70,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  submitButtonText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 14,
  },
});
