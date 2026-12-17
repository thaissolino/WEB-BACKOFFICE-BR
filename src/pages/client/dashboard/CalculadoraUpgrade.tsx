import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  brl,
  calcularTroca,
  catalogoDaTroca,
  parcela12,
  precoDoModelo,
  rotuloGb,
  type OpcaoEstado,
} from "./upgrade/calculo"
import { lerConfig, lerPrecos, listarLaudos, salvarLaudo, type LaudoUpgrade } from "./upgrade/guardar"

const ETAPAS = ["tipo", "modelo", "estado", "caixa", "cliente", "resultado"] as const

function telefoneValido(valor: string) {
  return valor.replace(/\D/g, "").length >= 10
}

export default function CalculadoraUpgrade() {
  const navigate = useNavigate()
  const config = lerConfig()
  const precos = lerPrecos()
  const [aba, setAba] = useState<"calculadora" | "laudos">("calculadora")
  const [etapa, setEtapa] = useState(0)
  const [modo, setModo] = useState<"iphone" | "macbook" | "ipad">("iphone")
  const [chave, setChave] = useState("")
  const [gb, setGb] = useState(0)
  const [precoManual, setPrecoManual] = useState("")
  const [idxTela, setIdxTela] = useState(0)
  const [idxBateria, setIdxBateria] = useState(0)
  const [idxCarcaca, setIdxCarcaca] = useState(0)
  const [idxFunc, setIdxFunc] = useState(0)
  const [idxPeca, setIdxPeca] = useState(0)
  const [comCaixa, setComCaixa] = useState(true)
  const [cliente, setCliente] = useState("")
  const [telefone, setTelefone] = useState("")
  const [querNovo, setQuerNovo] = useState(false)
  const [nomeNovo, setNomeNovo] = useState("")
  const [precoNovo, setPrecoNovo] = useState("")
  const [erro, setErro] = useState("")
  const [laudos, setLaudos] = useState<LaudoUpgrade[]>(() => listarLaudos())

  const catalogo = catalogoDaTroca(modo)
  const modelo = catalogo.flatMap((grupo) => grupo.modelos).find((item) => item.chave === chave) || null
  const cadastrado = modelo && gb ? precoDoModelo(precos, modelo.chave, gb) : null

  const aparelho = useMemo(() => {
    if (!modelo || !gb) return null
    const base = cadastrado ? cadastrado.precoBase : Number(precoManual) || 0
    return { nome: `${modelo.nome} ${rotuloGb(gb)}`, precoBase: base }
  }, [modelo, gb, cadastrado, precoManual])

  const tela = config.opcoesTela[idxTela]
  const bateria = config.opcoesBateria[idxBateria]
  const carcaca = config.opcoesCarcaca[idxCarcaca]
  const funcionamento = config.opcoesFuncionamento[idxFunc]
  const peca = config.opcoesPecaTrocada[idxPeca]
  const calculo = aparelho
    ? calcularTroca({
        precoBase: aparelho.precoBase,
        tela,
        bateria,
        carcaca,
        funcionamento,
        peca,
        comAcessorios: comCaixa,
        bonusAcessorios: config.bonusAcessorios,
        descontoMaximo: config.descontoMaximo,
      })
    : null
  const valor = calculo?.valorTroca || 0
  const margem = config.margemNegociacao
  const minimo = valor * (1 - margem)
  const maximo = valor * (1 + margem)
  const precoDesejado = Number(precoNovo) || 0
  const diferenca = precoDesejado - valor
  const doze = querNovo ? parcela12(Math.max(0, diferenca)) : null

  function seguir() {
    setErro("")
    if (ETAPAS[etapa] === "modelo" && !aparelho?.precoBase) {
      setErro("Escolha o aparelho e um valor base.")
      return
    }
    setEtapa((atual) => Math.min(atual + 1, ETAPAS.length - 1))
  }

  function gravar() {
    if (!cliente.trim()) {
      setErro("Informe o nome do cliente.")
      return
    }
    if (!telefoneValido(telefone)) {
      setErro("Informe o telefone com DDD.")
      return
    }
    salvarLaudo({
      clienteNome: cliente.trim(),
      clienteTelefone: telefone,
      aparelho: aparelho?.nome || "",
      valorTroca: valor,
      laudo: {
        precoBase: aparelho?.precoBase || 0,
        criterios: [
          ["Tela", tela],
          ["Bateria", bateria],
          ["Carcaça", carcaca],
          ["Funcionamento", funcionamento],
          ["Peça trocada", peca],
        ].map(([criterio, opcao]) => ({ criterio, label: (opcao as OpcaoEstado).label, desconto: (opcao as OpcaoEstado).desconto })),
        comCaixa,
        valorTroca: valor,
        margemMin: minimo,
        margemMax: maximo,
      },
    })
    setLaudos(listarLaudos())
    setEtapa(ETAPAS.length - 1)
    setErro("")
  }

  function novo() {
    setEtapa(0)
    setChave("")
    setGb(0)
    setPrecoManual("")
    setCliente("")
    setTelefone("")
    setErro("")
    setComCaixa(true)
  }

  const textoWhats = encodeURIComponent(
    ["Avaliação de troca", "", `Aparelho: ${aparelho?.nome || "—"}`, `Valor de troca: ${brl(valor)}`, cliente ? `Cliente: ${cliente}` : ""].filter(Boolean).join("\n"),
  )

  return (
    <div className="pdv-up pdv-upgrade pdv-cad-page pdv-cli-page pdv-padrao-lista">
      <div className="pdv-cad-actions">
        <button type="button" className={aba === "calculadora" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("calculadora")}>Calculadora</button>
        <button type="button" className={aba === "laudos" ? "pdv-cad-btn on" : "pdv-cad-btn"} onClick={() => setAba("laudos")}>Avaliações realizadas</button>
        <button type="button" className="pdv-cad-btn" onClick={() => navigate("/client/ferramentas/precos")}>Preços</button>
      </div>

      {aba === "laudos" ? (
        <section className="pdv-bi-card">
          <h2>Laudos dos últimos 30 dias</h2>
          {laudos.length === 0 ? <p className="pdv-bi-vazio">Nenhuma avaliação salva neste computador.</p> : (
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
                      <td className="pdv-col-texto">{item.clienteNome}<small>{item.clienteTelefone}</small></td>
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
        <section className="pdv-bi-card">
          <p className="pdv-up-passo">Passo {etapa + 1} de {ETAPAS.length}</p>
          <div className="pdv-bi-trilho"><i style={{ width: `${((etapa + 1) / ETAPAS.length) * 100}%` }} /></div>

          {ETAPAS[etapa] === "tipo" ? (
            <>
              <h2>O que o cliente trouxe?</h2>
              <p className="pdv-bi-nota">Na troca a loja pega iPhone, MacBook e iPad.</p>
              <div className="pdv-up-tipos pdv-up-tipos-aparelho">
                {([["iphone", "iPhone", "Do 11 ao 17"], ["macbook", "MacBook", "Air e Pro"], ["ipad", "iPad", "iPad, Air, Pro e mini"]] as const).map(([id, nome, texto]) => (
                  <button key={id} type="button" className={modo === id ? "on" : ""} onClick={() => { setModo(id); setChave(""); setGb(0); setPrecoManual(""); setEtapa(1) }}>
                    {nome}
                    <small>{texto}</small>
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {ETAPAS[etapa] === "modelo" ? (
            <>
              <h2>{modo === "macbook" ? "Qual MacBook?" : modo === "ipad" ? "Qual iPad?" : "Qual iPhone?"}</h2>
              {catalogo.map((grupo) => (
                <div key={grupo.geracao} className="pdv-up-geracao">
                  <span>{grupo.geracao}</span>
                  <div className="pdv-bi-chips">
                    {grupo.modelos.map((item) => (
                      <button key={item.chave} type="button" className={chave === item.chave ? "on" : ""} onClick={() => { setChave(item.chave); setGb(0); setPrecoManual("") }}>{item.nome.replace(/^iPhone /, "")}</button>
                    ))}
                  </div>
                </div>
              ))}
              {modelo ? (
                <div className="pdv-bi-chips">
                  {modelo.gbs.map((item) => {
                    const preco = precoDoModelo(precos, modelo.chave, item)
                    return (
                      <button key={item} type="button" className={gb === item ? "on" : ""} onClick={() => setGb(item)}>
                        {rotuloGb(item)}
                        <small>{preco ? brl(preco.precoBase) : "sem preço"}</small>
                      </button>
                    )
                  })}
                </div>
              ) : null}
              {modelo && gb && !cadastrado ? (
                <label className="pdv-up-campo">
                  Valor base deste laudo
                  <input value={precoManual} inputMode="decimal" onChange={(event) => setPrecoManual(event.target.value)} placeholder="0,00" />
                </label>
              ) : null}
            </>
          ) : null}

          {ETAPAS[etapa] === "estado" ? (
            <>
              <h2>Como está o aparelho?</h2>
              <Estado titulo="Tela" opcoes={config.opcoesTela} indice={idxTela} onEscolher={setIdxTela} />
              <Estado titulo="Bateria" opcoes={config.opcoesBateria} indice={idxBateria} onEscolher={setIdxBateria} />
              <Estado titulo="Carcaça" opcoes={config.opcoesCarcaca} indice={idxCarcaca} onEscolher={setIdxCarcaca} />
              <Estado titulo="Funcionamento" opcoes={config.opcoesFuncionamento} indice={idxFunc} onEscolher={setIdxFunc} />
              <Estado titulo="Peça trocada" opcoes={config.opcoesPecaTrocada} indice={idxPeca} onEscolher={setIdxPeca} />
            </>
          ) : null}

          {ETAPAS[etapa] === "caixa" ? (
            <>
              <h2>Acompanha caixa e acessórios originais?</h2>
              <div className="pdv-up-tipos">
                <button type="button" className={comCaixa ? "on" : ""} onClick={() => setComCaixa(true)}>Sim</button>
                <button type="button" className={!comCaixa ? "on" : ""} onClick={() => setComCaixa(false)}>Não</button>
              </div>
              <p className="pdv-bi-nota">Com caixa e acessórios soma {Math.round(config.bonusAcessorios * 100)}%.</p>
            </>
          ) : null}

          {ETAPAS[etapa] === "cliente" ? (
            <>
              <h2>Para quem é a avaliação?</h2>
              <label className="pdv-up-campo">Nome<input value={cliente} onChange={(event) => setCliente(event.target.value)} /></label>
              <label className="pdv-up-campo">Telefone<input value={telefone} onChange={(event) => setTelefone(event.target.value)} placeholder="(27) 99999-9999" /></label>
              <label className="pdv-up-check">
                <input type="checkbox" checked={querNovo} onChange={(event) => setQuerNovo(event.target.checked)} />
                Cliente já quer trocar por um aparelho específico
              </label>
              {querNovo ? (
                <>
                  <label className="pdv-up-campo">Aparelho desejado<input value={nomeNovo} onChange={(event) => setNomeNovo(event.target.value)} /></label>
                  <label className="pdv-up-campo">Preço do desejado<input value={precoNovo} inputMode="decimal" onChange={(event) => setPrecoNovo(event.target.value)} /></label>
                </>
              ) : null}
            </>
          ) : null}

          {ETAPAS[etapa] === "resultado" ? (
            <div className="pdv-up-resultado">
              <p>{aparelho?.nome || "Aparelho"}</p>
              <strong>{brl(valor)}</strong>
              <span>Margem de negociação: {brl(minimo)} a {brl(maximo)}</span>
              {querNovo && precoDesejado > 0 ? (
                <span>{nomeNovo || "Aparelho desejado"}: {diferenca >= 0 ? `diferença ${brl(diferenca)}` : `crédito ${brl(Math.abs(diferenca))}`}{doze ? ` · 12x de ${brl(doze.valorParcela)}` : ""}</span>
              ) : null}
              {calculo?.descontos.map((item) => (
                <small key={item.criterio}>{item.criterio}: {item.item.label} (−{Math.round(item.item.desconto * 100)}%)</small>
              ))}
              <div className="pdv-cad-actions">
                <a className="pdv-cad-btn" href={`https://wa.me/?text=${textoWhats}`} target="_blank" rel="noreferrer">WhatsApp</a>
                <button type="button" className="pdv-cad-btn" onClick={novo}>Nova avaliação</button>
              </div>
            </div>
          ) : null}

          {erro ? <p className="pdv-up-erro">{erro}</p> : null}
          {ETAPAS[etapa] !== "tipo" && ETAPAS[etapa] !== "resultado" ? (
            <div className="pdv-cad-actions">
              <button type="button" className="pdv-cad-btn" onClick={() => setEtapa((atual) => Math.max(0, atual - 1))}>Voltar</button>
              {ETAPAS[etapa] === "cliente" ? <button type="button" className="pdv-up-seguir" onClick={gravar}>Salvar e ver resultado</button> : <button type="button" className="pdv-up-seguir" onClick={seguir}>Continuar</button>}
            </div>
          ) : null}
          {aparelho && ETAPAS[etapa] !== "resultado" ? <p className="pdv-up-agora">{aparelho.nome} · {brl(valor || aparelho.precoBase)}</p> : null}
          <p className="pdv-bi-nota">A parcela em 12x, quando houver diferença na troca, usa a taxa de {TAXAS[0]}%. O laudo fica neste computador por 30 dias.</p>
        </section>
      )}
    </div>
  )
}

const TAXAS = [12.9]

function Estado({ titulo, opcoes, indice, onEscolher }: { titulo: string; opcoes: OpcaoEstado[]; indice: number; onEscolher: (indice: number) => void }) {
  return (
    <div className="pdv-up-estado">
      <b>{titulo}</b>
      <div className="pdv-bi-chips">
        {opcoes.map((opcao, item) => (
          <button key={opcao.label} type="button" className={indice === item ? "on" : ""} onClick={() => onEscolher(item)}>
            {opcao.label}
            {opcao.desconto > 0 ? <small>−{Math.round(opcao.desconto * 100)}%</small> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
