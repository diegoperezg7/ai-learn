/** Export the full roadmap (weeks, sessions and courses) as Markdown or JSON.
 *
 * Everything is built from data already in the store, so no extra API call is needed.
 * Markdown is meant to be pasted into another AI; JSON is the machine-readable twin.
 */
import type { DayPlan, PlanSettings, Resource, Task, WeeklyReview } from './api'

export interface RoadmapData {
  reviews: WeeklyReview[]
  days: DayPlan[]
  tasks: Task[]
  resources: Resource[]
  settings: PlanSettings | null
}

/** Short tag for a session's track, derived from the owning task's phase. */
function trackTag(phase: string | undefined): string {
  if (!phase) return '·'
  if (phase.toLowerCase().includes('software')) return 'SE'
  if (phase === 'AI Security') return 'Sec'
  return phase
}

function fmtDay(day: string, lang: string): string {
  const raw = new Date(`${day}T00:00:00`).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', {
    weekday: 'short', day: 'numeric', month: 'short',
  })
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

function fmtDate(day: string | null, lang: string): string {
  if (!day) return '—'
  return new Date(`${day}T00:00:00`).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

/** Reviews in calendar order: the current plan's weeks + breaks, skipping pre-plan
 * history (e.g. the old sprint S1/S2) so the export matches the live 18-week plan. */
function orderedReviews(reviews: WeeklyReview[], planStart?: string): WeeklyReview[] {
  return [...reviews]
    .filter((r) => r.week_number != null || r.phase === 'Break')
    .filter((r) => !planStart || !r.start_date || r.start_date >= planStart)
    .sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'))
}

export function buildRoadmapMarkdown(data: RoadmapData, lang: string): string {
  const { reviews, days, tasks, resources, settings } = data
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const es = lang === 'es'
  const L = es
    ? { title: 'Roadmap de formación — AI-Learn', gen: 'Generado el', start: 'Inicio', weekly: 'Objetivo semanal', weeks: 'Semanas planificadas',
        plan: 'Plan semana a semana', target: 'objetivo', min: 'min', scope: 'Scope', courses: 'Cursos y recursos', hours: 'h',
        pause: 'Pausa', noSessions: 'Sin sesiones' }
    : { title: 'Training roadmap — AI-Learn', gen: 'Generated on', start: 'Start', weekly: 'Weekly target', weeks: 'Planned weeks',
        plan: 'Week-by-week plan', target: 'target', min: 'min', scope: 'Scope', courses: 'Courses & resources', hours: 'h',
        pause: 'Break', noSessions: 'No sessions' }

  const ordered = orderedReviews(reviews, settings?.start_date)
  const weekCount = ordered.filter((r) => r.week_number != null).length
  const now = new Date().toLocaleDateString(es ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  const out: string[] = []
  out.push(`# ${L.title}`, '')
  out.push(`_${L.gen} ${now}_`, '')
  if (settings) {
    out.push(`- **${L.start}:** ${fmtDate(settings.start_date, lang)}`)
    out.push(`- **${L.weekly}:** ${settings.weekly_target_hours}${L.hours}`)
    out.push(`- **${L.weeks}:** ${weekCount}`)
    out.push('')
  }

  out.push(`## ${L.plan}`, '')
  for (const r of ordered) {
    if (r.phase === 'Break') {
      out.push(`### ⏸ ${r.label}`)
      out.push(`_${fmtDate(r.start_date, lang)} – ${fmtDate(r.end_date, lang)} · ${L.pause}_`, '')
      continue
    }
    out.push(`### ${r.label}`)
    out.push(`_${fmtDate(r.start_date, lang)} – ${fmtDate(r.end_date, lang)} · ${L.target} ${r.target_hours}${L.hours}_`, '')
    const weekDays = days
      .filter((p) => p.week === r.week_number)
      .sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot)
    if (weekDays.length === 0) {
      out.push(`_${L.noSessions}_`, '')
      continue
    }
    for (const p of weekDays) {
      const task = p.task_id != null ? taskById.get(p.task_id) : undefined
      const tag = trackTag(task?.phase)
      const check = p.done ? 'x' : ' '
      const res = p.resource ? ` · _${p.resource.name}_` : ''
      out.push(`- [${check}] **${fmtDay(p.day, lang)}** · \`${tag}\` ${p.title} (${p.minutes} ${L.min})${res}`)
      if (p.scope) out.push(`  - ${p.scope}`)
    }
    out.push('')
  }

  // Courses / resources actually referenced by the plan, plus the rest of the catalog.
  const usedResIds = new Set(days.map((p) => p.resource?.id).filter((x): x is number => x != null))
  const sortedRes = [...resources].sort((a, b) => {
    const au = usedResIds.has(a.id) ? 0 : 1
    const bu = usedResIds.has(b.id) ? 0 : 1
    return au - bu || a.name.localeCompare(b.name)
  })
  out.push(`## ${L.courses}`, '')
  for (const c of sortedRes) {
    const star = usedResIds.has(c.id) ? '★ ' : ''
    const prov = c.provider ? `${c.provider} · ` : ''
    const hrs = c.estimated_hours ? `${c.estimated_hours}${L.hours} · ` : ''
    const url = c.url ? ` — ${c.url}` : ''
    out.push(`- ${star}**${c.name}** — ${prov}${hrs}${c.status}${url}`)
  }
  out.push('')

  return out.join('\n')
}

export function buildRoadmapJson(data: RoadmapData, lang: string): string {
  const { reviews, days, tasks, resources, settings } = data
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const ordered = orderedReviews(reviews, settings?.start_date)

  const weeks = ordered.map((r) => ({
    week: r.week_number,
    label: r.label,
    phase: r.phase,
    start_date: r.start_date,
    end_date: r.end_date,
    target_hours: r.target_hours,
    is_break: r.phase === 'Break',
    sessions: days
      .filter((p) => p.week === r.week_number && r.week_number != null)
      .sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot)
      .map((p) => {
        const task = p.task_id != null ? taskById.get(p.task_id) : undefined
        return {
          day: p.day,
          slot: p.slot,
          track: trackTag(task?.phase),
          category: task?.category ?? null,
          title: p.title,
          scope: p.scope,
          minutes: p.minutes,
          mode: p.mode,
          resource: p.resource?.name ?? null,
          resource_url: p.resource?.url ?? null,
          done: p.done,
        }
      }),
  }))

  const courses = resources.map((c) => ({
    name: c.name,
    provider: c.provider,
    kind: c.kind,
    url: c.url,
    estimated_hours: c.estimated_hours,
    status: c.status,
    priority: c.priority,
  }))

  return JSON.stringify(
    {
      title: lang === 'es' ? 'Roadmap de formación — AI-Learn' : 'Training roadmap — AI-Learn',
      generated_at: new Date().toISOString(),
      settings: settings && {
        start_date: settings.start_date,
        weekly_target_hours: settings.weekly_target_hours,
      },
      weeks,
      courses,
    },
    null,
    2,
  )
}

/** Trigger a browser download of a text file. */
export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
