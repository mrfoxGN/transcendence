import { useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../shared/i18n/LanguageProvider';
import { Dialog } from '../shared/ui/Dialog';
import { AvatarPicker, type AvatarSelection } from './AvatarPicker';
import { workspacePickerRequest } from './workspace/workspace-picker-api';
import { SessionExpired, signOut } from './auth/session';
import './workspace-profile-dialog.css';

type Profile = {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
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
  const [username, setUsername] = useState(profile.username);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function save(changes: { username: string } | AvatarSelection) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await workspacePickerRequest<Profile>(
        'users/' + encodeURIComponent(profile.id),
        token,
        'PATCH',
        changes,
      );
      onSaved(updated);
      onClose();
    } catch (error) {
      if (error instanceof SessionExpired) signOut(true);
      else
        setError(
          error instanceof Error ? error.message : 'Something went wrong. Please try again.',
        );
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
      title={ui('Edit profile')}
      variant="modal"
      onClose={onClose}
      closeDisabled={busy}
      className="workspace-profile-dialog"
    >
      <form onSubmit={submit} className="workspace-profile-fields">
        <label htmlFor="workspace-profile-username">{ui('Username')}</label>
        <input
          id="workspace-profile-username"
          value={username}
          required
          minLength={3}
          maxLength={30}
          disabled={busy}
          autoComplete="username"
          onChange={(event) => setUsername(event.target.value)}
        />
        <label htmlFor="workspace-profile-email">{ui('Email')}</label>
        <input id="workspace-profile-email" type="email" value={profile.email} readOnly />
        <button
          className="button button-primary"
          disabled={busy || username.trim().length < 3 || username.trim() === profile.username}
        >
          {ui(busy ? 'Saving…' : 'Save username')}
        </button>
      </form>
      {error && <p role="alert">{errorText(error)}</p>}
      <h3>{ui('Change avatar')}</h3>
      <AvatarPicker
        saving={busy}
        error=""
        saveLabel="Save avatar"
        skipLabel="Cancel"
        onSkip={onClose}
        onSave={(avatar) => void save(avatar)}
      />
    </Dialog>
  );
}
