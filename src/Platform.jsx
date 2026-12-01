import React, { useEffect, useState } from 'react'
import { Preferences } from '@capacitor/preferences'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'

const pages = [
  ['/dashboard', 'Dashboard'],
  ['/materiais', 'Materiais'],
  ['/estoque', 'Estoque'],
  ['/pedidos', 'Pedidos'],
  ['/usuarios', 'Gerenciamento de usuários']
]

function MaterialTable({ materials, stock = false }) {
  if (!materials.length) return <p>Nenhum material cadastrado.</p>
  return <div className="table-scroll">
    <table aria-label={stock ? 'Posição de estoque' : 'Materiais cadastrados'}>
      <thead><tr>
        <th scope="col">Código</th><th scope="col">Nome</th><th scope="col">Descrição</th>
        <th scope="col">{stock ? 'Quantidade atual' : 'Categoria'}</th>
        <th scope="col">Unidade de medida</th>
      </tr></thead>
      <tbody>{materials.map(material => <tr key={material.code}>
        <td>{material.code}</td><td>{material.name}</td><td>{material.description}</td>
        <td>{stock ? material.quantity / 1000 : material.category}</td><td>{material.unit}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function Materials({ materials, save, busy }) {
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState(null)
  const filtered = materials.filter(material =>
    [material.code, material.name, material.description, material.category, material.unit]
      .some(value => value.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')))
  )

  async function register(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const material = Object.fromEntries([...fields].map(([name, value]) => [name, value.trim()]))
    material.code = material.code.toUpperCase()
    if (Object.values(material).some(value => !value)) {
      setFeedback({ error: true, text: 'Preencha todos os campos.' })
      return
    }
    if (materials.some(item => item.code === material.code)) {
      setFeedback({ error: true, text: 'Já existe um material com esse código.' })
      return
    }
    const saved = await save([...materials, { ...material, quantity: 0 }])
    if (saved) form.reset()
    setFeedback({ error: !saved, text: saved ? 'Material cadastrado.' : 'Não foi possível salvar o material.' })
  }

  return <>
    <h1>Materiais</h1>
    <section className="panel">
      <h2>Cadastrar matéria-prima</h2>
      <form className="inventory-form" onSubmit={register}>
        <label>Nome<input name="name" required maxLength={120} /></label>
        <label>Código de identificação<input name="code" required maxLength={40} /></label>
        <label>Categoria<input name="category" required maxLength={80} /></label>
        <label>Unidade de medida<input name="unit" required maxLength={40} /></label>
        <label className="full">Descrição<textarea name="description" required maxLength={500} /></label>
        <div className="full"><button disabled={busy}>Cadastrar material</button></div>
      </form>
      <Feedback value={feedback} />
    </section>
    <section className="panel">
      <h2>Materiais cadastrados</h2>
      <label className="search">Buscar material<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      {materials.length > 0 && !filtered.length
        ? <p>Nenhum material encontrado.</p>
        : <MaterialTable materials={filtered} />}
    </section>
  </>
}

function Feedback({ value }) {
  return value && <p role={value.error ? 'alert' : 'status'}>{value.text}</p>
}

function Stock({ materials, save, busy }) {
  const [feedback, setFeedback] = useState(null)

  async function registerMovement(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const material = materials.find(item => item.code === fields.get('code'))
    const quantity = Math.round(Number(fields.get('quantity')) * 1000)
    if (!material || !Number.isSafeInteger(quantity) || quantity <= 0) {
      setFeedback({ error: true, text: 'Selecione um material e informe uma quantidade válida.' })
      return
    }
    const outgoing = fields.get('type') === 'out'
    const balance = material.quantity + (outgoing ? -quantity : quantity)
    if (balance < 0 || !Number.isSafeInteger(balance)) {
      setFeedback({ error: true, text: balance < 0 ? 'Saldo insuficiente para essa saída.' : 'O saldo ultrapassaria o limite permitido.' })
      return
    }
    const saved = await save(materials.map(item => item === material ? { ...item, quantity: balance } : item))
    if (saved) form.elements.namedItem('quantity').value = ''
    setFeedback({ error: !saved, text: saved ? 'Movimentação registrada.' : 'Não foi possível atualizar o estoque.' })
  }

  return <>
    <h1>Estoque</h1>
    <section className="panel">
      <h2>Registrar entrada ou saída</h2>
      {materials.length ? <form className="inventory-form" onSubmit={registerMovement}>
        <label>Material<select name="code" defaultValue="" required>
          <option value="" disabled>Selecione um material</option>
          {materials.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name} ({item.unit})</option>)}
        </select></label>
        <label>Movimentação<select name="type"><option value="in">Entrada</option><option value="out">Saída</option></select></label>
        <label>Quantidade<input name="quantity" type="number" min="0.001" step="0.001" required /></label>
        <div className="full"><button disabled={busy}>Registrar movimentação</button></div>
      </form> : <p><NavLink to="/materiais">Cadastre um material</NavLink> para registrar movimentações.</p>}
      <Feedback value={feedback} />
    </section>
    <section className="panel">
      <h2>Saldos atuais</h2>
      <MaterialTable materials={materials} stock />
    </section>
  </>
}

export function Platform({ user, logout, busy, message }) {
  const storageKey = `inventory.${user.id}`
  const [materials, setMaterials] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    Preferences.get({ key: storageKey })
      .then(({ value }) => {
        if (active) setMaterials(value ? JSON.parse(value) : [])
      })
      .catch(() => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [storageKey])

  async function save(next) {
    setSaving(true)
    try {
      await Preferences.set({ key: storageKey, value: JSON.stringify(next) })
      setMaterials(next)
      return true
    } catch {
      return false
    } finally {
      setSaving(false)
    }
  }

  return <div className="platform">
    <aside className="sidebar">
      <div className="brand">Minha sessão</div>
      <nav aria-label="Menu principal">
        {pages.map(([path, label]) => <NavLink key={path} to={path}>{label}</NavLink>)}
      </nav>
      <form className="account" onSubmit={logout}>
        <span>{user.email}</span>
        <button disabled={busy || saving}>{busy ? 'Aguarde…' : 'Sair da conta'}</button>
        {message && <p role="alert">{message}</p>}
      </form>
    </aside>
    <main className="workspace">
      <Routes>
        <Route path="/dashboard" element={<><h1>Dashboard</h1><section className="panel">
          <h2>Visão geral do estoque</h2>
          {loadError ? <p role="alert">Não foi possível carregar o estoque.</p>
            : materials ? <dl className="metrics">
              <div><dt>Materiais cadastrados</dt><dd>{materials.length}</dd></div>
              <div><dt>Materiais com saldo</dt><dd>{materials.filter(item => item.quantity > 0).length}</dd></div>
            </dl> : <p role="status">Carregando estoque…</p>}
        </section></>} />
        <Route path="/materiais" element={materials ? <Materials materials={materials} save={save} busy={saving} /> : <InventoryStatus title="Materiais" error={loadError} />} />
        <Route path="/estoque" element={materials ? <Stock materials={materials} save={save} busy={saving} /> : <InventoryStatus title="Estoque" error={loadError} />} />
        <Route path="/pedidos" element={<><h1>Pedidos</h1><p>Módulo em preparação.</p></>} />
        <Route path="/usuarios" element={<><h1>Gerenciamento de usuários</h1><p>Conta conectada: {user.email}</p></>} />
        <Route path="*" element={<Navigate replace to="/dashboard" />} />
      </Routes>
    </main>
  </div>
}

function InventoryStatus({ title, error }) {
  return <><h1>{title}</h1>{error
    ? <p role="alert">Não foi possível carregar os materiais salvos neste dispositivo.</p>
    : <p role="status">Carregando materiais…</p>}</>
}
