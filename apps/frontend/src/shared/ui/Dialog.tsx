import { i18nText } from '../i18n/ui';
import { useLanguage } from '../i18n/LanguageProvider';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

export function Dialog({
  title,
  children,
  onClose,
  confirmation = false,
  variant = 'drawer',
  description,
  closeDisabled = false,
  className = '',
  closeLabel,
  headerActions,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  confirmation?: boolean;
  variant?: 'drawer' | 'modal';
  description?: string;
  closeDisabled?: boolean;
  className?: string;
  closeLabel?: string;
  headerActions?: ReactNode;
}) {
  useLanguage();

  const isModal = confirmation || variant === 'modal';
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (dialog && !dialog.open) dialog.showModal();

    return () => {
      requestAnimationFrame(() => {
        const activeModal = document.querySelector('dialog[open]');

        if (opener?.isConnected && (!activeModal || activeModal.contains(opener)))
          opener.focus({ preventScroll: true });
      });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={
        (isModal ? 'wu-modal wu-native-confirmation' : 'wu-drawer wu-native-drawer') +
        (className ? ' ' + className : '')
      }
      role={confirmation ? 'alertdialog' : undefined}
      aria-labelledby={id}
      aria-describedby={description ? id + '-description' : undefined}
      onClose={onClose}
      onCancel={(event) => {
        if (closeDisabled) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;

        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[contenteditable=true],[tabindex]',
          ),
        ).filter(
          (element) =>
            (element.tabIndex >= 0 ||
              (element.isContentEditable && !element.hasAttribute('tabindex'))) &&
            element.getClientRects().length > 0 &&
            getComputedStyle(element).visibility !== 'hidden' &&
            !element.closest('[inert]'),
        );
        const first = controls[0],
          last = controls.at(-1);

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onClick={(event) => {
        if (!closeDisabled && event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();

          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            ref.current?.close();
        }
      }}
    >
      <div className={isModal ? undefined : 'wu-drawer-body'}>
        <div className={isModal ? 'wu-modal-head' : 'wu-drawer-head'}>
          <div>
            <h2 id={id}>{title}</h2>
            {description && <p id={id + '-description'}>{description}</p>}
          </div>
          {headerActions && <div className="wu-dialog-head-actions">{headerActions}</div>}
          <button
            type="button"
            className="wu-icon-button"
            aria-label={
              closeLabel ?? (confirmation ? i18nText('Close dialog') : i18nText('Close details'))
            }
            disabled={closeDisabled}
            onClick={() => ref.current?.close()}
          >
            <Icon icon={X} size={18} strokeWidth={2} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
