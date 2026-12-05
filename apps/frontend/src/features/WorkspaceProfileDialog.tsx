import { useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../shared/i18n/LanguageProvider';
import { Dialog } from '../shared/ui/Dialog';
import { EmailVerificationForm } from './AccountPages';
import { AvatarPicker, type AvatarSelection } from './AvatarPicker';
import { workspacePickerRequest } from './workspace/workspace-picker-api';
import { SessionExpired, signOut } from './auth/session';
import { ProfileIdentityFields } from './ProfileIdentityFields';
import { useFeedbackToast } from '../shared/notifications/ToastProvider';
import './workspace-profile-dialog.css';

type Profile = {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  emailVerified?: boolean;
};

export function WorkspaceProfileDialog({
  profile,
  token,
  onSaved,
  onClose,
}: {
  profile: Profile;
  token: string;
  onSaved: (profile: Profile) => void;
  onClose: () => void;
}) {
  const { ui, errorText } = useLanguage();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [emailChanged, setEmailChanged] = useState(false);
  const [notice, setNotice] = useState('');

  useFeedbackToast(notice, 'success');

  const [username, setUsername] = useState(profile.username);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function save(
    changes: { username: string } | { email: string } | AvatarSelection | { avatarUrl: null },
  ) {
    if (pending.current) return false;

    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const updated = await workspacePickerRequest<Profile>(
        'users/' + encodeURIComponent(profile.id),
        token,
        'PATCH',
        changes,
      );

      onSaved(updated);
      setAvatarOpen(false);
      setNotice(ui('Changes saved.'));

      return true;
    } catch (error) {
      if (error instanceof SessionExpired) signOut(true);
      else
        setError(
          error instanceof Error ? error.message : 'Something went wrong. Please try again.',
        );
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save({ username: username.trim() });
  }

  return (
    <Dialog
      title={ui(
        verifyOpen ? (emailChanged ? 'Verify your new email' : 'Verify email') : 'Edit profile',
      )}
      variant="modal"
      onClose={onClose}
      closeDisabled={busy}
      className="workspace-profile-dialog"
    >
      {error && <p role="alert">{errorText(error)}</p>}
      {verifyOpen ? (
        <div className="workspace-profile-verification">
          <EmailVerificationForm
            key={profile.email}
            token={token}
            email={profile.email}
            autoSend
            emailChange={emailChanged}
            onBack={() => setVerifyOpen(false)}
            onVerified={() => {
              onSaved({ ...profile, emailVerified: true });
              setVerifyOpen(false);
              setNotice(ui('Email verified'));
            }}
          />
        </div>
      ) : avatarOpen ? (
        <AvatarPicker
          saving={busy}
          error=""
          saveLabel="Save avatar"
          skipLabel="Cancel"
          onSkip={() => setAvatarOpen(false)}
          onSave={(avatar) => void save(avatar)}
        />
      ) : (
        <ProfileIdentityFields
          profile={profile}
          busy={busy}
          usernameInput={username}
          onUsernameChange={setUsername}
          onSubmit={submit}
          onChangeAvatar={() => {
            setError('');
            setAvatarOpen(true);
          }}
          onEmailEdit={() => {
            setError('');
            setNotice('');
          }}
          onChangeEmail={async (email) => {
            const saved = await save({ email });
            if (saved) {
              setEmailChanged(true);
              setVerifyOpen(true);
            }
            return saved;
          }}
          onVerifyEmail={() => {
            setEmailChanged(false);
            setError('');
            setVerifyOpen(true);
          }}
          onRemoveAvatar={() => {
            void save({ avatarUrl: null });
          }}
        />
      )}
    </Dialog>
  );
}
