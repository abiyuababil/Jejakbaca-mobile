import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { Highlight, HighlightColor } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { useDialog } from './AppDialog';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface HighlightsModalProps {
  visible: boolean;
  bookId: string;
  currentPage: number;
  onClose: () => void;
  onJumpToPage?: (page: number) => void;
}

const TAG_COLORS: { id: HighlightColor; hex: string; label: string }[] = [
  { id: 'yellow', hex: '#eab308', label: 'Yellow' },
  { id: 'green', hex: '#39E079', label: 'Green' },
  { id: 'blue', hex: '#3b82f6', label: 'Blue' },
  { id: 'pink', hex: '#ec4899', label: 'Pink' },
];

const getColorHex = (color: string) =>
  TAG_COLORS.find((c) => c.id === color)?.hex || '#39E079';

export const HighlightsModal: React.FC<HighlightsModalProps> = ({
  visible,
  bookId,
  currentPage,
  onClose,
  onJumpToPage,
}) => {
  const { showDialog, showToast } = useDialog();
  const [viewMode, setViewMode] = useState<'page' | 'all'>('page');
  const [items, setItems] = useState<Highlight[]>([]);
  const [loading, setLoading] = useState(false);

  // Spacious composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('green');
  const [submitting, setSubmitting] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');

  const fetchItems = async () => {
    setLoading(true);
    try {
      const data = await api.getHighlights(bookId, viewMode === 'page' ? currentPage : undefined);
      setItems(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      fetchItems();
    } else {
      setComposerOpen(false);
    }
  }, [visible, currentPage, viewMode]);

  const handleAdd = async () => {
    if (!commentText.trim()) return;
    setSubmitting(true);
    try {
      const created = await api.createHighlight({
        bookId,
        pageNumber: currentPage,
        textContent: commentText.trim(),
        color: selectedColor,
      });
      setItems((prev) => [created, ...prev]);
      setCommentText('');
      setComposerOpen(false);
      showToast('Comment saved');
    } catch (err: any) {
      showDialog({
        title: 'Error',
        message: err?.message || 'Failed to save comment.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    try {
      await api.updateHighlight(editingId, { note: editNote.trim() || null });
      setItems((prev) =>
        prev.map((h) => (h.id === editingId ? { ...h, note: editNote.trim() || null } : h))
      );
      setEditingId(null);
      setEditNote('');
      showToast('Comment updated');
    } catch {
      showDialog({ title: 'Error', message: 'Failed to update comment.', variant: 'error' });
    }
  };

  const handleDelete = (id: string) => {
    showDialog({
      title: 'Delete Comment',
      message: 'Remove this comment permanently?',
      variant: 'warning',
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteHighlight(id);
              setItems((prev) => prev.filter((h) => h.id !== id));
              showToast('Comment removed');
            } catch {
              showDialog({
                title: 'Error',
                message: 'Failed to delete comment.',
                variant: 'error',
              });
            }
          },
        },
      ],
    });
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.container}
      header={
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Comments</Text>
            <Text style={styles.subtitle}>
              {viewMode === 'page' ? `Page ${currentPage}` : `All Pages (${items.length})`}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >
      {/* View Mode Switch */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'page' && styles.modeBtnActive]}
          onPress={() => setViewMode('page')}
        >
          <Text style={[styles.modeText, viewMode === 'page' && styles.modeTextActive]}>
            Page {currentPage}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'all' && styles.modeBtnActive]}
          onPress={() => setViewMode('all')}
        >
          <Text style={[styles.modeText, viewMode === 'all' && styles.modeTextActive]}>
            All Pages
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginVertical: 28 }} color={colors.primary} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="chatbubble-ellipses-outline" size={34} color={colors.textMuted} />
              <Text style={styles.emptyText}>
                No comments yet {viewMode === 'page' ? `on page ${currentPage}` : 'in this book'}.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const accent = getColorHex(item.color);
            const isEditing = editingId === item.id;
            return (
              <View style={[styles.card, { borderLeftColor: accent }]}>
                <View style={styles.cardHeader}>
                  <TouchableOpacity
                    disabled={!onJumpToPage}
                    onPress={() => {
                      if (onJumpToPage) {
                        onJumpToPage(item.page_number);
                        onClose();
                      }
                    }}
                  >
                    <Text style={styles.pageTag}>Page {item.page_number}</Text>
                  </TouchableOpacity>
                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingId(item.id);
                        setEditNote(item.note || '');
                      }}
                    >
                      <Ionicons name="create-outline" size={16} color={colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDelete(item.id)}>
                      <Ionicons name="trash-outline" size={16} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.commentBody}>{item.text_content}</Text>

                {isEditing ? (
                  <View style={styles.editBox}>
                    <TextInput
                      style={styles.editInput}
                      value={editNote}
                      onChangeText={setEditNote}
                      placeholder="Add or edit extra note..."
                      placeholderTextColor={colors.textMuted}
                      multiline
                    />
                    <View style={styles.editActions}>
                      <TouchableOpacity onPress={() => setEditingId(null)}>
                        <Text style={styles.cancelLink}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={handleSaveEdit}>
                        <Text style={styles.saveLink}>Save</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : item.note ? (
                  <Text style={styles.noteText}>{item.note}</Text>
                ) : null}
              </View>
            );
          }}
        />
      )}

      {/* Spacious Expandable Comment Composer */}
      {composerOpen ? (
        <View style={styles.composerCard}>
          <TextInput
            style={styles.composerInput}
            placeholder={`Write your comment for Page ${currentPage}...`}
            placeholderTextColor={colors.textMuted}
            value={commentText}
            onChangeText={setCommentText}
            multiline
            autoFocus
            textAlignVertical="top"
          />

          <View style={styles.composerFooter}>
            <View style={styles.colorRow}>
              {TAG_COLORS.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => setSelectedColor(c.id)}
                  style={[
                    styles.colorDot,
                    { backgroundColor: c.hex },
                    selectedColor === c.id && styles.colorDotActive,
                  ]}
                />
              ))}
            </View>

            <View style={styles.composerBtns}>
              <TouchableOpacity
                style={styles.composerCancelBtn}
                onPress={() => setComposerOpen(false)}
              >
                <Text style={styles.composerCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.postBtn, (!commentText.trim() || submitting) && { opacity: 0.45 }]}
                onPress={handleAdd}
                disabled={!commentText.trim() || submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <>
                    <Ionicons name="send" size={14} color={colors.primaryForeground} />
                    <Text style={styles.postBtnText}>Post</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.collapsedTrigger}
          onPress={() => setComposerOpen(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="create-outline" size={18} color={colors.primary} />
          <Text style={styles.collapsedTriggerText}>
            Write a comment for Page {currentPage}...
          </Text>
        </TouchableOpacity>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  container: {
    maxHeight: '86%',
    minHeight: '48%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
  },
  closeBtn: {
    padding: 4,
  },
  modeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modeTextActive: {
    color: colors.primaryForeground,
    fontWeight: '700',
  },
  list: {
    paddingBottom: spacing.md,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: spacing.sm,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  card: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  pageTag: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 14,
  },
  commentBody: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  noteText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  editBox: {
    marginTop: 8,
  },
  editInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
    color: colors.text,
    fontSize: 14,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: 8,
  },
  cancelLink: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
  },
  saveLink: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '700',
  },
  // Spacious Composer
  collapsedTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    marginTop: spacing.xs,
  },
  collapsedTriggerText: {
    fontSize: 14,
    color: colors.textMuted,
    flex: 1,
  },
  composerCard: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  composerInput: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    minHeight: 88,
    maxHeight: 150,
    padding: 0,
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  colorDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    opacity: 0.55,
  },
  colorDotActive: {
    opacity: 1,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  composerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  composerCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  composerCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  postBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.md,
  },
  postBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryForeground,
  },
});
