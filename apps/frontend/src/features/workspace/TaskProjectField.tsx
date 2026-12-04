import { ArrowRight } from 'lucide-react';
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
  profileId,
  workspaceOwner,
  readOnly,
  openProject,
}: {
  taskId: string;
  projects?: Project[];
  error: boolean;
  retry: () => void;
  path: string;
  token: string | null;
  profileId: string;
  workspaceOwner: boolean;
  readOnly: boolean;
  openProject: (id: string) => void;
}) {
  useLanguage();

  const project = projects?.find((item) => item.tasks.some((task) => task.id === taskId));
  const manageableProjects = projects?.filter(
    (item) => workspaceOwner || item.ownerId === profileId,
  );
  const canLink =
    !readOnly &&
    !!manageableProjects?.length &&
    (!project || workspaceOwner || project.ownerId === profileId);
  const milestoneId = project?.tasks.find((task) => task.id === taskId)?.milestoneId ?? null;
  const milestone = project?.milestones.find((item) => item.id === milestoneId);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saving = useRef(false);

  async function save(projectId: string | null, milestoneId: string | null = null) {
    if (saving.current || !canLink) return;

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
      ) : project && !canLink ? (
        <dl className="wu-task-summary">
          <div>
            <dt>{i18nText('Linked project')}</dt>
            <dd>
              <button
                className="wu-text-button"
                type="button"
                onClick={() => openProject(project.id)}
              >
                {project.name} <ArrowRight size={14} aria-hidden="true" />
              </button>
            </dd>
          </div>
          <div>
            <dt>{i18nText('Milestone')}</dt>
            <dd>{milestone?.name ?? i18nText('No milestone')}</dd>
          </div>
        </dl>
      ) : (
        <>
          {canLink && (
            <label className="wu-field-label">
              {i18nText('Linked project')}{' '}
              <Select
                value={project?.id ?? ''}
                disabled={busy}
                onChange={(event) => void save(event.target.value || null)}
              >
                <option value="">{i18nText('No project')}</option>
                {manageableProjects?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {!project && !canLink && (
            <p className="wu-muted">{i18nText('No linked project.')}</p>
          )}
          {project && (
            <>
              {canLink && !!project.milestones.length && (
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
