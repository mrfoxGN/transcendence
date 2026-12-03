import { i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowUpRight } from 'lucide-react';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { AvatarGroup } from '../WorkspaceControls';
import { projectAppearance } from '../project-appearance';
import type { Task } from '../types';
import { useProjectPins } from '../useProjectPins';
import { projectStatusLabels, type Project } from '../workspace-projects';
import type { Member } from '../workspace-tasks';

export function HomePinnedProjects({
  projects,
  failed,
  retry,
  workspaceId,
  profileId,
  tasks,
  members,
  onOpen,
  onBrowse,
}: {
  projects?: Project[];
  failed: boolean;
  retry: () => void;
  workspaceId: string;
  profileId: string;
  tasks: Task[];
  members: Member[];
  onOpen: (id: string) => void;
  onBrowse: () => void;
}) {
  useLanguage();

  const { pinnedIds } = useProjectPins(workspaceId, profileId);
  const pinned = pinnedIds.flatMap((id) => projects?.filter((project) => project.id === id) ?? []);

  return (
    <section className="wu-home-pinned" aria-labelledby="home-pinned-title">
      <div className="wu-panel-heading">
        <h2 id="home-pinned-title">{i18nText('Pinned projects')}</h2>
        <div className="wu-home-pinned-actions">
          <button className="wu-text-button" type="button" onClick={onBrowse}>
            {i18nText('All projects')}{' '}
          </button>
        </div>
      </div>
      {failed ? (
        <div className="wu-home-pins-message" role="alert">
          {i18nText('Could not load projects.')}{' '}
          <button className="wu-text-button" type="button" onClick={retry}>
            {i18nText('Try again')}{' '}
          </button>
        </div>
      ) : !projects ? (
        <div className="wu-home-pins-message" role="status">
          {i18nText('Loading projects…')}{' '}
        </div>
      ) : !projects.length ? (
        <div className="wu-home-pins-empty">
          <IllustratedEmptyState
            compact
            kind="projects"
            title={i18nText('Your projects will live here')}
            detail={i18nText('Create a project to organize tasks and milestones.')}
            action={i18nText('Explore projects')}
            onAction={onBrowse}
          />
        </div>
      ) : !pinned.length ? (
        <div className="wu-home-pins-message">
          <span>{i18nText('Pin projects from the Projects page to keep them here.')}</span>
          <button className="wu-text-button" type="button" onClick={onBrowse}>
            {i18nText('Choose projects')}{' '}
          </button>
        </div>
      ) : (
        <div className="wu-home-project-grid">
          {pinned.map((project, index) => {
            const linked = new Set(project.tasks.map((task) => task.id));
            const assignees = new Set(
              tasks
                .filter((task) => linked.has(task.id) && task.assigneeId)
                .map((task) => task.assigneeId),
            );

            if (project.ownerId) assignees.add(project.ownerId);

            const people = members
              .filter((member) => assignees.has(member.userId))
              .map((member) => ({
                name: member.username,
                initials: member.username
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((word) => word[0])
                  .join('')
                  .toUpperCase(),
                preview: false,
              }));
            const { done, total } = project.progress;
            const percent = total ? Math.round((done / total) * 100) : 0;

            return (
              <article
                className="wu-home-project-card"
                data-accent={index % 3}
                style={projectAppearance(project.id)}
                key={project.id}
              >
                <div className="wu-home-project-top">
                  <span className="wu-home-project-state">
                    {i18nLabel(projectStatusLabels[project.status])}
                  </span>
                </div>
                <h3>
                  <button type="button" onClick={() => onOpen(project.id)}>
                    {project.name}
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </button>
                </h3>
                <div className="wu-home-project-progress-copy">
                  <span>
                    {done} {i18nText('of')} {total} {i18nText('tasks complete')}{' '}
                  </span>
                  <strong>{percent}%</strong>
                </div>
                <progress
                  value={done}
                  max={Math.max(1, total)}
                  aria-label={project.name + i18nText('completion')}
                  aria-valuetext={done + ' of ' + total + ' tasks complete'}
                />
                <div className="wu-home-project-footer">
                  {people.length ? (
                    <AvatarGroup people={people} label={i18nText('Project contributors')} />
                  ) : (
                    <span>{i18nText('No contributors yet')}</span>
                  )}
                  {project.targetDate && (
                    <span>
                      {i18nText('Due')}{' '}
                      {new Intl.DateTimeFormat(getLocale(), {
                        month: 'short',
                        day: 'numeric',
                      }).format(new Date(project.targetDate + 'T12:00:00'))}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
