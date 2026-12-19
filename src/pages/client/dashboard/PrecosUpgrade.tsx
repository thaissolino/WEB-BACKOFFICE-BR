import { useEffect, useState } from "react"
import { Ban } from "lucide-react"
import {
  CONFIG_PADRAO,
  TIPOS_TROCA,
  descontosPadraoLinha,
  linhaDoModelo,
  type AvaliacaoConfig,
  type DescontosLinha,
  type ModeloPreco,
} from "./upgrade/calculo"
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
  const [indiceNovoModelo, setIndiceNovoModelo] = useState(-1)
  // Modelo recém-adicionado fica no grupo "Novo modelo" até salvar,
  // para não trocar de grupo (e perder o foco) a cada letra digitada.
  const [novoIndice, setNovoIndice] = useState(-1)
  // Grupos por linha vêm fechados; clicar abre.
  const [gruposAbertos, setGruposAbertos] = useState<string[]>([])
  // Seções por tipo (iPhones, iPads...) também vêm fechadas; clicar abre.
  const [secoesAbertas, setSecoesAbertas] = useState<string[]>([])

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
      setNovoIndice(-1)
      setAviso("Preços e regras salvos no servidor — valem para todas as lojas.")
    } catch {
      setAviso("Não consegui salvar. Só o lojista e os supervisores autorizados editam a tabela.")
    } finally {
      setSalvando(false)
    }
  }

  function adicionarModelo(tipo: string) {
    // O modelo novo nasce no grupo "Novo modelo", já aberto, no topo da
    // seção do tipo: antes ele entrava no fim de uma tabela enorme e
    // parecia que nada acontecia.
    setIndiceNovoModelo(0)
    setNovoIndice(0)
    setSecoesAbertas((atual) => (atual.includes(tipo) ? atual : [...atual, tipo]))
    setGruposAbertos((atual) => (atual.includes(`${tipo}:__novo`) ? atual : [...atual, `${tipo}:__novo`]))
    setLista((atual) => [{ nome: "", precoBase: 0, tipo }, ...atual])
  }

  function alternarSecao(tipo: string) {
    setSecoesAbertas((atual) => (atual.includes(tipo) ? atual.filter((item) => item !== tipo) : [...atual, tipo]))
  }

  function alternarGrupo(chave: string) {
    setGruposAbertos((atual) => (atual.includes(chave) ? atual.filter((item) => item !== chave) : [...atual, chave]))
  }

  function removerModelo(indice: number) {
    setLista((atual) => atual.filter((_, i) => i !== indice))
    setNovoIndice((atual) => (atual === indice ? -1 : atual > indice ? atual - 1 : atual))
  }

  /** Modelos do tipo agrupados por linha: todos os iPhone 13 num bloco. */
  function gruposDaSecao(tipo: string) {
    const mapa = new Map<string, { chave: string; nome: string; itens: Array<{ item: ModeloPreco; indice: number }> }>()
    lista.forEach((item, indice) => {
      if ((item.tipo || "iphone") !== tipo) return
      const linha =
        indice === novoIndice
          ? { chave: `${tipo}:__novo`, nome: "Novo modelo" }
          : linhaDoModelo(item.nome, tipo)
      if (!mapa.has(linha.chave)) mapa.set(linha.chave, { chave: linha.chave, nome: linha.nome, itens: [] })
      mapa.get(linha.chave)!.itens.push({ item, indice })
    })
    return [...mapa.values()].sort(
      (a, b) => Number(b.chave.endsWith(":__novo")) - Number(a.chave.endsWith(":__novo")),
    )
  }

  /** Colunas de desconto ao lado do preço: um valor para cada estado. */
  const colunasDesconto: Array<{
    titulo: string
    campo: "tela" | "bateria" | "carcaca" | "funcionamento" | "peca" | "faceId" | "semCaixa"
    rotulos: string[]
  }> = [
    { titulo: "Bateria", campo: "bateria", rotulos: config.opcoesBateria.map((opcao) => opcao.label) },
    { titulo: "Tela", campo: "tela", rotulos: config.opcoesTela.map((opcao) => opcao.label) },
    { titulo: "Face ID", campo: "faceId", rotulos: ["Não funciona"] },
    { titulo: "Carcaça", campo: "carcaca", rotulos: config.opcoesCarcaca.map((opcao) => opcao.label) },
    { titulo: "Funcionamento", campo: "funcionamento", rotulos: config.opcoesFuncionamento.map((opcao) => opcao.label) },
    { titulo: "Peça não genuína", campo: "peca", rotulos: config.opcoesPecaTrocada.map((opcao) => opcao.label) },
    { titulo: "Caixa", campo: "semCaixa", rotulos: ["Sem caixa/acessórios"] },
  ]

  function atualizarDesconto(
    chave: string,
    campo: (typeof colunasDesconto)[number]["campo"],
    indice: number,
    rotulos: string[],
    valor: number,
  ) {
    const atuais = config.descontosPorLinha[chave] ?? descontosPadraoLinha(config)
    const valores: DescontosLinha =
      campo === "faceId" || campo === "semCaixa"
        ? { ...atuais, [campo]: valor }
        : {
            ...atuais,
            [campo]: rotulos.map((_, i) => (i === indice ? valor : atuais[campo][i] ?? 0)),
          }
    setConfig({
      ...config,
      descontosPorLinha: { ...config.descontosPorLinha, [chave]: valores },
    })
  }

  const secoes = [
    { tipo: "iphone", titulo: "iPhones" },
    { tipo: "ipad", titulo: "iPads" },
    { tipo: "watch", titulo: "Apple Watch" },
    { tipo: "macbook", titulo: "MacBooks" },
    { tipo: "android", titulo: "Androids" },
  ]

  const link = linkPublico(token) + (config.marcaPublicaNome ? `?loja=${encodeURIComponent(config.marcaPublicaNome)}` : "")

  return (
    <div className="pdv-up pdv-precos pdv-cad-page pdv-cli-page pdv-padrao-lista">
      <style>{`
        .pdv-precos { width: 100%; max-width: 100%; box-sizing: border-box; }
        .pdv-precos .pdv-bi-card, .pdv-precos .pdv-cad-sheet { width: 100%; max-width: 100%; box-sizing: border-box; }
        .pdv-precos-modelos { max-width: 100%; }
        .pdv-precos-grupo {
          border: 1px solid rgba(0,0,0,.1); border-radius: 16px;
          margin: 0 0 10px; overflow: hidden; max-width: 100%; box-sizing: border-box;
        }
        .pdv-precos-grupo-cabeca {
          width: 100%; min-height: 52px; display: flex; align-items: center;
          justify-content: space-between; gap: 12px; padding: 10px 14px;
          background: transparent; border: 0; font: inherit; font-weight: 800;
          text-align: left; cursor: pointer; box-sizing: border-box;
        }
        .pdv-precos-grupo-cabeca small { font-weight: 600; opacity: .65; white-space: nowrap; }
        .pdv-precos-secao-cabeca {
          width: 100%; min-height: 52px; display: flex; align-items: center;
          justify-content: space-between; gap: 12px; padding: 0;
          background: transparent; border: 0; font: inherit; text-align: left;
          cursor: pointer; box-sizing: border-box;
        }
        .pdv-precos-secao-cabeca h2 { margin: 0; }
        .pdv-precos-secao-cabeca small { font-weight: 600; opacity: .65; white-space: nowrap; }
        .pdv-precos-grupo-corpo { padding: 0 12px 12px; box-sizing: border-box; max-width: 100%; }
        .pdv-precos-modelos { overflow-x: auto; max-width: 100%; }
        .pdv-precos-modelos table { min-width: 1960px; }
        .pdv-precos-modelos th.pdv-precos-grupo-col { text-align: center; }
        .pdv-precos-modelos th.pdv-precos-estado-col {
          font-size: 11px; line-height: 1.25; white-space: normal;
          min-width: 82px; max-width: 104px; vertical-align: bottom;
        }
        .pdv-precos-modelos td.pdv-precos-desconto input {
          width: 76px; min-height: 44px; box-sizing: border-box;
        }
        .pdv-precos-modelos td.pdv-precos-modelo input { min-width: 190px; }
        .pdv-precos-modelos td.pdv-precos-tipo select { min-width: 116px; }
        .pdv-precos-modelos td.pdv-precos-preco input { width: 92px; }
        @media (max-width: 720px) {
          .pdv-precos-modelos { overflow: visible; }
          .pdv-precos-modelos table, .pdv-precos-modelos tbody { display: block; width: 100%; }
          .pdv-precos-modelos thead { display: none; }
          .pdv-precos-modelos tbody tr {
            display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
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
          .pdv-precos-modelos .pdv-precos-remover { grid-column: 1 / -1; justify-self: end; }
          .pdv-precos-modelos .pdv-precos-remover button {
            width: 44px; height: 44px; min-height: 44px;
          }
          .pdv-precos-modelos table { min-width: 0; }
          .pdv-precos-modelos td.pdv-precos-desconto input,
          .pdv-precos-modelos td.pdv-precos-preco input { width: 100%; }
        }
      `}</style>
      {!podeEditar ? (
        <section className="pdv-bi-card">
          <p className="pdv-bi-nota">Você está vendo a tabela. Só o lojista e os supervisores autorizados editam preços e regras.</p>
        </section>
      ) : null}

      <section className="pdv-cad-sheet">
        <div className="pdv-cad-head">
          <h1>Preços</h1>
        </div>
        <p className="pdv-bi-nota">Teto da tabela de troca: valor no aparelho perfeito, defeito desconta em R$. Toque numa linha (ex.: iPhone 13) para abrir: dentro, ao lado do preço de cada aparelho, ficam as colunas de desconto de cada peça/estado daquela linha (editar numa linha vale para a linha inteira). Só aparece na simulação o modelo com preço configurado aqui. Tabela única para todas as lojas.</p>
      </section>

      {secoes.map((secao) => {
        const secaoAberta = secoesAbertas.includes(secao.tipo)
        const totalSecao = lista.filter((item) => (item.tipo || "iphone") === secao.tipo).length
        return (
        <section key={secao.tipo} className="pdv-bi-card">
          <button
            type="button"
            className="pdv-precos-secao-cabeca"
            aria-expanded={secaoAberta}
            onClick={() => alternarSecao(secao.tipo)}
          >
            <h2>{secao.titulo}</h2>
            <small>
              {totalSecao} {totalSecao === 1 ? "modelo" : "modelos"} {secaoAberta ? "▾" : "▸"}
            </small>
          </button>
          {secaoAberta ? (
          <>
          <div className="pdv-cad-actions">
            <button type="button" className="pdv-cad-btn" disabled={!podeEditar} onClick={() => adicionarModelo(secao.tipo)}>Adicionar modelo</button>
          </div>
          {gruposDaSecao(secao.tipo).map((grupo) => {
            const aberto = gruposAbertos.includes(grupo.chave)
            const ehNovo = grupo.chave.endsWith(":__novo")
            const nomeNovo = ehNovo ? grupo.itens[0]?.item.nome.trim() || "" : ""
            const linhaDesconto = ehNovo && nomeNovo ? linhaDoModelo(nomeNovo, secao.tipo) : grupo
            return (
              <div key={grupo.chave} className="pdv-precos-grupo">
                <button
                  type="button"
                  className="pdv-precos-grupo-cabeca"
                  aria-expanded={aberto}
                  onClick={() => alternarGrupo(grupo.chave)}
                >
                  <span>{grupo.nome}</span>
                  <small>
                    {grupo.itens.length} {grupo.itens.length === 1 ? "modelo" : "modelos"} {aberto ? "▾" : "▸"}
                  </small>
                </button>
                {aberto ? (
                  <div className="pdv-precos-grupo-corpo">
                    <div className="pdv-cad-table-wrap pdv-precos-modelos">
                      <table className="pdv-cad-table">
                        <thead>
                          <tr>
                            <th className="pdv-col-texto" rowSpan={2}>Modelo</th>
                            <th className="pdv-col-texto" rowSpan={2}>Tipo</th>
                            <th className="pdv-col-num" rowSpan={2}>Preço</th>
                            {colunasDesconto.map((coluna) => (
                              <th key={coluna.campo} className="pdv-col-num pdv-precos-grupo-col" colSpan={coluna.rotulos.length}>
                                {coluna.titulo}
                              </th>
                            ))}
                            <th className="pdv-col-num" rowSpan={2}>Remover</th>
                          </tr>
                          <tr>
                            {colunasDesconto.flatMap((coluna) =>
                              coluna.rotulos.map((rotulo) => (
                                <th key={`${coluna.campo}-${rotulo}`} className="pdv-col-num pdv-precos-estado-col" title={`${coluna.titulo}: ${rotulo} (desconto R$)`}>
                                  {rotulo}
                                </th>
                              )),
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {grupo.itens.map(({ item, indice }) => (
                            <tr key={indice}>
                              <td className="pdv-col-texto pdv-precos-modelo" data-rotulo="Modelo">
                                <input
                                  ref={(elemento) => {
                                    if (elemento && indiceNovoModelo === indice) {
                                      elemento.scrollIntoView({ behavior: "smooth", block: "center" })
                                      elemento.focus({ preventScroll: true })
                                      setIndiceNovoModelo(-1)
                                    }
                                  }}
                                  value={item.nome}
                                  disabled={!podeEditar}
                                  placeholder="Nome do novo modelo"
                                  aria-label="Modelo"
                                  onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, nome: event.target.value } : linha))}
                                />
                              </td>
                              <td className="pdv-col-texto pdv-precos-tipo" data-rotulo="Tipo">
                                <select
                                  value={item.tipo || "iphone"}
                                  disabled={!podeEditar}
                                  aria-label="Tipo"
                                  onChange={(event) => {
                                    setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, tipo: event.target.value } : linha))
                                    if (indice === novoIndice) {
                                      setSecoesAbertas((atual) =>
                                        atual.includes(event.target.value) ? atual : [...atual, event.target.value],
                                      )
                                      setGruposAbertos((atual) =>
                                        atual.includes(`${event.target.value}:__novo`)
                                          ? atual
                                          : [...atual, `${event.target.value}:__novo`],
                                      )
                                    }
                                  }}
                                >
                                  <option value="iphone">iPhone</option>
                                  <option value="macbook">MacBook</option>
                                  <option value="ipad">iPad</option>
                                  <option value="watch">Apple Watch</option>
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
                              {colunasDesconto.flatMap((coluna) => {
                                const valoresLinha =
                                  config.descontosPorLinha[linhaDesconto.chave] ?? descontosPadraoLinha(config)
                                return coluna.rotulos.map((rotulo, indiceEstado) => {
                                  const valor =
                                    coluna.campo === "faceId" || coluna.campo === "semCaixa"
                                      ? valoresLinha[coluna.campo]
                                      : valoresLinha[coluna.campo][indiceEstado] ?? 0
                                  return (
                                    <td
                                      key={`${coluna.campo}-${rotulo}`}
                                      className="pdv-col-num pdv-precos-desconto"
                                      data-rotulo={`${coluna.titulo}: ${rotulo} (R$)`}
                                    >
                                      <input
                                        value={valor || 0}
                                        disabled={!podeEditar || (ehNovo && !nomeNovo)}
                                        inputMode="decimal"
                                        aria-label={`Desconto ${coluna.titulo} ${rotulo} da linha ${linhaDesconto.nome} em reais`}
                                        title="Desconto da linha inteira"
                                        onChange={(event) =>
                                          atualizarDesconto(
                                            linhaDesconto.chave,
                                            coluna.campo,
                                            indiceEstado,
                                            coluna.rotulos,
                                            Number(event.target.value.replace(",", ".")) || 0,
                                          )
                                        }
                                      />
                                    </td>
                                  )
                                })
                              })}
                              <td className="pdv-col-num pdv-precos-remover">
                                <button type="button" className="pdv-prod-off" disabled={!podeEditar} aria-label="Remover" onClick={() => removerModelo(indice)}>
                                  <Ban size={15} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {ehNovo && !nomeNovo ? (
                      <p className="pdv-bi-nota">Digite o nome do modelo para liberar as colunas de desconto da linha dele.</p>
                    ) : (
                      <p className="pdv-bi-nota">
                        Descontos em R$ da linha {linhaDesconto.nome}, nas colunas ao lado do preço: editar em
                        qualquer modelo vale para a linha inteira. Bateria abaixo de 85% desconta o valor da faixa;
                        16 Pro Max e 17 Pro Max também descontam na faixa de 85% a 89%.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            )
          })}
          </>
          ) : null}
        </section>
        )
      })}

      <section className="pdv-bi-card">
        <h2>O que a loja pega na troca</h2>
        <p className="pdv-bi-nota">Por padrão vem tudo ligado. Tire o que a loja não pega: vale igual na calculadora interna e no link do cliente.</p>
        <div className="pdv-bi-chips">
          {TIPOS_TROCA.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!podeEditar}
              className={config.tiposAtivos[item.id] ? "on" : ""}
              aria-pressed={config.tiposAtivos[item.id]}
              onClick={() => setConfig({
                ...config,
                tiposAtivos: { ...config.tiposAtivos, [item.id]: !config.tiposAtivos[item.id] },
                androidAtivo: item.id === "android" ? !config.tiposAtivos.android : config.androidAtivo,
              })}
            >
              {item.nome}
            </button>
          ))}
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
        <h2>Validade da avaliação</h2>
        <p className="pdv-bi-nota">
          Tempo que a proposta vale para o cliente, no sistema, no link público e no PDF. O padrão é 1 semana (7 dias).
        </p>
        <div className="pdv-bi-chips">
          {[3, 7, 15, 30].map((dias) => (
            <button
              key={dias}
              type="button"
              disabled={!podeEditar}
              className={config.validadeDias === dias ? "on" : ""}
              onClick={() => setConfig({ ...config, validadeDias: dias })}
            >
              {dias === 7 ? "1 semana (7 dias)" : `${dias} dias`}
            </button>
          ))}
        </div>
        <div className="pdv-up-regras">
          <label>
            Outro prazo (dias)
            <span>
              <input
                value={config.validadeDias}
                disabled={!podeEditar}
                inputMode="numeric"
                min={1}
                max={90}
                onChange={(event) =>
                  setConfig({ ...config, validadeDias: Math.min(90, Math.max(1, Number(event.target.value) || 7)) })
                }
              />
            </span>
          </label>
        </div>
      </section>

      <section className="pdv-bi-card">
        <h2>Como a loja trabalha</h2>
        <p className="pdv-bi-nota">Desconto por defeito sempre em R$ por peça/reparo, nunca em %.</p>
        <div className="pdv-up-estado">
          <b>Margem de negociação</b>
          <div className="pdv-bi-chips">
            <button type="button" disabled={!podeEditar} className={config.mostrarMargem ? "on" : ""} onClick={() => setConfig({ ...config, mostrarMargem: true, margemOptIn: true })}>Mostrar margem no sistema</button>
            <button type="button" disabled={!podeEditar} className={!config.mostrarMargem ? "on" : ""} onClick={() => setConfig({ ...config, mostrarMargem: false, margemOptIn: true })}>Esconder margem (padrão)</button>
          </div>
          <p className="pdv-bi-nota">A margem nunca aparece para o cliente no link público nem no PDF da proposta.</p>
        </div>
        <div className="pdv-up-regras">
          <Regra rotulo="Bônus com caixa" valor={config.bonusAcessorios} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, bonusAcessorios: valor })} />
          <Regra rotulo="Desconto máximo" valor={config.descontoMaximo} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, descontoMaximo: valor })} />
          <Regra rotulo="Margem de negociação" valor={config.margemNegociacao} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, margemNegociacao: valor })} />
        </div>
        <p className="pdv-bi-nota">O valor final sempre arredonda para múltiplo de R$ 5.</p>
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
