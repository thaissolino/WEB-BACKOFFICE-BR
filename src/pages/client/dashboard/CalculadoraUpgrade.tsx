import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { createPortal } from "react-dom"
import {
  arredondar5,
  brl,
  calcularTroca,
  catalogoDaTroca,
  parcelaComTaxa,
  precoDoModelo,
  rotuloGb,
  type OpcaoEstado,
  type TipoTroca,
} from "./upgrade/calculo"
import {
  lerUpgrade,
  linkPublico,
  listarLaudos,
  salvarAvaliacao,
  upgradeEmCache,
  type LaudoUpgrade,
  type ResultadoAvaliacao,
} from "./upgrade/guardar"
import { baixarPdfProposta } from "./upgrade/pdf"
import "./upgrade-publico.css"

const ETAPAS = ["tipo", "modelo", "capacidade", "estado1", "estado2", "estado3", "caixa", "cliente", "resultado"] as const

function telefoneValido(valor: string) {
  return valor.replace(/\D/g, "").length >= 10
}

function numeroBR(valor: string) {
  return Number(String(valor).replace(/\./g, "").replace(",", ".")) || 0
}

export default function CalculadoraUpgrade() {
  const navigate = useNavigate()
  const [servidor, setServidor] = useState(() => upgradeEmCache())
  const [carregando, setCarregando] = useState(true)
  const [aba, setAba] = useState<"calculadora" | "laudos">("calculadora")
  const [etapa, setEtapa] = useState(0)
  const [modo, setModo] = useState<TipoTroca>("iphone")
  const [chave, setChave] = useState("")
  const [gb, setGb] = useState(0)
  const [precoManual, setPrecoManual] = useState("")
  // Perguntas de problema são todas obrigatórias: começam sem resposta.
  const [idxTela, setIdxTela] = useState(-1)
  const [idxBateria, setIdxBateria] = useState(-1)
  const [bateriaPct, setBateriaPct] = useState("")
  const [idxCarcaca, setIdxCarcaca] = useState(-1)
  const [idxFunc, setIdxFunc] = useState(-1)
  const [idxPeca, setIdxPeca] = useState(-1)
  const [imei, setImei] = useState("")
  const [bloqueado, setBloqueado] = useState<boolean | null>(null)
  const [faceId, setFaceId] = useState<boolean | null>(null)
  const [comCaixa, setComCaixa] = useState<boolean | null>(null)
  const [cliente, setCliente] = useState("")
  const [telefone, setTelefone] = useState("")
  const [querNovo, setQuerNovo] = useState(false)
  const [nomeNovo, setNomeNovo] = useState("")
  const [precoNovo, setPrecoNovo] = useState("")
  const [parcelas, setParcelas] = useState(12)
  const [erro, setErro] = useState("")
  const [laudos, setLaudos] = useState<LaudoUpgrade[]>([])
  const [resultado, setResultado] = useState<ResultadoAvaliacao | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [popupAberto, setPopupAberto] = useState(false)
  const [mostrarLink, setMostrarLink] = useState(false)

  const config = servidor.config
  const precos = servidor.precos

  useEffect(() => {
    let vivo = true
    lerUpgrade()
      .then((dados) => {
        if (vivo) setServidor(dados)
      })
      .catch(() => {
        if (vivo) setErro("Não consegui falar com o servidor. Mostrando a última tabela guardada neste aparelho.")
      })
      .finally(() => {
        if (vivo) setCarregando(false)
      })
    listarLaudos()
      .then((lista) => {
        if (vivo) setLaudos(lista)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [])

  const catalogo = catalogoDaTroca(modo)
  const modelo = catalogo.flatMap((grupo) => grupo.modelos).find((item) => item.chave === chave) || null
  const cadastrado = modelo && gb ? precoDoModelo(precos, modelo.chave, gb) : null

  const aparelho = useMemo(() => {
    if (!modelo || !gb) return null
    const base = cadastrado ? cadastrado.precoBase : numeroBR(precoManual)
    return { nome: `${modelo.nome} ${rotuloGb(gb)}`, precoBase: base }
  }, [modelo, gb, cadastrado, precoManual])

  const calculo =
    aparelho && idxTela >= 0 && idxBateria >= 0 && idxCarcaca >= 0 && idxFunc >= 0 && idxPeca >= 0
      ? calcularTroca({
          precoBase: aparelho.precoBase,
          tela: config.opcoesTela[idxTela],
          bateria: config.opcoesBateria[idxBateria],
          carcaca: config.opcoesCarcaca[idxCarcaca],
          funcionamento: config.opcoesFuncionamento[idxFunc],
          peca: config.opcoesPecaTrocada[idxPeca],
          comAcessorios: comCaixa === true,
          bonusAcessorios: config.bonusAcessorios,
          descontoMaximo: config.descontoMaximo,
          modoDesconto: config.modoDesconto,
          bloqueado: bloqueado === true,
        })
      : null
  const valor = resultado?.valorTroca ?? calculo?.valorTroca ?? 0
  const margem = config.margemNegociacao
  const minimo = arredondar5(valor * (1 - margem))
  const maximo = arredondar5(valor * (1 + margem))
  const precoDesejado = numeroBR(precoNovo)
  const diferenca = precoDesejado - valor
  const taxaEscolhida = config.taxas.find((item) => item.parcelas === parcelas) || config.taxas[config.taxas.length - 1]
  const parcela = querNovo && taxaEscolhida ? parcelaComTaxa(Math.max(0, diferenca), taxaEscolhida.parcelas, taxaEscolhida.taxa) : null

  function seguir() {
    setErro("")
    if (ETAPAS[etapa] === "modelo" && !modelo) {
      setErro("Escolha o modelo.")
      return
    }
    if (ETAPAS[etapa] === "capacidade" && !aparelho?.precoBase) {
      setErro("Escolha a capacidade e um valor base.")
      return
    }
    if (ETAPAS[etapa] === "estado1" && (bloqueado === null || faceId === null)) {
      setErro("Responda se está bloqueado e se o Face ID / biometria funciona.")
      return
    }
    if (ETAPAS[etapa] === "estado2" && (idxTela < 0 || bateriaPct.trim() === "" || idxBateria < 0)) {
      setErro("Responda tela, saúde da bateria e bateria — é com elas que sai o resultado.")
      return
    }
    if (ETAPAS[etapa] === "estado3" && (idxCarcaca < 0 || idxFunc < 0 || idxPeca < 0)) {
      setErro("Responda carcaça, funcionamento e peça trocada — é com elas que sai o resultado.")
      return
    }
    if (ETAPAS[etapa] === "caixa" && comCaixa === null) {
      setErro("Informe se acompanha caixa e acessórios.")
      return
    }
    setEtapa((atual) => Math.min(atual + 1, ETAPAS.length - 1))
  }

  async function gravar() {
    setErro("")
    if (!cliente.trim()) return setErro("Informe o nome do cliente.")
    if (!telefoneValido(telefone)) return setErro("Informe o telefone com DDD.")
    if (!aparelho) return setErro("Escolha o aparelho.")
    try {
      const salvo = await salvarAvaliacao({
        aparelho: aparelho.nome,
        precoBase: cadastrado ? undefined : aparelho.precoBase,
        tela: idxTela,
        bateria: idxBateria,
        bateriaPct: Math.min(100, Math.max(0, Math.round(numeroBR(bateriaPct)))),
        carcaca: idxCarcaca,
        funcionamento: idxFunc,
        peca: idxPeca,
        comCaixa: comCaixa === true,
        bloqueado: bloqueado === true,
        faceId: faceId === true,
        clienteNome: cliente.trim(),
        clienteTelefone: telefone,
        desejado: querNovo ? nomeNovo : undefined,
        precoDesejado: querNovo ? precoDesejado : undefined,
      })
      setResultado(salvo)
      setEtapa(ETAPAS.length - 1)
      listarLaudos().then(setLaudos).catch(() => undefined)
    } catch {
      setErro("Não consegui salvar a avaliação no servidor. Confira a conexão e tente de novo.")
    }
  }

  function novo() {
    setEtapa(0)
    setChave("")
    setGb(0)
    setPrecoManual("")
    setIdxTela(-1)
    setIdxBateria(-1)
    setBateriaPct("")
    setIdxCarcaca(-1)
    setIdxFunc(-1)
    setIdxPeca(-1)
    setImei("")
    setBloqueado(null)
    setFaceId(null)
    setComCaixa(null)
    setCliente("")
    setTelefone("")
    setResultado(null)
    setErro("")
  }

  const link = linkPublico(servidor.publicToken)
  const validadeTexto = resultado
    ? new Date(resultado.validoAte).toLocaleDateString("pt-BR")
    : new Date(Date.now() + config.validadeDias * 86400000).toLocaleDateString("pt-BR")
  const textoWhats = encodeURIComponent(
    [
      "Avaliação de troca",
      "",
      `Aparelho: ${aparelho?.nome || "—"}`,
      bloqueado ? "Aparelho bloqueado: a loja não pega na troca." : `Valor de troca: ${brl(valor)}`,
      `Proposta válida até ${validadeTexto}, sujeita à conferência na loja.`,
      cliente ? `Cliente: ${cliente}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  )
  const numeroWhats = telefone.replace(/\D/g, "")

  const tipos: Array<[TipoTroca, string, string]> = [
    ["iphone", "iPhone", "Do 11 ao 17"],
    ["macbook", "MacBook", "Air e Pro"],
    ["ipad", "iPad", "iPad, Air, Pro e mini"],
    ...(config.androidAtivo ? [["android", "Android", "Samsung, Xiaomi, Motorola"] as [TipoTroca, string, string]] : []),
  ]

  return (
    <div className="pdv-up pdv-upgrade pdv-cad-page pdv-cli-page pdv-padrao-lista up-interna">
      <div className="pdv-cad-actions">
        <button type="button" className={aba === "calculadora" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("calculadora")}>Calculadora</button>
        <button type="button" className={aba === "laudos" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("laudos")}>Avaliações realizadas</button>
        <button type="button" className="pdv-cad-btn" onClick={() => navigate("/client/ferramentas/precos")}>Preços</button>
      </div>

      {aba === "laudos" ? (
        <section className="pdv-bi-card">
          <h2>Avaliações dos últimos 30 dias</h2>
          {laudos.length === 0 ? <p className="pdv-bi-vazio">Nenhuma avaliação salva no servidor ainda.</p> : (
            <div className="pdv-cad-table-wrap">
              <table className="pdv-cad-table">
                <thead>
                  <tr>
                    <th className="pdv-col-texto">Cliente</th>
                    <th className="pdv-col-texto">Aparelho</th>
                    <th className="pdv-col-num">Valor</th>
                    <th className="pdv-col-num">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {laudos.map((item) => (
                    <tr key={item.id}>
                      <td className="pdv-col-texto">{item.clienteNome || "—"}<small>{item.clienteTelefone}{item.origem === "publico" ? " · pelo link" : ""}</small></td>
                      <td className="pdv-col-texto">{item.aparelho}</td>
                      <td className="pdv-col-num">{brl(item.valorTroca)}</td>
                      <td className="pdv-col-num">{new Date(item.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="pdv-bi-card up-interna-inicio">
          <h1>Quanto pagamos no aparelho do cliente na troca?</h1>
          <p className="pdv-bi-nota">Escolha um caminho{carregando ? " · carregando tabela…" : ""}.</p>
          <div className="up-interna-caminhos">
            <button type="button" className="up-interna-caminho" onClick={() => { novo(); setPopupAberto(true) }}>
              Avaliar aparelho agora
              <small>O cliente está na loja: passo a passo na tela</small>
            </button>
            <button type="button" className="up-interna-caminho" onClick={() => setMostrarLink((atual) => !atual)}>
              Enviar link ao cliente
              <small>Ele simula sozinho pelo celular dele</small>
            </button>
          </div>
          {mostrarLink && link ? (
            <div className="up-interna-link">
              <p className="pdv-bi-nota">Envie para o cliente: ele recebe com o nome e a foto da marca escolhida em Preços, responde as perguntas e vê quanto a loja paga no aparelho dele, sem ver a tabela nem a margem. Nada é enviado automaticamente.</p>
              <div className="pdv-cad-actions">
                <button
                  type="button"
                  className="pdv-cad-btn"
                  onClick={() => {
                    navigator.clipboard?.writeText(link).catch(() => undefined)
                    setCopiado(true)
                  }}
                >
                  {copiado ? "Link copiado" : "Copiar link"}
                </button>
                <a className="pdv-cad-btn" href={`https://wa.me/?text=${encodeURIComponent(`Simule quanto pagamos no seu aparelho na troca: ${link}`)}`} target="_blank" rel="noreferrer">
                  Enviar no WhatsApp
                </a>
              </div>
              <p className="pdv-bi-nota" style={{ wordBreak: "break-all" }}>{link}</p>
            </div>
          ) : null}
          <p className="pdv-bi-nota">Tabela única de todas as lojas, guardada no servidor. A avaliação fica salva por 30 dias e a proposta vale {config.validadeDias} dias.</p>
        </section>
      )}

      {popupAberto ? createPortal(
        <div className="up-popup-fundo up-interna" role="dialog" aria-modal="true" aria-label="Avaliar aparelho na troca" onClick={() => setPopupAberto(false)}>
          <section className="up-popup" onClick={(event) => event.stopPropagation()}>
            <div className="up-popup-topo">
              <p className="pdv-up-passo">Passo {etapa + 1} de {ETAPAS.length}</p>
              <button type="button" className="up-popup-fechar" aria-label="Fechar" onClick={() => setPopupAberto(false)}>×</button>
            </div>
            <div className="pdv-bi-trilho"><i style={{ width: `${((etapa + 1) / ETAPAS.length) * 100}%` }} /></div>
            <div className="up-popup-corpo">
              {ETAPAS[etapa] === "tipo" ? (
                <>
                  <h2>O que o cliente trouxe?</h2>
                  <p className="pdv-bi-nota">Na troca a loja pega iPhone, MacBook e iPad{config.androidAtivo ? " e Android" : ""}.</p>
                  <div className="up-publico-chips up-interna-tipos">
                    {tipos.map(([id, nome, texto]) => (
                      <button key={id} type="button" className={modo === id ? "on" : ""} onClick={() => { setModo(id); setChave(""); setGb(0); setPrecoManual(""); setErro(""); setEtapa(1) }}>
                        {nome}
                        <small>{texto}</small>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {ETAPAS[etapa] === "modelo" ? (
                <>
                  <h2>{modo === "macbook" ? "Qual MacBook?" : modo === "ipad" ? "Qual iPad?" : modo === "android" ? "Qual Android?" : "Qual iPhone?"}</h2>
                  {catalogo.map((grupo) => (
                    <div key={grupo.geracao}>
                      <p className="up-publico-grupo">{grupo.geracao}</p>
                      <div className="up-publico-chips up-interna-tipos">
                        {grupo.modelos.map((item) => (
                          <button
                            key={item.chave}
                            type="button"
                            className={chave === item.chave ? "on" : ""}
                            onClick={() => { setChave(item.chave); setGb(0); setPrecoManual(""); setErro(""); setEtapa(2) }}
                          >
                            {item.nome.replace(/^iPhone /, "")}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              ) : null}

              {ETAPAS[etapa] === "capacidade" ? (
                <>
                  <h2>Qual a capacidade do {modelo?.nome || "aparelho"}?</h2>
                  <div className="up-publico-chips up-interna-tipos">
                    {(modelo?.gbs || []).map((capacidade) => {
                      const preco = modelo ? precoDoModelo(precos, modelo.chave, capacidade) : null
                      return (
                        <button
                          key={capacidade}
                          type="button"
                          className={gb === capacidade ? "on" : ""}
                          onClick={() => {
                            setGb(capacidade)
                            setPrecoManual("")
                            setErro("")
                            if (preco) setEtapa(3)
                          }}
                        >
                          {rotuloGb(capacidade)}
                          <small>{preco ? brl(preco.precoBase) : "sem preço"}</small>
                        </button>
                      )
                    })}
                  </div>
                  {modelo && gb && !cadastrado ? (
                    <label className="up-publico-campo">
                      Valor base deste laudo
                      <input value={precoManual} inputMode="decimal" onChange={(event) => setPrecoManual(event.target.value)} placeholder="0,00" />
                    </label>
                  ) : null}
                </>
              ) : null}

              {ETAPAS[etapa] === "estado1" ? (
                <>
                  <h2>Como está o aparelho?</h2>
                  <p className="pdv-bi-nota">Poucas perguntas por tela — todas obrigatórias.</p>
                  <label className="up-publico-campo">
                    IMEI / número de série
                    <input value={imei} inputMode="numeric" onChange={(event) => setImei(event.target.value)} placeholder="Confira no aparelho" />
                  </label>
                  <SimNao titulo="Está bloqueado (iCloud / operadora)?" valor={bloqueado} onEscolher={setBloqueado} />
                  <SimNao titulo="Face ID / biometria funciona?" valor={faceId} onEscolher={setFaceId} />
                </>
              ) : null}

              {ETAPAS[etapa] === "estado2" ? (
                <>
                  <h2>Tela e bateria</h2>
                  <Estado titulo="Tela" opcoes={config.opcoesTela} indice={idxTela} modo={config.modoDesconto} onEscolher={setIdxTela} />
                  <label className="up-publico-campo">
                    Saúde da bateria (% exata)
                    <input value={bateriaPct} inputMode="numeric" onChange={(event) => setBateriaPct(event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Ex.: 87" />
                  </label>
                  <Estado titulo="Bateria" opcoes={config.opcoesBateria} indice={idxBateria} modo={config.modoDesconto} onEscolher={setIdxBateria} />
                </>
              ) : null}

              {ETAPAS[etapa] === "estado3" ? (
                <>
                  <h2>Carcaça e funcionamento</h2>
                  <Estado titulo="Carcaça" opcoes={config.opcoesCarcaca} indice={idxCarcaca} modo={config.modoDesconto} onEscolher={setIdxCarcaca} />
                  <Estado titulo="Funcionamento" opcoes={config.opcoesFuncionamento} indice={idxFunc} modo={config.modoDesconto} onEscolher={setIdxFunc} />
                  <Estado titulo="Peça trocada" opcoes={config.opcoesPecaTrocada} indice={idxPeca} modo={config.modoDesconto} onEscolher={setIdxPeca} />
                </>
              ) : null}

              {ETAPAS[etapa] === "caixa" ? (
                <>
                  <h2>Acompanha caixa, nota e acessórios originais?</h2>
                  <div className="up-publico-chips up-interna-tipos">
                    <button type="button" className={comCaixa === true ? "on" : ""} onClick={() => { setComCaixa(true); setErro(""); setEtapa((atual) => atual + 1) }}>Sim</button>
                    <button type="button" className={comCaixa === false ? "on" : ""} onClick={() => { setComCaixa(false); setErro(""); setEtapa((atual) => atual + 1) }}>Não</button>
                  </div>
                  <p className="pdv-bi-nota">Com caixa e acessórios soma {Math.round(config.bonusAcessorios * 100)}%.</p>
                </>
              ) : null}

              {ETAPAS[etapa] === "cliente" ? (
                <>
                  <h2>Para quem é a avaliação?</h2>
                  <label className="up-publico-campo">Nome<input value={cliente} onChange={(event) => setCliente(event.target.value)} /></label>
                  <label className="up-publico-campo">Telefone<input value={telefone} inputMode="tel" onChange={(event) => setTelefone(event.target.value)} placeholder="(27) 99999-9999" /></label>
                  <label className="pdv-up-check">
                    <input type="checkbox" checked={querNovo} onChange={(event) => setQuerNovo(event.target.checked)} />
                    Cliente já quer trocar por um aparelho específico
                  </label>
                  {querNovo ? (
                    <>
                      <label className="up-publico-campo">Aparelho desejado<input value={nomeNovo} onChange={(event) => setNomeNovo(event.target.value)} /></label>
                      <label className="up-publico-campo">Preço do desejado<input value={precoNovo} inputMode="decimal" onChange={(event) => setPrecoNovo(event.target.value)} /></label>
                      <div className="up-publico-chips">
                        {config.taxas.map((item) => (
                          <button key={item.parcelas} type="button" className={parcelas === item.parcelas ? "on" : ""} onClick={() => setParcelas(item.parcelas)}>
                            {item.parcelas}x
                            <small>taxa {String(item.taxa).replace(".", ",")}%</small>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                </>
              ) : null}

              {ETAPAS[etapa] === "resultado" ? (
                <div className="up-publico-resultado">
                  <p>{aparelho?.nome || "Aparelho"}</p>
                  {bloqueado ? (
                    <strong>Aparelho bloqueado — a loja não pega na troca.</strong>
                  ) : (
                    <strong>{brl(valor)}</strong>
                  )}
                  {!bloqueado && (config.mostrarMargem || servidor.podeEditar) ? (
                    <span>Margem de negociação: {brl(minimo)} a {brl(maximo)}</span>
                  ) : null}
                  <span>Proposta válida até {validadeTexto}, sujeita à conferência na loja.</span>
                  {querNovo && precoDesejado > 0 && !bloqueado ? (
                    <span>{nomeNovo || "Aparelho desejado"}: {diferenca >= 0 ? `diferença ${brl(diferenca)}` : `crédito ${brl(Math.abs(diferenca))}`}{parcela ? ` · ${parcela.parcelas}x de ${brl(parcela.valorParcela)}` : ""}</span>
                  ) : null}
                  {calculo?.descontos.map((item) => (
                    <small key={item.criterio}>
                      {item.criterio}: {item.item.label} (−{config.modoDesconto === "valor" ? brl(item.item.valor || 0) : `${Math.round(item.item.desconto * 100)}%`})
                    </small>
                  ))}
                  <div className="pdv-cad-actions">
                    <a className="pdv-cad-btn" href={`https://wa.me/${numeroWhats ? `55${numeroWhats}` : ""}?text=${textoWhats}`} target="_blank" rel="noreferrer">WhatsApp</a>
                    <button
                      type="button"
                      className="pdv-cad-btn"
                      onClick={() =>
                        baixarPdfProposta({
                          lojaNome: servidor.lojaNome,
                          clienteNome: cliente,
                          aparelho: aparelho?.nome || "",
                          valorTroca: valor,
                          validoAte: resultado?.validoAte || new Date(Date.now() + config.validadeDias * 86400000).toISOString(),
                          criterios: (calculo?.descontos || []).map((item) => ({ criterio: item.criterio, label: item.item.label })),
                          desejado: querNovo ? nomeNovo : undefined,
                          diferenca: querNovo ? diferenca : undefined,
                          parcela: parcela ? `Parcela: ${parcela.parcelas}x de ${brl(parcela.valorParcela)}` : undefined,
                        })
                      }
                    >
                      Baixar PDF da proposta
                    </button>
                    <button type="button" className="pdv-cad-btn" onClick={novo}>Nova avaliação</button>
                    <button type="button" className="pdv-cad-btn" onClick={() => setPopupAberto(false)}>Concluir</button>
                  </div>
                </div>
              ) : null}

              {erro ? <p className="pdv-up-erro">{erro}</p> : null}
            </div>
            <div className="up-popup-rodape">
              {aparelho && ETAPAS[etapa] !== "resultado" ? <p className="pdv-up-agora">{aparelho.nome} · {brl(valor || aparelho.precoBase)}</p> : null}
              <div className="pdv-cad-actions">
                {etapa > 0 && ETAPAS[etapa] !== "resultado" ? (
                  <button type="button" className="pdv-cad-btn" onClick={() => { setErro(""); setEtapa((atual) => Math.max(0, atual - 1)) }}>Voltar</button>
                ) : null}
                {ETAPAS[etapa] === "cliente" ? (
                  <button type="button" className="pdv-up-seguir" onClick={gravar}>Salvar e ver resultado</button>
                ) : ETAPAS[etapa] !== "tipo" && ETAPAS[etapa] !== "resultado" ? (
                  <button type="button" className="pdv-up-seguir" onClick={seguir}>Continuar</button>
                ) : null}
              </div>
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}

function SimNao({ titulo, valor, onEscolher }: { titulo: string; valor: boolean | null; onEscolher: (valor: boolean) => void }) {
  return (
    <div className="up-publico-pergunta">
      <b>{titulo}</b>
      <div className="up-publico-chips">
        <button type="button" className={valor === true ? "on" : ""} onClick={() => onEscolher(true)}>Sim</button>
        <button type="button" className={valor === false ? "on" : ""} onClick={() => onEscolher(false)}>Não</button>
      </div>
    </div>
  )
}

function Estado({
  titulo,
  opcoes,
  indice,
  modo,
  onEscolher,
}: {
  titulo: string
  opcoes: OpcaoEstado[]
  indice: number
  modo: "percentual" | "valor"
  onEscolher: (indice: number) => void
}) {
  return (
    <div className="up-publico-pergunta">
      <b>{titulo}</b>
      <div className="up-publico-chips">
        {opcoes.map((opcao, item) => (
          <button key={opcao.label} type="button" className={indice === item ? "on" : ""} onClick={() => onEscolher(item)}>
            {opcao.label}
            {modo === "valor"
              ? (opcao.valor || 0) > 0
                ? <small>−{brl(opcao.valor || 0)}</small>
                : null
              : opcao.desconto > 0
                ? <small>−{Math.round(opcao.desconto * 100)}%</small>
                : null}
          </button>
        ))}
      </div>
    </div>
  )
}
