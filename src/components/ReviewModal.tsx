import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { useDialog } from './AppDialog';
import { Ionicons } from '@expo/vector-icons';

interface ReviewModalProps {
  visible: boolean;
  bookId: string;
  bookTitle: string;
  isCompletionCelebration?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ReviewModal: React.FC<ReviewModalProps> = ({
  visible,
  bookId,
  bookTitle,
  isCompletionCelebration = false,
  onClose,
  onSuccess,
}) => {
  const { showDialog, showToast } = useDialog();
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible && bookId) {
      setLoadingExisting(true);
      api
        .getReview(bookId)
        .then((existing) => {
          if (existing) {
            setRating(existing.rating || 5);
            setReviewText(existing.review_text || '');
          } else {
            setRating(5);
            setReviewText('');
          }
        })
        .finally(() => setLoadingExisting(false));
    }
  }, [visible, bookId]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await api.submitReview(bookId, rating, reviewText.trim() || undefined);
      showToast('Review saved');
      onSuccess();
      onClose();
    } catch (err: any) {
      showDialog({
        title: 'Save Failed',
        message: err.message || 'Failed to submit review.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.dialog}>
          <Text style={styles.celebration}>
            {isCompletionCelebration ? 'Book Completed!' : 'Rate & Review'}
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {bookTitle}
          </Text>

          {loadingExisting ? (
            <ActivityIndicator style={{ marginVertical: 24 }} color={colors.primary} />
          ) : (
            <>
              <View style={styles.starRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => setRating(star)}>
                    <Ionicons
                      name={star <= rating ? 'star' : 'star-outline'}
                      size={32}
                      color={colors.yellow}
                      style={styles.star}
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                style={styles.textArea}
                placeholder="Write your review or takeaways..."
                placeholderTextColor={colors.textMuted}
                value={reviewText}
                onChangeText={setReviewText}
                multiline
                numberOfLines={4}
              />
            </>
          )}

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
              <Text style={styles.cancelText}>
                {isCompletionCelebration ? 'Skip' : 'Cancel'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.submitButton}
              onPress={handleSubmit}
              disabled={submitting || loadingExisting}
            >
              {submitting ? (
                <ActivityIndicator color={colors.primaryForeground} size="small" />
              ) : (
                <Text style={styles.submitText}>Save Review</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    width: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  celebration: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  starRow: {
    flexDirection: 'row',
    marginBottom: spacing.lg,
    gap: spacing.xs,
  },
  star: {
    padding: 2,
  },
  textArea: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: 13,
    width: '100%',
    height: 96,
    textAlignVertical: 'top',
    marginBottom: spacing.lg,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
    width: '100%',
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  cancelText: {
    color: colors.textSecondary,
    fontWeight: '600',
    fontSize: 13,
  },
  submitButton: {
    flex: 2,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  submitText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 13,
  },
});
