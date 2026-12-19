import { useEffect, useState } from "react"
import { Ban } from "lucide-react"
import { CONFIG_PADRAO, type AvaliacaoConfig, type ModeloPreco, type OpcaoEstado } from "./upgrade/calculo"
import { lerUpgrade, linkPublico, salvarUpgrade, upgradeEmCache } from "./upgrade/guardar"

/**
 * Tela de configuração da calculadora de upgrade.
 * Tabela única para todas as lojas do lojista; só ele e os supervisores
 * autorizados (e-mails na lista) editam. Fica tudo no servidor.
 */
export default function PrecosUpgrade() {
  const inicial = upgradeEmCache()
  const [lista, setLista] = useState<ModeloPreco[]>(inicial.precos)
  const [config, setConfig] = useState<AvaliacaoConfig>(inicial.config)
  const [podeEditar, setPodeEditar] = useState(inicial.podeEditar)
  const [token, setToken] = useState(inicial.publicToken)
  const [lojas, setLojas] = useState<string[]>(inicial.lojas || [])
  const [editoresTexto, setEditoresTexto] = useState(inicial.config.editores.join("\n"))
  const [aviso, setAviso] = useState("")
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    lerUpgrade()
      .then((dados) => {
        if (!vivo) return
        setLista(dados.precos)
        setConfig(dados.config)
        setPodeEditar(dados.podeEditar)
        setToken(dados.publicToken)
        setLojas(dados.lojas || [])
        setEditoresTexto(dados.config.editores.join("\n"))
      })
      .catch(() => {
        if (vivo) setAviso("Não consegui falar com o servidor. Mostrando a última tabela guardada neste aparelho.")
      })
    return () => {
      vivo = false
    }
  }, [])

  async function salvar() {
    setSalvando(true)
    setAviso("")
    try {
      const dados = await salvarUpgrade(lista.filter((item) => item.nome.trim()), {
        ...config,
        editores: editoresTexto.split(/[\n,;]/).map((item) => item.trim().toLowerCase()).filter(Boolean),
      })
      setLista(dados.precos)
      setConfig(dados.config)
      setLojas(dados.lojas || [])
      setAviso("Preços e regras salvos no servidor — valem para todas as lojas.")
    } catch {
      setAviso("Não consegui salvar. Só o lojista e os supervisores autorizados editam a tabela.")
    } finally {
      setSalvando(false)
    }
  }

  const link = linkPublico(token)

  return (
    <div className="pdv-up pdv-precos pdv-cad-page pdv-cli-page pdv-padrao-lista">
      <style>{`
        .pdv-precos-modelos { max-width: 100%; }
        @media (max-width: 720px) {
          .pdv-precos-modelos { overflow: visible; }
          .pdv-precos-modelos table, .pdv-precos-modelos tbody { display: block; width: 100%; }
          .pdv-precos-modelos thead { display: none; }
          .pdv-precos-modelos tbody tr {
            display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 44px;
            gap: 8px; align-items: end; width: 100%; box-sizing: border-box;
            padding: 10px; margin: 0 0 8px; border: 1px solid rgba(0,0,0,.08);
            border-radius: 14px;
          }
          .pdv-precos-modelos td { display: block; width: auto !important; min-width: 0; padding: 0 !important; border: 0 !important; }
          .pdv-precos-modelos td[data-rotulo]::before {
            content: attr(data-rotulo); display: block; margin: 0 0 4px;
            font-size: 11px; font-weight: 700; letter-spacing: .04em;
            text-transform: uppercase; opacity: .65;
          }
          .pdv-precos-modelos .pdv-precos-modelo { grid-column: 1 / -1; }
          .pdv-precos-modelos input, .pdv-precos-modelos select {
            width: 100% !important; min-width: 0; box-sizing: border-box;
          }
          .pdv-precos-modelos .pdv-precos-modelo input { font-weight: 700; }
          .pdv-precos-modelos .pdv-precos-remover button {
            width: 44px; height: 44px; min-height: 44px;
          }
        }
      `}</style>
      {!podeEditar ? (
        <section className="pdv-bi-card">
          <p className="pdv-bi-nota">Você está vendo a tabela. Só o lojista e os supervisores autorizados editam preços e regras.</p>
        </section>
      ) : null}

      <section className="pdv-bi-card">
        <h2>Preços de troca</h2>
        <p className="pdv-bi-nota">O valor base é o aparelho 100% conservado. Tabela única para todas as lojas, guardada no servidor.</p>
        <div className="pdv-cad-actions">
          <button type="button" className="pdv-cad-btn" disabled={!podeEditar} onClick={() => setLista((atual) => [...atual, { nome: "", precoBase: 0, tipo: "iphone" }])}>Adicionar modelo</button>
        </div>
        <div className="pdv-cad-table-wrap pdv-precos-modelos">
          <table className="pdv-cad-table">
            <thead>
              <tr>
                <th className="pdv-col-texto">Modelo</th>
                <th className="pdv-col-texto">Tipo</th>
                <th className="pdv-col-num">Preço</th>
                <th className="pdv-col-num">Remover</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item, indice) => (
                <tr key={`${item.nome}-${indice}`}>
                  <td className="pdv-col-texto pdv-precos-modelo" data-rotulo="Modelo">
                    <input
                      value={item.nome}
                      disabled={!podeEditar}
                      aria-label="Modelo"
                      onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, nome: event.target.value } : linha))}
                    />
                  </td>
                  <td className="pdv-col-texto pdv-precos-tipo" data-rotulo="Tipo">
                    <select
                      value={item.tipo || "iphone"}
                      disabled={!podeEditar}
                      aria-label="Tipo"
                      onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, tipo: event.target.value } : linha))}
                    >
                      <option value="iphone">iPhone</option>
                      <option value="macbook">MacBook</option>
                      <option value="ipad">iPad</option>
                      <option value="android">Android</option>
                    </select>
                  </td>
                  <td className="pdv-col-num pdv-precos-preco" data-rotulo="Preço (R$)">
                    <input
                      value={item.precoBase || ""}
                      disabled={!podeEditar}
                      inputMode="decimal"
                      aria-label="Preço"
                      onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, precoBase: Number(event.target.value.replace(",", ".")) || 0 } : linha))}
                    />
                  </td>
                  <td className="pdv-col-num pdv-precos-remover">
                    <button type="button" className="pdv-prod-off" disabled={!podeEditar} aria-label="Remover" onClick={() => setLista((atual) => atual.filter((_, i) => i !== indice))}>
                      <Ban size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="pdv-bi-card">
        <h2>Marca do link público</h2>
        <p className="pdv-bi-nota">
          É o nome e o logo que o cliente vê na página de simulação e na prévia do link no WhatsApp.
        </p>
        <div className="pdv-bi-chips">
          {lojas.map((nome) => (
            <button
              key={nome}
              type="button"
              disabled={!podeEditar}
              className={config.marcaPublicaNome === nome ? "on" : ""}
              onClick={() => setConfig({ ...config, marcaPublicaNome: nome })}
            >
              {nome}
            </button>
          ))}
        </div>
        {!config.marcaPublicaNome && lojas.length ? (
          <p className="pdv-bi-nota">Sem escolha salva, vale a primeira loja ({lojas[0]}). Toque numa loja e salve para trocar.</p>
        ) : null}
      </section>

      <section className="pdv-bi-card">
        <h2>Como a loja trabalha</h2>
        <div className="pdv-up-estado">
          <b>Desconto por defeito</b>
          <div className="pdv-bi-chips">
            <button type="button" disabled={!podeEditar} className={config.modoDesconto === "percentual" ? "on" : ""} onClick={() => setConfig({ ...config, modoDesconto: "percentual" })}>Em % do valor</button>
            <button type="button" disabled={!podeEditar} className={config.modoDesconto === "valor" ? "on" : ""} onClick={() => setConfig({ ...config, modoDesconto: "valor" })}>Em R$ por reparo</button>
          </div>
        </div>
        <div className="pdv-up-estado">
          <b>Margem de negociação</b>
          <div className="pdv-bi-chips">
            <button type="button" disabled={!podeEditar} className={config.mostrarMargem ? "on" : ""} onClick={() => setConfig({ ...config, mostrarMargem: true })}>Vendedor vê a margem</button>
            <button type="button" disabled={!podeEditar} className={!config.mostrarMargem ? "on" : ""} onClick={() => setConfig({ ...config, mostrarMargem: false })}>Esconder do vendedor</button>
          </div>
        </div>
        <div className="pdv-up-estado">
          <b>Pega Android na troca?</b>
          <div className="pdv-bi-chips">
            <button type="button" disabled={!podeEditar} className={config.androidAtivo ? "on" : ""} onClick={() => setConfig({ ...config, androidAtivo: true })}>Sim, depois dos Apple</button>
            <button type="button" disabled={!podeEditar} className={!config.androidAtivo ? "on" : ""} onClick={() => setConfig({ ...config, androidAtivo: false })}>Não, só Apple</button>
          </div>
        </div>
        <div className="pdv-up-regras">
          <Regra rotulo="Bônus com caixa" valor={config.bonusAcessorios} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, bonusAcessorios: valor })} />
          <Regra rotulo="Desconto máximo" valor={config.descontoMaximo} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, descontoMaximo: valor })} />
          <Regra rotulo="Margem de negociação" valor={config.margemNegociacao} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, margemNegociacao: valor })} />
          <label>
            Validade da proposta (dias)
            <span>
              <input value={config.validadeDias} disabled={!podeEditar} inputMode="numeric" onChange={(event) => setConfig({ ...config, validadeDias: Math.max(1, Number(event.target.value) || 1) })} />
            </span>
          </label>
        </div>
        <p className="pdv-bi-nota">O valor final sempre arredonda para múltiplo de R$ 5.</p>
      </section>

      <section className="pdv-bi-card">
        <h2>Descontos por defeito</h2>
        <p className="pdv-bi-nota">Os dois modos ficam prontos e equivalentes: ajuste o % e o R$ de cada defeito, e a loja usa o modo escolhido acima.</p>
        <Opcoes titulo="Tela" opcoes={config.opcoesTela} disabled={!podeEditar} onChange={(opcoesTela) => setConfig({ ...config, opcoesTela })} />
        <Opcoes titulo="Bateria" opcoes={config.opcoesBateria} disabled={!podeEditar} onChange={(opcoesBateria) => setConfig({ ...config, opcoesBateria })} />
        <Opcoes titulo="Carcaça" opcoes={config.opcoesCarcaca} disabled={!podeEditar} onChange={(opcoesCarcaca) => setConfig({ ...config, opcoesCarcaca })} />
        <Opcoes titulo="Funcionamento" opcoes={config.opcoesFuncionamento} disabled={!podeEditar} onChange={(opcoesFuncionamento) => setConfig({ ...config, opcoesFuncionamento })} />
        <Opcoes titulo="Peça trocada" opcoes={config.opcoesPecaTrocada} disabled={!podeEditar} onChange={(opcoesPecaTrocada) => setConfig({ ...config, opcoesPecaTrocada })} />
      </section>

      <section className="pdv-bi-card">
        <h2>Taxas e parcelas da loja</h2>
        <div className="pdv-cad-table-wrap">
          <table className="pdv-cad-table">
            <thead>
              <tr>
                <th className="pdv-col-num">Parcelas</th>
                <th className="pdv-col-num">Taxa %</th>
                <th className="pdv-col-num">Remover</th>
              </tr>
            </thead>
            <tbody>
              {config.taxas.map((item, indice) => (
                <tr key={indice}>
                  <td className="pdv-col-num">
                    <input value={item.parcelas} disabled={!podeEditar} inputMode="numeric" aria-label="Parcelas"
                      onChange={(event) => setConfig({ ...config, taxas: config.taxas.map((linha, i) => i === indice ? { ...linha, parcelas: Math.max(1, Number(event.target.value) || 1) } : linha) })} />
                  </td>
                  <td className="pdv-col-num">
                    <input value={item.taxa} disabled={!podeEditar} inputMode="decimal" aria-label="Taxa"
                      onChange={(event) => setConfig({ ...config, taxas: config.taxas.map((linha, i) => i === indice ? { ...linha, taxa: Number(event.target.value.replace(",", ".")) || 0 } : linha) })} />
                  </td>
                  <td className="pdv-col-num">
                    <button type="button" className="pdv-prod-off" disabled={!podeEditar} aria-label="Remover taxa"
                      onClick={() => setConfig({ ...config, taxas: config.taxas.filter((_, i) => i !== indice) })}>
                      <Ban size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pdv-cad-actions">
          <button type="button" className="pdv-cad-btn" disabled={!podeEditar}
            onClick={() => setConfig({ ...config, taxas: [...config.taxas, { parcelas: 12, taxa: 12.9 }] })}>
            Adicionar parcela
          </button>
        </div>
      </section>

      <section className="pdv-bi-card">
        <h2>Supervisores que editam a tabela</h2>
        <p className="pdv-bi-nota">Um e-mail por linha. Quem não estiver aqui só usa a calculadora, sem editar preço nem regra.</p>
        <label className="pdv-up-campo">
          E-mails autorizados
          <textarea value={editoresTexto} disabled={!podeEditar} rows={4} onChange={(event) => setEditoresTexto(event.target.value)} placeholder="supervisor@loja.com.br" />
        </label>
        {link ? (
          <>
            <h2>Link público de simulação</h2>
            <p className="pdv-bi-nota" style={{ wordBreak: "break-all" }}>{link}</p>
          </>
        ) : null}
        <div className="pdv-cad-actions">
          <button type="button" className="pdv-cad-btn" disabled={!podeEditar}
            onClick={() => { setConfig(CONFIG_PADRAO); setEditoresTexto(""); setAviso("Regras voltaram ao padrão. Salve para guardar.") }}>
            Restaurar padrão
          </button>
          <button type="button" className="pdv-up-seguir" disabled={!podeEditar || salvando} onClick={salvar}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
        {aviso ? <p className="pdv-bi-nota">{aviso}</p> : null}
      </section>
    </div>
  )
}

function Opcoes({
  titulo,
  opcoes,
  disabled,
  onChange,
}: {
  titulo: string
  opcoes: OpcaoEstado[]
  disabled: boolean
  onChange: (opcoes: OpcaoEstado[]) => void
}) {
  return (
    <div className="pdv-up-estado">
      <b>{titulo}</b>
      {opcoes.map((opcao, indice) => (
        <div key={opcao.label} className="pdv-up-regras">
          <span>{opcao.label}</span>
          <label>
            %
            <span>
              <input
                value={Math.round(opcao.desconto * 1000) / 10}
                disabled={disabled}
                inputMode="decimal"
                aria-label={`${titulo} ${opcao.label} em %`}
                onChange={(event) => onChange(opcoes.map((linha, i) => i === indice ? { ...linha, desconto: (Number(event.target.value.replace(",", ".")) || 0) / 100 } : linha))}
              />
            </span>
          </label>
          <label>
            R$
            <span>
              <input
                value={opcao.valor || 0}
                disabled={disabled}
                inputMode="decimal"
                aria-label={`${titulo} ${opcao.label} em reais`}
                onChange={(event) => onChange(opcoes.map((linha, i) => i === indice ? { ...linha, valor: Number(event.target.value.replace(",", ".")) || 0 } : linha))}
              />
            </span>
          </label>
        </div>
      ))}
    </div>
  )
}

function Regra({ rotulo, valor, disabled, onChange }: { rotulo: string; valor: number; disabled: boolean; onChange: (valor: number) => void }) {
  const pct = Math.round(valor * 1000) / 10
  return (
    <label>
      {rotulo}
      <span>
        <input value={pct} disabled={disabled} inputMode="decimal" onChange={(event) => onChange((Number(event.target.value.replace(",", ".")) || 0) / 100)} />
        <b>%</b>
      </span>
    </label>
  )
}
