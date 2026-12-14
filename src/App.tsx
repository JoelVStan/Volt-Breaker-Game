import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { LeaderboardModal, LeaderboardTable } from './components/LeaderboardModal';
import { LifeIcon, PauseIcon, SoundIcon, TitleLockup } from './components/TitleLockup';
import { arcadeAudio } from './game/audio';
import { VoltBreakerEngine } from './game/engine';
import {
  clearLeaderboard,
  getHighScore,
  getLastInitials,
  loadLeaderboard,
  saveScore,
} from './game/leaderboard';
import { HudSnapshot, LeaderboardEntry } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'TITLE',
  score: 0,
  highScore: getHighScore(),
  stage: 1,
  stageName: 'Neon Cascade',
  isBossStage: false,
  lives: 3,
  combo: 0,
  maxCombo: 0,
  ballsCount: 1,
  bricksBroken: 0,
  bossesDefeated: 0,
  timers: {
    laser: 0,
    wide: 0,
    pierce: 0,
    shieldCharges: 0,
  },
  boss: null,
  stageBanner: null,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VoltBreakerEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState<boolean>(() => arcadeAudio.isMuted());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // Game Over leaderboard submission state
  const [initials, setInitials] = useState<string>(() => getLastInitials());
  const [savedRunId, setSavedRunId] = useState<string | null>(null);
  const [savedRank, setSavedRank] = useState<number | null>(null);
  const [isPracticeRun, setIsPracticeRun] = useState(false);

  // Mount isolated 60fps Canvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new VoltBreakerEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStartArcade = useCallback(() => {
    setShowLeaderboard(false);
    setSavedRunId(null);
    setSavedRank(null);
    setIsPracticeRun(false);
    engineRef.current?.startNewGame(1, false);
  }, []);

  const handleStartBossTrial = useCallback(() => {
    setShowLeaderboard(false);
    setSavedRunId(null);
    setSavedRank(null);
    setIsPracticeRun(true);
    engineRef.current?.startNewGame(5, true);
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setSavedRunId(null);
    setSavedRank(null);
    setIsPracticeRun(false);
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = arcadeAudio.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleClearLeaderboard = useCallback(() => {
    const cleared = clearLeaderboard();
    setLeaderboard(cleared);
    engineRef.current?.refreshHighScore();
  }, []);

  const handleSubmitScore = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (savedRunId || isPracticeRun || hud.score <= 0) return;
      const result = saveScore({
        initials,
        score: hud.score,
        stage: hud.stage,
        bossesDefeated: hud.bossesDefeated,
        maxCombo: hud.maxCombo,
      });
      setLeaderboard(result.entries);
      setSavedRunId(result.savedEntry.id);
      setSavedRank(result.rank);
      engineRef.current?.refreshHighScore();
      arcadeAudio.playPowerUp();
    },
    [hud.bossesDefeated, hud.maxCombo, hud.score, hud.stage, initials, isPracticeRun, savedRunId]
  );

  // Global keyboard shortcuts (Enter/Space on Title, Esc/P for Pause, M for Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      if (showLeaderboard && e.code === 'Escape') {
        e.preventDefault();
        setShowLeaderboard(false);
        return;
      }

      const phase = engineRef.current?.getPhase();
      if (phase === 'TITLE' && !showLeaderboard && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartArcade();
        return;
      }

      if ((phase === 'PLAYING' || phase === 'PAUSED') && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        handleTogglePause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStartArcade, handleToggleMute, handleTogglePause, showLeaderboard]);

  const activePowerItems: { glyph: string; label: string; value: string; colorClass: string }[] = [];
  if (hud.timers.laser > 0) {
    activePowerItems.push({
      glyph: 'L',
      label: 'Laser',
      value: `${hud.timers.laser.toFixed(1)}s`,
      colorClass: 'text-amber-400',
    });
  }
  if (hud.timers.wide > 0) {
    activePowerItems.push({
      glyph: 'W',
      label: 'Wide',
      value: `${hud.timers.wide.toFixed(1)}s`,
      colorClass: 'text-cyan-300',
    });
  }
  if (hud.timers.pierce > 0) {
    activePowerItems.push({
      glyph: 'P',
      label: 'Pierce',
      value: `${hud.timers.pierce.toFixed(1)}s`,
      colorClass: 'text-rose-400',
    });
  }
  if (hud.timers.shieldCharges > 0) {
    activePowerItems.push({
      glyph: 'S',
      label: 'Shield',
      value: `×${hud.timers.shieldCharges}`,
      colorClass: 'text-violet-300',
    });
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#060912] text-slate-100 select-none">
      {/* Isolated Full-Viewport Game Canvas */}
      <canvas
        ref={canvasRef}
        className={`block h-full w-full ${hud.phase === 'PLAYING' ? 'cursor-none' : 'cursor-default'}`}
        aria-label="Volt Breaker arcade playfield"
      />

      {/* ==================== ACTIVE PLAY PERIMETER HUD ==================== */}
      {hud.phase !== 'TITLE' && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center">
          {/* Compact Top Perimeter Bar (< 54px height, unboxed metadata, tabular-nums) */}
          <div className="flex h-[52px] w-full max-w-[1000px] items-center justify-between gap-4 px-4 sm:px-6">
            {/* Left Cluster: Score · Best · Combo */}
            <div className="flex items-baseline gap-4 sm:gap-6">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-slate-400">Score</span>
                <span className="font-mono-tabular text-lg sm:text-xl font-bold text-cyan-300">
                  {hud.score.toLocaleString()}
                </span>
              </div>

              <div className="hidden sm:flex items-baseline gap-2">
                <span className="text-xs font-medium text-slate-500">Best</span>
                <span className="font-mono-tabular text-sm font-semibold text-slate-300">
                  {hud.highScore.toLocaleString()}
                </span>
              </div>

              {hud.combo >= 2 && (
                <div className="flex items-baseline gap-1 font-mono-tabular text-sm font-bold text-amber-400">
                  <span>{hud.combo}×</span>
                  <span className="text-xs font-medium text-amber-300/80">Combo</span>
                </div>
              )}
            </div>

            {/* Center Cluster: Stage & Active Power Timers */}
            <div className="hidden md:flex items-center gap-3 text-xs">
              <span
                className={`font-semibold tracking-wide ${
                  hud.isBossStage ? 'text-rose-400' : 'text-slate-200'
                }`}
              >
                Stage {hud.stage}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400">
                {isPracticeRun ? `${hud.stageName} (Practice)` : hud.stageName}
              </span>

              {activePowerItems.length > 0 && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <div className="flex items-center gap-3 font-mono-tabular">
                    {activePowerItems.map((item) => (
                      <span key={item.glyph} className={`font-semibold ${item.colorClass}`}>
                        {item.glyph} {item.value}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Right Cluster: Lives + Mute / Pause Controls */}
            <div className="flex items-center gap-4">
              <div
                className="flex items-center gap-1.5"
                aria-label={`${hud.lives} lives remaining`}
              >
                {Array.from({ length: Math.max(3, hud.lives) }).map((_, i) => (
                  <LifeIcon key={i} active={i < hud.lives} />
                ))}
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  title={muted ? 'Unmute (M)' : 'Mute (M)'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#0B1220] text-slate-300 transition-colors duration-150 hover:border-cyan-400/50 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                >
                  <SoundIcon muted={muted} />
                </button>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={hud.phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
                  title="Pause (Esc)"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#0B1220] text-slate-300 transition-colors duration-150 hover:border-cyan-400/50 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                >
                  <PauseIcon paused={hud.phase === 'PAUSED'} />
                </button>
              </div>
            </div>
          </div>

          {/* Boss Health Rail (non-hue-only: name, phase label, and numerical HP) */}
          {hud.boss && (
            <div className="mt-1 w-full max-w-[460px] px-4">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="tracking-wider text-rose-300">
                  {hud.boss.name} · Phase {hud.boss.phase}
                </span>
                <span className="font-mono-tabular text-slate-300">
                  HP {hud.boss.hp}/{hud.boss.maxHp}
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-slate-900 border border-rose-500/35">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-fuchsia-400 to-amber-400 transition-transform duration-150 origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, hud.boss.hp / hud.boss.maxHp))})`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Mobile Active Power-Up Line */}
          {activePowerItems.length > 0 && (
            <div className="mt-1 flex md:hidden items-center gap-3 font-mono-tabular text-xs">
              {activePowerItems.map((item) => (
                <span key={item.glyph} className={`font-semibold ${item.colorClass}`}>
                  {item.label} {item.value}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stage Entrance Banner (non-blocking, auto-fades) */}
      {hud.phase === 'PLAYING' && hud.stageBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-[24%] z-20 flex flex-col items-center text-center">
          <p
            className={`font-mono-tabular text-xs font-semibold tracking-[0.26em] ${
              hud.stageBanner.isBoss ? 'text-rose-400' : 'text-cyan-300'
            }`}
          >
            {hud.stageBanner.title}
          </p>
          <h2 className="mt-1 text-3xl sm:text-4xl font-bold tracking-wider text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
            {hud.stageBanner.subtitle}
          </h2>
        </div>
      )}

      {/* ==================== TITLE SCREEN ==================== */}
      {hud.phase === 'TITLE' && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-8">
          {/* Top-right sound toggle only */}
          <div className="flex w-full max-w-[1040px] items-center justify-between">
            <div className="font-mono-tabular text-xs text-slate-400">
              {leaderboard.length > 0
                ? `High Score ${leaderboard[0].score.toLocaleString()} · ${leaderboard[0].initials}`
                : 'Local Arcade Leaderboard Ready'}
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute (M)' : 'Mute (M)'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/70 bg-[#0B1220] text-slate-200 transition-colors duration-150 hover:border-cyan-400/60 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              <SoundIcon muted={muted} />
            </button>
          </div>

          {/* Center Hero Lockup & Single Dominant Start CTA */}
          <div className="flex w-full max-w-xl flex-col items-center text-center">
            <TitleLockup />

            <div className="mt-8 flex flex-col items-center gap-5">
              <button
                type="button"
                onClick={handleStartArcade}
                className="min-h-[48px] rounded-lg bg-cyan-400 px-10 py-3 text-base font-bold tracking-wider text-[#060912] shadow-[0_0_28px_rgba(34,211,238,0.42)] transition-transform duration-150 hover:scale-[1.02] hover:bg-cyan-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 whitespace-nowrap shrink-0"
              >
                Start Game
              </button>

              <div className="flex items-center gap-6 text-sm font-medium text-slate-300">
                <button
                  type="button"
                  onClick={handleStartBossTrial}
                  className="py-1 text-slate-300 transition-colors duration-150 hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
                >
                  Boss Trial (Stage 5)
                </button>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => {
                    arcadeAudio.playUiClick();
                    setShowLeaderboard(true);
                  }}
                  className="py-1 text-slate-300 transition-colors duration-150 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
                >
                  High Scores
                </button>
              </div>
            </div>
          </div>

          {/* Single Flat Control-Hint Line */}
          <p className="text-center font-mono-tabular text-xs text-slate-400">
            Mouse or A/D Move · Click or Space Launch &amp; Fire Lasers · Esc Pause · M Mute
          </p>
        </div>
      )}

      {/* ==================== PAUSE MODAL ==================== */}
      {hud.phase === 'PAUSED' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#050810]/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-heading"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700/70 bg-[#0B1220] p-6 text-center shadow-2xl">
            <h2 id="pause-heading" className="text-2xl font-bold tracking-wide text-white">
              Game Paused
            </h2>
            <p className="mt-1 font-mono-tabular text-xs text-slate-400">
              Stage {hud.stage} · {hud.stageName} · Score {hud.score.toLocaleString()}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleTogglePause}
                className="min-h-[44px] w-full rounded-lg bg-cyan-400 px-5 py-2.5 text-sm font-bold tracking-wide text-[#060912] transition-colors duration-150 hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 whitespace-nowrap"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={isPracticeRun ? handleStartBossTrial : handleStartArcade}
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors duration-150 hover:border-cyan-400/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap"
              >
                Restart Run
              </button>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[40px] w-full rounded-lg px-5 py-2 text-sm font-medium text-slate-400 transition-colors duration-150 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== GAME OVER & LEADERBOARD SUBMISSION ==================== */}
      {hud.phase === 'GAME_OVER' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#050810]/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-heading"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700/70 bg-[#0B1220] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="gameover-heading"
                  className="text-2xl font-bold tracking-wide text-white"
                >
                  Run Complete
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {isPracticeRun
                    ? 'Boss Trial Practice · Unranked'
                    : `Reached Stage ${hud.stage} · ${hud.stageName}`}
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Final Score</div>
                <div className="font-mono-tabular text-2xl font-bold text-cyan-300">
                  {hud.score.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Run Breakdown */}
            <div className="mt-5 grid grid-cols-3 gap-4 border-y border-slate-800/90 py-3.5 text-center font-mono-tabular">
              <div>
                <div className="text-xs text-slate-400 font-display">Stage</div>
                <div className="mt-0.5 text-lg font-bold text-slate-100">{hud.stage}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-display">Max Combo</div>
                <div className="mt-0.5 text-lg font-bold text-amber-400">{hud.maxCombo}×</div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-display">Bosses</div>
                <div className="mt-0.5 text-lg font-bold text-rose-400">
                  {hud.bossesDefeated}
                </div>
              </div>
            </div>

            {/* Save to Local High-Score Leaderboard */}
            {!isPracticeRun && hud.score > 0 && !savedRunId && (
              <form
                onSubmit={handleSubmitScore}
                className="mt-5 flex flex-wrap items-center justify-between gap-3"
              >
                <label
                  htmlFor="arcade-initials"
                  className="text-sm font-medium text-slate-200"
                >
                  Save to Leaderboard
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="arcade-initials"
                    type="text"
                    maxLength={3}
                    value={initials}
                    onChange={(e) =>
                      setInitials(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3)
                      )
                    }
                    placeholder="ACE"
                    aria-label="Three-letter arcade initials"
                    className="h-10 w-24 rounded-lg border border-slate-700 bg-[#060912] px-3 text-center font-mono-tabular text-base font-bold tracking-[0.28em] text-cyan-300 uppercase focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-[#060912] transition-colors duration-150 hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0"
                  >
                    Save Score
                  </button>
                </div>
              </form>
            )}

            {savedRunId && savedRank !== null && (
              <p className="mt-4 text-sm font-semibold text-emerald-400">
                {savedRank > 0
                  ? `Saved to Local Leaderboard · Ranked #${savedRank}`
                  : 'Score saved to device history'}
              </p>
            )}

            {/* Compact Top Local Scores */}
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                <span>Local Leaderboard</span>
                <span className="font-mono-tabular">Top {Math.min(5, leaderboard.length)}</span>
              </div>
              <LeaderboardTable
                entries={leaderboard.slice(0, 5)}
                highlightId={savedRunId}
                compact
              />
            </div>

            {/* Actions */}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
              >
                Main Menu
              </button>
              <button
                type="button"
                onClick={isPracticeRun ? handleStartBossTrial : handleStartArcade}
                className="min-h-[44px] rounded-lg bg-cyan-400 px-6 py-2.5 text-sm font-bold tracking-wide text-[#060912] transition-colors duration-150 hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 whitespace-nowrap shrink-0"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== HIGH SCORES MODAL (FROM TITLE) ==================== */}
      {showLeaderboard && (
        <LeaderboardModal
          entries={leaderboard}
          onClose={() => {
            arcadeAudio.playUiClick();
            setShowLeaderboard(false);
          }}
          onClear={handleClearLeaderboard}
        />
      )}
    </div>
  );
}
