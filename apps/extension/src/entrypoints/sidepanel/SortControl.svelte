<script lang="ts" generics="T extends string">
  import type { SortDir, SortOption } from '../../lib/types';
  import { defaultSortDir } from '../../lib/utils';
  import HugeIcon from './HugeIcon.svelte';

  let {
    value = $bindable(),
    dir = $bindable(),
    options,
    ariaLabel = 'Sort items',
  }: {
    value: T;
    dir: SortDir;
    options: readonly SortOption<T>[];
    ariaLabel?: string;
  } = $props();

  const handleSelectChange = (e: Event) => {
    const next = (e.currentTarget as HTMLSelectElement).value as T;
    value = next;
    dir = defaultSortDir(next);
  };

  const toggleDir = () => {
    dir = dir === 'asc' ? 'desc' : 'asc';
  };
</script>

<div class="sort-control">
  <select
    {value}
    onchange={handleSelectChange}
    aria-label={ariaLabel}
  >
    {#each options as opt (opt.value)}
      <option value={opt.value}>{opt.label}</option>
    {/each}
  </select>
  <button
    type="button"
    class="sort-dir-btn"
    onclick={toggleDir}
    title={dir === 'asc' ? 'Ascending (click to reverse)' : 'Descending (click to reverse)'}
    aria-label={`Sort direction: ${dir === 'asc' ? 'ascending' : 'descending'}`}
  >
    <HugeIcon name={dir === 'asc' ? 'arrow-up' : 'arrow-down'} size={13} />
  </button>
</div>

<style>
  .sort-control {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    height: 30px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    overflow: hidden;
  }

  .sort-control select {
    height: 100%;
    padding: 0 6px;
    border: none;
    background: transparent;
    font-size: var(--text-xs);
    color: var(--text-secondary);
    cursor: pointer;
  }

  .sort-control select:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .sort-dir-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 100%;
    padding: 0;
    border: none;
    border-left: 1px solid var(--border);
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }

  .sort-dir-btn:hover {
    background: var(--surface-hover);
    color: var(--text);
  }
</style>
