import { i18nError, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { useRef, useState } from 'react';
import { Select } from '../../shared/controls/Select';
import { linkProjectTask, type Project } from './workspace-projects';

export function TaskProjectField({
  taskId,
  projects,
  error,
  retry,
  path,
  token,
  readOnly,
  openProject,
}: {
  taskId: string;
  projects?: Project[];
  error: boolean;
  retry: () => void;
  path: string;
  token: string | null;
  readOnly: boolean;
  openProject: (id: string) => void;
}) {
  useLanguage();

  const project = projects?.find((item) => item.tasks.some((task) => task.id === taskId));
  const milestoneId = project?.tasks.find((task) => task.id === taskId)?.milestoneId ?? null;
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saving = useRef(false);

  async function save(projectId: string | null, milestoneId: string | null = null) {
    if (saving.current || readOnly) return;

    saving.current = true;
    setBusy(true);
    setSaveError('');

    try {
      await linkProjectTask(path, token, taskId, projectId, milestoneId);
      retry();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not update the project.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="wu-drawer-section">
      <h3>{i18nText('Project')}</h3>
      {error ? (
        <p role="alert">
          {i18nText('Could not load projects.')}{' '}
          <button className="wu-text-button" type="button" onClick={retry}>
            {i18nText('Try again')}{' '}
          </button>
        </p>
      ) : !projects ? (
        <p role="status">{i18nText('Loading projects…')}</p>
      ) : (
        <>
          {!readOnly && !!projects.length && (
            <label className="wu-field-label">
              {i18nText('Linked project')}{' '}
              <Select
                value={project?.id ?? ''}
                disabled={busy}
                onChange={(event) => void save(event.target.value || null)}
              >
                <option value="">{i18nText('No project')}</option>
                {projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {!project && (readOnly || !projects.length) && (
            <p className="wu-muted">{i18nText('No linked project.')}</p>
          )}
          {project && (
            <>
              {!readOnly && !!project.milestones.length && (
                <label className="wu-field-label">
                  {i18nText('Milestone')}{' '}
                  <Select
                    value={milestoneId ?? ''}
                    disabled={busy}
                    onChange={(event) => void save(project.id, event.target.value || null)}
                  >
                    <option value="">{i18nText('No milestone')}</option>
                    {project.milestones.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              {readOnly && milestoneId && (
                <p>{project.milestones.find((item) => item.id === milestoneId)?.name}</p>
              )}
              <button
                className="wu-text-button"
                type="button"
                onClick={() => openProject(project.id)}
              >
                {i18nText('Open')} {project.name}
              </button>
            </>
          )}
        </>
      )}
      {saveError && <p role="alert">{i18nError(saveError)}</p>}
    </section>
  );
}
