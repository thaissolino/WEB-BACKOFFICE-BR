import { useEffect, useMemo, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { createPortal } from "react-dom"
import { Search } from "lucide-react"
import {
  arredondar5,
  brl,
  calcularTroca,
  catalogoDaTroca,
  classeResumoUpgrade,
  configDaLinha,
  GRUPOS_PERGUNTAS_SIMPLES,
  PERGUNTAS_SIMPLES,
  parcelaComTaxa,
  imeiCom15Digitos,
  perguntasDoTipo,
  precoDoModelo,
  rotuloGb,
  rotuloVariante,
  TIPOS_TROCA,
  type AvaliacaoConfig,
  type OpcaoEstado,
  type PerguntaSimples,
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
import FotosAparelho from "./upgrade/FotosAparelho"
import "./upgrade-publico.css"

const ETAPAS = ["tipo", "modelo", "capacidade", "bloqueado", "defeitos1", "defeitos2", "defeitos3", "defeitos4", "defeitos5", "defeitos6", "fotos", "cliente", "resultado"] as const
type Etapa = (typeof ETAPAS)[number]

function telefoneValido(valor: string) {
  return valor.replace(/\D/g, "").length >= 10
}

function numeroBR(valor: string) {
  return Number(String(valor).replace(/\./g, "").replace(",", ".")) || 0
}

function respostasDoLaudo(laudo: Record<string, unknown>) {
  const respostas = laudo?.respostas
  return respostas && typeof respostas === "object" ? (respostas as Record<string, unknown>) : null
}

function rotuloOpcao(opcoes: OpcaoEstado[], indice: unknown) {
  const posicao = Number(indice)
  if (!Number.isInteger(posicao) || posicao < 0) return ""
  return opcoes[posicao]?.label || ""
}

/** O que o cliente preencheu na avaliação: defeitos, estado e o restante. */
function linhasDoLaudo(item: LaudoUpgrade, config: AvaliacaoConfig): Array<[string, string]> {
  const respostas = respostasDoLaudo(item.laudo)
  if (!respostas) return []
  const linhas: Array<[string, string]> = []
  const imei = String(respostas.imei || "").replace(/\D/g, "")
  if (imei) linhas.push(["IMEI", imei])
  if (typeof respostas.bloqueado === "boolean") linhas.push(["Bloqueado", respostas.bloqueado ? "Sim" : "Não"])
  if (typeof respostas.faceId === "boolean") linhas.push(["Face ID / biometria", respostas.faceId ? "Funciona" : "Não funciona"])
  const tela = rotuloOpcao(config.opcoesTela, respostas.tela)
  if (tela) linhas.push(["Tela", tela])
  for (const pergunta of PERGUNTAS_SIMPLES) {
    if (typeof respostas[pergunta.id] === "boolean") {
      linhas.push([pergunta.nome, respostas[pergunta.id] ? "Com defeito" : "Sem defeito"])
    }
  }
  const bateria = rotuloOpcao(config.opcoesBateria, respostas.bateria)
  if (bateria) {
    const pct = Number(respostas.bateriaPct)
    linhas.push(["Bateria", pct > 0 ? `${bateria} · ${pct}%` : bateria])
  }
  const carcaca = rotuloOpcao(config.opcoesCarcaca, respostas.carcaca)
  if (carcaca) linhas.push(["Carcaça", carcaca])
  const peca = rotuloOpcao(config.opcoesPecaTrocada, respostas.peca)
  if (peca) linhas.push(["Peça não genuína", peca])
  if (typeof respostas.comCaixa === "boolean") linhas.push(["Acessórios", respostas.comCaixa ? "Acompanha" : "Não acompanha"])
  const desejado = String(respostas.desejado || "").trim()
  if (desejado) linhas.push(["Aparelho desejado", desejado])
  const precoDesejado = Number(respostas.precoDesejado)
  if (precoDesejado > 0) linhas.push(["Preço do desejado", brl(precoDesejado)])
  return linhas
}

function valorEstimadoDoLaudo(item: LaudoUpgrade, precos: { nome: string; precoBase: number }[]) {
  const calculo = item.laudo?.calculo
  if (calculo && typeof calculo === "object") {
    const base = Number((calculo as { precoBase?: unknown }).precoBase)
    if (base > 0) return base
  }
  const respostas = respostasDoLaudo(item.laudo)
  const nome = String(respostas?.aparelho || item.aparelho || "").trim().toLowerCase()
  const daTabela = precos.find((modelo) => modelo.nome.trim().toLowerCase() === nome)
  return Number(daTabela?.precoBase) || 0
}

function descontosDoLaudo(laudo: Record<string, unknown>) {
  const calculo = laudo?.calculo
  if (!calculo || typeof calculo !== "object") return []
  const lista = (calculo as { descontos?: unknown }).descontos
  if (!Array.isArray(lista)) return []
  return lista
    .map((item) => {
      if (!item || typeof item !== "object") return null
      const linha = item as { criterio?: unknown; label?: unknown; valor?: unknown }
      const criterio = String(linha.criterio || "").trim()
      const label = String(linha.label || "").trim()
      const valor = Number(linha.valor) || 0
      if (!criterio) return null
      return { criterio, label, valor }
    })
    .filter((item): item is { criterio: string; label: string; valor: number } => item !== null)
}

export default function CalculadoraUpgrade() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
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
  const [idxCarcaca, setIdxCarcaca] = useState(-1)
  const [idxPeca, setIdxPeca] = useState(-1)
  const [bloqueado, setBloqueado] = useState<boolean | null>(null)
  const [imei, setImei] = useState("")
  const [faceId, setFaceId] = useState<boolean | null>(null)
  const [simples, setSimples] = useState<Partial<Record<PerguntaSimples, boolean | null>>>({})
  const [comCaixa, setComCaixa] = useState<boolean | null>(null)
  const [fotos, setFotos] = useState<string[]>([])
  const [fotoAberta, setFotoAberta] = useState("")
  const [cliente, setCliente] = useState("")
  const [telefone, setTelefone] = useState("")
  const [querNovo, setQuerNovo] = useState(false)
  const [nomeNovo, setNomeNovo] = useState("")
  const [precoNovo, setPrecoNovo] = useState("")
  const [parcelas, setParcelas] = useState(12)
  const [erro, setErro] = useState("")
  const [laudos, setLaudos] = useState<LaudoUpgrade[]>([])
  const [laudoAberto, setLaudoAberto] = useState<LaudoUpgrade | null>(null)
  const [resultado, setResultado] = useState<ResultadoAvaliacao | null>(null)
  // Ao abrir (card de Ferramentas ou rota direta), a primeira tela é a de
  // escolha de caminho dentro do popup; o passo a passo só abre ao tocar
  // em "Avaliar aparelho agora".
  const [popupAberto, setPopupAberto] = useState(false)

  const config = servidor.config
  const precos = servidor.precos
  const perguntas = perguntasDoTipo(config, modo)
  // Pergunta desligada para o tipo some do passo a passo.
  const etapas: Etapa[] = [
    "tipo",
    "modelo",
    "capacidade",
    // Bloqueio sozinho primeiro; depois 2 a 4 perguntas por tela, sem scroll.
    ...(perguntas.bloqueado || perguntas.imei ? (["bloqueado"] as Etapa[]) : []),
    ...(perguntas.faceId || perguntas.tela ? (["defeitos1"] as Etapa[]) : []),
    ...GRUPOS_PERGUNTAS_SIMPLES.filter(
      (grupo) => grupo.ids.some((id) => perguntas[id]) || (grupo.etapa === "defeitos2" && perguntas.bateria),
    ).map((grupo) => grupo.etapa as Etapa),
    ...(perguntas.carcaca || perguntas.peca || perguntas.caixa ? (["defeitos6"] as Etapa[]) : []),
    "fotos",
    "cliente",
    "resultado",
  ]
  const etapaAtual = etapas[Math.min(etapa, etapas.length - 1)]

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

  useEffect(() => {
    if (!config.tiposAtivos[modo]) {
      const primeiro = TIPOS_TROCA.find((item) => config.tiposAtivos[item.id])
      if (primeiro) setModo(primeiro.id)
    }
  }, [config.tiposAtivos, modo])

  // Só aparece o que o lojista configurou com preço: modelo/capacidade sem
  // preço nem entra na lista (nada de opção "não pegamos").
  const temPreco = (chaveModelo: string, capacidade: number) => Boolean(precoDoModelo(precos, chaveModelo, capacidade)?.precoBase)
  const catalogo = catalogoDaTroca(modo)
    .map((grupo) => ({ ...grupo, modelos: grupo.modelos.filter((item) => item.gbs.some((capacidade) => temPreco(item.chave, capacidade))) }))
    .filter((grupo) => grupo.modelos.length)
  const modelo = catalogo.flatMap((grupo) => grupo.modelos).find((item) => item.chave === chave) || null
  const cadastrado = modelo && gb ? precoDoModelo(precos, modelo.chave, gb) : null

  const aparelho = useMemo(() => {
    if (!modelo || !gb) return null
    const base = cadastrado ? cadastrado.precoBase : numeroBR(precoManual)
    return { nome: `${modelo.nome} ${rotuloVariante(modelo.chave, gb)}`, precoBase: base }
  }, [modelo, gb, cadastrado, precoManual])

  // Descontos da linha do aparelho escolhido (ex.: linha iPhone 13);
  // linha sem desconto configurado usa o desconto geral.
  const daLinha = aparelho ? configDaLinha(config, aparelho.nome, modo) : null
  const respondeu = (ligada: boolean, indice: number) => !ligada || indice >= 0
  const calculo =
    aparelho &&
    daLinha &&
    respondeu(perguntas.tela, idxTela) &&
    respondeu(perguntas.carcaca, idxCarcaca) &&
    respondeu(perguntas.peca, idxPeca)
      ? calcularTroca({
          precoBase: aparelho.precoBase,
          // Pergunta desligada entra neutra: não desconta nada.
          tela: daLinha.opcoesTela[perguntas.tela ? idxTela : 0],
          bateria: daLinha.opcoesBateria[perguntas.bateria && idxBateria >= 0 ? idxBateria : 0],
          carcaca: daLinha.opcoesCarcaca[perguntas.carcaca ? idxCarcaca : 0],
          funcionamento: daLinha.opcoesFuncionamento[0],
          peca: daLinha.opcoesPecaTrocada[perguntas.peca ? idxPeca : 0],
          comAcessorios: perguntas.caixa && comCaixa === true,
          bonusAcessorios: perguntas.caixa ? config.bonusAcessorios : 0,
          descontoMaximo: config.descontoMaximo,
          modoDesconto: "valor",
          bloqueado: perguntas.bloqueado && bloqueado === true,
          aparelho: aparelho.nome,
          tipo: modo,
          faceId: perguntas.faceId ? faceId : null,
          descontoFaceId: perguntas.faceId ? daLinha.descontoFaceId : 0,
          descontoSemCaixa: perguntas.caixa ? daLinha.descontoSemCaixa : 0,
          respostasSimples: Object.fromEntries(
            PERGUNTAS_SIMPLES.map((item) => [item.id, perguntas[item.id] ? simples[item.id] ?? null : null]),
          ),
          descontosSimples: daLinha.descontosSimples,
        })
      : null
  const bloqueadoFinal = perguntas.bloqueado && bloqueado === true
  const valor = resultado?.valorTroca ?? calculo?.valorTroca ?? 0
  const margem = config.margemNegociacao
  const minimo = arredondar5(valor * (1 - margem))
  const maximo = arredondar5(valor * (1 + margem))
  const precoDesejado = numeroBR(precoNovo)
  const diferenca = precoDesejado - valor
  const taxaEscolhida = config.taxas.find((item) => item.parcelas === parcelas) || config.taxas[config.taxas.length - 1]
  const parcela = querNovo && taxaEscolhida ? parcelaComTaxa(Math.max(0, diferenca), taxaEscolhida.parcelas, taxaEscolhida.taxa) : null
  // Resumo das respostas no resultado, igual ao link público: defeitos e
  // estado de cada pergunta, incluindo a faixa de bateria escolhida.
  const resumo: Array<[string, string]> = [
    ...(perguntas.imei ? [["IMEI", imei.replace(/\D/g, "")] as [string, string]] : []),
    ...(perguntas.faceId ? [["Face ID / biometria", faceId ? "Funciona" : "Não funciona"] as [string, string]] : []),
    ...(perguntas.tela ? [["Tela", config.opcoesTela[idxTela]?.label || ""] as [string, string]] : []),
    ...PERGUNTAS_SIMPLES.filter((item) => perguntas[item.id]).map(
      (item) => [item.nome, simples[item.id] ? "Com defeito" : "Sem defeito"] as [string, string],
    ),
    ...(perguntas.bateria ? [["Bateria", config.opcoesBateria[idxBateria]?.label || ""] as [string, string]] : []),
    ...(perguntas.carcaca ? [["Carcaça", config.opcoesCarcaca[idxCarcaca]?.label || ""] as [string, string]] : []),
    ...(perguntas.peca ? [["Peça não genuína", config.opcoesPecaTrocada[idxPeca]?.label || ""] as [string, string]] : []),
    ...(perguntas.caixa ? [["Acessórios", comCaixa ? "Acompanha" : "Não acompanha"] as [string, string]] : []),
  ]

  function seguir() {
    setErro("")
    if (etapaAtual === "modelo" && !modelo) {
      setErro("Escolha o modelo.")
      return
    }
    if (etapaAtual === "capacidade" && !aparelho?.precoBase) {
      setErro("Escolha a capacidade e um valor base.")
      return
    }
    if (etapaAtual === "bloqueado" && perguntas.imei && !imeiCom15Digitos(imei)) {
      setErro("Informe o IMEI com 15 números.")
      return
    }
    if (etapaAtual === "bloqueado" && perguntas.bloqueado && bloqueado !== false) {
      // Bloqueado para aqui: a loja não pega, não segue para as outras telas.
      setErro(bloqueado === null ? "Responda se está bloqueado." : "Aparelho bloqueado: a loja não pega na troca.")
      return
    }
    if (etapaAtual === "defeitos1" && ((perguntas.faceId && faceId === null) || (perguntas.tela && idxTela < 0))) {
      setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
      return
    }
    const grupoAtual = GRUPOS_PERGUNTAS_SIMPLES.find((grupo) => grupo.etapa === etapaAtual)
    if (
      grupoAtual &&
      (grupoAtual.ids.some((id) => perguntas[id] && simples[id] == null) ||
        (etapaAtual === "defeitos2" && perguntas.bateria && idxBateria < 0))
    ) {
      setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
      return
    }
    if (
      etapaAtual === "defeitos6" &&
      ((perguntas.carcaca && idxCarcaca < 0) || (perguntas.peca && idxPeca < 0) || (perguntas.caixa && comCaixa === null))
    ) {
      setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
      return
    }
    setEtapa((atual) => Math.min(atual + 1, etapas.length - 1))
  }

  async function gravar() {
    setErro("")
    if (!cliente.trim()) return setErro("Informe o nome do cliente.")
    if (!telefoneValido(telefone)) return setErro("Informe o telefone com DDD.")
    if (!aparelho) return setErro("Escolha o aparelho.")
    try {
      const salvo = await salvarAvaliacao({
        aparelho: aparelho.nome,
        tipo: modo,
        precoBase: cadastrado ? undefined : aparelho.precoBase,
        tela: perguntas.tela ? idxTela : 0,
        bateria: perguntas.bateria && idxBateria >= 0 ? idxBateria : 0,
        carcaca: perguntas.carcaca ? idxCarcaca : 0,
        funcionamento: 0,
        peca: perguntas.peca ? idxPeca : 0,
        comCaixa: perguntas.caixa && comCaixa === true,
        bloqueado: perguntas.bloqueado && bloqueado === true,
        imei: perguntas.imei ? imei.replace(/\D/g, "") : undefined,
        faceId: !perguntas.faceId || faceId === true,
        ...Object.fromEntries(
          PERGUNTAS_SIMPLES.map((item) => [item.id, perguntas[item.id] && simples[item.id] === true]),
        ),
        clienteNome: cliente.trim(),
        clienteTelefone: telefone,
        fotos: fotos.length ? fotos : undefined,
        desejado: config.aparelhoDesejadoAtivo && querNovo ? nomeNovo : undefined,
        precoDesejado: config.aparelhoDesejadoAtivo && querNovo ? precoDesejado : undefined,
      })
      setResultado(salvo)
      setEtapa(etapas.length - 1)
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
    setIdxCarcaca(-1)
    setIdxPeca(-1)
    setBloqueado(null)
    setImei("")
    setFaceId(null)
    setSimples({})
    setComCaixa(null)
    setQuerNovo(false)
    setFotos([])
    setCliente("")
    setTelefone("")
    setResultado(null)
    setErro("")
  }

  // Limpa o ?avaliar=1 antigo: abrir fica na tela de escolha de caminho
  // (Avaliar, Enviar link, Avaliações e Configuração), sem pular direto
  // para o passo a passo.
  useEffect(() => {
    if (searchParams.get("avaliar") === "1") {
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const lojaAtual = (() => {
    try {
      const id = sessionStorage.getItem("pdv-store-id") || ""
      const cru = JSON.parse(sessionStorage.getItem("gv-lojas-painel") || "") as { stores?: Array<{ id: string; name: string }> }
      return cru.stores?.find((loja) => loja.id === id)?.name || servidor.lojaNome || ""
    } catch {
      return servidor.lojaNome || ""
    }
  })()
  const link = linkPublico(servidor.publicToken) + (lojaAtual ? `?loja=${encodeURIComponent(lojaAtual)}` : "")

  function enviarLink() {
    if (!link) {
      setErro("O link ainda está carregando. Tente de novo em instantes.")
      return
    }
    setErro("")
    // Copia em silêncio também, sem aviso na tela.
    void navigator.clipboard?.writeText(link).catch(() => undefined)
    const texto = encodeURIComponent(`Simule quanto pagamos no seu aparelho na troca:\n${link}`)
    window.open(`https://wa.me/?text=${texto}`, "_blank", "noopener,noreferrer")
  }
  const validadeTexto = resultado
    ? new Date(resultado.validoAte).toLocaleDateString("pt-BR")
    : new Date(Date.now() + config.validadeDias * 86400000).toLocaleDateString("pt-BR")
  const textoWhats = encodeURIComponent(
    [
      "Avaliação de troca",
      "",
      `Aparelho: ${aparelho?.nome || "—"}`,
      bloqueadoFinal ? "Aparelho bloqueado: a loja não pega na troca." : `Valor de troca: ${brl(valor)}`,
      `Proposta válida até ${validadeTexto}, sujeita à conferência na loja.`,
      cliente ? `Cliente: ${cliente}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  )
  const numeroWhats = telefone.replace(/\D/g, "")

  const tipos = TIPOS_TROCA.filter(
    (item) => config.tiposAtivos[item.id] && catalogoDaTroca(item.id).some((grupo) => grupo.modelos.some((modeloTipo) => modeloTipo.gbs.some((capacidade) => temPreco(modeloTipo.chave, capacidade)))),
  )

  return (
    <div className="pdv-up pdv-upgrade pdv-cad-page pdv-cli-page pdv-padrao-lista up-interna">
      {/* Passo a passo substitui a tela de escolha no mesmo popup/pagina:
          a anterior nao fica embaixo. Fechar o passo volta para ela. */}
      {!popupAberto ? (
      <section className="pdv-cad-sheet up-interna-folha">
        <div className="pdv-cad-head">
          <h1>Calculadora de upgrade</h1>
        </div>
        <div className="pdv-cad-actions">
          <button type="button" className={aba === "calculadora" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("calculadora")}>Calculadora</button>
          <button type="button" className={aba === "laudos" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("laudos")}>Avaliações realizadas</button>
          <button type="button" className="pdv-cad-btn" onClick={() => navigate("/client/ferramentas/precos")}>Configuração</button>
        </div>

        {aba === "laudos" ? (
          <>
            <h2>Avaliações dos últimos 30 dias</h2>
            {laudos.length === 0 ? <p className="pdv-bi-vazio">Nenhuma avaliação salva no servidor ainda.</p> : (
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th className="pdv-col-texto">Cliente</th>
                      <th className="pdv-col-texto">Aparelho</th>
                      <th className="pdv-col-texto">Fotos</th>
                      <th className="pdv-col-num">Valor</th>
                      <th className="pdv-col-num">Data</th>
                      <th className="pdv-col-num">Ver</th>
                    </tr>
                  </thead>
                  <tbody>
                    {laudos.map((item) => (
                      <tr key={item.id}>
                        <td className="pdv-col-texto">{item.clienteNome || "—"}<small>{item.clienteTelefone}{item.origem === "publico" ? " · pelo link" : ""}</small></td>
                        <td className="pdv-col-texto">
                          {item.aparelho}
                          {(() => {
                            const respostas = item.laudo?.respostas as { imei?: string } | undefined
                            const imeiLaudo = String(respostas?.imei || "").replace(/\D/g, "")
                            return imeiLaudo ? <small>IMEI {imeiLaudo}</small> : null
                          })()}
                        </td>
                        <td className="pdv-col-texto">
                          {item.fotos.length ? (
                            <span className="up-laudo-fotos">
                              {item.fotos.map((foto, indice) => (
                                <button key={indice} type="button" aria-label={`Abrir foto ${indice + 1} de ${item.aparelho}`} onClick={() => setFotoAberta(foto)}>
                                  <img src={foto} alt="" />
                                </button>
                              ))}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="pdv-col-num">{brl(item.valorTroca)}</td>
                        <td className="pdv-col-num">{new Date(item.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="pdv-col-num">
                          <button
                            type="button"
                            className="pdv-prod-lupa"
                            aria-label={`Ver o que o cliente preencheu em ${item.aparelho}`}
                            onClick={() => setLaudoAberto(item)}
                          >
                            <Search size={15} strokeWidth={2.2} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            <h2>Quanto pagamos no aparelho do cliente na troca?</h2>
            <p className="pdv-bi-nota">Escolha um caminho{carregando ? " · carregando tabela…" : ""}.</p>
            <div className="up-interna-caminhos">
              <button type="button" className="up-interna-caminho" onClick={() => { novo(); setPopupAberto(true) }}>
                Avaliar aparelho agora
                <small>O cliente está na loja: passo a passo na tela</small>
              </button>
              <button type="button" className="up-interna-caminho" onClick={enviarLink}>
                Enviar link ao cliente
                <small>Abre o WhatsApp para enviar: ele simula sozinho pelo celular dele</small>
              </button>
            </div>
            {erro && !popupAberto ? <p className="pdv-up-erro" role="alert">{erro}</p> : null}
          </>
        )}
      </section>
      ) : null}

      {popupAberto ? (
          <section className="up-popup up-popup-inline" role="dialog" aria-label="Avaliar aparelho na troca">
            <div className="up-popup-topo">
              <p className="pdv-up-passo">Passo {etapa + 1} de {etapas.length}</p>
            </div>
            <div className="pdv-bi-trilho"><i style={{ width: `${((etapa + 1) / etapas.length) * 100}%` }} /></div>
            {aparelho && etapaAtual !== "resultado" ? <p className="up-avaliando">Avaliando seu {aparelho.nome}</p> : null}
            <div key={etapaAtual} className={`up-popup-corpo up-pagina up-pagina-${etapaAtual}`}>
              {etapaAtual === "tipo" ? (
                <>
                  <h2>O que o cliente trouxe?</h2>
                  <p className="pdv-bi-nota">Escolha o tipo que o cliente trouxe.</p>
                  <div className="up-publico-chips up-interna-tipos">
                    {tipos.map(({ id, nome, texto }) => (
                      <button key={id} type="button" className={modo === id ? "on" : ""} onClick={() => { setModo(id); setChave(""); setGb(0); setPrecoManual(""); setIdxTela(-1); setIdxBateria(-1); setIdxCarcaca(-1); setIdxPeca(-1); setBloqueado(null); setFaceId(null); setSimples({}); setComCaixa(null); setErro(""); setEtapa(1) }}>
                        {nome}
                        <small>{texto}</small>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {etapaAtual === "modelo" ? (
                <>
                  <h2>{modo === "macbook" ? "Qual MacBook?" : modo === "ipad" ? "Qual iPad?" : modo === "watch" ? "Qual Apple Watch?" : modo === "android" ? "Qual Android?" : "Qual iPhone?"}</h2>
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

              {etapaAtual === "capacidade" ? (
                <>
                  <h2>{modo === "watch" ? "Qual o tamanho" : "Qual a capacidade"} do {modelo?.nome || "aparelho"}?</h2>
                  <div className="up-publico-chips up-interna-tipos">
                    {(modelo?.gbs || []).filter((capacidade) => modelo && temPreco(modelo.chave, capacidade)).map((capacidade) => {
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
                          {modelo ? rotuloVariante(modelo.chave, capacidade) : rotuloGb(capacidade)}
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : null}

              {etapaAtual === "bloqueado" ? (
                <>
                  <h2>{perguntas.bloqueado ? "Bloqueio iCloud / operadora?" : "IMEI"}</h2>
                  {perguntas.imei ? (
                    <label className="up-campo-imei">
                      IMEI
                      <input
                        value={imei}
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={20}
                        placeholder="15 números"
                        aria-label="IMEI"
                        onChange={(event) => { setImei(event.target.value); setErro("") }}
                      />
                    </label>
                  ) : null}
                  {perguntas.bloqueado ? (
                  <SimNao titulo="O aparelho está bloqueado?" valor={bloqueado} onEscolher={(valor) => { setBloqueado(valor); setErro(""); if (!valor && (!perguntas.imei || imeiCom15Digitos(imei))) setEtapa((atual) => atual + 1) }} />
                  ) : null}
                  {bloqueado === true ? (
                    <div className="up-publico-resultado up-resultado-nao-pega" role="alert">
                      <strong>Aparelho bloqueado — a loja não pega na troca.</strong>
                      <span>Com bloqueio de iCloud ou operadora não conseguimos pegar o aparelho.</span>
                    </div>
                  ) : null}
                </>
              ) : null}

              {etapaAtual === "defeitos1" ? (
                <div className="up-defeitos-compactos">
                  <h2>Estado do aparelho</h2>
                  {perguntas.faceId ? <SimNao titulo="Face ID / biometria funciona?" valor={faceId} onEscolher={setFaceId} /> : null}
                  {perguntas.tela ? <Estado titulo="Tela" opcoes={config.opcoesTela} indice={idxTela} onEscolher={setIdxTela} /> : null}
                </div>
              ) : null}

              {GRUPOS_PERGUNTAS_SIMPLES.filter((grupo) => grupo.etapa === etapaAtual).map((grupo) => (
                <div className="up-defeitos-compactos" key={grupo.etapa}>
                  <h2>Estado do aparelho</h2>
                  {PERGUNTAS_SIMPLES.filter((item) => grupo.ids.includes(item.id) && perguntas[item.id]).map((item) => (
                    <SimNao
                      key={item.id}
                      titulo={item.pergunta}
                      valor={simples[item.id] ?? null}
                      onEscolher={(valor) => setSimples((atual) => ({ ...atual, [item.id]: valor }))}
                    />
                  ))}
                  {grupo.etapa === "defeitos2" && perguntas.bateria ? (
                    <Estado titulo="Bateria" opcoes={config.opcoesBateria} indice={idxBateria} onEscolher={setIdxBateria} classe="up-pergunta-bateria" />
                  ) : null}
                </div>
              ))}

              {etapaAtual === "defeitos6" ? (
                <div className="up-defeitos-compactos">
                  <h2>Estado do aparelho</h2>
                  {perguntas.carcaca ? <Estado titulo="Carcaça" opcoes={config.opcoesCarcaca} indice={idxCarcaca} onEscolher={setIdxCarcaca} /> : null}
                  {perguntas.peca ? <Estado titulo="Peça não genuína" opcoes={config.opcoesPecaTrocada} indice={idxPeca} onEscolher={setIdxPeca} /> : null}
                  {perguntas.caixa ? <SimNao titulo="Acompanha acessórios?" valor={comCaixa} onEscolher={setComCaixa} /> : null}
                </div>
              ) : null}

              {etapaAtual === "fotos" ? (
                <>
                  <h2>Fotos do aparelho (opcional)</h2>
                  <p className="pdv-bi-nota">Se quiser, coloque até 4 fotos para a loja avaliar o estado. Não é obrigatório — pode continuar sem foto.</p>
                  <FotosAparelho fotos={fotos} onChange={setFotos} />
                </>
              ) : null}

              {etapaAtual === "cliente" ? (
                <>
                  <h2>Para quem é a avaliação?</h2>
                  <label className="up-publico-campo">Nome<input value={cliente} onChange={(event) => setCliente(event.target.value)} /></label>
                  <label className="up-publico-campo">Telefone<input value={telefone} inputMode="tel" onChange={(event) => setTelefone(event.target.value)} placeholder="(27) 99999-9999" /></label>
                  {config.aparelhoDesejadoAtivo ? (
                    <label className="pdv-up-check">
                      <input type="checkbox" checked={querNovo} onChange={(event) => setQuerNovo(event.target.checked)} />
                      Cliente já quer trocar por um aparelho específico
                    </label>
                  ) : null}
                  {config.aparelhoDesejadoAtivo && querNovo ? (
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

              {etapaAtual === "resultado" ? (
                <div className={`up-publico-resultado ${bloqueadoFinal ? "up-resultado-nao-pega" : "up-resultado-pega"}`}>
                  <p>{aparelho?.nome || "Aparelho"}</p>
                  {bloqueadoFinal ? (
                    <strong>Aparelho bloqueado — a loja não pega na troca.</strong>
                  ) : (
                    <strong>{brl(valor)}</strong>
                  )}
                  {!bloqueadoFinal && config.mostrarMargem ? (
                    <span>Margem de negociação: {brl(minimo)} a {brl(maximo)}</span>
                  ) : null}
                  <span>Proposta válida até {validadeTexto}, sujeita à conferência na loja.</span>
                  {config.aparelhoDesejadoAtivo && querNovo && precoDesejado > 0 && !bloqueadoFinal ? (
                    <span>{nomeNovo || "Aparelho desejado"}: {diferenca >= 0 ? `diferença ${brl(diferenca)}` : `crédito ${brl(Math.abs(diferenca))}`}{parcela ? ` · ${parcela.parcelas}x de ${brl(parcela.valorParcela)}` : ""}</span>
                  ) : null}
                  {resumo.map(([titulo, valorResumo]) => (
                    <small key={titulo} className={classeResumoUpgrade(titulo, valorResumo)}>
                      {titulo}: <b>{valorResumo}</b>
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
                          desejado: config.aparelhoDesejadoAtivo && querNovo ? nomeNovo : undefined,
                          diferenca: config.aparelhoDesejadoAtivo && querNovo ? diferenca : undefined,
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
            {/* Enviar link e Configuração ficam só na primeira tela (a de
                escolha de caminho); no passo a passo o rodapé é só
                Voltar/Continuar, e na página do tipo nem rodapé tem. */}
            {etapa > 0 && etapaAtual !== "resultado" ? (
              <div className="up-popup-rodape">
                <div className="pdv-cad-actions">
                  {etapa > 0 && etapaAtual !== "resultado" ? (
                    <button type="button" className="pdv-cad-btn" onClick={() => { setErro(""); setEtapa((atual) => Math.max(0, atual - 1)) }}>Voltar</button>
                  ) : null}
                  {etapaAtual === "cliente" ? (
                    <button type="button" className="pdv-up-seguir" onClick={gravar}>Salvar e ver resultado</button>
                  ) : etapaAtual !== "tipo" && etapaAtual !== "resultado" && (etapaAtual !== "bloqueado" || perguntas.imei) ? (
                    <button type="button" className="pdv-up-seguir" onClick={seguir}>Continuar →</button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
      ) : null}
      {laudoAberto ? createPortal(
        <div className="up-laudo-detalhe" role="dialog" aria-modal="true" aria-label={`Avaliação de ${laudoAberto.aparelho}`}>
          <div className="up-laudo-detalhe-fundo" onClick={() => setLaudoAberto(null)} role="presentation" />
          <div className="up-laudo-detalhe-painel">
            <div className="up-laudo-detalhe-topo">
              <div>
                <h2>{laudoAberto.aparelho}</h2>
                <p>
                  {laudoAberto.clienteNome || "Cliente"}
                  {laudoAberto.clienteTelefone ? ` · ${laudoAberto.clienteTelefone}` : ""}
                  {laudoAberto.origem === "publico" ? " · pelo link" : ""}
                </p>
              </div>
              <button type="button" className="pdv-cad-btn" onClick={() => setLaudoAberto(null)}>Fechar</button>
            </div>
            <div className="up-laudo-detalhe-valores">
              <div className="up-laudo-detalhe-pega">
                <span>Valor que pega</span>
                <strong>{brl(laudoAberto.valorTroca)}</strong>
              </div>
              <div className="up-laudo-detalhe-estimado">
                <span>Valor estimado</span>
                <strong>{(() => {
                  const estimado = valorEstimadoDoLaudo(laudoAberto, precos)
                  return estimado > 0 ? brl(estimado) : "—"
                })()}</strong>
              </div>
              <small>{new Date(laudoAberto.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
            </div>
            {(() => {
              const linhas = linhasDoLaudo(laudoAberto, config)
              const descontos = descontosDoLaudo(laudoAberto.laudo)
              return (
                <>
                  {linhas.length ? (
                    <div className="up-laudo-detalhe-respostas">
                      {linhas.map(([titulo, valorResumo]) => (
                        <small key={titulo} className={classeResumoUpgrade(titulo, valorResumo)}>
                          {titulo}: <b>{valorResumo}</b>
                        </small>
                      ))}
                    </div>
                  ) : (
                    <p className="pdv-bi-vazio">Esta avaliação não guardou as respostas do aparelho.</p>
                  )}
                  {descontos.length ? (
                    <div className="up-laudo-detalhe-descontos">
                      <b>Descontos da avaliação</b>
                      {descontos.map((item) => (
                        <small key={`${item.criterio}-${item.label}`}>
                          {item.criterio}{item.label ? `: ${item.label}` : ""} · {brl(item.valor)}
                        </small>
                      ))}
                    </div>
                  ) : null}
                </>
              )
            })()}
            {laudoAberto.fotos.length ? (
              <span className="up-laudo-fotos">
                {laudoAberto.fotos.map((foto, indice) => (
                  <button key={indice} type="button" aria-label={`Abrir foto ${indice + 1} de ${laudoAberto.aparelho}`} onClick={() => setFotoAberta(foto)}>
                    <img src={foto} alt="" />
                  </button>
                ))}
              </span>
            ) : (
              <p className="pdv-bi-nota">Sem foto nesta avaliação.</p>
            )}
          </div>
        </div>,
        document.body,
      ) : null}
      {fotoAberta ? createPortal(
        <div className="up-foto-aberta" role="dialog" aria-modal="true" aria-label="Foto do aparelho" onClick={() => setFotoAberta("")}>
          <img src={fotoAberta} alt="Foto do aparelho" />
          <button type="button" className="up-foto-aberta-fechar" aria-label="Fechar foto" onClick={() => setFotoAberta("")}>×</button>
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
        <button type="button" aria-pressed={valor === true} className={valor === true ? "on" : ""} onClick={() => onEscolher(true)}>Sim</button>
        <button type="button" aria-pressed={valor === false} className={valor === false ? "on" : ""} onClick={() => onEscolher(false)}>Não</button>
      </div>
    </div>
  )
}

function Estado({
  titulo,
  opcoes,
  indice,
  onEscolher,
  classe,
}: {
  titulo: string
  opcoes: OpcaoEstado[]
  indice: number
  onEscolher: (indice: number) => void
  classe?: string
}) {
  return (
    <div className={classe ? `up-publico-pergunta ${classe}` : "up-publico-pergunta"}>
      <b>{titulo}</b>
      <div className="up-publico-chips">
        {opcoes.map((opcao, item) => (
          <button key={opcao.label} type="button" aria-pressed={indice === item} className={indice === item ? "on" : ""} onClick={() => onEscolher(item)}>
            {opcao.label}
          </button>
        ))}
      </div>
    </div>
  )
}
