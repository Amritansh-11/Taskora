'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export interface TaskFilterState {
  search: string;
  status: 'all' | 'todo' | 'in_progress' | 'review' | 'completed';
  priority: 'all' | 'low' | 'medium' | 'high' | 'critical';
  sort: '-updatedAt' | 'dueDate' | '-priority' | 'createdAt';
}

export function TaskFilters({
  value,
  onChange,
}: {
  value: TaskFilterState;
  onChange: (next: TaskFilterState) => void;
}) {
  // Debounce search 250ms so we don't refetch per keystroke.
  const [search, setSearch] = useState(value.search);
  useEffect(() => {
    const t = setTimeout(() => onChange({ ...value, search }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border bg-card p-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative min-w-[200px] flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          placeholder="Search tasks…"
          aria-label="Search tasks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-md border border-input bg-background pl-9 pr-8"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <Select
          value={value.status}
          onValueChange={(v) => onChange({ ...value, status: v as TaskFilterState['status'] })}
        >
          <SelectTrigger
            className="w-full rounded-md border border-input bg-background sm:w-[140px]"
            aria-label="Filter by status"
          >
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="todo">To do</SelectItem>
            <SelectItem value="in_progress">In progress</SelectItem>
            <SelectItem value="review">In review</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={value.priority}
          onValueChange={(v) => onChange({ ...value, priority: v as TaskFilterState['priority'] })}
        >
          <SelectTrigger
            className="w-full rounded-md border border-input bg-background sm:w-[140px]"
            aria-label="Filter by priority"
          >
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={value.sort}
          onValueChange={(v) => onChange({ ...value, sort: v as TaskFilterState['sort'] })}
        >
          <SelectTrigger
            className="col-span-2 w-full rounded-md border border-input bg-background sm:w-[175px]"
            aria-label="Sort tasks"
          >
            <SelectValue placeholder="Sort" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="-updatedAt">Recently updated</SelectItem>
            <SelectItem value="createdAt">Oldest first</SelectItem>
            <SelectItem value="dueDate">Due date</SelectItem>
            <SelectItem value="-priority">Priority (high → low)</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
