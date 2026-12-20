import { useState } from 'react'
import type { TeamSummary } from '../types'
import { api, ApiError } from '../services/api'
import { formatCrore } from '../utils/format'
import { TEAM_LOGOS } from '../utils/teamAssets'

interface Props {
  summaries: TeamSummary[]
  canEdit?: boolean
  onSaved?: (msg: string) => void
}

export default function TeamPursePanel({ summaries, canEdit = false, onSaved }: Props) {
  const [drafts, setDrafts] = useState<Record<string, { captain: string; viceCaptain: string }>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const draftFor = (id: string, captain: string | null, viceCaptain: string | null) =>
    drafts[id] ?? { captain: captain ?? '', viceCaptain: viceCaptain ?? '' }

  const setDraft = (id: string, field: 'captain' | 'viceCaptain', value: string) =>
    setDrafts((d) => {
      const current = d[id] ?? { captain: '', viceCaptain: '' }
      return { ...d, [id]: { ...current, [field]: value } }
    })

  const save = async (id: string) => {
    const d = drafts[id]
    if (!d) return
    setSavingId(id)
    setError(null)
    try {
      await api.put(`/teams/${id}`, { captain: d.captain.trim(), viceCaptain: d.viceCaptain.trim() })
      onSaved?.('Captain / Vice-captain updated')
      setDrafts((rest) => {
        const next = { ...rest }
        delete next[id]
        return next
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div>
      {error && (
        <div className="mb-3 rounded-lg border border-red-700 bg-red-950/40 px-3 py-2 text-sm text-red-300">{error}</div>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {summaries.map((s) => {
          const { team } = s
          const logo = TEAM_LOGOS[team.shortName]
          const draft = draftFor(String(team._id), team.captain, team.viceCaptain)
          const dirty =
            draft.captain !== (team.captain ?? '') || draft.viceCaptain !== (team.viceCaptain ?? '')
          return (
            <div
              key={String(team._id)}
              className={`rounded-2xl border p-4 ${
                s.eligible ? 'border-emerald-700 bg-emerald-950/20' : 'border-amber-700 bg-amber-950/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex min-w-0 items-center gap-2">
                  {logo ? (
                    <img src={logo.src} alt={logo.alt} className="h-9 w-9 shrink-0 object-contain" />
                  ) : null}
                  <div className="min-w-0">
                    <h4 className="text-lg font-black text-white">{team.shortName}</h4>
                    <p className="truncate text-[11px] text-slate-400">{team.name}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    s.eligible ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'
                  }`}
                >
                  {s.eligible ? 'ELIGIBLE' : 'INCOMPLETE'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <MiniStat label="Spent" value={formatCrore(s.spent)} />
                <MiniStat label="Remaining" value={formatCrore(s.remainingPurse)} />
                <MiniStat label="Players" value={`${s.composition.total}/25`} />
              </div>

              {canEdit ? (
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Captain
                    </label>
                    <input
                      value={draft.captain}
                      onChange={(e) => setDraft(String(team._id), 'captain', e.target.value)}
                      placeholder="Set captain..."
                      maxLength={60}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white outline-none focus:border-yellow-400"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Vice-C
                    </label>
                    <input
                      value={draft.viceCaptain}
                      onChange={(e) => setDraft(String(team._id), 'viceCaptain', e.target.value)}
                      placeholder="Set vice-captain..."
                      maxLength={60}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white outline-none focus:border-yellow-400"
                    />
                    <button
                      onClick={() => save(String(team._id))}
                      disabled={!dirty || savingId === String(team._id)}
                      className="shrink-0 rounded-lg bg-yellow-400 px-2.5 py-1 text-[11px] font-bold text-slate-900 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {savingId === String(team._id) ? '...' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 text-[11px] text-slate-500">
                  Captain: <span className="font-semibold text-slate-300">{team.captain || '—'}</span>
                  {' · '}Vice-C: <span className="font-semibold text-slate-300">{team.viceCaptain || '—'}</span>
                </div>
              )}

              <div className="mt-3 space-y-1">
                {s.checks.map((c) => (
                  <div key={c.label} className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{c.label}</span>
                    <span className={c.pass ? 'text-emerald-400' : 'text-red-400'}>
                      {c.label === 'Purse' ? formatCrore(c.value) : c.value}
                      {c.max ? `/${c.max}` : `/${c.min}`} {c.pass ? '✓' : '✗'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-900/70 px-1 py-1.5">
      <div className="text-sm font-bold text-white">{value}</div>
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  )
}
