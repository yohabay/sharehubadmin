'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, Save, X, Pencil, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'

type PhoneModel = {
  id: string
  brand: string
  name: string
  sort_order: number
  enabled: boolean
  ram_options: number[]
  storage_options: number[]
}

const RAM_PRESETS = [2, 3, 4, 6, 8, 12, 16]
const STORAGE_PRESETS = [32, 64, 128, 256, 512, 1024]

const MODEL_SPECS: Record<string, { ram: number[]; storage: number[] }> = {
  // iPhone
  'iphone 6': { ram: [1], storage: [16, 32, 64, 128] },
  'iphone 6s': { ram: [2], storage: [16, 32, 64, 128] },
  'iphone 7': { ram: [2], storage: [32, 128, 256] },
  'iphone 8': { ram: [2], storage: [64, 128, 256] },
  'iphone x': { ram: [3], storage: [64, 256] },
  'iphone xr': { ram: [3], storage: [64, 128, 256] },
  'iphone xs': { ram: [4], storage: [64, 256, 512] },
  'iphone xs max': { ram: [4], storage: [64, 256, 512] },
  'iphone 11': { ram: [4], storage: [64, 128, 256] },
  'iphone 11 pro': { ram: [4], storage: [64, 256, 512] },
  'iphone 11 pro max': { ram: [4], storage: [64, 256, 512] },
  'iphone se (2020)': { ram: [3], storage: [64, 128, 256] },
  'iphone 12': { ram: [4], storage: [64, 128, 256] },
  'iphone 12 mini': { ram: [4], storage: [64, 128, 256] },
  'iphone 12 pro': { ram: [6], storage: [128, 256, 512] },
  'iphone 12 pro max': { ram: [6], storage: [128, 256, 512] },
  'iphone 13': { ram: [4], storage: [128, 256, 512] },
  'iphone 13 mini': { ram: [4], storage: [128, 256, 512] },
  'iphone 13 pro': { ram: [6], storage: [128, 256, 512, 1024] },
  'iphone 13 pro max': { ram: [6], storage: [128, 256, 512, 1024] },
  'iphone se (2022)': { ram: [4], storage: [64, 128, 256] },
  'iphone 14': { ram: [6], storage: [128, 256, 512] },
  'iphone 14 plus': { ram: [6], storage: [128, 256, 512] },
  'iphone 14 pro': { ram: [6], storage: [128, 256, 512, 1024] },
  'iphone 14 pro max': { ram: [6], storage: [128, 256, 512, 1024] },
  'iphone 15': { ram: [6], storage: [128, 256, 512] },
  'iphone 15 plus': { ram: [6], storage: [128, 256, 512] },
  'iphone 15 pro': { ram: [8], storage: [128, 256, 512, 1024] },
  'iphone 15 pro max': { ram: [8], storage: [256, 512, 1024] },
  'iphone 16': { ram: [8], storage: [128, 256, 512] },
  'iphone 16 plus': { ram: [8], storage: [128, 256, 512] },
  'iphone 16 pro': { ram: [8], storage: [128, 256, 512, 1024] },
  'iphone 16 pro max': { ram: [8], storage: [256, 512, 1024] },
  // Samsung Galaxy S
  'galaxy s20': { ram: [8, 12], storage: [128] },
  'galaxy s21': { ram: [8], storage: [128, 256] },
  'galaxy s22': { ram: [8], storage: [128, 256] },
  'galaxy s23': { ram: [8], storage: [128, 256, 512] },
  'galaxy s24': { ram: [8, 12], storage: [128, 256, 512] },
  'galaxy s24 ultra': { ram: [12], storage: [256, 512, 1024] },
  // Samsung Galaxy A
  'galaxy a10': { ram: [2], storage: [32] },
  'galaxy a12': { ram: [3, 4, 6], storage: [32, 64, 128] },
  'galaxy a13': { ram: [4, 6], storage: [64, 128] },
  'galaxy a14': { ram: [4, 6], storage: [64, 128] },
  'galaxy a15': { ram: [4, 6, 8], storage: [128, 256] },
  'galaxy a24': { ram: [4, 6, 8], storage: [128] },
  'galaxy a25': { ram: [6, 8], storage: [128, 256] },
  'galaxy a34': { ram: [6, 8], storage: [128, 256] },
  'galaxy a35': { ram: [6, 8], storage: [128, 256] },
  'galaxy a54': { ram: [6, 8], storage: [128, 256] },
  'galaxy a55': { ram: [8, 12], storage: [128, 256] },
}

function normalizeModelKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

function guessSpecs(brand: string, name: string): { ram: number[]; storage: number[] } | null {
  const key = normalizeModelKey(name)
  if (MODEL_SPECS[key]) return MODEL_SPECS[key]
  // partial match
  const partial = Object.keys(MODEL_SPECS).find((k) => key.includes(k) || k.includes(key))
  if (partial) return MODEL_SPECS[partial]

  const b = brand.trim().toLowerCase()
  const n = key
  // Heuristics
  if (b.includes('iphone') || n.startsWith('iphone')) {
    if (n.includes('pro max')) return { ram: [8], storage: [256, 512, 1024] }
    if (n.includes('pro')) return { ram: [8], storage: [128, 256, 512, 1024] }
    if (n.includes('plus')) return { ram: [6, 8], storage: [128, 256, 512] }
    return { ram: [6, 8], storage: [128, 256, 512] }
  }
  if (b.includes('samsung') || n.includes('galaxy')) {
    if (/\bs\d*\s*ultra\b/.test(n)) return { ram: [12], storage: [256, 512, 1024] }
    if (/\bs\d+/.test(n)) return { ram: [8, 12], storage: [128, 256, 512] }
    if (/\ba0[0-9]\b|\ba1[0-4]\b/.test(n)) return { ram: [2, 3, 4], storage: [32, 64, 128] }
    if (/\ba[1-2][0-9]\b/.test(n)) return { ram: [4, 6, 8], storage: [64, 128] }
    if (/\ba[3-5][0-9]\b/.test(n)) return { ram: [6, 8], storage: [128, 256] }
    if (/\bnote\b/.test(n)) return { ram: [8, 12], storage: [128, 256, 512] }
    if (/\bz\s*fold\b|\bz\s*flip\b/.test(n)) return { ram: [8, 12], storage: [256, 512] }
    if (/\bm\d+/.test(n)) return { ram: [4, 6, 8], storage: [64, 128] }
  }
  return null
}

function normalizeInts(values: unknown): number[] {
  if (!Array.isArray(values)) return []
  const out = Array.from(new Set(values.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)))
  out.sort((a, b) => a - b)
  return out
}

function emptyForm(): Omit<PhoneModel, 'id'> {
  return {
    brand: 'Samsung',
    name: '',
    sort_order: 0,
    enabled: true,
    ram_options: [4, 6, 8],
    storage_options: [64, 128, 256],
  }
}

export default function ModelsPage() {
  const [models, setModels] = useState<PhoneModel[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm())
  const [showForm, setShowForm] = useState(false)

  async function load(autoFix = true) {
    setLoading(true)
    setError(null)
    const { data, error } = await supabase
      .from('phone_models')
      .select('id, brand, name, sort_order, enabled, ram_options, storage_options')
      .order('brand', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
    let loaded: PhoneModel[] = []
    let canSaveSpecs = true
    if (error) {
      canSaveSpecs = false
      const fallback = await supabase
        .from('phone_models')
        .select('id, brand, name, sort_order, enabled')
        .order('brand', { ascending: true })
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })
      if (fallback.error) setError(fallback.error.message)
      else loaded = (fallback.data || []).map((r: any) => ({ ...r, ram_options: [], storage_options: [] }))
    } else {
      loaded = (data || []).map((r: any) => ({
        ...r,
        ram_options: normalizeInts(r.ram_options),
        storage_options: normalizeInts(r.storage_options),
      }))
    }

    // Auto-fill missing specs by default (save to DB when columns exist).
    if (autoFix) {
      const missing = loaded.filter((m) => (m.ram_options.length === 0 || m.storage_options.length === 0))
      const updates = missing
        .map((m) => {
          const specs = suggestedSpecsFor(m.brand, m.name)
          if (!specs) return null
          const payload: any = {}
          if (m.ram_options.length === 0) payload.ram_options = specs.ram
          if (m.storage_options.length === 0) payload.storage_options = specs.storage
          if (Object.keys(payload).length === 0) return null
          return { id: m.id, payload, specs }
        })
        .filter(Boolean) as Array<{ id: string; payload: any; specs: { ram: number[]; storage: number[] } }>

      if (updates.length > 0) {
        if (canSaveSpecs) {
          for (const u of updates) {
            const { error: upErr } = await supabase.from('phone_models').update(u.payload).eq('id', u.id)
            if (!upErr) {
              loaded = loaded.map((m) => m.id === u.id ? { ...m, ...u.payload } : m)
            } else {
              // If columns missing / RLS issue, keep local defaults visible.
              loaded = loaded.map((m) => m.id === u.id ? { ...m, ram_options: m.ram_options.length ? m.ram_options : u.specs.ram, storage_options: m.storage_options.length ? m.storage_options : u.specs.storage } : m)
              canSaveSpecs = false
            }
          }
        } else {
          // No DB columns yet: still show defaults in UI.
          for (const u of updates) {
            loaded = loaded.map((m) => m.id === u.id ? { ...m, ram_options: m.ram_options.length ? m.ram_options : u.specs.ram, storage_options: m.storage_options.length ? m.storage_options : u.specs.storage } : m)
          }
        }
      }
    }

    setModels(loaded)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm())
    setShowForm(true)
  }

  function openEdit(m: PhoneModel) {
    setEditingId(m.id)
    const specs = (m.ram_options.length === 0 && m.storage_options.length === 0)
      ? suggestedSpecsFor(m.brand, m.name)
      : null
    setForm({
      brand: m.brand,
      name: m.name,
      sort_order: m.sort_order,
      enabled: m.enabled,
      ram_options: m.ram_options.length ? [...m.ram_options] : (specs?.ram ?? []),
      storage_options: m.storage_options.length ? [...m.storage_options] : (specs?.storage ?? []),
    })
    setShowForm(true)
  }

  function toggleOption(field: 'ram_options' | 'storage_options', value: number) {
    setForm((prev) => {
      const has = prev[field].includes(value)
      const next = has ? prev[field].filter((v) => v !== value) : [...prev[field], value]
      next.sort((a, b) => a - b)
      return { ...prev, [field]: next }
    })
  }

  function suggestedSpecsFor(brand: string, name: string) {
    const specs = guessSpecs(brand, name)
    if (!specs) return null
    const ram = specs.ram.filter((v) => RAM_PRESETS.includes(v))
    const storage = specs.storage.filter((v) => STORAGE_PRESETS.includes(v))
    if (!ram.length && !storage.length) return null
    return { ram, storage }
  }

  function applySuggestedSpecs(brand: string, name: string, force = false) {
    const specs = suggestedSpecsFor(brand, name)
    if (!specs) return
    setForm((prev) => {
      if (!force && (prev.ram_options.length > 0 || prev.storage_options.length > 0)) return prev
      return {
        ...prev,
        ram_options: specs.ram.length ? specs.ram : prev.ram_options,
        storage_options: specs.storage.length ? specs.storage : prev.storage_options,
      }
    })
  }

  async function save() {
    if (!form.brand.trim() || !form.name.trim()) {
      setError('Brand and model name are required.')
      return
    }
    setSaving(true)
    setError(null)
    const payload: any = {
      brand: form.brand.trim(),
      name: form.name.trim(),
      sort_order: Number(form.sort_order) || 0,
      enabled: form.enabled,
      ram_options: form.ram_options,
      storage_options: form.storage_options,
    }
    let res
    if (editingId) res = await supabase.from('phone_models').update(payload).eq('id', editingId)
    else res = await supabase.from('phone_models').insert(payload)

    if (res.error) {
      const base = { brand: payload.brand, name: payload.name, sort_order: payload.sort_order, enabled: payload.enabled }
      const retry = editingId
        ? await supabase.from('phone_models').update(base).eq('id', editingId)
        : await supabase.from('phone_models').insert(base)
      if (retry.error) setError(retry.error.message)
      else { setShowForm(false); await load() }
    } else {
      setShowForm(false)
      await load()
    }
    setSaving(false)
  }

  async function remove(id: string) {
    if (!confirm('Delete this model?')) return
    const { error } = await supabase.from('phone_models').delete().eq('id', id)
    if (error) setError(error.message)
    else await load()
  }

  async function toggleEnabled(m: PhoneModel) {
    const { error } = await supabase.from('phone_models').update({ enabled: !m.enabled }).eq('id', m.id)
    if (error) setError(error.message)
    else await load()
  }

  async function autofillMissing() {
    const missing = models.filter((m) => m.ram_options.length === 0 || m.storage_options.length === 0)
    if (missing.length === 0) {
      setError('No models are missing RAM/storage options.')
      return
    }
    setSaving(true)
    setError(null)
    let updated = 0
    let noSpec = 0
    let firstError: string | null = null
    for (const m of missing) {
      const specs = suggestedSpecsFor(m.brand, m.name)
      if (!specs) { noSpec++; continue }
      const payload: any = {}
      if (m.ram_options.length === 0) payload.ram_options = specs.ram
      if (m.storage_options.length === 0) payload.storage_options = specs.storage
      if (Object.keys(payload).length === 0) continue
      const { error } = await supabase
        .from('phone_models')
        .update(payload)
        .eq('id', m.id)
      if (error) { firstError = firstError || error.message; continue }
      updated++
    }
    await load()
    setSaving(false)
    if (firstError) setError(`Updated ${updated}. Error: ${firstError}`)
    else if (updated === 0) setError(`No models updated. ${noSpec} model(s) had no matching spec. Open Edit and use Auto-fill specs / select manually.`)
    else if (noSpec > 0) setError(`Updated ${updated} model(s). ${noSpec} model(s) had no matching spec — open Edit and select manually.`)
  }

  const grouped = models.reduce<Record<string, PhoneModel[]>>((acc, m) => {
    ;(acc[m.brand] ||= []).push(m)
    return acc
  }, {})

  const brandOptions = Array.from(new Set(models.map((m) => m.brand).filter(Boolean))).sort((a, b) => a.localeCompare(b))
  const modelNameOptions = Array.from(
    new Set(
      models
        .filter((m) => !form.brand.trim() || m.brand.toLowerCase() === form.brand.trim().toLowerCase())
        .map((m) => m.name)
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b))

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-lg border bg-white p-2 text-slate-600 hover:bg-slate-50">
              <ArrowLeft size={18} />
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Phone Models</h1>
              <p className="text-sm text-slate-500">Set RAM and storage options per model. The app uses these in the create-post dropdowns.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={autofillMissing} disabled={saving} className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Auto-fill missing
            </button>
            <button onClick={openCreate} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              <Plus size={16} /> Add Model
            </button>
          </div>
        </div>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {showForm && (
          <div className="mb-6 rounded-xl border bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">{editingId ? 'Edit Model' : 'Add Model'}</h2>
              <button onClick={() => setShowForm(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Brand</span>
                <input
                  list="brand-options"
                  value={form.brand}
                  onChange={(e) => {
                    const brand = e.target.value
                    setForm((prev) => {
                      const next = { ...prev, brand }
                      if (editingId) return next
                      const specs = suggestedSpecsFor(brand, prev.name)
                      if (!specs) return next
                      return { ...next, ram_options: specs.ram, storage_options: specs.storage }
                    })
                  }}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  placeholder="Select or type brand"
                />
                <datalist id="brand-options">
                  {brandOptions.map((brand) => (
                    <option key={brand} value={brand} />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Model name</span>
                <input
                  list="model-name-options"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value
                    setForm((prev) => {
                      const next = { ...prev, name }
                      if (editingId) return next
                      const specs = suggestedSpecsFor(prev.brand, name)
                      if (!specs) return next
                      return { ...next, ram_options: specs.ram, storage_options: specs.storage }
                    })
                  }}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  placeholder="Select or type model name"
                />
                <datalist id="model-name-options">
                  {modelNameOptions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-slate-500">Pick an existing model or type a new one.</p>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Sort order</span>
                <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} className="w-full rounded-lg border px-3 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 pt-7 text-sm text-slate-700">
                <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                Enabled (visible in app)
              </label>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="text-sm font-medium text-slate-700">RAM options (GB) — select what this model has</div>
                <button
                  type="button"
                  onClick={() => applySuggestedSpecs(form.brand, form.name, true)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Auto-fill specs
                </button>
              </div>
              <div className="flex flex-wrap gap-3">
                {RAM_PRESETS.map((v) => (
                  <label key={v} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                    <input type="checkbox" checked={form.ram_options.includes(v)} onChange={() => toggleOption('ram_options', v)} />
                    {v} GB
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Leave empty to use app defaults.</p>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-sm font-medium text-slate-700">Storage options (GB) — select what this model has</div>
              <div className="flex flex-wrap gap-3">
                {STORAGE_PRESETS.map((v) => (
                  <label key={v} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                    <input type="checkbox" checked={form.storage_options.includes(v)} onChange={() => toggleOption('storage_options', v)} />
                    {v === 1024 ? '1 TB' : `${v} GB`}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Leave empty to use app defaults.</p>
            </div>

            <div className="mt-5 flex gap-3">
              <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                <Save size={16} /> {saving ? 'Saving...' : 'Save'}
              </button>
              <button onClick={() => setShowForm(false)} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border bg-white p-8 text-center text-slate-500">Loading...</div>
        ) : (
          <div className="space-y-6">
            {Object.entries(grouped).map(([brand, items]) => (
              <div key={brand} className="rounded-xl border bg-white shadow-sm">
                <div className="border-b px-5 py-3">
                  <h2 className="font-semibold text-slate-900">{brand} <span className="text-sm font-normal text-slate-400">({items.length})</span></h2>
                </div>
                <div className="divide-y">
                  {items.map((m) => (
                    <div key={m.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{m.name}</span>
                          {!m.enabled && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">disabled</span>}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          RAM: {m.ram_options.length ? m.ram_options.map((v) => `${v}GB`).join(', ') : 'default (not set)'}
                          {' • '}
                          Storage: {m.storage_options.length ? m.storage_options.map((v) => v === 1024 ? '1TB' : `${v}GB`).join(', ') : 'default (not set)'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => toggleEnabled(m)} className="rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          {m.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button onClick={() => openEdit(m)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          <Pencil size={14} /> Edit
                        </button>
                        <button onClick={() => remove(m.id)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {models.length === 0 && <div className="rounded-xl border bg-white p-8 text-center text-slate-500">No phone models found.</div>}
          </div>
        )}
      </div>
    </div>
  )
}
