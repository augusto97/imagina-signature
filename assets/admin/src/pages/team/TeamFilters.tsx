import type { FC } from 'react';
import { Search } from 'lucide-react';
import { __ } from '@admin/i18n';
import type { GroupRow } from '@admin/directoryTypes';
import { stateFilters } from './model';
import type { TeamStateFilter } from './types';

interface Props {
  search: string;
  onSearch: (search: string) => void;
  group: number;
  groups: GroupRow[];
  onGroup: (group: number) => void;
  state: TeamStateFilter;
  onState: (state: TeamStateFilter) => void;
}

const LABEL = 'mb-1 block text-[12px] font-medium text-[var(--text-secondary)]';

/** Search, group and status of the people list. */
export const TeamFilters: FC<Props> = ({
  search,
  onSearch,
  group,
  groups,
  onGroup,
  state,
  onState,
}) => (
  <form
    role="search"
    aria-label={__('Find people')}
    onSubmit={(e) => e.preventDefault()}
    className="grid grid-cols-[5fr_7fr] gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] p-3 min-[900px]:grid-cols-[minmax(0,1fr)_13rem_16rem]"
  >
    <div className="col-span-2 min-[900px]:col-span-1">
      <label htmlFor="imgsig-team-search" className={LABEL}>
        {__('Search')}
      </label>
      <div className="relative">
        <Search
          size={14}
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
        />
        <input
          id="imgsig-team-search"
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={__('Name or email')}
          autoComplete="off"
          className="!ps-8"
        />
      </div>
    </div>
    <div className="min-w-0">
      <label htmlFor="imgsig-team-group" className={LABEL}>
        {__('Group')}
      </label>
      <select
        id="imgsig-team-group"
        value={group}
        onChange={(e) => onGroup(Number(e.target.value))}
      >
        <option value={0}>{__('All groups')}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
    </div>
    <div className="min-w-0">
      <label htmlFor="imgsig-team-status" className={LABEL}>
        {__('Status')}
      </label>
      <select
        id="imgsig-team-status"
        value={state}
        onChange={(e) => onState(e.target.value as TeamStateFilter)}
      >
        {stateFilters().map(({ group: name, options }) => {
          const list = options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ));
          return name ? (
            <optgroup key={name} label={name}>
              {list}
            </optgroup>
          ) : (
            list
          );
        })}
      </select>
    </div>
  </form>
);
