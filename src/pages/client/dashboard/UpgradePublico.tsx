import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { api } from "../../../services/api"
import { brl, catalogoDaTroca, rotuloVariante, TIPOS_TROCA, type TipoTroca } from "./upgrade/calculo"
import { baixarPdfProposta } from "./upgrade/pdf"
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

const ETAPAS = ["tipo", "modelo", "capacidade", "imei", "bloqueado", "faceid", "defeitos1", "defeitos2", "caixa", "cliente", "resultado"] as const

type Publico = {
  lojaNome: string
  lojaLogoChave?: string
  androidAtivo: boolean
  tiposAtivos?: Partial<Record<TipoTroca, boolean>>
  validadeDias: number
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
  const [bateriaPct, setBateriaPct] = useState("")
  const [imei, setImei] = useState("")
  const [bloqueado, setBloqueado] = useState<boolean | null>(null)
  const [faceId, setFaceId] = useState<boolean | null>(null)
  const [comCaixa, setComCaixa] = useState<boolean | null>(null)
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

  function avancar() {
    setErro("")
    setEtapa((atual) => Math.min(atual + 1, ETAPAS.length - 1))
  }

  function seguir() {
    setErro("")
    if (ETAPAS[etapa] === "modelo" && !modelo) return setErro("Escolha o modelo.")
    if (ETAPAS[etapa] === "capacidade" && !aparelho) return setErro("Escolha a capacidade.")
    if (ETAPAS[etapa] === "bloqueado" && bloqueado === null) return setErro("Responda se está bloqueado.")
    if (ETAPAS[etapa] === "faceid" && faceId === null) return setErro("Responda se o Face ID / biometria funciona.")
    if (ETAPAS[etapa] === "defeitos1" && (respostas.tela === undefined || bateriaPct.trim() === "" || respostas.bateria === undefined)) {
      return setErro("Responda tela, saúde da bateria e bateria — é com elas que sai o resultado.")
    }
    if (ETAPAS[etapa] === "defeitos2" && (respostas.carcaca === undefined || respostas.funcionamento === undefined || respostas.peca === undefined)) {
      return setErro("Responda carcaça, funcionamento e peça não genuína — é com elas que sai o resultado.")
    }
    if (ETAPAS[etapa] === "caixa" && comCaixa === null) return setErro("Informe se acompanha caixa e acessórios.")
    avancar()
  }

  async function simular() {
    setErro("")
    const obrigatorias = ["tela", "bateria", "carcaca", "funcionamento", "peca"]
    if (!aparelho) return setErro("Escolha o seu aparelho.")
    if (obrigatorias.some((chaveResposta) => respostas[chaveResposta] === undefined) || !bateriaPct || bloqueado === null || faceId === null || comCaixa === null) {
      return setErro("Responda todas as perguntas — é com elas que sai o valor.")
    }
    setEnviando(true)
    try {
      const { data } = await api.post(`/clients/upgrade/publico/${token}/simular${lojaPedida ? `?loja=${encodeURIComponent(lojaPedida)}` : ""}`, {
        aparelho,
        tipo: modo,
        tela: respostas.tela,
        bateria: respostas.bateria,
        bateriaPct: Math.min(100, Math.max(0, Math.round(Number(bateriaPct) || 0))),
        carcaca: respostas.carcaca,
        funcionamento: respostas.funcionamento,
        peca: respostas.peca,
        comCaixa,
        bloqueado,
        faceId,
        clienteNome: nome.trim() || undefined,
        clienteTelefone: telefone.trim() || undefined,
        site,
      })
      setResultado(data as Resultado)
      setEtapa(ETAPAS.length - 1)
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
    setBateriaPct("")
    setImei("")
    setBloqueado(null)
    setFaceId(null)
    setComCaixa(null)
    setResultado(null)
    setErro("")
  }

  const perguntas: Array<[keyof Publico["perguntas"], string]> = [
    ["tela", "Tela"],
    ["bateria", "Bateria"],
    ["carcaca", "Carcaça"],
    ["funcionamento", "Funcionamento"],
    ["peca", "Peça não genuína"],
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
          <p className="pdv-up-passo">Passo {etapa + 1} de {ETAPAS.length}</p>
        </div>
        <div className="pdv-bi-trilho"><i style={{ width: `${((etapa + 1) / ETAPAS.length) * 100}%` }} /></div>

        <div className="up-popup-corpo">
          {ETAPAS[etapa] === "tipo" ? (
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
                    onClick={() => { setModo(id); setChave(""); setGb(0); avancar() }}
                  >
                    {nomeTipo}
                    <small>{texto}</small>
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {ETAPAS[etapa] === "modelo" ? (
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

          {ETAPAS[etapa] === "capacidade" ? (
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

          {ETAPAS[etapa] === "imei" ? (
            <>
              <h2>Qual o IMEI / número de série?</h2>
              <label className="up-publico-campo">
                IMEI / número de série
                <input value={imei} inputMode="numeric" onChange={(event) => setImei(event.target.value)} placeholder="Confira no aparelho" />
              </label>
            </>
          ) : null}

          {ETAPAS[etapa] === "bloqueado" ? (
            <>
              <h2>Está bloqueado?</h2>
              <SimNao titulo="Bloqueio de iCloud / operadora" valor={bloqueado} onEscolher={(valor) => { setBloqueado(valor); avancar() }} />
            </>
          ) : null}

          {ETAPAS[etapa] === "faceid" ? (
            <>
              <h2>Face ID / biometria funciona?</h2>
              <SimNao titulo="Face ID / biometria" valor={faceId} onEscolher={(valor) => { setFaceId(valor); avancar() }} />
            </>
          ) : null}

          {ETAPAS[etapa] === "defeitos1" ? (
            <>
              <h2>Defeitos: tela e bateria</h2>
              <p className="up-publico-nota">Três perguntas nesta tela — todas obrigatórias.</p>
              <Estado titulo="Tela" opcoes={dados.perguntas.tela} indice={respostas.tela} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, tela: indice }))} />
              <label className="up-publico-campo">
                Saúde da bateria (% exata)
                <input value={bateriaPct} inputMode="numeric" onChange={(event) => setBateriaPct(event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Ex.: 87" />
              </label>
              <Estado titulo="Bateria" opcoes={dados.perguntas.bateria} indice={respostas.bateria} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, bateria: indice }))} />
            </>
          ) : null}

          {ETAPAS[etapa] === "defeitos2" ? (
            <>
              <h2>Defeitos: carcaça e funcionamento</h2>
              <p className="up-publico-nota">Três perguntas nesta tela — todas obrigatórias.</p>
              <Estado titulo="Carcaça" opcoes={dados.perguntas.carcaca} indice={respostas.carcaca} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, carcaca: indice }))} />
              <Estado titulo="Funcionamento" opcoes={dados.perguntas.funcionamento} indice={respostas.funcionamento} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, funcionamento: indice }))} />
              <Estado titulo="Peça não genuína" opcoes={dados.perguntas.peca} indice={respostas.peca} onEscolher={(indice) => setRespostas((atual) => ({ ...atual, peca: indice }))} />
            </>
          ) : null}

          {ETAPAS[etapa] === "caixa" ? (
            <>
              <h2>Acompanha caixa, nota e acessórios originais?</h2>
              <div className="up-publico-chips up-interna-tipos">
                <button type="button" className={comCaixa === true ? "on" : ""} onClick={() => { setComCaixa(true); avancar() }}>Sim</button>
                <button type="button" className={comCaixa === false ? "on" : ""} onClick={() => { setComCaixa(false); avancar() }}>Não</button>
              </div>
            </>
          ) : null}

          {ETAPAS[etapa] === "cliente" ? (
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

          {ETAPAS[etapa] === "resultado" && resultado ? (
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
              {perguntas.map(([chavePergunta, titulo]) => (
                <small key={chavePergunta}>
                  {titulo}: {dados.perguntas[chavePergunta][respostas[chavePergunta]]?.label || ""}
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
                      criterios: perguntas.map(([chavePergunta, titulo]) => ({
                        criterio: titulo,
                        label: dados.perguntas[chavePergunta][respostas[chavePergunta]]?.label || "",
                      })),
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
          {aparelho && ETAPAS[etapa] !== "resultado" ? <p className="pdv-up-agora">{aparelho}</p> : null}
          <div className="pdv-cad-actions">
            {etapa > 0 && ETAPAS[etapa] !== "resultado" ? (
              <button type="button" className="pdv-cad-btn" onClick={() => { setErro(""); setEtapa((atual) => Math.max(0, atual - 1)) }}>Voltar</button>
            ) : null}
            {ETAPAS[etapa] === "cliente" ? (
              <button type="button" className="pdv-up-seguir" disabled={enviando} onClick={simular}>
                {enviando ? "Simulando…" : "Ver quanto pagam no meu aparelho"}
              </button>
            ) : ETAPAS[etapa] !== "tipo" && ETAPAS[etapa] !== "resultado" ? (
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
