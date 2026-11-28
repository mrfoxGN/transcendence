import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { IconButton } from '../../shared/ui';
import { Command } from 'cmdk';
import { ArrowRight, ListTodo, Search, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import type { PageKey, Task } from './types';
import './workspace-command.css';

type WorkspaceCommandProps = {
  pages: { key: PageKey; label: string; icon: LucideIcon }[];
  tasks: Task[];
  disabled: boolean;
  onNavigate: (page: PageKey) => void;
  onOpenTask: (task: Task) => void;
};

export function WorkspaceCommand({
  pages,
  tasks,
  disabled,
  onNavigate,
  onOpenTask,
}: WorkspaceCommandProps) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const isApple = /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        disabled ||
        document.querySelector('dialog[open]')
      )
        return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        trigger.current?.click();
      }
    }

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [disabled]);

  function select(action: () => void) {
    dialog.current?.close();
    action();
  }

  return (
    <>
      <button
        ref={trigger}
        className="wu-command-trigger"
        type="button"
        disabled={disabled}
        aria-label={t('searchTasks')}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          if (!dialog.current?.open) dialog.current?.showModal();
        }}
      >
        <Search size={16} aria-hidden="true" />
        <span>{t('searchWorkspace')}</span>
        <kbd aria-hidden="true">{isApple ? i18nText('⌘ K') : i18nText('Ctrl K')}</kbd>
      </button>
      <dialog
        ref={dialog}
        className="wu-command-dialog"
        aria-label={t('searchWorkspace')}
        onClose={() => setQuery('')}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <Command label={t('searchWorkspace')} loop>
          <div className="wu-command-input">
            <Search size={18} aria-hidden="true" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder={t('searchPlaceholder')}
            />
            <IconButton
              type="button"
              aria-label={t('closeSearch')}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </IconButton>
          </div>
          <Command.List className="wu-command-results">
            <Command.Empty>{t('noSearchResults')}</Command.Empty>
            <Command.Group heading={t('pages')}>
              {pages.map(({ key, label, icon: Icon }) => (
                <Command.Item
                  key={key}
                  value={`page-${key}`}
                  keywords={[label]}
                  onSelect={() => select(() => onNavigate(key))}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{i18nLabel(label)}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group heading={t('tasks')}>
              {tasks.map((task) => (
                <Command.Item
                  key={task.id}
                  value={task.id}
                  keywords={[task.title, task.person, task.status, task.taskKey ?? '']}
                  onSelect={() => select(() => onOpenTask(task))}
                >
                  <ListTodo size={17} aria-hidden="true" />
                  <bdi>{task.title}</bdi>
                  <small dir="ltr">{task.taskKey ?? task.id}</small>
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
          <div className="wu-command-footer" aria-hidden="true">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> {t('navigate')}
            </span>
            <span>
              <kbd>{i18nText('Enter')}</kbd> {t('open')}
            </span>
            <span>
              <kbd>{i18nText('Esc')}</kbd> {t('close')}
            </span>
          </div>
        </Command>
      </dialog>
    </>
  );
}
