import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { PageComment } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { useDialog } from './AppDialog';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface CommentsModalProps {
  visible: boolean;
  bookId: string;
  currentPage: number;
  onClose: () => void;
  onJumpToPage?: (page: number) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  visible,
  bookId,
  currentPage,
  onClose,
  onJumpToPage,
}) => {
  const { showDialog, showToast } = useDialog();
  const [viewMode, setViewMode] = useState<'page' | 'all'>('page');
  const [comments, setComments] = useState<PageComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');

  const fetchComments = async () => {
    setLoading(true);
    try {
      const data = await api.getComments(bookId, viewMode === 'page' ? currentPage : undefined);
      setComments(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      fetchComments();
    } else {
      setComposerOpen(false);
    }
  }, [visible, currentPage, viewMode]);

  const handleAddComment = async () => {
    if (!newContent.trim()) return;

    setSubmitting(true);
    try {
      const added = await api.createComment(bookId, currentPage, newContent.trim());
      setComments((prev) => [added, ...prev]);
      setNewContent('');
      setComposerOpen(false);
      showToast('Comment posted');
    } catch (err: any) {
      showDialog({
        title: 'Error',
        message: err.message || 'Failed to post note.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editContent.trim()) return;
    try {
      await api.updateComment(editingId, editContent.trim());
      setComments((prev) =>
        prev.map((c) => (c.id === editingId ? { ...c, content: editContent.trim() } : c))
      );
      setEditingId(null);
      setEditContent('');
      showToast('Note updated');
    } catch {
      showDialog({ title: 'Error', message: 'Failed to update note.', variant: 'error' });
    }
  };

  const handleDelete = (id: string) => {
    showDialog({
      title: 'Delete Note',
      message: 'Delete this note permanently?',
      variant: 'warning',
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteComment(id);
              setComments((prev) => prev.filter((c) => c.id !== id));
              showToast('Note deleted');
            } catch {
              showDialog({ title: 'Error', message: 'Failed to delete note.', variant: 'error' });
            }
          },
        },
      ],
    });
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.container}
      header={
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Page Notes & Discussion</Text>
            <Text style={styles.subtitle}>
              {viewMode === 'page' ? `Notes for Page ${currentPage}` : `All Book Notes (${comments.length})`}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >

          {/* Toggle Page vs All */}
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
            <ActivityIndicator style={{ marginVertical: 30 }} color={colors.primary} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="chatbubbles-outline" size={36} color={colors.textMuted} />
                  <Text style={styles.emptyText}>
                    No notes yet {viewMode === 'page' ? `on page ${currentPage}` : 'for this book'}.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const isEditing = editingId === item.id;
                return (
                  <View style={styles.commentItem}>
                    <View style={styles.commentHeader}>
                      <View style={styles.metaLeft}>
                        {viewMode === 'all' && (
                          <TouchableOpacity
                            disabled={!onJumpToPage}
                            onPress={() => {
                              if (onJumpToPage) {
                                onJumpToPage(item.page_number);
                                onClose();
                              }
                            }}
                          >
                            <Text style={styles.pageBadge}>Page {item.page_number}</Text>
                          </TouchableOpacity>
                        )}
                        <Text style={styles.commentDate}>{formatDate(item.created_at)}</Text>
                      </View>
                      <View style={styles.actionIcons}>
                        <TouchableOpacity
                          onPress={() => {
                            setEditingId(item.id);
                            setEditContent(item.content);
                          }}
                        >
                          <Ionicons name="create-outline" size={14} color={colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDelete(item.id)}>
                          <Ionicons name="trash-outline" size={14} color={colors.destructive} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {item.source_text ? (
                      <View style={styles.quoteBlock}>
                        <Text style={styles.quoteText} numberOfLines={3}>
                          "{item.source_text}"
                        </Text>
                      </View>
                    ) : null}

                    {isEditing ? (
                      <View style={styles.editBox}>
                        <TextInput
                          style={styles.editInput}
                          value={editContent}
                          onChangeText={setEditContent}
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
                    ) : (
                      <Text style={styles.commentContent}>{item.content}</Text>
                    )}
                  </View>
                );
              }}
            />
          )}

          {composerOpen ? (
            <View style={styles.composerCard}>
              <TextInput
                style={styles.composerInput}
                placeholder={`Write a comment for Page ${currentPage}...`}
                placeholderTextColor={colors.textMuted}
                value={newContent}
                onChangeText={setNewContent}
                multiline
                autoFocus
                textAlignVertical="top"
              />
              <View style={styles.composerFooter}>
                <Text style={styles.composerHint}>Page {currentPage}</Text>
                <View style={styles.composerBtns}>
                  <TouchableOpacity
                    style={styles.composerCancelBtn}
                    onPress={() => setComposerOpen(false)}
                  >
                    <Text style={styles.composerCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.postBtn, (!newContent.trim() || submitting) && { opacity: 0.45 }]}
                    onPress={handleAddComment}
                    disabled={submitting || !newContent.trim()}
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
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    maxHeight: '82%',
    minHeight: '45%',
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
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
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
    paddingVertical: 7,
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
  },
  list: {
    paddingBottom: spacing.lg,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 30,
    gap: spacing.sm,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  commentItem: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pageBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryMuted,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  commentDate: {
    fontSize: 10,
    color: colors.textMuted,
  },
  actionIcons: {
    flexDirection: 'row',
    gap: 12,
  },
  quoteBlock: {
    borderLeftWidth: 2,
    borderLeftColor: colors.primary,
    paddingLeft: spacing.sm,
    marginBottom: 6,
  },
  quoteText: {
    fontSize: 11,
    fontStyle: 'italic',
    color: colors.textSecondary,
  },
  commentContent: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 19,
  },
  editBox: {
    marginTop: 4,
  },
  editInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 8,
    color: colors.text,
    fontSize: 13,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: 6,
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
  composerHint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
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
