import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../lib/theme';
import { BottomSheet } from './BottomSheet';

export type DialogVariant = 'default' | 'success' | 'error' | 'warning';

export interface DialogAction {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

export interface DialogConfig {
  title: string;
  message?: string;
  variant?: DialogVariant;
  actions?: DialogAction[];
}

export interface ActionSheetOption {
  text: string;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: 'default' | 'destructive';
  onPress: () => void | Promise<void>;
}

export interface ActionSheetConfig {
  title: string;
  subtitle?: string;
  options: ActionSheetOption[];
}

interface DialogContextType {
  showDialog: (config: DialogConfig) => void;
  showActionSheet: (config: ActionSheetConfig) => void;
  showToast: (message: string, variant?: DialogVariant) => void;
}

const DialogContext = createContext<DialogContextType>({
  showDialog: () => {},
  showActionSheet: () => {},
  showToast: () => {},
});

const getVariantVisual = (variant: DialogVariant = 'default') => {
  switch (variant) {
    case 'success':
      return {
        icon: 'checkmark-circle' as const,
        color: colors.success,
        bg: colors.primaryMuted,
      };
    case 'error':
      return {
        icon: 'alert-circle' as const,
        color: colors.destructive,
        bg: colors.destructiveMuted,
      };
    case 'warning':
      return {
        icon: 'warning' as const,
        color: colors.warning,
        bg: colors.warningMuted,
      };
    default:
      return {
        icon: 'information-circle' as const,
        color: colors.primary,
        bg: colors.primaryMuted,
      };
  }
};

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<DialogConfig | null>(null);
  const [sheet, setSheet] = useState<ActionSheetConfig | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: DialogVariant } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;

  const showDialog = useCallback((config: DialogConfig) => {
    setDialog({
      ...config,
      actions:
        config.actions && config.actions.length > 0
          ? config.actions
          : [{ text: 'OK', style: 'default' }],
    });
  }, []);

  const showActionSheet = useCallback((config: ActionSheetConfig) => {
    setSheet(config);
  }, []);

  const showToast = useCallback(
    (message: string, variant: DialogVariant = 'success') => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast({ message, variant });
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();

      toastTimer.current = setTimeout(() => {
        Animated.timing(toastOpacity, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }).start(() => setToast(null));
      }, 2600);
    },
    [toastOpacity]
  );

  const handleDialogAction = (action: DialogAction) => {
    setDialog(null);
    if (action.onPress) {
      setTimeout(() => action.onPress?.(), 60);
    }
  };

  const handleSheetOption = (option: ActionSheetOption) => {
    setSheet(null);
    setTimeout(() => option.onPress(), 60);
  };

  const variantVisual = getVariantVisual(dialog?.variant);
  const toastVisual = getVariantVisual(toast?.variant);

  return (
    <DialogContext.Provider value={{ showDialog, showActionSheet, showToast }}>
      {children}

      {/* Unified Centered Alert / Confirm Dialog */}
      <Modal
        visible={!!dialog}
        transparent
        animationType="fade"
        onRequestClose={() => setDialog(null)}
      >
        <Pressable style={styles.dialogOverlay} onPress={() => setDialog(null)}>
          <Pressable style={styles.dialogCard} onPress={() => {}}>
            <View style={[styles.dialogIconCircle, { backgroundColor: variantVisual.bg }]}>
              <Ionicons name={variantVisual.icon} size={24} color={variantVisual.color} />
            </View>

            <Text style={styles.dialogTitle}>{dialog?.title}</Text>
            {dialog?.message ? <Text style={styles.dialogMessage}>{dialog.message}</Text> : null}

            <View
              style={[
                styles.dialogActions,
                (dialog?.actions?.length || 0) > 2 && styles.dialogActionsColumn,
              ]}
            >
              {dialog?.actions?.map((action, idx) => {
                const isCancel = action.style === 'cancel';
                const isDestructive = action.style === 'destructive';
                return (
                  <TouchableOpacity
                    key={`${action.text}-${idx}`}
                    style={[
                      styles.dialogBtn,
                      (dialog?.actions?.length || 0) <= 2 && { flex: 1 },
                      isCancel && styles.dialogBtnCancel,
                      isDestructive && styles.dialogBtnDestructive,
                      !isCancel && !isDestructive && styles.dialogBtnPrimary,
                    ]}
                    onPress={() => handleDialogAction(action)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.dialogBtnText,
                        isCancel && styles.dialogBtnTextCancel,
                        isDestructive && styles.dialogBtnTextDestructive,
                        !isCancel && !isDestructive && styles.dialogBtnTextPrimary,
                      ]}
                    >
                      {action.text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Unified Swipeable Bottom Action Sheet */}
      <BottomSheet
        visible={!!sheet}
        onClose={() => setSheet(null)}
        contentStyle={styles.sheetCard}
        header={
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {sheet?.title}
            </Text>
            {sheet?.subtitle ? (
              <Text style={styles.sheetSubtitle} numberOfLines={1}>
                {sheet.subtitle}
              </Text>
            ) : null}
          </View>
        }
      >
        <View style={styles.sheetList}>
          {sheet?.options.map((opt, idx) => {
            const isDestructive = opt.style === 'destructive';
            return (
              <TouchableOpacity
                key={`${opt.text}-${idx}`}
                style={[styles.sheetOption, isDestructive && styles.sheetOptionDestructive]}
                onPress={() => handleSheetOption(opt)}
                activeOpacity={0.75}
              >
                {opt.icon && (
                  <Ionicons
                    name={opt.icon}
                    size={19}
                    color={isDestructive ? colors.destructive : colors.primary}
                  />
                )}
                <Text
                  style={[
                    styles.sheetOptionText,
                    isDestructive && { color: colors.destructive },
                  ]}
                >
                  {opt.text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={styles.sheetCancelBtn}
          onPress={() => setSheet(null)}
          activeOpacity={0.8}
        >
          <Text style={styles.sheetCancelText}>Cancel</Text>
        </TouchableOpacity>
      </BottomSheet>

      {/* Unified Floating Toast */}
      {toast && (
        <Animated.View
          pointerEvents="none"
          style={[styles.toastWrap, { opacity: toastOpacity }]}
        >
          <View style={[styles.toastPill, { borderColor: toastVisual.color }]}>
            <Ionicons name={toastVisual.icon} size={16} color={toastVisual.color} />
            <Text style={styles.toastText} numberOfLines={2}>
              {toast.message}
            </Text>
          </View>
        </Animated.View>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => useContext(DialogContext);

const styles = StyleSheet.create({
  dialogOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
  },
  dialogIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  dialogMessage: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: spacing.xs,
  },
  dialogActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginTop: spacing.xl,
  },
  dialogActionsColumn: {
    flexDirection: 'column',
  },
  dialogBtn: {
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogBtnPrimary: {
    backgroundColor: colors.primary,
  },
  dialogBtnCancel: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dialogBtnDestructive: {
    backgroundColor: colors.destructive,
  },
  dialogBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dialogBtnTextPrimary: {
    color: colors.primaryForeground,
  },
  dialogBtnTextCancel: {
    color: colors.textSecondary,
  },
  dialogBtnTextDestructive: {
    color: '#ffffff',
  },
  // Action Sheet
  sheetOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
    paddingTop: spacing.sm,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  sheetHeader: {
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  sheetSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  sheetList: {
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  sheetOptionDestructive: {
    backgroundColor: colors.destructiveMuted,
    borderColor: 'rgba(239, 68, 68, 0.28)',
  },
  sheetOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  sheetCancelBtn: {
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  sheetCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  // Toast
  toastWrap: {
    position: 'absolute',
    top: 56,
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.full,
    maxWidth: '100%',
  },
  toastText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
});
