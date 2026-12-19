import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { api } from "../../../services/api"
import { brl, catalogoDaTroca, rotuloGb, type TipoTroca } from "./upgrade/calculo"
import { baixarPdfProposta } from "./upgrade/pdf"
import { arquivoDaMarca, logoDaMarca } from "./logos"
import "./upgrade-publico.css"

/**
 * Link público de simulação: o cliente responde sozinho e vê quanto a
 * loja paga no aparelho dele. Sem login, sem tabela de preços e sem
 * margem — o cálculo é feito no servidor.
 */

type Publico = {
  lojaNome: string
  lojaLogoChave?: string
  androidAtivo: boolean
  validadeDias: number
  modelos: Array<{ nome: string; tipo: string }>
  perguntas: Record<"tela" | "bateria" | "carcaca" | "funcionamento" | "peca", Array<{ label: string }>>
}

type Resultado = { valorTroca: number; bloqueado: boolean; validoAte: string; lojaNome: string }

export default function UpgradePublico() {
  const { token } = useParams()
  const [dados, setDados] = useState<Publico | null>(null)
  const [erro, setErro] = useState("")
  const [modo, setModo] = useState<TipoTroca>("iphone")
  const [aparelho, setAparelho] = useState("")
  const [respostas, setRespostas] = useState<Record<string, number>>({})
  const [bateriaPct, setBateriaPct] = useState("")
  const [bloqueado, setBloqueado] = useState<boolean | null>(null)
  const [faceId, setFaceId] = useState<boolean | null>(null)
  const [comCaixa, setComCaixa] = useState<boolean | null>(null)
  const [nome, setNome] = useState("")
  const [telefone, setTelefone] = useState("")
  const [site, setSite] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  useEffect(() => {
    if (dados?.lojaNome) document.title = `Quanto vale seu aparelho na troca? | ${dados.lojaNome}`
  }, [dados?.lojaNome])

  useEffect(() => {
    let vivo = true
    api
      .get(`/clients/upgrade/publico/${token}`)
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

  const tipos: Array<[TipoTroca, string]> = [
    ["iphone", "iPhone"],
    ["macbook", "MacBook"],
    ["ipad", "iPad"],
    ...(dados.androidAtivo ? [["android", "Android"] as [TipoTroca, string]] : []),
  ]
  // A tabela guarda "iPhone 16 128GB" e o catálogo monta
  // "iPhone 16 128 GB": comparar o texto exato desativava até modelo
  // com preço. A comparação é normalizada (sem espaço/acento/caixa),
  // igual ao cálculo no servidor.
  const normalizarNome = (valor: string) =>
    valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
  const nomesDaTabela = new Set(dados.modelos.map((item) => normalizarNome(item.nome)))
  const temPrecoNome = (nomeCompleto: string) => nomesDaTabela.has(normalizarNome(nomeCompleto))
  // Grupos/modelos com preço primeiro: o cliente vê de cara o que dá
  // para simular; os sem preço ficam depois, como "consultar na loja".
  const catalogo = catalogoDaTroca(modo)
    .map((grupo) => {
      const modelos = grupo.modelos
        .map((modelo) => ({
          ...modelo,
          gbs: [...modelo.gbs].sort(
            (a, b) =>
              Number(temPrecoNome(`${modelo.nome} ${rotuloGb(b)}`)) -
              Number(temPrecoNome(`${modelo.nome} ${rotuloGb(a)}`)),
          ),
        }))
        .sort(
          (a, b) =>
            Number(b.gbs.some((gb) => temPrecoNome(`${b.nome} ${rotuloGb(gb)}`))) -
            Number(a.gbs.some((gb) => temPrecoNome(`${a.nome} ${rotuloGb(gb)}`))),
        )
      return { ...grupo, modelos }
    })
    .sort(
      (a, b) =>
        Number(b.modelos.some((m) => m.gbs.some((gb) => temPrecoNome(`${m.nome} ${rotuloGb(gb)}`)))) -
        Number(a.modelos.some((m) => m.gbs.some((gb) => temPrecoNome(`${m.nome} ${rotuloGb(gb)}`)))),
    )
  const logoLoja = arquivoDaMarca(dados.lojaLogoChave || "") || logoDaMarca(dados.lojaNome)

  async function simular() {
    setErro("")
    const obrigatorias = ["tela", "bateria", "carcaca", "funcionamento", "peca"]
    if (!aparelho) return setErro("Escolha o seu aparelho.")
    if (obrigatorias.some((chave) => respostas[chave] === undefined) || !bateriaPct || bloqueado === null || faceId === null || comCaixa === null) {
      return setErro("Responda todas as perguntas — é com elas que sai o valor.")
    }
    setEnviando(true)
    try {
      const { data } = await api.post(`/clients/upgrade/publico/${token}/simular`, {
        aparelho,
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
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (falha: unknown) {
      const status = (falha as { response?: { status?: number } })?.response?.status
      setErro(status === 429 ? "Muitas simulações seguidas. Aguarde alguns minutos e tente de novo." : "Não consegui simular agora. Tente de novo em instantes.")
    } finally {
      setEnviando(false)
    }
  }

  const perguntas: Array<[string, string]> = [
    ["tela", "Como está a tela?"],
    ["bateria", "Como está a bateria?"],
    ["carcaca", "Como está a carcaça?"],
    ["funcionamento", "Está tudo funcionando?"],
    ["peca", "Já trocou alguma peça?"],
  ]

  return (
    <main className="up-publico">
      <section className="up-publico-card">
        {logoLoja ? (
          <img className="up-publico-logo" src={logoLoja} alt={dados.lojaNome} />
        ) : null}
        <p className="up-publico-loja">{dados.lojaNome}</p>
        <h1>Quanto pagamos no seu aparelho na troca?</h1>
        <p className="up-publico-nota">Responda as perguntas e veja o valor na hora. A proposta vale {dados.validadeDias} dias, sujeita à conferência do aparelho na loja.</p>

        {resultado ? (
          <div className="up-publico-resultado">
            <p>{aparelho}</p>
            {resultado.bloqueado ? (
              <strong>Aparelho bloqueado — não pegamos na troca.</strong>
            ) : (
              <>
                <span>Pagamos na troca</span>
                <strong>{brl(resultado.valorTroca)}</strong>
              </>
            )}
            <span>Proposta válida até {new Date(resultado.validoAte).toLocaleDateString("pt-BR")}.</span>
            <div className="up-publico-acoes">
              <button
                type="button"
                onClick={() =>
                  baixarPdfProposta({
                    lojaNome: resultado.lojaNome,
                    clienteNome: nome,
                    aparelho,
                    valorTroca: resultado.valorTroca,
                    validoAte: resultado.validoAte,
                    criterios: perguntas.map(([chave, titulo]) => ({
                      criterio: titulo.replace("?", ""),
                      label: dados.perguntas[chave as keyof Publico["perguntas"]][respostas[chave]]?.label || "",
                    })),
                  })
                }
              >
                Baixar PDF da proposta
              </button>
              <button type="button" onClick={() => setResultado(null)}>Simular outro aparelho</button>
            </div>
          </div>
        ) : (
          <>
            <h2>O que você tem para trocar?</h2>
            <div className="up-publico-chips">
              {tipos.map(([id, nomeTipo]) => (
                <button key={id} type="button" className={modo === id ? "on" : ""} onClick={() => { setModo(id); setAparelho("") }}>
                  {nomeTipo}
                </button>
              ))}
            </div>

            <h2>Qual é o modelo?</h2>
            <p className="up-publico-nota">Modelos apagados ainda não têm valor online — para esses, consulte na loja.</p>
            {catalogo.map((grupo) => (
              <div key={grupo.geracao}>
                <p className="up-publico-grupo">{grupo.geracao}</p>
                <div className="up-publico-chips">
                  {grupo.modelos.flatMap((modelo) =>
                    modelo.gbs.map((gb) => {
                      const nomeCompleto = `${modelo.nome} ${rotuloGb(gb)}`
                      const temPreco = temPrecoNome(nomeCompleto)
                      return (
                        <button
                          key={nomeCompleto}
                          type="button"
                          disabled={!temPreco}
                          className={aparelho === nomeCompleto ? "on" : ""}
                          onClick={() => setAparelho(nomeCompleto)}
                        >
                          {modelo.nome.replace(/^iPhone /, "")} {rotuloGb(gb)}
                          {!temPreco ? <small>consultar na loja</small> : null}
                        </button>
                      )
                    }),
                  )}
                </div>
              </div>
            ))}

            <h2>Como está o aparelho?</h2>
            <SimNao titulo="Está bloqueado (iCloud / operadora)?" valor={bloqueado} onEscolher={setBloqueado} />
            <SimNao titulo="Face ID / biometria funciona?" valor={faceId} onEscolher={setFaceId} />
            <label className="up-publico-campo">
              Saúde da bateria (%)
              <input value={bateriaPct} inputMode="numeric" onChange={(event) => setBateriaPct(event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Ex.: 87" />
            </label>
            {perguntas.map(([chave, titulo]) => (
              <div key={chave} className="up-publico-pergunta">
                <b>{titulo}</b>
                <div className="up-publico-chips">
                  {dados.perguntas[chave as keyof Publico["perguntas"]].map((opcao, indice) => (
                    <button
                      key={opcao.label}
                      type="button"
                      className={respostas[chave] === indice ? "on" : ""}
                      onClick={() => setRespostas((atual) => ({ ...atual, [chave]: indice }))}
                    >
                      {opcao.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <SimNao titulo="Acompanha caixa, nota e acessórios originais?" valor={comCaixa} onEscolher={setComCaixa} />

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

            {erro ? <p className="up-publico-erro">{erro}</p> : null}
            <button type="button" className="up-publico-simular" disabled={enviando} onClick={simular}>
              {enviando ? "Simulando…" : "Ver quanto pagam no meu aparelho"}
            </button>
          </>
        )}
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
