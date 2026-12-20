import { useEffect, useRef, useState } from "react"
import { Ban } from "lucide-react"
import {
  CONFIG_PADRAO,
  PERGUNTAS_TROCA,
  TIPOS_TROCA,
  perguntasDoTipo,
  descontosPadraoLinha,
  linhaDoModelo,
  type AvaliacaoConfig,
  type DescontosLinha,
  type ModeloPreco,
} from "./upgrade/calculo"
import { lerUpgrade, linkPublico, salvarUpgrade, upgradeEmCache } from "./upgrade/guardar"

/**
 * Tela de configuração da calculadora de upgrade.
 * Cada lojista tem a própria tabela; a de um não altera a de outro.
 * Só o lojista e os supervisores autorizados (e-mails na lista) editam.
 * Fica tudo no servidor.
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
  const configRef = useRef(config)
  const listaRef = useRef(lista)
  const editoresRef = useRef(editoresTexto)
  const podeEditarRef = useRef(podeEditar)
  const filaSalvar = useRef(Promise.resolve())
  const escolhaMexida = useRef(false)
  const tabelaPronta = useRef(false)
  configRef.current = config
  listaRef.current = lista
  editoresRef.current = editoresTexto
  podeEditarRef.current = podeEditar

  useEffect(() => {
    let vivo = true
    lerUpgrade()
      .then((dados) => {
        if (!vivo) return
        listaRef.current = dados.precos
        setLista(dados.precos)
        if (!escolhaMexida.current) {
          configRef.current = dados.config
          setConfig(dados.config)
        }
        podeEditarRef.current = dados.podeEditar
        setPodeEditar(dados.podeEditar)
        setToken(dados.publicToken)
        setLojas(dados.lojas || [])
        setEditoresTexto(dados.config.editores.join("\n"))
        tabelaPronta.current = true
        if (escolhaMexida.current) guardarEscolha(configRef.current)
      })
      .catch(() => {
        if (!vivo) return
        // Sem falar com o servidor não salva: a cópia do aparelho pode
        // estar zerada e gravar por cima apagaria os preços da base.
        tabelaPronta.current = false
        setAviso("Não consegui falar com o servidor. Mostrando a última tabela guardada neste aparelho.")
      })
    return () => {
      vivo = false
    }
  }, [])

  function editoresDaTela() {
    return editoresRef.current.split(/[\n,;]/).map((item) => item.trim().toLowerCase()).filter(Boolean)
  }

  async function salvar() {
    if (!tabelaPronta.current) {
      setAviso("Espere a tabela deste lojista carregar para salvar.")
      return
    }
    setSalvando(true)
    setAviso("")
    try {
      const dados = await salvarUpgrade(lista.filter((item) => item.nome.trim()), {
        ...config,
        editores: editoresDaTela(),
      })
      setLista(dados.precos)
      setConfig(dados.config)
      configRef.current = dados.config
      setLojas(dados.lojas || [])
      setNovoIndice(-1)
      setAviso("Configuração salva no servidor — vale só para este lojista.")
    } catch {
      setAviso("Não consegui salvar. Só o lojista e os supervisores autorizados editam a tabela.")
    } finally {
      setSalvando(false)
    }
  }

  function guardarEscolha(proxima: AvaliacaoConfig) {
    escolhaMexida.current = true
    configRef.current = proxima
    setConfig(proxima)
    if (!podeEditarRef.current || !tabelaPronta.current) return
    filaSalvar.current = filaSalvar.current.then(async () => {
      const enviado = configRef.current
      setSalvando(true)
      setAviso("")
      try {
        const dados = await salvarUpgrade(listaRef.current.filter((item) => item.nome.trim()), {
          ...enviado,
          editores: editoresDaTela(),
        })
        if (configRef.current === enviado) {
          setConfig(dados.config)
          configRef.current = dados.config
        }
        setLojas(dados.lojas || [])
        setAviso("Guardado. Vale na calculadora e no link do cliente.")
      } catch {
        setAviso("Não consegui salvar. Só o lojista e os supervisores autorizados editam a tabela.")
      } finally {
        setSalvando(false)
      }
    })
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

  function guardarTabela(avisoOk: string) {
    if (!podeEditarRef.current || !tabelaPronta.current) return
    filaSalvar.current = filaSalvar.current.then(async () => {
      const enviado = listaRef.current
      setSalvando(true)
      setAviso("")
      try {
        const dados = await salvarUpgrade(enviado.filter((item) => item.nome.trim()), {
          ...configRef.current,
          editores: editoresDaTela(),
        })
        if (listaRef.current === enviado) {
          listaRef.current = dados.precos
          setLista(dados.precos)
        }
        setLojas(dados.lojas || [])
        setAviso(avisoOk)
      } catch {
        setAviso("Não consegui salvar. Só o lojista e os supervisores autorizados editam a tabela.")
      } finally {
        setSalvando(false)
      }
    })
  }

  function removerModelo(indice: number) {
    if (!podeEditarRef.current) return
    if (!tabelaPronta.current) {
      setAviso("Espere a tabela deste lojista carregar para excluir.")
      return
    }
    const proxima = listaRef.current.filter((_, i) => i !== indice)
    listaRef.current = proxima
    setLista(proxima)
    setNovoIndice((atual) => (atual === indice ? -1 : atual > indice ? atual - 1 : atual))
    guardarTabela("Modelo excluído e guardado.")
  }

  function removerGrupo(grupo: { chave: string; nome: string; itens: Array<{ indice: number }> }) {
    if (!podeEditarRef.current) return
    if (!tabelaPronta.current) {
      setAviso("Espere a tabela deste lojista carregar para excluir.")
      return
    }
    const quantos = grupo.itens.length
    const ok = window.confirm(`Excluir o grupo ${grupo.nome}? Isso tira ${quantos} ${quantos === 1 ? "modelo" : "modelos"} da tabela e guarda na hora.`)
    if (!ok) return
    const indices = new Set(grupo.itens.map((item) => item.indice))
    const proxima = listaRef.current.filter((_, indice) => !indices.has(indice))
    listaRef.current = proxima
    setLista(proxima)
    setNovoIndice((atual) => {
      if (atual < 0) return atual
      if (indices.has(atual)) return -1
      let antes = 0
      for (const indice of indices) if (indice < atual) antes += 1
      return atual - antes
    })
    setGruposAbertos((atual) => atual.filter((chave) => chave !== grupo.chave))
    guardarTabela("Grupo excluído e guardado.")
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

  /**
   * Colunas de desconto ao lado do preço: só os estados que descontam.
   * O primeiro estado de cada pergunta é o perfeito (sem desconto), então
   * ele não vira coluna; o índice original é preservado para salvar certo.
   */
  const estadosQueDescontam = (opcoes: Array<{ label: string }>) =>
    opcoes.slice(1).map((opcao, indice) => ({ rotulo: opcao.label, indice: indice + 1 }))
  const colunasDesconto: Array<{
    titulo: string
    campo: "tela" | "bateria" | "carcaca" | "peca" | "faceId" | "semCaixa" | "camera" | "dockAudio" | "botaoVolume"
    rotulos: Array<{ rotulo: string; indice: number }>
  }> = [
    { titulo: "Bateria", campo: "bateria", rotulos: [{ rotulo: "Abaixo de 85%", indice: 2 }] },
    // Riscos leves não descontam: só profundos e trincada/com defeito viram coluna.
    { titulo: "Tela", campo: "tela", rotulos: estadosQueDescontam(config.opcoesTela).filter((item) => item.indice >= 2) },
    { titulo: "Face ID", campo: "faceId", rotulos: [{ rotulo: "Não funciona", indice: 0 }] },
    { titulo: "Câmera", campo: "camera", rotulos: [{ rotulo: "Com defeito", indice: 0 }] },
    { titulo: "Dock de áudio", campo: "dockAudio", rotulos: [{ rotulo: "Com defeito", indice: 0 }] },
    { titulo: "Botão de volume", campo: "botaoVolume", rotulos: [{ rotulo: "Com defeito", indice: 0 }] },
    { titulo: "Carcaça", campo: "carcaca", rotulos: estadosQueDescontam(config.opcoesCarcaca) },
    { titulo: "Peça não genuína", campo: "peca", rotulos: estadosQueDescontam(config.opcoesPecaTrocada) },
    { titulo: "Caixa", campo: "semCaixa", rotulos: [{ rotulo: "Sem caixa/acessórios", indice: 0 }] },
  ]

  function atualizarDesconto(
    chave: string,
    campo: (typeof colunasDesconto)[number]["campo"],
    indice: number,
    valor: number,
  ) {
    const atuais = config.descontosPorLinha[chave] ?? descontosPadraoLinha(config)
    const valores: DescontosLinha =
      campo === "faceId" || campo === "semCaixa" || campo === "camera" || campo === "dockAudio" || campo === "botaoVolume"
        ? { ...atuais, [campo]: valor }
        : {
            ...atuais,
            [campo]: atuais[campo].map((atual, i) => (i === indice ? valor : atual)),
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
        .pdv-precos {
          width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box;
          display: grid; gap: 14px; color: #1a1511;
        }
        .pdv-precos *, .pdv-precos *::before, .pdv-precos *::after { box-sizing: border-box; }
        .pdv-precos > section {
          width: 100%; max-width: 100%; min-width: 0; margin: 0;
          background: #fffdf8; border: 1px solid #ddd4c6; border-radius: 22px;
          padding: clamp(14px, 2vw, 22px); box-shadow: none;
        }
        .pdv-precos .pdv-bi-card { display: grid; gap: 12px; }
        .pdv-precos .pdv-cad-head { margin: 0 0 8px; }
        .pdv-precos h1 { margin: 0; font-size: clamp(1.35rem, 2.4vw, 1.75rem); line-height: 1.15; letter-spacing: -.03em; }
        .pdv-precos h2 { margin: 0; font-size: 1.08rem; line-height: 1.25; letter-spacing: -.02em; }
        .pdv-precos .pdv-bi-nota { margin: 0; color: #6f6252; line-height: 1.5; overflow-wrap: anywhere; }
        .pdv-precos .pdv-cad-actions {
          display: flex; flex-wrap: wrap; gap: 8px; margin: 0; min-width: 0;
        }
        .pdv-precos .pdv-cad-actions .pdv-cad-btn,
        .pdv-precos .pdv-bi-chips button,
        .pdv-precos button.pdv-up-seguir {
          min-height: 40px !important; height: auto !important;
          padding: 8px 16px !important; border-radius: 999px !important;
          font-size: .88rem !important; font-weight: 700 !important;
          white-space: normal; max-width: 100%;
        }
        .pdv-precos .pdv-bi-chips { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
        .pdv-precos input, .pdv-precos select, .pdv-precos textarea {
          max-width: 100%; min-width: 0; min-height: 40px;
          border: 1px solid #cfc6b8; border-radius: 10px;
          background: #fff; color: #1a1511; font: inherit; font-weight: 650;
          padding: 7px 10px;
        }
        .pdv-precos textarea { width: 100%; resize: vertical; line-height: 1.45; }
        .pdv-precos input:focus, .pdv-precos select:focus, .pdv-precos textarea:focus {
          outline: 2px solid rgba(196,165,116,.45); outline-offset: 1px; border-color: #c4a574;
        }
        .pdv-precos-grupo {
          border: 1px solid #e6dfd4; border-radius: 16px; background: #fff;
          margin: 0; overflow: hidden; max-width: 100%; min-width: 0;
        }
        .pdv-precos-grupo + .pdv-precos-grupo { margin-top: 10px; }
        .pdv-precos-grupo-cabeca, .pdv-precos-secao-cabeca {
          width: 100%; min-height: 52px; display: flex; align-items: center;
          justify-content: space-between; gap: 12px; padding: 10px 14px;
          background: #f7f4ef; border: 0; color: #1a1511; font: inherit;
          font-weight: 800; text-align: left;
        }
        .pdv-precos-grupo-abrir {
          flex: 1 1 auto; min-width: 0; min-height: 32px; display: flex; align-items: center;
          justify-content: space-between; gap: 12px; padding: 0; background: transparent;
          border: 0; color: inherit; font: inherit; font-weight: 800; text-align: left; cursor: pointer;
        }
        .pdv-precos-grupo-excluir {
          flex: 0 0 auto; height: 32px; min-height: 32px; padding: 0 14px;
          border-radius: 999px; border: 1px solid #e7c4bf; background: #fdecea;
          color: #c0392b !important; -webkit-text-fill-color: #c0392b !important;
          font: inherit; font-size: 0.82rem; font-weight: 700; cursor: pointer;
        }
        .pdv-precos-grupo-excluir:hover {
          transform: translateY(-1px); box-shadow: 0 4px 10px rgba(26, 21, 17, 0.16);
          background: #c0392b; color: #fffdf8 !important; -webkit-text-fill-color: #fffdf8 !important;
        }
        .pdv-root[data-surface="cream"] .pdv-main button.pdv-precos-grupo-excluir[type="button"] {
          background: #fdecea !important; background-color: #fdecea !important;
          border-color: #e7c4bf !important; color: #c0392b !important;
          -webkit-text-fill-color: #c0392b !important;
        }
        .pdv-root[data-surface="cream"] .pdv-main button.pdv-precos-grupo-excluir[type="button"]:hover {
          background: #c0392b !important; background-color: #c0392b !important;
          color: #fffdf8 !important; -webkit-text-fill-color: #fffdf8 !important;
        }
        .pdv-precos-secao-cabeca { padding: 0; background: transparent; cursor: pointer; }
        .pdv-precos-grupo-cabeca:hover { background: #f3e6d0; }
        .pdv-precos-grupo-abrir:focus-visible, .pdv-precos-grupo-excluir:focus-visible, .pdv-precos-secao-cabeca:focus-visible {
          outline: 2px solid #c4a574; outline-offset: 2px;
        }
        .pdv-precos-grupo-cabeca small, .pdv-precos-secao-cabeca small {
          color: #6f6252; font-weight: 650; white-space: nowrap;
        }
        .pdv-precos-secao-cabeca h2 { margin: 0; }
        .pdv-precos-grupo-corpo { display: grid; gap: 10px; padding: 12px; min-width: 0; }
        .pdv-precos .pdv-cad-table-wrap {
          width: 100%; max-width: 100%; min-width: 0; overflow-x: auto;
          border: 1px solid #e6dfd4; border-radius: 16px; background: #fff;
          -webkit-overflow-scrolling: touch;
        }
        .pdv-precos .pdv-cad-table { width: 100%; border-collapse: collapse; }
        .pdv-precos .pdv-cad-table th {
          background: #f4efe6; color: #1a1511; font-size: .78rem;
          line-height: 1.3; padding: 10px; vertical-align: bottom;
        }
        .pdv-precos .pdv-cad-table td { padding: 8px 10px; vertical-align: middle; }
        .pdv-precos-modelos table { min-width: 1880px; }
        .pdv-precos.pdv-padrao-lista .pdv-cad-table th.pdv-col-num.pdv-precos-grupo-col,
        .pdv-precos.pdv-padrao-lista .pdv-cad-table th.pdv-col-num.pdv-precos-estado-col {
          width: auto; white-space: normal; overflow: visible; overflow-wrap: break-word;
          word-break: normal; text-overflow: clip; text-align: center;
        }
        .pdv-precos-modelos th.pdv-precos-grupo-col { text-align: center; }
        .pdv-precos-modelos th.pdv-precos-estado-col {
          font-size: 11px; line-height: 1.3; white-space: normal; overflow-wrap: break-word;
          min-width: 132px; max-width: 168px;
        }
        .pdv-precos-modelos td.pdv-precos-desconto input { width: 64px; text-align: center; }
        .pdv-precos-modelos td.pdv-precos-modelo input { width: 100%; min-width: 180px; }
        .pdv-precos-modelos td.pdv-precos-tipo select { width: 100%; min-width: 108px; }
        .pdv-precos-modelos td.pdv-precos-preco input { width: 84px; text-align: center; }
        .pdv-precos .pdv-up-regras {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
          gap: 12px; min-width: 0;
        }
        .pdv-precos .pdv-up-regras label, .pdv-precos .pdv-up-campo, .pdv-precos .pdv-up-estado {
          display: grid; gap: 8px; margin: 0; min-width: 0;
          color: #1a1511; font-weight: 700; font-size: .88rem;
        }
        .pdv-precos .pdv-up-regras span { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .pdv-precos .pdv-up-regras input { width: 100%; text-align: center; }
        .pdv-precos .pdv-cad-table td input { width: 100%; text-align: center; }
        .pdv-precos .pdv-prod-off {
          width: 40px; height: 40px; min-height: 40px; display: inline-grid; place-items: center;
        }
        @media (max-width: 720px) {
          .pdv-precos { gap: 10px; }
          .pdv-precos > section { border-radius: 18px; padding: 14px; }
          .pdv-precos h1 { font-size: 1.35rem; }
          .pdv-precos h2 { font-size: 1.02rem; }
          .pdv-precos .pdv-cad-actions .pdv-cad-btn,
          .pdv-precos button.pdv-up-seguir { flex: 1 1 150px; }
          .pdv-precos .pdv-bi-chips button { flex: 1 1 calc(50% - 4px); }
          .pdv-precos-grupo-corpo { padding: 10px; }
          .pdv-precos-modelos { overflow: visible; border: 0; border-radius: 0; background: transparent; }
          .pdv-precos-modelos table, .pdv-precos-modelos tbody { display: block; width: 100%; min-width: 0; }
          .pdv-precos-modelos thead { display: none; }
          .pdv-precos-modelos tbody tr {
            display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
            gap: 10px 8px; align-items: end; width: 100%;
            padding: 12px; margin: 0 0 10px; border: 1px solid #e6dfd4;
            border-radius: 16px; background: #fff;
          }
          .pdv-precos-modelos td {
            display: block; width: auto !important; min-width: 0;
            padding: 0 !important; border: 0 !important;
          }
          .pdv-precos-modelos td[data-rotulo]::before {
            content: attr(data-rotulo); display: block; margin: 0 0 5px;
            color: #6f6252; font-size: 11px; font-weight: 750;
            letter-spacing: .035em; text-transform: uppercase; overflow-wrap: anywhere;
          }
          .pdv-precos-modelos .pdv-precos-modelo { grid-column: 1 / -1; }
          .pdv-precos-modelos input, .pdv-precos-modelos select { width: 100% !important; }
          .pdv-precos-modelos .pdv-precos-modelo input { font-weight: 750; }
          .pdv-precos-modelos .pdv-precos-remover { grid-column: 1 / -1; justify-self: end; }
          .pdv-precos-modelos .pdv-precos-remover button { width: 44px; height: 44px; min-height: 44px; }
        }
        @media (max-width: 420px) {
          .pdv-precos .pdv-bi-chips button { flex-basis: 100%; }
          .pdv-precos-grupo-cabeca, .pdv-precos-secao-cabeca { align-items: flex-start; flex-wrap: wrap; }
        }
      `}</style>
      {!podeEditar ? (
        <section className="pdv-bi-card">
          <p className="pdv-bi-nota">Você está vendo a tabela. Só o lojista e os supervisores autorizados editam preços e regras.</p>
        </section>
      ) : null}

      <section className="pdv-cad-sheet">
        <div className="pdv-cad-head">
          <h1>Configuração</h1>
        </div>
        <p className="pdv-bi-nota">Teto da tabela de troca: valor no aparelho perfeito, defeito desconta em R$. Toque numa linha (ex.: iPhone 13) para abrir: dentro, ao lado do preço de cada aparelho, ficam as colunas de desconto de cada peça/estado daquela linha (editar numa linha vale para a linha inteira). Só aparece na simulação o modelo com preço configurado aqui. Esta tabela é só deste lojista e não altera a de outras lojas.</p>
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
                <div className="pdv-precos-grupo-cabeca">
                  <button
                    type="button"
                    className="pdv-precos-grupo-abrir"
                    aria-expanded={aberto}
                    onClick={() => alternarGrupo(grupo.chave)}
                  >
                    <span>{grupo.nome}</span>
                    <small>
                      {grupo.itens.length} {grupo.itens.length === 1 ? "modelo" : "modelos"} {aberto ? "▾" : "▸"}
                    </small>
                  </button>
                  {podeEditar ? (
                    <button
                      type="button"
                      className="pdv-precos-grupo-excluir"
                      onClick={() => removerGrupo(grupo)}
                    >
                      Excluir grupo
                    </button>
                  ) : null}
                </div>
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
                              coluna.rotulos.map(({ rotulo }) => (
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
                                return coluna.rotulos.map(({ rotulo, indice: indiceEstado }) => {
                                  const valor =
                                    coluna.campo === "faceId" || coluna.campo === "semCaixa" || coluna.campo === "camera" || coluna.campo === "dockAudio" || coluna.campo === "botaoVolume"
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
        <p className="pdv-bi-nota">Por padrão vem tudo ligado. Tire o que a loja não pega: a escolha fica guardada na hora e vale igual na calculadora interna e no link do cliente.</p>
        <div className="pdv-bi-chips">
          {TIPOS_TROCA.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!podeEditar}
              className={config.tiposAtivos[item.id] ? "on" : ""}
              aria-pressed={config.tiposAtivos[item.id]}
              onClick={() => {
                const atual = configRef.current
                guardarEscolha({
                  ...atual,
                  tiposAtivos: { ...atual.tiposAtivos, [item.id]: !atual.tiposAtivos[item.id] },
                  androidAtivo: item.id === "android" ? !atual.tiposAtivos.android : atual.androidAtivo,
                })
              }}
            >
              {item.nome}
            </button>
          ))}
        </div>
      </section>

      <section className="pdv-bi-card">
        <h2>Perguntas por tipo</h2>
        <p className="pdv-bi-nota">
          Ligue e desligue cada pergunta por tipo: pergunta desligada some da calculadora e do link do cliente
          naquele tipo e não desconta nada. Por padrão vem tudo ligado. A escolha fica guardada na hora.
        </p>
        {TIPOS_TROCA.map((tipo) => {
          const perguntas = perguntasDoTipo(config, tipo.id)
          return (
            <div key={tipo.id} className="pdv-up-estado">
              <b>{tipo.nome}</b>
              <div className="pdv-bi-chips">
                {PERGUNTAS_TROCA.map((pergunta) => (
                  <button
                    key={pergunta.id}
                    type="button"
                    disabled={!podeEditar}
                    className={perguntas[pergunta.id] ? "on" : ""}
                    aria-pressed={perguntas[pergunta.id]}
                    onClick={() => {
                      const atual = configRef.current
                      const perguntasAtuais = perguntasDoTipo(atual, tipo.id)
                      guardarEscolha({
                        ...atual,
                        perguntasPorTipo: {
                          ...atual.perguntasPorTipo,
                          [tipo.id]: { ...perguntasAtuais, [pergunta.id]: !perguntasAtuais[pergunta.id] },
                        },
                      })
                    }}
                  >
                    {pergunta.nome}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </section>

      <section className="pdv-bi-card">
        <h2>Aparelho desejado</h2>
        <p className="pdv-bi-nota">
          Desligado por padrão: a opção de o cliente já querer trocar por um aparelho específico só aparece
          na calculadora e no link do cliente se você ativar aqui, na sua base. A escolha fica guardada na hora.
        </p>
        <div className="pdv-bi-chips">
          <button
            type="button"
            disabled={!podeEditar}
            className={config.aparelhoDesejadoAtivo ? "on" : ""}
            aria-pressed={Boolean(config.aparelhoDesejadoAtivo)}
            onClick={() => guardarEscolha({ ...configRef.current, aparelhoDesejadoAtivo: true })}
          >
            Mostrar aparelho desejado
          </button>
          <button
            type="button"
            disabled={!podeEditar}
            className={!config.aparelhoDesejadoAtivo ? "on" : ""}
            aria-pressed={!config.aparelhoDesejadoAtivo}
            onClick={() => guardarEscolha({ ...configRef.current, aparelhoDesejadoAtivo: false })}
          >
            Esconder (padrão)
          </button>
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
          <Regra rotulo="Desconto máximo" valor={config.descontoMaximo} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, descontoMaximo: valor })} />
          <Regra rotulo="Margem de negociação" valor={config.margemNegociacao} disabled={!podeEditar} onChange={(valor) => setConfig({ ...config, margemNegociacao: valor })} />
        </div>
        <p className="pdv-bi-nota">Acompanha acessórios acrescenta 2% do valor do aparelho, só interno — não aparece para o cliente. O valor final sempre arredonda para múltiplo de R$ 5.</p>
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
