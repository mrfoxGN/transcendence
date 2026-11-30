import { useLanguage } from '../shared/i18n/LanguageProvider';
import { Check, Plus, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';
const portraits = [
  { path: '/team/board.jpg', label: 'authPortrait1' },
  { path: '/team/chat.jpg', label: 'authPortrait2' },
  { path: '/team/team.jpg', label: 'authPortrait3' },
  { path: '/team/files.jpg', label: 'authPortrait4' },
  { path: '/team/github.jpg', label: 'authPortrait5' },
];
const inputTypes = ['image/jpeg', 'image/png', 'image/webp'];
export type AvatarSelection =
  | {
      avatarUrl: string;
    }
  | {
      avatarImage: string;
    };
async function prepareAvatar(file: File) {
  if (!inputTypes.includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('authImageType');
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('authImagePrepareFailed');
    const side = Math.min(image.width, image.height);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 128, 128);
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      128,
      128,
    );
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    image.close();
  }
}
export function AvatarPicker({
  onSave,
  onSkip,
  saving,
  error,
  saveLabel = 'authSaveContinue',
  skipLabel = 'authSkip',
  showPreview = false,
}: {
  onSave: (avatar: AvatarSelection) => void;
  onSkip: () => void;
  saving: boolean;
  error: string;
  saveLabel?: string;
  skipLabel?: string;
  showPreview?: boolean;
}) {
  const { t, message } = useLanguage();
  const [selection, setSelection] = useState('');
  const [image, setImage] = useState('');
  const [url, setUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [inputError, setInputError] = useState('');
  const custom = selection === 'custom';
  const busy = saving || processing;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || busy) return;
    if (!custom) onSave({ avatarUrl: selection });
    else if (image) onSave({ avatarImage: image });
    else {
      const address = url.trim();
      if (!/^https:\/\//i.test(address)) {
        setInputError('authImageHttps');
        return;
      }
      onSave({ avatarUrl: address });
    }
  }
  async function pickFile(file: File) {
    setProcessing(true);
    setInputError('');
    try {
      setImage(await prepareAvatar(file));
      setUrl('');
      setPreviewUrl('');
      setPreviewError(false);
    } catch (error) {
      setInputError(
        error instanceof Error &&
          ['authImageType', 'authImagePrepareFailed'].includes(error.message)
          ? error.message
          : 'authImageOpenFailed',
      );
    } finally {
      setProcessing(false);
    }
  }
  return (
    <form className="auth-form" onSubmit={submit}>
      {showPreview && (
        <div className="entry-avatar-preview" aria-live="polite">
          <span className="entry-avatar-preview__image">
            {selection && !custom ? (
              <img src={selection} alt={t('authSelectedAvatar')} />
            ) : custom && (image || (previewUrl && !previewError)) ? (
              <img
                src={image || previewUrl}
                alt={t('authSelectedAvatar')}
                onError={() => setPreviewError(true)}
              />
            ) : (
              <span aria-hidden="true">{t('authYou')}</span>
            )}
          </span>
          <span>
            {selection ? t('authNewLook') : t('authMakeYours')}
            <small>{selection ? t('authAvatarReady') : t('authChoosePortrait')}</small>
          </span>
        </div>
      )}
      <div className="avatar-picker-grid" role="group" aria-label={t('authAvatarChoices')}>
        {portraits.map((portrait) => (
          <button
            key={portrait.path}
            type="button"
            className="avatar-choice"
            aria-label={message(portrait.label)}
            aria-pressed={selection === portrait.path}
            disabled={busy}
            onClick={() => {
              setSelection(portrait.path);
              setInputError('');
            }}
          >
            <img src={portrait.path} alt="" width={88} height={88} />
            {selection === portrait.path && (
              <span className="avatar-choice-check">
                <Check size={13} aria-hidden="true" />
              </span>
            )}
          </button>
        ))}
        <button
          type="button"
          className="avatar-choice avatar-choice--custom"
          aria-label={t('authOwnImage')}
          aria-pressed={custom}
          aria-expanded={custom}
          aria-controls="avatar-custom-options"
          disabled={busy}
          onClick={() => {
            setSelection('custom');
            setInputError('');
          }}
        >
          {custom && (image || (previewUrl && !previewError)) ? (
            <img
              src={image || previewUrl}
              alt=""
              width={88}
              height={88}
              onError={() => setPreviewError(true)}
            />
          ) : (
            <Plus size={29} aria-hidden="true" />
          )}
        </button>
      </div>
      {custom && (
        <div id="avatar-custom-options" className="avatar-custom-options">
          <label className="avatar-upload">
            <Upload size={17} aria-hidden="true" />{' '}
            {processing ? t('authPreparingImage') : t('authUploadComputer')}
            <input
              type="file"
              accept={inputTypes.join(',')}
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void pickFile(file);
              }}
            />
          </label>
          <label>
            {t('authImageUrl')}
            <input
              type="url"
              maxLength={500}
              value={url}
              placeholder="https://example.com/avatar.png"
              disabled={busy}
              onChange={(event) => {
                setUrl(event.currentTarget.value);
                setImage('');
                setPreviewUrl('');
                setPreviewError(false);
                setInputError('');
              }}
              onBlur={(event) => {
                setPreviewError(false);
                if (event.currentTarget.validity.valid && /^https:\/\//i.test(url.trim()))
                  setPreviewUrl(url.trim());
              }}
            />
          </label>
          {previewError && <p className="auth-description">{t('authImagePreviewFailed')}</p>}
        </div>
      )}
      {(inputError || error) && (
        <p className="auth-error" role="alert">
          {message(inputError || error)}
        </p>
      )}
      <button
        className="button button--primary"
        type="submit"
        disabled={busy || !selection || (custom && !image && !url.trim())}
      >
        {saving ? t('authSaving') : message(saveLabel)}
      </button>
      <button className="button button--secondary" type="button" disabled={saving} onClick={onSkip}>
        {message(skipLabel)}
      </button>
    </form>
  );
}
