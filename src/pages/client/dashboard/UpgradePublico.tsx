import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { api } from "../../../services/api"
import { brl, catalogoDaTroca, perguntasDoTipo, rotuloVariante, TIPOS_TROCA, type PerguntaTroca, type TipoTroca } from "./upgrade/calculo"
import { baixarPdfProposta } from "./upgrade/pdf"
import FotosAparelho from "./upgrade/FotosAparelho"
import { arquivoDaMarca, logoDaMarca } from "./logos"
import "./upgrade-publico.css"

/**
 * Link público de simulação: o cliente responde sozinho e vê quanto a
 * loja paga no aparelho dele. Sem login, sem tabela de preços e sem
 * margem — o cálculo é feito no servidor.
 *
 * Mesmo passo a passo do popup da calculadora interna: uma pergunta
 * por vez até os defeitos (3 por tela), modelo e capacidade separados,
 * botões compactos. Só mudam os textos para o cliente e o que ele não
 * pode ver: margem e valores de desconto nunca aparecem aqui.
 */

const ETAPAS = ["tipo", "modelo", "capacidade", "bloqueado", "defeitos1", "defeitos2", "defeitos3", "fotos", "cliente", "resultado"] as const
type Etapa = (typeof ETAPAS)[number]

type Publico = {
  lojaNome: string
  lojaLogoChave?: string
  androidAtivo: boolean
  tiposAtivos?: Partial<Record<TipoTroca, boolean>>
  perguntasPorTipo?: Partial<Record<TipoTroca, Partial<Record<PerguntaTroca, boolean>>>>
  validadeDias: number
  aparelhoDesejadoAtivo?: boolean
  modelos: Array<{ nome: string; tipo: string }>
  perguntas: Record<"tela" | "bateria" | "carcaca" | "funcionamento" | "peca", Array<{ label: string }>>
}

type Resultado = { valorTroca: number; bloqueado: boolean; validoAte: string; lojaNome: string }

export default function UpgradePublico() {
  const { token } = useParams()
  const [dados, setDados] = useState<Publico | null>(null)
  const [erro, setErro] = useState("")
  const [etapa, setEtapa] = useState(0)
  const [modo, setModo] = useState<TipoTroca>("iphone")
  const [chave, setChave] = useState("")
  const [gb, setGb] = useState(0)
  const [respostas, setRespostas] = useState<Record<string, number>>({})
  const [bloqueado, setBloqueado] = useState<boolean | null>(null)
  const [faceId, setFaceId] = useState<boolean | null>(null)
  const [camera, setCamera] = useState<boolean | null>(null)
  const [dockAudio, setDockAudio] = useState<boolean | null>(null)
  const [botaoVolume, setBotaoVolume] = useState<boolean | null>(null)
  const [bateriaAbaixo, setBateriaAbaixo] = useState<boolean | null>(null)
  const [comCaixa, setComCaixa] = useState<boolean | null>(null)
  const [querNovo, setQuerNovo] = useState(false)
  const [nomeNovo, setNomeNovo] = useState("")
  const [precoNovo, setPrecoNovo] = useState("")
  const [fotos, setFotos] = useState<string[]>([])
  const [nome, setNome] = useState("")
  const [telefone, setTelefone] = useState("")
  const [site, setSite] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  const lojaPedida = new URLSearchParams(window.location.search).get("loja") || ""
  useEffect(() => {
    let vivo = true
    api
      .get(`/clients/upgrade/publico/${token}`, { params: lojaPedida ? { loja: lojaPedida } : undefined })
      .then(({ data }) => {
        if (vivo) setDados(data as Publico)
      })
      .catch(() => {
        if (vivo) setErro("Este link de simulação não foi encontrado. Peça um novo link à loja.")
      })
    return () => {
      vivo = false
    }
  }, [token])

  useEffect(() => {
    if (dados && dados.tiposAtivos?.[modo] === false) {
      const primeiro = TIPOS_TROCA.find((item) => dados.tiposAtivos?.[item.id] !== false)
      if (primeiro) setModo(primeiro.id)
    }
  }, [dados, modo])

  if (erro && !dados) {
    return (
      <main className="up-publico">
        <section className="up-publico-card">
          <h1>Simulação de troca</h1>
          <p>{erro}</p>
        </section>
      </main>
    )
  }
  if (!dados) {
    return (
      <main className="up-publico">
        <section className="up-publico-card">
          <h1>Simulação de troca</h1>
          <p>Carregando…</p>
        </section>
      </main>
    )
  }

  const normalizar = (valor: string) =>
    valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
  const nomesDaTabela = new Set(dados.modelos.map((item) => normalizar(item.nome)))
  const temPreco = (nomeModelo: string, capacidade: number, chaveModelo: string) =>
    nomesDaTabela.has(normalizar(`${nomeModelo} ${rotuloVariante(chaveModelo, capacidade)}`))
  // Só aparece o que o lojista configurou com preço, igual ao sistema:
  // modelo/capacidade sem preço nem entra na lista.
  const catalogoComPreco = (tipo: TipoTroca) =>
    catalogoDaTroca(tipo)
      .map((grupo) => ({ ...grupo, modelos: grupo.modelos.filter((item) => item.gbs.some((capacidade) => temPreco(item.nome, capacidade, item.chave))) }))
      .filter((grupo) => grupo.modelos.length)
  const tipos = TIPOS_TROCA.filter((item) => dados.tiposAtivos?.[item.id] !== false && catalogoComPreco(item.id).length)
  const catalogo = catalogoComPreco(modo)
  const modelo = catalogo.flatMap((grupo) => grupo.modelos).find((item) => item.chave === chave) || null
  const aparelho = modelo && gb ? `${modelo.nome} ${rotuloVariante(modelo.chave, gb)}` : ""
  const perguntasAtivas = perguntasDoTipo(dados, modo)
  const etapas: Etapa[] = [
    "tipo",
    "modelo",
    "capacidade",
    // Bloqueio sozinho primeiro; depois 2 a 4 perguntas por tela, sem scroll.
    ...(perguntasAtivas.bloqueado ? (["bloqueado"] as Etapa[]) : []),
    ...(perguntasAtivas.faceId || perguntasAtivas.tela ? (["defeitos1"] as Etapa[]) : []),
    ...(perguntasAtivas.camera || perguntasAtivas.dockAudio || perguntasAtivas.botaoVolume || perguntasAtivas.bateria ? (["defeitos2"] as Etapa[]) : []),
    ...(perguntasAtivas.carcaca || perguntasAtivas.peca || perguntasAtivas.caixa ? (["defeitos3"] as Etapa[]) : []),
    "fotos",
    "cliente",
    "resultado",
  ]
  const etapaAtual = etapas[Math.min(etapa, etapas.length - 1)]

  function avancar() {
    setErro("")
    setEtapa((atual) => Math.min(atual + 1, etapas.length - 1))
  }

  function seguir() {
    setErro("")
    if (etapaAtual === "modelo" && !modelo) return setErro("Escolha o modelo.")
    if (etapaAtual === "capacidade" && !aparelho) return setErro("Escolha a capacidade.")
    if (etapaAtual === "bloqueado" && bloqueado !== false) {
      return setErro(bloqueado === null ? "Responda se está bloqueado." : "Aparelho bloqueado: não pegamos na troca.")
    }
    if (etapaAtual === "defeitos1" && ((perguntasAtivas.faceId && faceId === null) || (perguntasAtivas.tela && respostas.tela === undefined))) {
      return setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
    }
    if (
      etapaAtual === "defeitos2" &&
      ((perguntasAtivas.camera && camera === null) ||
        (perguntasAtivas.dockAudio && dockAudio === null) ||
        (perguntasAtivas.botaoVolume && botaoVolume === null) ||
        (perguntasAtivas.bateria && bateriaAbaixo === null))
    ) {
      return setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
    }
    if (
      etapaAtual === "defeitos3" &&
      ((perguntasAtivas.carcaca && respostas.carcaca === undefined) ||
        (perguntasAtivas.peca && respostas.peca === undefined) ||
        (perguntasAtivas.caixa && comCaixa === null))
    ) {
      return setErro("Responda as perguntas desta tela — é com elas que sai o resultado.")
    }
    avancar()
  }

  async function simular() {
    setErro("")
    const obrigatorias = (["tela", "carcaca", "peca"] as const).filter((chaveResposta) => perguntasAtivas[chaveResposta])
    if (!aparelho) return setErro("Escolha o seu aparelho.")
    if (
      obrigatorias.some((chaveResposta) => respostas[chaveResposta] === undefined) ||
      (perguntasAtivas.bloqueado && bloqueado === null) ||
      (perguntasAtivas.faceId && faceId === null) ||
      (perguntasAtivas.camera && camera === null) ||
      (perguntasAtivas.dockAudio && dockAudio === null) ||
      (perguntasAtivas.botaoVolume && botaoVolume === null) ||
      (perguntasAtivas.bateria && bateriaAbaixo === null) ||
      (perguntasAtivas.caixa && comCaixa === null)
    ) {
      return setErro("Responda todas as perguntas — é com elas que sai o valor.")
    }
    setEnviando(true)
    try {
      const { data } = await api.post(`/clients/upgrade/publico/${token}/simular${lojaPedida ? `?loja=${encodeURIComponent(lojaPedida)}` : ""}`, {
        aparelho,
        tipo: modo,
        tela: perguntasAtivas.tela ? respostas.tela : 0,
        bateria: perguntasAtivas.bateria && bateriaAbaixo ? 2 : 0,
        carcaca: perguntasAtivas.carcaca ? respostas.carcaca : 0,
        funcionamento: 0,
        peca: perguntasAtivas.peca ? respostas.peca : 0,
        comCaixa: perguntasAtivas.caixa && comCaixa === true,
        bloqueado: perguntasAtivas.bloqueado && bloqueado === true,
        faceId: !perguntasAtivas.faceId || faceId === true,
        camera: perguntasAtivas.camera && camera === true,
        dockAudio: perguntasAtivas.dockAudio && dockAudio === true,
        botaoVolume: perguntasAtivas.botaoVolume && botaoVolume === true,
        desejado: dados.aparelhoDesejadoAtivo && querNovo ? nomeNovo.trim() || undefined : undefined,
        precoDesejado: dados.aparelhoDesejadoAtivo && querNovo ? Number(precoNovo.replace(/\./g, "").replace(",", ".")) || undefined : undefined,
        fotos: fotos.length ? fotos : undefined,
        clienteNome: nome.trim() || undefined,
        clienteTelefone: telefone.trim() || undefined,
        site,
      })
      setResultado(data as Resultado)
      setEtapa(etapas.length - 1)
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (falha: unknown) {
      const status = (falha as { response?: { status?: number } })?.response?.status
      setErro(status === 429 ? "Muitas simulações seguidas. Aguarde alguns minutos e tente de novo." : "Não consegui simular agora. Tente de novo em instantes.")
    } finally {
      setEnviando(false)
    }
  }

  function novo() {
    setEtapa(0)
    setChave("")
    setGb(0)
    setRespostas({})
    setBloqueado(null)
    setFaceId(null)
    setCamera(null)
    setDockAudio(null)
    setBotaoVolume(null)
    setBateriaAbaixo(null)
    setComCaixa(null)
    setQuerNovo(false)
    setFotos([])
    setResultado(null)
    setErro("")
  }

  const resumo: Array<[string, string]> = [
    ...(perguntasAtivas.faceId ? [["Face ID / biometria", faceId ? "Funciona" : "Não funciona"] as [string, string]] : []),
    ...(perguntasAtivas.tela ? [["Tela", dados.perguntas.tela[respostas.tela]?.label || ""] as [string, string]] : []),
    ...(perguntasAtivas.camera ? [["Câmera", camera ? "Com defeito" : "Sem defeito"] as [string, string]] : []),
    ...(perguntasAtivas.dockAudio ? [["Dock de áudio", dockAudio ? "Com defeito" : "Sem defeito"] as [string, string]] : []),
    ...(perguntasAtivas.botaoVolume ? [["Botão de volume", botaoVolume ? "Com defeito" : "Sem defeito"] as [string, string]] : []),
    ...(perguntasAtivas.bateria ? [["Bateria", bateriaAbaixo ? "Abaixo de 85%" : "85% ou mais"] as [string, string]] : []),
    ...(perguntasAtivas.carcaca ? [["Carcaça", dados.perguntas.carcaca[respostas.carcaca]?.label || ""] as [string, string]] : []),
    ...(perguntasAtivas.peca ? [["Peça não genuína", dados.perguntas.peca[respostas.peca]?.label || ""] as [string, string]] : []),
    ...(perguntasAtivas.caixa ? [["Acessórios", comCaixa ? "Acompanha" : "Não acompanha"] as [string, string]] : []),
  ]
  const logo = arquivoDaMarca(dados.lojaLogoChave || "") || logoDaMarca(dados.lojaNome)

  return (
    <main className="up-publico">
      <section className="up-publico-card up-publico-popup">
        <div className="up-publico-marca">
          {logo ? <img className="up-publico-logo" src={logo} alt={dados.lojaNome} /> : null}
          <p className="up-publico-loja">{dados.lojaNome}</p>
        </div>
        <div className="up-popup-topo">
          <p className="pdv-up-passo">Passo {etapa + 1} de {etapas.length}</p>
        </div>
        <div className="pdv-bi-trilho"><i style={{ width: `${((etapa + 1) / etapas.length) * 100}%` }} /></div>
        {aparelho && etapaAtual !== "resultado" ? <p className="up-avaliando">Avaliando seu {aparelho}</p> : null}

        <div className="up-popup-corpo">
          {etapaAtual === "tipo" ? (
            <>
              <h2>Quanto pagamos no seu aparelho na troca?</h2>
              <p className="up-publico-nota">Responda as perguntas e veja o valor na hora. A proposta vale {dados.validadeDias} dias, sujeita à conferência do aparelho na loja.</p>
              <p className="up-publico-nota">O que você tem para trocar?</p>
              <div className="up-publico-chips up-interna-tipos">
                {tipos.map(({ id, nome: nomeTipo, texto }) => (
                  <button
                    key={id}
                    type="button"
                    className={modo === id ? "on" : ""}
                    onClick={() => { setModo(id); setChave(""); setGb(0); setRespostas({}); setBloqueado(null); setFaceId(null); setCamera(null); setDockAudio(null); setBotaoVolume(null); setBateriaAbaixo(null); setComCaixa(null); avancar() }}
                  >
                    {nomeTipo}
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
                        onClick={() => { setChave(item.chave); setGb(0); avancar() }}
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
                {(modelo?.gbs || []).filter((capacidade) => modelo && temPreco(modelo.nome, capacidade, modelo.chave)).map((capacidade) => {
                  return (
                    <button
                      key={capacidade}
                      type="button"
                      className={gb === capacidade ? "on" : ""}
                      onClick={() => { setGb(capacidade); avancar() }}
                    >
                      {modelo ? rotuloVariante(modelo.chave, capacidade) : capacidade}
                    </button>
                  )
                })}
              </div>
            </>
          ) : null}

          {etapaAtual === "bloqueado" ? (
            <>
              <h2>Bloqueio iCloud / operadora?</h2>
              <SimNao titulo="O aparelho está bloqueado?" valor={bloqueado} onEscolher={(valor) => { setBloqueado(valor); setErro(""); if (!valor) avancar() }} />
              {bloqueado === true ? (
                <div className="up-publico-resultado up-resultado-nao-pega" role="alert">
                  <strong>Aparelho bloqueado — não pegamos na troca.</strong>
                  <span>Com bloqueio de iCloud ou operadora a loja não consegue pegar o aparelho.</span>
                </div>
              ) : null}
            </>
          ) : null}

          {etapaAtual === "defeitos1" ? (
            <div className="up-defeitos-compactos">
              <h2>Estado do aparelho</h2>
              {perguntasAtivas.faceId ? <SimNao titulo="Face ID / biometria funciona?" valor={faceId} onEscolher={setFaceId} /> : null}
              {perguntasAtivas.tela ? <Estado titulo="Tela" opcoes={dados.perguntas.tela} indice={respostas.tela} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, tela: indice }))} /> : null}
            </div>
          ) : null}

          {etapaAtual === "defeitos2" ? (
            <div className="up-defeitos-compactos">
              <h2>Estado do aparelho</h2>
              {perguntasAtivas.camera ? <SimNao titulo="Câmera com defeito?" valor={camera} onEscolher={setCamera} /> : null}
              {perguntasAtivas.dockAudio ? <SimNao titulo="Dock de áudio com defeito?" valor={dockAudio} onEscolher={setDockAudio} /> : null}
              {perguntasAtivas.botaoVolume ? <SimNao titulo="Botão de volume com defeito?" valor={botaoVolume} onEscolher={setBotaoVolume} /> : null}
              {perguntasAtivas.bateria ? <SimNao titulo="Bateria abaixo de 85%?" valor={bateriaAbaixo} onEscolher={setBateriaAbaixo} /> : null}
            </div>
          ) : null}

          {etapaAtual === "defeitos3" ? (
            <div className="up-defeitos-compactos">
              <h2>Estado do aparelho</h2>
              {perguntasAtivas.carcaca ? <Estado titulo="Carcaça" opcoes={dados.perguntas.carcaca} indice={respostas.carcaca} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, carcaca: indice }))} /> : null}
              {perguntasAtivas.peca ? <Estado titulo="Peça não genuína" opcoes={dados.perguntas.peca} indice={respostas.peca} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, peca: indice }))} /> : null}
              {perguntasAtivas.caixa ? <SimNao titulo="Acompanha acessórios?" valor={comCaixa} onEscolher={setComCaixa} /> : null}
            </div>
          ) : null}

          {etapaAtual === "fotos" ? (
            <>
              <h2>Fotos do seu aparelho (opcional)</h2>
              <p className="up-publico-nota">Se quiser, coloque até 4 fotos para a loja avaliar o estado do aparelho. Não é obrigatório — pode continuar sem foto.</p>
              <FotosAparelho fotos={fotos} onChange={setFotos} />
            </>
          ) : null}

          {etapaAtual === "cliente" ? (
            <>
              <h2>Seus dados (opcional)</h2>
              <label className="up-publico-campo">
                Nome
                <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="name" />
              </label>
              <label className="up-publico-campo">
                Telefone / WhatsApp
                <input value={telefone} inputMode="tel" onChange={(event) => setTelefone(event.target.value)} placeholder="(27) 99999-9999" autoComplete="tel" />
              </label>
              {dados.aparelhoDesejadoAtivo ? (
                <>
                  <label className="pdv-up-check">
                    <input type="checkbox" checked={querNovo} onChange={(event) => setQuerNovo(event.target.checked)} />
                    Já quero trocar por um aparelho específico
                  </label>
                  {querNovo ? (
                    <>
                      <label className="up-publico-campo">Aparelho desejado<input value={nomeNovo} onChange={(event) => setNomeNovo(event.target.value)} /></label>
                      <label className="up-publico-campo">Preço do desejado<input value={precoNovo} inputMode="decimal" onChange={(event) => setPrecoNovo(event.target.value)} /></label>
                    </>
                  ) : null}
                </>
              ) : null}
              {/* Campo-armadilha anti-robô: fica escondido para pessoas. */}
              <input
                value={site}
                onChange={(event) => setSite(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
              />
            </>
          ) : null}

          {etapaAtual === "resultado" && resultado ? (
            <div className={`up-publico-resultado ${resultado.bloqueado ? "up-resultado-nao-pega" : "up-resultado-pega"}`}>
              <p>{aparelho}</p>
              {resultado.bloqueado ? (
                <strong>Aparelho bloqueado — não pegamos na troca.</strong>
              ) : (
                <>
                  <span>Pagamos na troca</span>
                  <strong>{brl(resultado.valorTroca)}</strong>
                </>
              )}
              <span>Proposta válida até {new Date(resultado.validoAte).toLocaleDateString("pt-BR")}, sujeita à conferência na loja.</span>
              {resumo.map(([titulo, valorResumo]) => (
                <small key={titulo}>
                  {titulo}: {valorResumo}
                </small>
              ))}
              <div className="up-publico-acoes">
                <button
                  type="button"
                  onClick={() =>
                    baixarPdfProposta({
                      lojaNome: resultado.lojaNome,
                      clienteNome: nome,
                      aparelho,
                      tipo: modo,
                      valorTroca: resultado.valorTroca,
                      validoAte: resultado.validoAte,
                      criterios: resumo.map(([titulo, valorResumo]) => ({ criterio: titulo, label: valorResumo })),
                    })
                  }
                >
                  Baixar PDF da proposta
                </button>
                <button type="button" onClick={novo}>Simular outro aparelho</button>
              </div>
            </div>
          ) : null}

          {erro ? <p className="up-publico-erro">{erro}</p> : null}
        </div>

        <div className="up-popup-rodape">
          <div className="pdv-cad-actions">
            {etapa > 0 && etapaAtual !== "resultado" ? (
              <button type="button" className="pdv-cad-btn" onClick={() => { setErro(""); setEtapa((atual) => Math.max(0, atual - 1)) }}>Voltar</button>
            ) : null}
            {etapaAtual === "cliente" ? (
              <button type="button" className="pdv-up-seguir" disabled={enviando} onClick={simular}>
                {enviando ? "Simulando…" : "Ver quanto pagam no meu aparelho"}
              </button>
            ) : etapaAtual !== "tipo" && etapaAtual !== "resultado" && etapaAtual !== "bloqueado" ? (
              <button type="button" className="pdv-up-seguir" onClick={seguir}>Continuar</button>
            ) : null}
          </div>
        </div>
      </section>
    </main>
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
  onEscolher,
}: {
  titulo: string
  opcoes: Array<{ label: string }>
  indice: number | undefined
  onEscolher: (indice: number) => void
}) {
  return (
    <div className="up-publico-pergunta">
      <b>{titulo}</b>
      <div className="up-publico-chips">
        {opcoes.map((opcao, item) => (
          <button key={opcao.label} type="button" className={indice === item ? "on" : ""} onClick={() => onEscolher(item)}>
            {opcao.label}
          </button>
        ))}
      </div>
    </div>
  )
}
