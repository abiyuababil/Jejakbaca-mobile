import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TextInput, TouchableOpacity, FlatList, ActivityIndicator, Alert } from 'react-native';
import { PageComment } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { Ionicons } from '@expo/vector-icons';

interface CommentsModalProps {
  visible: boolean;
  bookId: string;
  currentPage: number;
  onClose: () => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  visible,
  bookId,
  currentPage,
  onClose,
}) => {
  const [comments, setComments] = useState<PageComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchComments = async () => {
    setLoading(true);
    try {
      const data = await api.getComments(bookId, currentPage);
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
    }
  }, [visible, currentPage]);

  const handleAddComment = async () => {
    if (!newContent.trim()) return;

    setSubmitting(true);
    try {
      const added = await api.createComment(bookId, currentPage, newContent.trim());
      setComments([added, ...comments]);
      setNewContent('');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to post note');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteComment(id);
      setComments(comments.filter((c) => c.id !== id));
    } catch (err: any) {
      Alert.alert('Error', 'Failed to delete note');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Page Discussion</Text>
              <Text style={styles.subtitle}>Notes for Page {currentPage}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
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
                  <Text style={styles.emptyText}>No notes yet on page {currentPage}.</Text>
                </View>
              }
              renderItem={({ item }) => (
                <View style={styles.commentItem}>
                  <View style={styles.commentHeader}>
                    <Text style={styles.commentDate}>
                      {new Date(item.created_at).toLocaleDateString()}
                    </Text>
                    <TouchableOpacity onPress={() => handleDelete(item.id)}>
                      <Ionicons name="trash-outline" size={14} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.commentContent}>{item.content}</Text>
                </View>
              )}
            />
          )}

          <View style={styles.inputContainer}>
            <TextInput
              style={styles.input}
              placeholder="Write a thought or highlight on this page..."
              placeholderTextColor={colors.textMuted}
              value={newContent}
              onChangeText={setNewContent}
            />
            <TouchableOpacity 
              style={styles.sendButton} 
              onPress={handleAddComment}
              disabled={submitting || !newContent.trim()}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="send" size={18} color="#ffffff" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    maxHeight: '75%',
    minHeight: '40%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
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
    marginBottom: 4,
  },
  commentDate: {
    fontSize: 10,
    color: colors.textMuted,
  },
  commentContent: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
