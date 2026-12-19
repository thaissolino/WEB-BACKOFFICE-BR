import { FormEvent, useEffect, useState } from "react"
import { Ban, Loader2, Megaphone, Plus, RefreshCw, Send } from "lucide-react"
import { api, parseError } from "../../../services/api"
import GestaoShell from "../../gestor/GestaoShell"
import "./avisos.css"

type Template = "informativo" | "sucesso" | "alerta" | "promocao"
type Prioridade = "baixa" | "normal" | "alta"
type Publico = "todos" | "somente_compras" | "demais"

type Aviso = {
  id: string
  template: Template
  title: string
  body: string
  priority: Prioridade
  startsAt: string | null
  endsAt: string | null
  audience: Publico
  minSeconds: number
  maxViews: number
  active: boolean
  vistos: number
  celulares: number
}

const TEMPLATES: Array<{ id: Template; nome: string }> = [
  { id: "informativo", nome: "Informativo" },
  { id: "sucesso", nome: "Sucesso" },
  { id: "alerta", nome: "Alerta" },
  { id: "promocao", nome: "Promoção" },
]

const PUBLICO: Record<Publico, string> = {
  todos: "Todos os clientes",
  somente_compras: "Só compras",
  demais: "Demais clientes",
}

const AVISO_ENTRADAS = "ENTRADAS FINALIZADAS"
const AVISO_TESTE = "TESTE"

function tituloIgual(title: string, alvo: string) {
  return title.trim().toUpperCase().replace(/!+$/g, "") === alvo
}

const VAZIO = {
  template: "informativo" as Template,
  title: "",
  body: "",
  priority: "normal" as Prioridade,
  startsAt: "",
  endsAt: "",
  audience: "todos" as Publico,
  minSeconds: 0,
  maxViews: 1,
  active: true,
}

function dia(iso: string | null) {
  if (!iso) return ""
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return ""
  const ano = data.getFullYear()
  const mes = String(data.getMonth() + 1).padStart(2, "0")
  const diaMes = String(data.getDate()).padStart(2, "0")
  return `${ano}-${mes}-${diaMes}`
}

export default function AvisosPage() {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const [editando, setEditando] = useState<string | null>(null)
  const [form, setForm] = useState(VAZIO)
  const [erro, setErro] = useState("")
  const [pronto, setPronto] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [enviando, setEnviando] = useState("")
  const [carregando, setCarregando] = useState(true)

  async function carregar() {
    const { data } = await api.get("/backoffice/avisos")
    setAvisos((data?.avisos || []) as Aviso[])
  }

  useEffect(() => {
    void carregar()
      .catch(() => setAvisos([]))
      .finally(() => setCarregando(false))
  }, [])

  function limpar() {
    setEditando(null)
    setForm(VAZIO)
    setErro("")
  }

  function abrirEdicao(aviso: Aviso) {
    setEditando(aviso.id)
    setForm({
      template: aviso.template,
      title: aviso.title,
      body: aviso.body,
      priority: aviso.priority,
      startsAt: dia(aviso.startsAt),
      endsAt: dia(aviso.endsAt),
      audience: aviso.audience,
      minSeconds: aviso.minSeconds,
      maxViews: aviso.maxViews,
      active: aviso.active,
    })
    setErro("")
  }

  async function salvar(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro("")
    setPronto("")
    const payload = {
      ...form,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
      minSeconds: Number(form.minSeconds) || 0,
      maxViews: Number(form.maxViews) || 0,
    }
    try {
      const resposta = editando
        ? await api.put(`/backoffice/avisos/${editando}`, payload)
        : await api.post("/backoffice/avisos", payload)
      const celulares = Number(resposta.data?.celulares) || 0
      setPronto(
        celulares > 0
          ? `Aviso salvo. A notificação foi para ${celulares} ${celulares === 1 ? "celular" : "celulares"} no app.`
          : "Aviso salvo. No celular, a notificação chega para quem usa o aplicativo com o mesmo usuário da loja.",
      )
      limpar()
      await carregar()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível salvar o aviso.")
    } finally {
      setSalvando(false)
    }
  }

  async function enviarAtalho(frase: string) {
    setEnviando(frase)
    setErro("")
    setPronto("")
    try {
      for (const aviso of avisos.filter((item) => tituloIgual(item.title, frase))) {
        await api.delete(`/backoffice/avisos/${aviso.id}`)
      }
      const resposta = await api.post("/backoffice/avisos", {
        template: "informativo",
        title: frase,
        body: frase,
        priority: "normal",
        audience: "todos",
        minSeconds: 0,
        maxViews: 1,
        active: true,
        startsAt: null,
        endsAt: null,
      })
      const celulares = Number(resposta.data?.celulares) || 0
      setPronto(
        celulares > 0
          ? `${frase} enviado para ${celulares} ${celulares === 1 ? "celular" : "celulares"}.`
          : `${frase} enviado. No celular, a notificação chega para quem usa o aplicativo com o mesmo usuário da loja.`,
      )
      await carregar()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível enviar o aviso.")
    } finally {
      setEnviando("")
    }
  }

  async function apagar(aviso: Aviso) {
    if (!window.confirm(`Apagar o aviso “${aviso.title}”?`)) return
    await api.delete(`/backoffice/avisos/${aviso.id}`)
    if (editando === aviso.id) limpar()
    await carregar()
  }

  const ativos = avisos.filter((aviso) => aviso.active).length

  return (
    <GestaoShell
      title="Avisos"
      subtitle="O aviso fica na tela do cliente pelo tempo marcado e só depois libera o botão de continuar."
      badge={`${ativos} ${ativos === 1 ? "ativo" : "ativos"}`}
    >
      <div className="pdv-lojistas-page aviso-page">
        {erro ? <div className="pdv-loj-alert" role="alert">{erro}</div> : null}
        {pronto ? <div className="pdv-loj-note" role="status">{pronto}</div> : null}
        <div className="aviso-layout">
          <form className="pdv-loj-card" onSubmit={(event) => void salvar(event)}>
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Megaphone size={18} aria-hidden />
              {editando ? "Editar aviso" : "Novo aviso"}
            </h2>
            <div className="aviso-atalho">
              <button className="pdv-loj-btn pdv-loj-btn-ink" type="button" disabled={Boolean(enviando)} onClick={() => void enviarAtalho(AVISO_ENTRADAS)}>
                {enviando === AVISO_ENTRADAS ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
                Entradas finalizadas
              </button>
              <button className="pdv-loj-btn pdv-loj-btn-ink" type="button" disabled={Boolean(enviando)} onClick={() => void enviarAtalho(AVISO_TESTE)}>
                {enviando === AVISO_TESTE ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
                Teste
              </button>
              <span className="pdv-loj-hint">Manda o aviso para os clientes, sem preencher o formulário.</span>
            </div>
            <div className="aviso-tipos">
              {TEMPLATES.map((item) => (
                <button
                  key={item.id}
                  className={`pdv-loj-btn${form.template === item.id ? " pdv-loj-btn-ink" : ""}`}
                  type="button"
                  onClick={() => setForm({ ...form, template: item.id })}
                >
                  {item.nome}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="pdv-loj-field sm:col-span-2">
                Título *
                <input className="mt-1 w-full px-3" required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
              </label>
              <label className="pdv-loj-field sm:col-span-2">
                Conteúdo *
                <textarea className="mt-1 w-full px-3" required maxLength={4000} rows={4} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
              </label>
              <label className="pdv-loj-field">
                Prioridade
                <select className="mt-1 w-full px-3" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as Prioridade })}>
                  <option value="baixa">Baixa</option>
                  <option value="normal">Normal</option>
                  <option value="alta">Alta</option>
                </select>
              </label>
              <label className="pdv-loj-field">
                Público
                <select className="mt-1 w-full px-3" value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value as Publico })}>
                  <option value="todos">Todos os clientes</option>
                  <option value="somente_compras">Só compras</option>
                  <option value="demais">Demais clientes</option>
                </select>
              </label>
              <label className="pdv-loj-field">
                Data de início
                <input className="mt-1 w-full px-3" type="date" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
              </label>
              <label className="pdv-loj-field">
                Data de fim
                <input className="mt-1 w-full px-3" type="date" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} />
              </label>
              <label className="pdv-loj-field">
                Tempo travado (segundos)
                <input className="mt-1 w-full px-3" type="number" min={0} max={3600} value={form.minSeconds} onChange={(event) => setForm({ ...form, minSeconds: Number(event.target.value) })} />
                <span className="pdv-loj-hint">O botão de continuar só libera depois desse tempo.</span>
              </label>
              <label className="pdv-loj-field">
                Quantas vezes
                <select className="mt-1 w-full px-3" value={form.maxViews} onChange={(event) => setForm({ ...form, maxViews: Number(event.target.value) })}>
                  <option value={1}>1 vez</option>
                  <option value={2}>2 vezes</option>
                  <option value={3}>3 vezes</option>
                  <option value={5}>5 vezes</option>
                  <option value={0}>Sempre que entrar</option>
                </select>
              </label>
              <label className="pdv-loj-field sm:col-span-2 flex items-center gap-2">
                <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
                Aviso ativo
              </label>
            </div>
            <div className="mt-4 flex gap-2">
              <button className="pdv-loj-btn pdv-loj-btn-ink" type="submit" disabled={salvando}>
                {salvando ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Plus size={16} aria-hidden />}
                {editando ? "Salvar aviso" : "Criar aviso"}
              </button>
              {editando ? <button className="pdv-loj-btn" type="button" onClick={limpar}>Cancelar</button> : null}
            </div>
          </form>

          <section className="pdv-loj-card aviso-lista">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Megaphone size={18} aria-hidden />
              Avisos
            </h2>
            {carregando ? (
              <p className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden /> Carregando...</p>
            ) : avisos.length === 0 ? (
              <p className="pdv-loj-hint">Nenhum aviso criado.</p>
            ) : (
              <div className="aviso-tabela-wrap">
                <table className="aviso-tabela">
                  <thead>
                    <tr>
                      <th className="pdv-col-texto">Título</th>
                      <th className="pdv-col-texto">Público</th>
                      <th className="pdv-col-texto">Prioridade</th>
                      <th className="pdv-col-num">Tempo</th>
                      <th className="pdv-col-num">Vezes</th>
                      <th className="pdv-col-num">Vistos</th>
                      <th className="pdv-col-num">Celulares</th>
                      <th className="pdv-col-num">Atualizar</th>
                      <th className="pdv-col-num">Apagar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {avisos.map((aviso) => (
                      <tr key={aviso.id}>
                        <td className="pdv-col-texto">
                          <strong>{aviso.title}</strong>
                          <span className="aviso-tipo">{TEMPLATES.find((item) => item.id === aviso.template)?.nome}</span>
                          {aviso.active ? null : <span className="aviso-tipo">Inativo</span>}
                        </td>
                        <td className="pdv-col-texto">{PUBLICO[aviso.audience]}</td>
                        <td className="pdv-col-texto">{aviso.priority === "baixa" ? "Baixa" : aviso.priority === "alta" ? "Alta" : "Normal"}</td>
                        <td className="pdv-col-num">{aviso.minSeconds}</td>
                        <td className="pdv-col-num">{aviso.maxViews === 0 ? "Sempre" : aviso.maxViews}</td>
                        <td className="pdv-col-num">{aviso.vistos}</td>
                        <td className="pdv-col-num">{aviso.celulares || 0}</td>
                        <td className="pdv-col-num">
                          <button className="pdv-prod-gear" type="button" title="Atualizar" aria-label={`Atualizar ${aviso.title}`} onClick={() => abrirEdicao(aviso)}>
                            <RefreshCw size={15} aria-hidden />
                          </button>
                        </td>
                        <td className="pdv-col-num">
                          <button className="pdv-prod-off" type="button" title="Apagar" aria-label={`Apagar ${aviso.title}`} onClick={() => void apagar(aviso)}>
                            <Ban size={15} aria-hidden />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </GestaoShell>
  )
}
