import { i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Tabs } from '../../../shared/ui/Tabs';

const tabs = [
  {
    get label() {
      return i18nText('Repository');
    },
  },
  {
    get label() {
      return i18nText('Branches');
    },
  },
  {
    get label() {
      return i18nText('Commits');
    },
  },
  {
    get label() {
      return i18nText('Contributors');
    },
  },
  {
    get label() {
      return i18nText('Collaborators');
    },
  },
] as const;

export type GithubTabName = (typeof tabs)[number]['label'];

interface GithubTabsProps {
  active: GithubTabName;
  owner: boolean;
  onChange: (tab: GithubTabName) => void;
}

export function GithubTabs({ active, owner, onChange }: GithubTabsProps) {
  useLanguage();

  return (
    <Tabs
      items={tabs
        .filter((tab) => owner || tab.label !== 'Collaborators')
        .map((tab) => ({ value: tab.label, label: tab.label }))}
      value={active}
      onChange={onChange}
      idPrefix="workspace-github"
      panelId="workspace-github-panel"
      label={i18nText('GitHub navigation')}
      className="wu-github-tabs"
      itemClassName="wu-github-tab"
    />
  );
}
