import { useLanguage } from '../shared/i18n/LanguageProvider';
import { Dialog } from '../shared/ui/Dialog';
import { Check, Plus, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';

const portraits = [
  { path: '/avatars/portrait-1-light.png', label: 'authPortrait1' },
  { path: '/avatars/portrait-2-light.png', label: 'authPortrait2' },
  { path: '/avatars/portrait-3-light.png', label: 'authPortrait3' },
  { path: '/avatars/portrait-4-light.png', label: 'authPortrait4' },
  { path: '/avatars/portrait-5-light.png', label: 'authPortrait5' },
];

function PortraitImage({ src, alt = '' }: { src: string; alt?: string }) {
  return (
    <span className="avatar-portrait">
      <img className="avatar-portrait--light" src={src} alt={alt} width={88} height={88} />
      <img
        className="avatar-portrait--dark"
        src={src.replace('-light.png', '-dark.png')}
        alt={alt}
        width={88}
        height={88}
      />
    </span>
  );
}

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmedImage, setConfirmedImage] = useState('');
  const [confirmedUrl, setConfirmedUrl] = useState('');
  const [previewReady, setPreviewReady] = useState(false);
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
    else if (confirmedImage) onSave({ avatarImage: confirmedImage });
    else {
      const address = confirmedUrl;

      if (!/^https:\/\//i.test(address)) {
        setInputError('authImageHttps');

        return;
      }

      onSave({ avatarUrl: address });
    }
  }

  async function pickFile(file: File) {
    setPreviewReady(false);
    setPreviewUrl('');
    setImage('');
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
    <>
      <form className="auth-form" onSubmit={submit}>
        {showPreview && (
          <div className="entry-avatar-preview" aria-live="polite">
            <span className="entry-avatar-preview__image">
              {selection && !custom ? (
                <PortraitImage src={selection} alt={t('authSelectedAvatar')} />
              ) : custom && (confirmedImage || confirmedUrl) ? (
                <img
                  src={confirmedImage || confirmedUrl}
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
              <PortraitImage src={portrait.path} />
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
            aria-haspopup="dialog"
            aria-expanded={dialogOpen}
            aria-controls="avatar-custom-options"
            disabled={busy}
            onClick={() => {
              setImage(confirmedImage);
              setUrl(confirmedUrl);
              setPreviewUrl(confirmedUrl);
              setPreviewError(false);
              setPreviewReady(false);
              setInputError('');
              setDialogOpen(true);
            }}
          >
            {custom && (confirmedImage || confirmedUrl) ? (
              <img
                src={confirmedImage || confirmedUrl}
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
        {!dialogOpen && (inputError || error) && (
          <p className="auth-error" role="alert">
            {message(inputError || error)}
          </p>
        )}
        <button
          className="button button--primary"
          type="submit"
          disabled={busy || !selection || (custom && !confirmedImage && !confirmedUrl)}
        >
          {saving ? t('authSaving') : message(saveLabel)}
        </button>
        <button
          className="button button--secondary"
          type="button"
          disabled={saving}
          onClick={onSkip}
        >
          {message(skipLabel)}
        </button>
      </form>
      {dialogOpen && (
        <Dialog
          title={t('authOwnImage')}
          variant="modal"
          className="avatar-upload-dialog"
          onClose={() => {
            setDialogOpen(false);
            setInputError('');
          }}
          closeDisabled={processing}
        >
          <div id="avatar-custom-options" className="avatar-custom-options">
            <div className="avatar-dialog-preview" aria-live="polite">
              {(image || previewUrl) && !previewError ? (
                <img
                  key={image || previewUrl}
                  src={image || previewUrl}
                  alt={t('authSelectedAvatar')}
                  onLoad={() => setPreviewReady(true)}
                  onError={() => {
                    setPreviewError(true);
                    setPreviewReady(false);
                  }}
                />
              ) : (
                <span>{t('authYou')}</span>
              )}
            </div>
            <label className="avatar-upload">
              <Upload size={17} aria-hidden="true" />{' '}
              {processing ? t('authPreparingImage') : t('authUploadComputer')}
              <input
                type="file"
                accept={inputTypes.join(',')}
                disabled={processing}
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
                disabled={processing}
                onChange={(event) => {
                  setUrl(event.currentTarget.value);
                  setImage('');

                  const address = event.currentTarget.value.trim();

                  setPreviewUrl(
                    /^https:\/\//i.test(address) && event.currentTarget.validity.valid
                      ? address
                      : '',
                  );
                  setPreviewReady(false);
                  setPreviewError(false);
                  setInputError('');
                }}
              />
            </label>
            {inputError && (
              <p className="auth-error" role="alert">
                {message(inputError)}
              </p>
            )}
            {url && !/^https:\/\//i.test(url.trim()) && (
              <p className="auth-error" role="alert">
                {t('authImageHttps')}
              </p>
            )}
            {previewError && <p className="auth-description">{t('authImagePreviewFailed')}</p>}
          </div>
          <div className="avatar-dialog-actions">
            <button
              type="button"
              className="button button--secondary"
              disabled={processing}
              onClick={() => {
                setDialogOpen(false);
                setInputError('');
              }}
            >
              {t('authAvatarCancel')}
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={
                processing ||
                !previewReady ||
                previewError ||
                !!inputError ||
                !(image || previewUrl)
              }
              onClick={() => {
                setConfirmedImage(image);
                setConfirmedUrl(image ? '' : previewUrl);
                setSelection('custom');
                setDialogOpen(false);
                setInputError('');
              }}
            >
              {t('authUseImage')}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
