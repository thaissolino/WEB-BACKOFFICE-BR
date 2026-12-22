import { useEffect, useState } from "react"
import { CreditCard, KeyRound, Settings, Users, X } from "lucide-react"
import { parseError } from "../../../../services/api"
import { aquecerCatalogo, catalogoPronto, type CatalogKind } from "../catalog/catalogApi"
import { createLojaCaixa, updateLojaCaixa, type LojaCaixa } from "./caixaApi"

function namesOf(value: unknown) {
  return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : []
}

function nomesDoCatalogo(kind: CatalogKind) {
  return (catalogoPronto(kind, true) || []).map((row) => row.name).filter(Boolean)
}

function pareceCartao(nome: string) {
  const texto = nome.toLocaleLowerCase("pt-BR")
  return texto.includes("cartão") || texto.includes("cartao") || texto.includes("crédito") || texto.includes("credito")
}

function parcelasDoCaixa(valor: unknown) {
  const bruto = Number(String(valor ?? 18).replace(/\D/g, ""))
  if (!Number.isFinite(bruto) || bruto < 1) return 18
  return Math.min(24, Math.floor(bruto))
}

export function CaixaParametrosModal({
  mode,
  caixa,
  nomeInicial,
  storeId,
  onClose,
  onSaved,
  onExcluir,
}: {
  mode: "criar" | "editar"
  caixa: LojaCaixa | null
  nomeInicial?: string
  storeId: string
  onClose: () => void
  onSaved: (item: LojaCaixa) => void
  onExcluir?: () => void
}) {
  const [nome, setNome] = useState((nomeInicial || caixa?.name || "").toLocaleUpperCase("pt-BR"))
  const [payOptions, setPayOptions] = useState<string[]>(() => nomesDoCatalogo("payment"))
  const [userOptions, setUserOptions] = useState<string[]>(() => nomesDoCatalogo("user"))
  const [listaPronta, setListaPronta] = useState(() => Boolean(catalogoPronto("user", true) && catalogoPronto("payment", true)))
  const [gearPay, setGearPay] = useState<string[]>(namesOf(caixa?.payload.formasPagamento))
  const [gearUsers, setGearUsers] = useState<string[]>(namesOf(caixa?.payload.vendedores))
  const [gearModo, setGearModo] = useState<"finaliza" | "espera">(caixa?.payload.modo === "espera" ? "espera" : "finaliza")
  const [gearPermitirTrocar, setGearPermitirTrocar] = useState(caixa?.payload.permitirTrocarCaixa !== false)
  const [gearObrigarVendedor, setGearObrigarVendedor] = useState(caixa?.payload.obrigarVendedor !== false)
  const [gearSenha, setGearSenha] = useState(String(caixa?.payload.senhaAcesso || ""))
  const [gearParcelas, setGearParcelas] = useState(parcelasDoCaixa(caixa?.payload.parcelasCartao))
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState("")

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, saving])

  useEffect(() => {
    let vivo = true
    Promise.all([aquecerCatalogo("payment", true), aquecerCatalogo("user", true)])
      .then(([pays, users]) => {
        if (!vivo) return
        setPayOptions(pays.map((row) => row.name))
        setUserOptions(users.map((row) => row.name))
      })
      .catch((err) => {
        if (vivo) setErro(parseError(err).friend || "Não foi possível carregar formas e vendedores.")
      })
      .finally(() => {
        if (vivo) setListaPronta(true)
      })
    return () => { vivo = false }
  }, [])

  function toggleName(list: string[], name: string, setList: (next: string[]) => void) {
    setList(list.includes(name) ? list.filter((item) => item !== name) : [...list, name])
  }

  function payload() {
    return {
      formasPagamento: gearPay,
      vendedores: gearUsers,
      obrigarVendedor: gearObrigarVendedor,
      modo: gearModo,
      permitirTrocarCaixa: gearPermitirTrocar,
      senhaAcesso: gearSenha.trim(),
      parcelasCartao: parcelasDoCaixa(gearParcelas),
    }
  }

  async function salvar() {
    if (saving) return
    const name = nome.trim().toLocaleUpperCase("pt-BR")
    if (mode === "criar" && !name) {
      setErro("Informe o nome do caixa.")
      return
    }
    if (!storeId) {
      setErro("Abra a loja para criar o caixa.")
      return
    }
    setSaving(true)
    setErro("")
    try {
      const item = mode === "criar" || !caixa
        ? await createLojaCaixa(name, storeId, payload())
        : await updateLojaCaixa(caixa.code, { name: caixa.name, payload: { ...caixa.payload, ...payload() }, active: caixa.active, storeId })
      onSaved(item)
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível salvar o caixa.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="pdv-caixa-confirm">
      <div
        className="pdv-caixa-confirm-card pdv-gear-card pdv-fin-caixa"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdv-caixa-gear-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="pdv-gear-head">
          <span className="pdv-gear-mark" aria-hidden="true">
            <Settings size={18} />
          </span>
          <div className="pdv-gear-titles">
            <h2 id="pdv-caixa-gear-title">{mode === "criar" ? "Novo caixa" : "Parâmetros do caixa"}</h2>
            <p>{mode === "criar" ? "Configure antes de criar." : caixa?.name}</p>
          </div>
          <button className="pdv-cad-icon-btn pdv-gear-close" type="button" aria-label="Fechar" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        {mode === "criar" ? (
          <label className="pdv-gear-field pdv-gear-nome">
            Nome do caixa
            <input
              value={nome}
              autoFocus
              autoComplete="off"
              placeholder="Nome do caixa"
              onChange={(event) => setNome(event.target.value.toLocaleUpperCase("pt-BR"))}
            />
          </label>
        ) : null}
        <div className="pdv-gear-grid">
          <section className="pdv-gear-block">
            <div className="pdv-gear-block-head">
              <CreditCard size={16} aria-hidden="true" />
              <div>
                <strong>Formas de pagamento</strong>
                <p>Marque uma ou várias. Sem marca, o PDV libera todas.</p>
              </div>
              <span className="pdv-gear-count">{gearPay.length ? `${gearPay.length} marcada${gearPay.length === 1 ? "" : "s"}` : "Todas"}</span>
            </div>
            <div className="pdv-gear-list">
              {!listaPronta && payOptions.length === 0 ? <span>Carregando...</span> : null}
              {listaPronta && [...new Set([...payOptions, ...gearPay])].length === 0 ? <span>Nenhuma forma cadastrada.</span> : null}
              {[...new Set([...payOptions, ...gearPay])].map((name) => (
                <label key={name} className={gearPay.includes(name) ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                  <input type="checkbox" checked={gearPay.includes(name)} onChange={() => toggleName(gearPay, name, setGearPay)} />
                  {name}
                </label>
              ))}
            </div>
            {gearPay.length === 0 || gearPay.some(pareceCartao) ? (
              <label className="pdv-gear-field pdv-gear-parcelas">
                Cartão até quantas vezes
                <input
                  value={String(gearParcelas || "")}
                  inputMode="numeric"
                  aria-label="Parcelas do cartão"
                  onChange={(event) => setGearParcelas(Number(event.target.value.replace(/\D/g, "").slice(0, 2)) || 0)}
                  onBlur={() => setGearParcelas((atual) => parcelasDoCaixa(atual))}
                />
              </label>
            ) : null}
          </section>
          <section className="pdv-gear-block">
            <div className="pdv-gear-block-head">
              <Users size={16} aria-hidden="true" />
              <div>
                <strong>Vendedores neste caixa</strong>
                <p>Marque quem pode vender neste caixa.</p>
              </div>
              <span className="pdv-gear-count">{gearUsers.length ? `${gearUsers.length}` : "0"}</span>
            </div>
            <label className={gearObrigarVendedor ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
              <input type="checkbox" checked={gearObrigarVendedor} onChange={(event) => setGearObrigarVendedor(event.target.checked)} />
              Obrigar vendedor na venda
            </label>
            <div className="pdv-gear-list">
              {!listaPronta && userOptions.length === 0 ? <span>Carregando...</span> : null}
              {listaPronta && [...new Set([...userOptions, ...gearUsers])].length === 0 ? <span>Nenhum usuário cadastrado.</span> : null}
              {[...new Set([...userOptions, ...gearUsers])].map((name) => (
                <label key={name} className={gearUsers.includes(name) ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                  <input type="checkbox" checked={gearUsers.includes(name)} onChange={() => toggleName(gearUsers, name, setGearUsers)} />
                  {name}
                </label>
              ))}
            </div>
          </section>
          <fieldset className="pdv-gear-block">
            <legend className="pdv-gear-block-head">
              <Settings size={16} aria-hidden="true" />
              <strong>Baixa da venda</strong>
            </legend>
            <label className={gearModo === "finaliza" ? "pdv-gear-choice is-on" : "pdv-gear-choice"}>
              <input type="radio" name="modo-caixa" checked={gearModo === "finaliza"} onChange={() => setGearModo("finaliza")} />
              <span>
                <b>Finaliza a venda</b>
                Este caixa fecha o pedido na hora.
              </span>
            </label>
            <label className={gearModo === "espera" ? "pdv-gear-choice is-on" : "pdv-gear-choice"}>
              <input type="radio" name="modo-caixa" checked={gearModo === "espera"} onChange={() => setGearModo("espera")} />
              <span>
                <b>Vendas em aberto</b>
                Este caixa só envia para vendas em aberto.
              </span>
            </label>
          </fieldset>
          <fieldset className="pdv-gear-block">
            <legend className="pdv-gear-block-head">
              <KeyRound size={16} aria-hidden="true" />
              <strong>Acesso</strong>
            </legend>
            <label className={gearPermitirTrocar ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
              <input type="checkbox" checked={gearPermitirTrocar} onChange={(event) => setGearPermitirTrocar(event.target.checked)} />
              Permitir trocar de caixa no PDV
            </label>
            <label className="pdv-gear-field">
              Senha para abrir o caixa (opcional)
              <input value={gearSenha} onChange={(event) => setGearSenha(event.target.value)} autoComplete="new-password" placeholder="Deixe vazio para não exigir" />
            </label>
          </fieldset>
        </div>
        {erro ? <p className="pdv-prod-status" role="alert">{erro}</p> : null}
        <div className="pdv-caixa-confirm-actions">
          {mode === "editar" && onExcluir ? (
            <button className="pdv-cad-btn pdv-cad-btn-red pdv-gear-excluir" type="button" disabled={saving} onClick={onExcluir}>
              Excluir caixa
            </button>
          ) : <span className="pdv-gear-excluir" />}
          <button className="pdv-cad-btn" type="button" disabled={saving} onClick={onClose}>Cancelar</button>
          <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={saving} onClick={() => void salvar()}>
            {saving ? "Salvando..." : mode === "criar" ? "Criar caixa" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  )
}
