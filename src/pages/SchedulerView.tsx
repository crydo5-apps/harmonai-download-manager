import { useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import type { ScheduleRule } from '../types/download';

interface SchedulerViewProps {
  schedules: ScheduleRule[];
  onCreateSchedule: (rule: Omit<ScheduleRule, 'id' | 'lastTriggeredDate'>) => Promise<void>;
  onToggleSchedule: (id: string, enabled: boolean) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SchedulerView({
  schedules,
  onCreateSchedule,
  onToggleSchedule,
  onDeleteSchedule,
}: SchedulerViewProps) {
  const [name, setName] = useState('Off-Peak Night Queue');
  const [startTime, setStartTime] = useState('01:00');
  const [endTime, setEndTime] = useState('06:00');
  const [action, setAction] = useState<'start_queue' | 'pause_queue'>('start_queue');
  const [daily, setDaily] = useState(true);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateSchedule({
      name: name.trim(),
      enabled: true,
      startTime,
      endTime,
      days: daily ? [0, 1, 2, 3, 4, 5, 6] : days,
      action,
      daily,
    });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="harmonai-glass rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F5F8FF]">
            Automated Queue Scheduler
          </h2>
          <p className="text-xs text-[#9AAFC8] mt-0.5">
            Automatically start or pause downloads during configured daily or weekday time windows. Persisted in SQLite.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[#9AAFC8] mb-1">Schedule Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-[#F5F8FF]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9AAFC8] mb-1">Action</label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as 'start_queue' | 'pause_queue')}
              className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-[#F5F8FF]"
            >
              <option value="start_queue">Start Queue</option>
              <option value="pause_queue">Pause Queue</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#9AAFC8] mb-1">Start Time</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-[#F5F8FF]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9AAFC8] mb-1">End Time</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full bg-[#030712]/80 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-[#F5F8FF]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#F5F8FF] cursor-pointer">
              <input
                type="checkbox"
                checked={daily}
                onChange={(e) => setDaily(e.target.checked)}
                className="rounded border-white/20 bg-[#030712]"
              />
              Run Daily
            </label>
            {!daily && (
              <div className="flex items-center gap-1">
                {DAY_LABELS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`px-2 py-1 rounded-md text-xs transition-colors ${
                      days.includes(idx)
                        ? 'bg-[#087BFF]/30 text-[#00D5FF] border border-[#00D5FF]/40'
                        : 'bg-[#030712] text-[#9AAFC8] border border-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Save Schedule
          </button>
        </div>
      </form>

      {schedules.length === 0 ? (
        <div className="harmonai-glass rounded-2xl p-8 text-center">
          <CalendarClock className="w-7 h-7 text-[#00D5FF] mx-auto mb-2 opacity-80" />
          <p className="text-sm font-medium text-[#F5F8FF]">No active schedules configured.</p>
          <p className="text-xs text-[#9AAFC8] mt-1">
            Create a window above to automate queue starts or bandwidth pauses.
          </p>
        </div>
      ) : (
        <div className="harmonai-glass rounded-2xl divide-y divide-white/5 overflow-hidden">
          {schedules.map((rule) => (
            <div key={rule.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium text-sm text-[#F5F8FF]">{rule.name}</div>
                <div className="mt-0.5 text-xs text-[#9AAFC8] font-mono tabular-nums">
                  {rule.action === 'start_queue' ? 'Start Queue' : 'Pause Queue'} · {rule.startTime} – {rule.endTime} ·{' '}
                  {rule.daily ? 'Daily' : rule.days.map((d) => DAY_LABELS[d]).join(', ')}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#F5F8FF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => onToggleSchedule(rule.id, e.target.checked)}
                    className="rounded border-white/20 bg-[#030712]"
                  />
                  Enabled
                </label>
                <button
                  type="button"
                  onClick={() => onDeleteSchedule(rule.id)}
                  className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-rose-400 hover:bg-rose-400/10"
                  title="Delete schedule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
