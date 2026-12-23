import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import { pickFileAndSavePermanently } from '../lib/fileUtils';
import { Book } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { useDialog } from './AppDialog';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface EditBookModalProps {
  visible: boolean;
  book: Book | null;
  onClose: () => void;
  onSuccess: (updated: Book) => void;
}

export const EditBookModal: React.FC<EditBookModalProps> = ({
  visible,
  book,
  onClose,
  onSuccess,
}) => {
  const { showDialog, showToast } = useDialog();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && book) {
      setTitle(book.title);
      setAuthor(book.author || '');
      setDescription(book.description || '');
      setTotalPages(String(book.total_pages || 1));
      setCoverUri(book.cover_url || null);
    }
  }, [visible, book]);

  const handlePickCover = async () => {
    try {
      const picked = await pickFileAndSavePermanently('image/*', 'cover_edit', 'jpg');
      if (!picked.canceled && picked.permanentUri) {
        setCoverUri(picked.permanentUri);
      }
    } catch (err: any) {
      showDialog({
        title: 'Cover Error',
        message: err?.message || 'Failed to select cover image.',
        variant: 'error',
      });
    }
  };

  const handleSave = async () => {
    if (!book) return;
    const pages = parseInt(totalPages, 10);
    if (!title.trim() || isNaN(pages) || pages < 1) {
      showDialog({
        title: 'Validation Error',
        message: 'Title and Total Pages (min 1) are required.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateBook(book.id, {
        title: title.trim(),
        author: author.trim() || null,
        description: description.trim() || null,
        total_pages: pages,
        cover_url: coverUri,
      });

      if (updated) {
        onSuccess(updated);
      }
      showToast('Book details updated');
      onClose();
    } catch (err: any) {
      showDialog({
        title: 'Update Failed',
        message: err?.message || 'Failed to update book.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!book) return null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheet}
      header={
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <Ionicons name="create-outline" size={20} color={colors.primary} />
            <Text style={styles.headerTitle}>Edit Book Info</Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Cover Picker */}
            <View style={styles.coverRow}>
              <TouchableOpacity style={styles.coverBox} onPress={handlePickCover} activeOpacity={0.8}>
                {coverUri ? (
                  <Image source={{ uri: coverUri }} style={styles.coverImg} resizeMode="cover" />
                ) : (
                  <View style={styles.coverPlaceholder}>
                    <Ionicons name="image-outline" size={26} color={colors.textMuted} />
                    <Text style={styles.coverPlaceholderText}>Add Cover</Text>
                  </View>
                )}
              </TouchableOpacity>
              <View style={styles.coverActions}>
                <Text style={styles.coverHint}>Tap the cover to choose an image from your device.</Text>
                <View style={styles.coverBtnRow}>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={handlePickCover}>
                    <Ionicons name="cloud-upload-outline" size={14} color={colors.text} />
                    <Text style={styles.secondaryBtnText}>Change Cover</Text>
                  </TouchableOpacity>
                  {coverUri && (
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { borderColor: colors.destructive }]}
                      onPress={() => setCoverUri(null)}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.destructive} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Title *</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="Book title"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Author</Text>
              <TextInput
                style={styles.input}
                value={author}
                onChangeText={setAuthor}
                placeholder="Author name"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Total Pages *</Text>
              <TextInput
                style={styles.input}
                value={totalPages}
                onChangeText={setTotalPages}
                placeholder="e.g. 320"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="Short summary..."
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
              />
            </View>

            <View style={styles.footerRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={saving}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <Text style={styles.saveBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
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
  sheet: {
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  coverRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
    alignItems: 'center',
  },
  coverBox: {
    width: 84,
    height: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    overflow: 'hidden',
    backgroundColor: colors.surfaceSubtle,
  },
  coverImg: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  coverPlaceholderText: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '600',
  },
  coverActions: {
    flex: 1,
    gap: spacing.sm,
  },
  coverHint: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  coverBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  secondaryBtnText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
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
    height: 84,
    textAlignVertical: 'top',
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: colors.textSecondary,
    fontWeight: '600',
    fontSize: 14,
  },
  saveBtn: {
    flex: 2,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  saveBtnText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 14,
  },
});
