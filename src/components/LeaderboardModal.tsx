import { useState } from 'react';
import { LeaderboardEntry } from '../game/types';

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  highlightId?: string | null;
  compact?: boolean;
}

export function LeaderboardTable({
  entries,
  highlightId = null,
  compact = false,
}: LeaderboardTableProps) {
  if (entries.length === 0) {
    return (
      <div className="py-8 text-center border-y border-slate-800/90">
        <p className="text-sm text-slate-300">No high scores recorded yet.</p>
        <p className="mt-1 text-xs text-slate-400">
          Complete an arcade run to claim the top spot on this device.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto border-y border-slate-800/90">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-800/90 text-xs font-medium text-slate-400">
            <th className="py-2.5 pr-3 font-medium">Rank</th>
            <th className="py-2.5 px-3 font-medium">Player</th>
            <th className="py-2.5 px-3 text-right font-medium">Score</th>
            <th className="py-2.5 px-3 text-right font-medium">Stage</th>
            {!compact && <th className="py-2.5 px-3 text-right font-medium">Bosses</th>}
            <th className="py-2.5 pl-3 text-right font-medium">Date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60 font-mono-tabular text-sm">
          {entries.map((entry, index) => {
            const isHighlighted = highlightId === entry.id;
            const rankColor =
              index === 0
                ? 'text-amber-400'
                : index === 1
                ? 'text-cyan-300'
                : index === 2
                ? 'text-rose-400'
                : 'text-slate-400';

            return (
              <tr
                key={entry.id}
                className={
                  isHighlighted
                    ? 'bg-cyan-500/12 text-white'
                    : 'text-slate-200'
                }
              >
                <td className={`py-2 pr-3 font-semibold ${rankColor}`}>
                  {String(index + 1).padStart(2, '0')}
                </td>
                <td className="py-2 px-3 font-semibold tracking-wider text-slate-100">
                  {entry.initials}
                </td>
                <td className="py-2 px-3 text-right font-semibold text-cyan-300">
                  {entry.score.toLocaleString()}
                </td>
                <td className="py-2 px-3 text-right text-slate-300">
                  {entry.stage}
                </td>
                {!compact && (
                  <td className="py-2 px-3 text-right text-slate-300">
                    {entry.bossesDefeated}
                  </td>
                )}
                <td className="py-2 pl-3 text-right text-xs text-slate-400">
                  {entry.date}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  onClose: () => void;
  onClear: () => void;
}

export function LeaderboardModal({
  entries,
  onClose,
  onClear,
}: LeaderboardModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#050810]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-heading"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/70 bg-[#0B1220] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4 pb-4">
          <div>
            <h2
              id="leaderboard-heading"
              className="text-xl font-bold tracking-wide text-slate-100"
            >
              Local High Scores
            </h2>
            <p className="text-xs text-slate-400">
              Top 10 arcade runs saved on this browser
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors duration-150 hover:border-cyan-400/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        <LeaderboardTable entries={entries} />

        <div className="mt-5 flex items-center justify-between gap-4">
          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-rose-300">Erase all local scores?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setConfirmClear(false);
                  }}
                  className="min-h-[36px] rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-rose-500 whitespace-nowrap shrink-0"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[36px] px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs font-medium text-slate-400 transition-colors duration-150 hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
              >
                Reset Leaderboard
              </button>
            )
          ) : (
            <span className="text-xs text-slate-500">Stored locally via browser storage</span>
          )}

          <span className="font-mono-tabular text-xs text-slate-400">
            {entries.length}/10 Recorded
          </span>
        </div>
      </div>
    </div>
  );
}
