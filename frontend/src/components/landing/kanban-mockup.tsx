import { cn } from '@/lib/utils';

interface DoodleNote {
  id: string;
  title: string;
  bg: string;
  strip: string;
  tag: string;
  assignees: string[];
  tilt: string;
  liveUser?: string;
}

const DOODLE_COLUMNS: {
  title: string;
  notes: DoodleNote[];
}[] = [
  {
    title: 'To do',
    notes: [
      {
        id: '1',
        title: 'Sketch onboarding flow & invite roles',
        bg: 'bg-[#ffec99]',
        strip: 'bg-[#a5d8ff]',
        tag: 'medium',
        assignees: ['AR', 'MK'],
        tilt: '-rotate-[0.6deg]',
      },
      {
        id: '2',
        title: 'Upload workspace brand kit',
        bg: 'bg-[#a5d8ff]',
        strip: 'bg-[#b2f2bb]',
        tag: 'low',
        assignees: ['JL'],
        tilt: 'rotate-[0.5deg]',
      },
    ],
  },
  {
    title: 'In progress',
    notes: [
      {
        id: '3',
        title: 'Live board sync & card drag presence',
        bg: 'bg-[#ffc9c9]',
        strip: 'bg-[#6965db]',
        tag: 'critical',
        assignees: ['SK', 'AR'],
        tilt: 'rotate-[0.4deg]',
        liveUser: 'Sarah editing',
      },
      {
        id: '4',
        title: 'Comment @mentions & bell alerts',
        bg: 'bg-[#d0bfff]',
        strip: 'bg-[#ffec99]',
        tag: 'high',
        assignees: ['MK'],
        tilt: '-rotate-[0.4deg]',
      },
    ],
  },
  {
    title: 'Review',
    notes: [
      {
        id: '5',
        title: 'Signed task file downloads',
        bg: 'bg-[#ffec99]',
        strip: 'bg-[#ffc9c9]',
        tag: 'high',
        assignees: ['JL', 'SK'],
        tilt: 'rotate-[0.5deg]',
      },
    ],
  },
  {
    title: 'Completed',
    notes: [
      {
        id: '6',
        title: 'Team email invites & RBAC checks',
        bg: 'bg-[#b2f2bb]',
        strip: 'bg-[#b2f2bb]',
        tag: 'done',
        assignees: ['AR'],
        tilt: '-rotate-[0.5deg]',
      },
    ],
  },
];

export function LandingKanbanMockup() {
  return (
    <div
      className="relative mx-auto w-full max-w-5xl"
      aria-label="Hand-drawn Kanban board illustration"
    >
      {/* Doodle annotation arrow above */}
      <div className="mb-3 flex items-center justify-between px-3">
        <div className="flex items-center gap-2">
          <span className="sketch-pill inline-flex items-center gap-1.5 bg-[#b2f2bb] px-3 py-1 text-xs font-bold text-[#1e1e1e]">
            <span className="h-2 w-2 rounded-full bg-[#1e1e1e] animate-pulse" />
            Live • 3 teammates online
          </span>
        </div>

        <div className="hidden items-center gap-2 sm:flex">
          <span className="font-hand text-xl text-muted-foreground">
            drag sticky notes across columns!
          </span>
          <svg
            width="48"
            height="24"
            viewBox="0 0 48 24"
            fill="none"
            className="text-foreground"
            aria-hidden="true"
          >
            <path
              d="M3 7C17 3 31 6 41 16"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="3 3"
            />
            <path
              d="M34 17L42 17L41 9"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Whiteboard frame */}
      <div className="sketch-card relative bg-card p-4 sm:p-6">
        {/* Top whiteboard doodle bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-dashed border-[var(--sketch-stroke)]/35 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="font-hand text-2xl font-bold text-foreground">
              Product Launch Board
            </span>
            <svg width="72" height="10" viewBox="0 0 72 10" fill="none" aria-hidden="true">
              <path
                d="M2 6C18 2 44 8 70 4"
                stroke="#6965db"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="flex items-center -space-x-1.5" aria-hidden="true">
            {[
              { label: 'SK', bg: 'bg-[#d0bfff]' },
              { label: 'AR', bg: 'bg-[#a5d8ff]' },
              { label: 'MK', bg: 'bg-[#b2f2bb]' },
            ].map((u) => (
              <span
                key={u.label}
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full border-2 border-[var(--sketch-stroke)] text-[10px] font-bold text-[#1e1e1e]',
                  u.bg,
                )}
              >
                {u.label}
              </span>
            ))}
          </div>
        </div>

        {/* 4 sketchy dashed columns */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DOODLE_COLUMNS.map((col) => (
            <div
              key={col.title}
              className="sketch-dashed flex flex-col gap-3 bg-background/70 p-3 text-left"
            >
              <div className="flex items-center justify-between px-1">
                <span className="font-hand text-xl font-bold text-foreground">
                  {col.title}
                </span>
                <span className="sketch-pill bg-card px-2 py-0.5 text-xs font-bold text-foreground">
                  {col.notes.length}
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {col.notes.map((note) => (
                  <div
                    key={note.id}
                    className={cn(
                      'sketch-card sticky-hover relative overflow-hidden p-3 text-[#1e1e1e]',
                      note.bg,
                      note.tilt,
                    )}
                  >
                    {/* Priority color strip */}
                    <div
                      className={cn(
                        'mb-2 h-2 w-12 rounded-full border border-[#1e1e1e]',
                        note.strip,
                      )}
                    />

                    <p className="text-sm font-semibold leading-snug text-[#1e1e1e]">
                      {note.title}
                    </p>

                    {note.liveUser && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#1e1e1e] bg-white/90 px-2 py-0.5 text-[10px] font-bold text-[#1e1e1e]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6965db] animate-pulse" />
                        {note.liveUser}
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex -space-x-1.5">
                        {note.assignees.map((a) => (
                          <span
                            key={a}
                            className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-[#1e1e1e] bg-white text-[10px] font-bold text-[#1e1e1e]"
                          >
                            {a}
                          </span>
                        ))}
                      </div>
                      <span className="rounded-full border border-[#1e1e1e]/40 bg-white/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1e1e1e]">
                        {note.tag}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
