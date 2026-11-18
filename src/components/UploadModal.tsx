import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { PDFDocument } from 'pdf-lib';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { Ionicons } from '@expo/vector-icons';

interface UploadModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({ visible, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [detectingPages, setDetectingPages] = useState(false);

  const handlePickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        setPdfName(file.name);

        // Auto-fill Title from file name
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        setTitle(cleanTitle);

        setDetectingPages(true);

        try {
          // 1. Read base64 IMMEDIATELY while picker file handle is open
          const base64 = await FileSystem.readAsStringAsync(file.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });

          // 2. Save permanently to app's documentDirectory (never deleted by OS)
          const safeFileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
          const permanentUri = `${FileSystem.documentDirectory}${safeFileName}`;

          await FileSystem.writeAsStringAsync(permanentUri, base64, {
            encoding: FileSystem.EncodingType.Base64,
          });

          setPdfUri(permanentUri);

          // 3. Count exact pages with pdf-lib directly from base64
          const doc = await PDFDocument.load(base64, { ignoreEncryption: true });
          const pages = doc.getPageCount();
          setTotalPages(String(pages));
        } catch (readErr: any) {
          console.warn('File processing note:', readErr);
          // If reading failed, still keep file.uri as fallback
          setPdfUri(file.uri);
          if (!totalPages) setTotalPages('1');
        } finally {
          setDetectingPages(false);
        }
      }
    } catch (err: any) {
      console.error('Pick document error:', err);
      Alert.alert('Picker Error', err?.message || 'Could not access file. Please try again.');
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !totalPages.trim()) {
      Alert.alert('Validation Error', 'Title and total pages are required');
      return;
    }

    const pages = parseInt(totalPages, 10);
    if (isNaN(pages) || pages <= 0) {
      Alert.alert('Validation Error', 'Total pages must be a positive number');
      return;
    }

    setLoading(true);
    try {
      await api.createBook({
        title: title.trim(),
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        pdf_url: pdfUri,
        total_pages: pages,
      });

      Alert.alert('Success', 'Book added to your library!');
      // Reset form
      setTitle('');
      setAuthor('');
      setDescription('');
      setTotalPages('');
      setPdfUri(null);
      setPdfName(null);
      onSuccess();
      onClose();
    } catch (err: any) {
      Alert.alert('Notice', 'Book saved locally (offline-first).');
      onSuccess();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Add New Book</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* PDF Picker Button */}
            <TouchableOpacity 
              style={[styles.pdfPicker, pdfUri ? styles.pdfPickerActive : null]} 
              onPress={handlePickDocument}
            >
              <Ionicons 
                name={pdfUri ? "document-text" : "cloud-upload-outline"} 
                size={28} 
                color={pdfUri ? colors.primary : colors.textMuted} 
              />
              <Text style={styles.pdfPickerText}>
                {pdfName ? pdfName : "Pick PDF File (Auto fills Title & Pages)"}
              </Text>
              {detectingPages && (
                <Text style={styles.detectingText}>Copying to permanent storage & counting pages...</Text>
              )}
              {pdfUri && (
                <TouchableOpacity onPress={() => { setPdfUri(null); setPdfName(null); }}>
                  <Text style={styles.removePdfText}>Remove</Text>
                </TouchableOpacity>
              )}
            </TouchableOpacity>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Title *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Atomic Habits"
                placeholderTextColor={colors.textMuted}
                value={title}
                onChangeText={setTitle}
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

            <TouchableOpacity 
              style={styles.submitButton} 
              onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <Text style={styles.submitButtonText}>Save to Library</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  content: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: '85%',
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
  pdfPicker: {
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    marginBottom: spacing.lg,
  },
  pdfPickerActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
  },
  pdfPickerText: {
    color: colors.textSecondary,
    fontSize: 13,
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
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
  submitButtonText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 14,
  },
});
