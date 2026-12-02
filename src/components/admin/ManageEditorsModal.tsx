import React, { useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Users,
  UserPlus,
  Shield,
  Check,
  X,
  AlertCircle,
  Key,
  FileQuestion,
  Lock,
  Unlock,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { backend } from '../../services/backend';
import { StaffAccount } from '../../types/auth';

interface ManageEditorsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ManageEditorsModal: React.FC<ManageEditorsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [editors, setEditors] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadEditors = async () => {
    setLoading(true);
    try {
      const allStaff = await backend.getStaffAccounts();
      const editorOnly = allStaff.filter((s) => s.role === 'question_editor');
      setEditors(editorOnly);
    } catch (e) {
      console.warn('Failed to load editors:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadEditors();
      setName('');
      setUsername('');
      setPasscode('');
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [isOpen]);

  const handleCreate = async () => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!name.trim() || !username.trim() || !passcode.trim()) {
      setErrorMsg('Please enter Name, Username, and Passcode.');
      return;
    }

    setCreating(true);
    try {
      await backend.createStaffAccount({
        name: name.trim(),
        username: username.trim(),
        passcode: passcode.trim(),
      });
      setSuccessMsg(`✓ Created Question Editor login for "${username.trim()}"!`);
      setName('');
      setUsername('');
      setPasscode('');
      await loadEditors();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create editor account.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (editor: StaffAccount) => {
    const nextStatus = !editor.is_active;
    try {
      await backend.toggleStaffAccountStatus(editor.id, nextStatus);
      await loadEditors();
    } catch (err: any) {
      alert(`Failed to update status: ${err.message}`);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal visible={isOpen} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modalBox}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={styles.iconCircle}>
                <Users size={20} color={THEME.colors.brand} />
              </View>
              <View>
                <Text style={styles.headerTitle}>👥 Manage Question Editors</Text>
                <Text style={styles.headerSubtitle}>
                  Create staff helper logins with restricted upload &amp; editing rights
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color={THEME.colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollArea} keyboardShouldPersistTaps="handled">
            {/* Restrictions Notice */}
            <View style={styles.infoBanner}>
              <Shield size={16} color="#0D9488" style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoBannerTitle}>Strict Editor Restrictions Enforced</Text>
                <Text style={styles.infoBannerDesc}>
                  Question Editors can add questions, edit text/citations, and upload sheets. They CANNOT delete questions, view user subscriptions, self-verify questions, or view AI API keys. All editor submissions remain unverified until Super Admin approval.
                </Text>
              </View>
            </View>

            {/* CREATE NEW EDITOR FORM */}
            <View style={styles.formCard}>
              <View style={styles.formHeader}>
                <UserPlus size={16} color={THEME.colors.brand} />
                <Text style={styles.formTitle}>Create New Question Editor Login</Text>
              </View>

              {errorMsg ? (
                <View style={styles.errorBox}>
                  <AlertCircle size={14} color="#DC2626" />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              ) : null}

              {successMsg ? (
                <View style={styles.successBox}>
                  <Check size={14} color="#15803D" />
                  <Text style={styles.successText}>{successMsg}</Text>
                </View>
              ) : null}

              <View style={styles.inputRow}>
                <View style={styles.inputCol}>
                  <Text style={styles.inputLabel}>Editor Full Name *</Text>
                  <TextInput
                    style={styles.textInput}
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Rahul Sharma"
                    placeholderTextColor={THEME.colors.muted}
                  />
                </View>

                <View style={styles.inputCol}>
                  <Text style={styles.inputLabel}>Username *</Text>
                  <TextInput
                    style={styles.textInput}
                    value={username}
                    onChangeText={setUsername}
                    placeholder="e.g. rahul_editor"
                    placeholderTextColor={THEME.colors.muted}
                    autoCapitalize="none"
                  />
                </View>

                <View style={styles.inputCol}>
                  <Text style={styles.inputLabel}>Passcode *</Text>
                  <TextInput
                    style={styles.textInput}
                    value={passcode}
                    onChangeText={setPasscode}
                    placeholder="e.g. edit999"
                    placeholderTextColor={THEME.colors.muted}
                    autoCapitalize="none"
                  />
                </View>
              </View>

              <TouchableOpacity
                style={styles.btnCreate}
                onPress={handleCreate}
                disabled={creating}
                activeOpacity={0.8}
              >
                {creating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <UserPlus size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.btnCreateText}>Create Editor Account</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* LIST OF EDITORS */}
            <View style={styles.listCard}>
              <Text style={styles.listTitle}>Existing Question Editors ({editors.length})</Text>

              {loading ? (
                <ActivityIndicator color={THEME.colors.brand} style={{ padding: 20 }} />
              ) : editors.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    No Question Editors created yet. Use the form above to add your first helper login.
                  </Text>
                </View>
              ) : (
                <View style={styles.editorsList}>
                  {editors.map((ed) => {
                    const qCount = backend.getEditorQuestionCount(ed.username || ed.name);

                    return (
                      <View key={ed.id} style={styles.editorRow}>
                        <View style={styles.editorMain}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <Text style={styles.editorName}>{ed.name}</Text>
                            <View
                              style={[
                                styles.statusBadge,
                                ed.is_active ? styles.statusActive : styles.statusDisabled,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.statusBadgeText,
                                  ed.is_active ? styles.statusActiveText : styles.statusDisabledText,
                                ]}
                              >
                                {ed.is_active ? 'Active' : 'Disabled'}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.editorMetaRow}>
                            <View style={styles.metaItem}>
                              <Key size={11} color={THEME.colors.muted} />
                              <Text style={styles.metaText}>Username: <Text style={{ fontWeight: '600' }}>{ed.username}</Text></Text>
                            </View>
                            <View style={styles.metaItem}>
                              <Text style={styles.metaText}>Passcode: <Text style={{ fontFamily: 'monospace' }}>{ed.passcode}</Text></Text>
                            </View>
                            <View style={styles.metaItem}>
                              <FileQuestion size={11} color={THEME.colors.brand} />
                              <Text style={styles.metaText}>Questions Added: <Text style={{ fontWeight: '700', color: THEME.colors.brand }}>{qCount}</Text></Text>
                            </View>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={[
                            styles.btnToggleStatus,
                            ed.is_active ? styles.btnRevoke : styles.btnEnable,
                          ]}
                          onPress={() => handleToggleStatus(ed)}
                          activeOpacity={0.8}
                        >
                          {ed.is_active ? (
                            <>
                              <Lock size={12} color="#DC2626" style={{ marginRight: 4 }} />
                              <Text style={styles.btnRevokeText}>Revoke / Disable</Text>
                            </>
                          ) : (
                            <>
                              <Unlock size={12} color="#15803D" style={{ marginRight: 4 }} />
                              <Text style={styles.btnEnableText}>Enable Access</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.btnClose} onPress={onClose} activeOpacity={0.8}>
              <Text style={styles.btnCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    width: '100%',
    maxWidth: 720,
    maxHeight: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E6F4EA',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 6,
  },
  scrollArea: {
    padding: 20,
  },
  infoBanner: {
    flexDirection: 'row',
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    marginBottom: 16,
  },
  infoBannerTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F766E',
    marginBottom: 2,
  },
  infoBannerDesc: {
    fontSize: 11.5,
    color: '#115E59',
    lineHeight: 16,
  },
  formCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  formTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  inputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 12,
  },
  inputCol: {
    flex: 1,
    minWidth: 160,
  },
  inputLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: '#0F172A',
  },
  btnCreate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.brand,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  btnCreateText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 6,
    padding: 8,
    gap: 6,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 12,
    color: '#B91C1C',
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 6,
    padding: 8,
    gap: 6,
    marginBottom: 10,
  },
  successText: {
    fontSize: 12,
    color: '#15803D',
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
  },
  listTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 12,
  },
  emptyBox: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
  },
  editorsList: {
    gap: 10,
  },
  editorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    gap: 12,
  },
  editorMain: {
    flex: 1,
  },
  editorName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  statusActive: {
    backgroundColor: '#DCFCE7',
  },
  statusDisabled: {
    backgroundColor: '#FEE2E2',
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  statusActiveText: {
    color: '#15803D',
  },
  statusDisabledText: {
    color: '#DC2626',
  },
  editorMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 11.5,
    color: '#64748B',
  },
  btnToggleStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  btnRevoke: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  btnEnable: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },
  btnRevokeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  btnEnableText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#F8FAFC',
  },
  btnClose: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  btnCloseText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
});
