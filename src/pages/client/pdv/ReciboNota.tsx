import { api } from "../../../services/api"
import { lojaAberta } from "../lojaAberta"
import { createCatalog, deleteCatalog, listCatalog, updateCatalog } from "../cadastros/catalog/catalogApi"
import { formatMoneyRs } from "../cadastros/produtos/types"

export type ReciboEmitente = {
  name: string
  document: string
  phone: string
  address: string
  city: string
}

export type ReciboDestinatario = {
  nome: string
  telefone?: string
  documento?: string
  email?: string
  endereco?: string
  logradouro?: string
  numero?: string
  bairro?: string
  cep?: string
  cidade?: string
  uf?: string
}

export type ReciboLinha = {
  code?: string
  name: string
  qty: number
  price: number
  discount: number
  serials?: string[]
  baterias?: Array<number | null>
  category?: string
}

export type ReciboPagamento = {
  method: string
  amount: number
  parcelas?: number
  detalhe?: string
  troca?: { code?: string; name?: string; imei?: string; bateria?: number | null }
}

function docMascara(raw: string) {
  const digitos = raw.replace(/\D/g, "")
  if (digitos.length === 11) return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
  if (digitos.length === 14) return digitos.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5")
  return raw.trim()
}

function texto(value?: string) {
  const limpo = (value || "").trim()
  return limpo && limpo !== "—" ? limpo : ""
}

const destinatariosProntos = new Map<string, ReciboDestinatario>()
const destinatariosEmCurso = new Map<string, Promise<ReciboDestinatario>>()

function chaveDestinatario(nome: string) {
  return nome.trim().toLocaleUpperCase("pt-BR")
}

export function destinatarioPronto(nome: string) {
  return destinatariosProntos.get(chaveDestinatario(nome))
}

export async function destinatarioPorNome(nome: string): Promise<ReciboDestinatario> {
  const chave = chaveDestinatario(nome)
  const pronto = destinatariosProntos.get(chave)
  if (pronto) return pronto
  const emCurso = destinatariosEmCurso.get(chave)
  if (emCurso) return emCurso
  return guardarDestinatario(nome)
}

export function esquecerDestinatario(nome?: string) {
  if (!nome?.trim()) {
    destinatariosProntos.clear()
    return
  }
  destinatariosProntos.delete(chaveDestinatario(nome))
}

export async function destinatarioAtual(nome: string, documento = "", storeId = ""): Promise<ReciboDestinatario> {
  return guardarDestinatario(nome, documento, storeId)
}

function guardarDestinatario(nome: string, documento = "", storeId = "") {
  const doc = documento.replace(/\D/g, "")
  const chave = doc.length === 11 || doc.length === 14 ? `doc:${doc}` : chaveDestinatario(nome)
  const pedido = buscarDestinatario(nome, documento, storeId).then((pessoa) => {
    destinatariosProntos.set(chaveDestinatario(pessoa.nome || nome), pessoa)
    if (pessoa.documento) destinatariosProntos.set(`doc:${pessoa.documento.replace(/\D/g, "")}`, pessoa)
    if (destinatariosEmCurso.get(chave) === pedido) destinatariosEmCurso.delete(chave)
    return pessoa
  })
  destinatariosEmCurso.set(chave, pedido)
  return pedido
}

function pessoaDoCliente(achou: Record<string, string>, nome: string): ReciboDestinatario {
  const rua = [achou.address, achou.number].map((parte) => texto(parte)).filter(Boolean).join(", ")
  const extra = [achou.neighborhood, achou.complement].map((parte) => texto(parte)).filter(Boolean).join(" · ")
  return {
    nome: texto(achou.name) || nome || "Consumidor final",
    documento: texto(achou.document),
    telefone: texto(achou.phone),
    email: texto(achou.email),
    endereco: [rua, extra].filter(Boolean).join(" — "),
    logradouro: texto(achou.address),
    numero: texto(achou.number),
    bairro: texto(achou.neighborhood),
    cep: texto(achou.cep),
    cidade: texto(achou.city),
    uf: texto(achou.state),
  }
}

async function buscarDestinatario(nome: string, documento = "", storeId = ""): Promise<ReciboDestinatario> {
  const base: ReciboDestinatario = { nome: nome || "Consumidor final" }
  const doc = documento.replace(/\D/g, "")
  const loja = storeId.trim() || lojaAberta()
  try {
    if (doc.length === 11 || doc.length === 14) {
      const { data } = await api.get("/clients/customers", { params: { document: doc, storeId: loja } })
      const achou = ((data.customers || []) as Array<Record<string, string>>)[0]
      if (achou) return pessoaDoCliente(achou, nome)
    }
    const termo = nome.trim()
    if (!termo || termo.toLocaleUpperCase("pt-BR") === "CONSUMIDOR FINAL") return base
    const { data } = await api.get("/clients/customers", { params: { search: termo, storeId: loja } })
    const lista = (data.customers || []) as Array<Record<string, string>>
    const alvo = termo.toLocaleUpperCase("pt-BR")
    const achou = lista.find((item) => (item.name || "").trim().toLocaleUpperCase("pt-BR") === alvo)
      || lista.find((item) => (item.name || "").trim().toLocaleUpperCase("pt-BR").includes(alvo))
      || (lista.length === 1 ? lista[0] : undefined)
    if (!achou) return base
    return pessoaDoCliente(achou, nome)
  } catch {
    return base
  }
}

function detalheTroca(pay: ReciboPagamento) {
  if (!pay.troca) return ""
  return {
    code: texto(pay.troca.code),
    name: texto(pay.troca.name),
    imei: texto(pay.troca.imei),
    bateria: pay.troca.bateria == null ? null : Number(pay.troca.bateria),
  }
}

function textoImei(imei: string, bateria: number | null | undefined) {
  return bateria == null || Number.isNaN(Number(bateria)) ? imei : `${imei} · Bateria ${bateria}%`
}

function rotuloDocumento(raw: string) {
  const digitos = raw.replace(/\D/g, "").length
  if (digitos === 11) return "CPF"
  if (digitos === 14) return "CNPJ"
  return "CPF/CNPJ"
}

function Campo({ label, value, largo }: { label: string; value?: string; largo?: boolean }) {
  return (
    <div className={largo ? "nf-campo nf-campo-largo" : "nf-campo"}>
      <span>{label}</span>
      <strong>{texto(value) || "\u00a0"}</strong>
    </div>
  )
}

function semAcento(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

function casa(texto: string, padrao: RegExp) {
  return padrao.test(semAcento(texto))
}

export function condicaoDoItem(category?: string, name?: string): "seminovo" | "novo" | "" {
  const categoria = category || ""
  if (casa(categoria, /\bseminovos?\b|\busados?\b|\brecondicionad/)) return "seminovo"
  if (casa(categoria, /\bnovos?\b|\blacrados?\b/)) return "novo"
  const produto = name || ""
  if (casa(produto, /\bseminovos?\b|\busados?\b|\brecondicionad/)) return "seminovo"
  if (casa(produto, /\bnovos?\b|\blacrados?\b/)) return "novo"
  return ""
}

const EXCLUSOES = "não sejam observadas as recomendações de uso e conservação do manual do fabricante; o defeito decorra de negligência, imperícia ou mau uso do comprador; o produto seja examinado, alterado ou reparado por terceiro sem autorização da vendedora; haja remoção ou alteração do número de série ou de componente interno; o lacre ou selo seja violado, quando houver; seja utilizada peça ou componente não original nem homologado; o sistema operacional original seja alterado; haja dano físico ou químico interno ou externo decorrente de queda, choque, líquido, oxidação, variação de tensão elétrica, calor excessivo, pressão sobre a tela ou agente da natureza; o defeito seja causado por equipamento a ele conectado; haja desgaste natural pelo tempo de uso; ou haja dano estético, inclusive arranhão, amassado ou rachadura."

function ordinal(n: number) {
  return `${n}ª`
}

function termoSeminovo(loja: string) {
  return [
    {
      titulo: "Do objeto",
      itens: [
        `Cláusula ${ordinal(1)}: O comprador adquire o produto seminovo descrito neste recibo, no estado em que se encontra, depois de conferidas as características aparentes e o funcionamento apresentado no ato da venda, pelo valor e pela forma de pagamento ajustados entre as partes. Essa ciência do estado aparente não afasta a garantia legal por vício oculto.`,
        `Cláusula ${ordinal(2)}: Por se tratar de aparelho seminovo, as informações e características relevantes foram prestadas pela ${loja} no ato da compra e podem ser complementadas pelo manual do fabricante.`,
        `Cláusula ${ordinal(3)}: A ${loja} não assegura que o aparelho jamais tenha sido aberto para reparo ou substituição de peça. O comprador declara ciência dessa condição.`,
      ],
    },
    {
      titulo: "Das obrigações do comprador",
      itens: [
        `Cláusula ${ordinal(4)}: Por se tratar de aparelho seminovo, a ${loja} orienta o comprador a evitar a exposição a líquidos e poeira, pois a resistência informada pelo fabricante não é permanente e pode diminuir com o uso.`,
        `Cláusula ${ordinal(5)}: O comprador compromete-se a utilizar o aparelho com proteção adequada e com acessórios originais ou homologados, e a instalar aplicativos pelos meios oficiais do fabricante.`,
      ],
    },
    {
      titulo: "Das obrigações da vendedora",
      itens: [
        `Cláusula ${ordinal(6)}: Se o produto apresentar falha ou vício de fabricação dentro do prazo de garantia, o comprador deverá procurar imediatamente a ${loja}. Reparo, avaliação ou abertura por terceiro não autorizado implica perda da garantia contratual.`,
        `Cláusula ${ordinal(7)}: A ${loja} terá o prazo de 30 (trinta) dias para sanar o vício, contado do recebimento do produto, nos termos do art. 18 do Código de Defesa do Consumidor.`,
        `Cláusula ${ordinal(8)}: Não sendo possível o reparo nesse prazo, e optando o comprador pela substituição, ela observará o estoque de seminovos do mesmo modelo e da mesma capacidade de armazenamento, sem obrigação de mesma cor ou da mesma saúde de bateria. A ${loja} entregará produto em condições de uso.`,
        `Cláusula ${ordinal(9)}: Se o reparo exigir formatação, cabe ao comprador manter cópia de segurança dos seus dados. A ${loja} não responde por contatos, imagens, vídeos ou demais dados que o comprador não tenha preservado.`,
      ],
    },
    {
      titulo: "Da garantia do produto",
      itens: [
        `Cláusula ${ordinal(10)}: A garantia legal do produto seminovo é de 90 (noventa) dias, contados da entrega ou da retirada em loja, nos termos do art. 26 do Código de Defesa do Consumidor, e será prestada pela ${loja} ou por quem ela indicar.`,
        `Cláusula ${ordinal(11)}: Não estão cobertos pela garantia os seguintes casos: ${EXCLUSOES}`,
        `Cláusula ${ordinal(12)}: Constatada alguma dessas hipóteses de exclusão, a ${loja} comunicará o comprador de que o reparo não será coberto de forma gratuita.`,
        `Cláusula ${ordinal(13)}: Depois dessa comunicação, o aparelho ficará à disposição para retirada na loja, mediante agendamento.`,
      ],
    },
  ]
}

function termoNovo(loja: string) {
  return [
    {
      titulo: "Do objeto",
      itens: [
        `Cláusula ${ordinal(1)}: O comprador adquire o produto novo descrito neste recibo, lacrado e em condições de uso, pelo valor e pela forma de pagamento ajustados entre as partes. A conferência das características informadas não afasta a garantia legal por vício.`,
        `Cláusula ${ordinal(2)}: Por se tratar de aparelho lacrado, o manual é o disponibilizado pelo fabricante, em meio impresso ou em seu canal oficial.`,
      ],
    },
    {
      titulo: "Das obrigações do comprador",
      itens: [
        `Cláusula ${ordinal(3)}: A ${loja} orienta o comprador a evitar a exposição a líquidos e poeira, pois a resistência informada pelo fabricante não é permanente e pode diminuir com o uso.`,
        `Cláusula ${ordinal(4)}: O comprador compromete-se a utilizar o aparelho com proteção adequada e com acessórios originais ou homologados, e a instalar aplicativos pelos meios oficiais do fabricante.`,
      ],
    },
    {
      titulo: "Das obrigações da vendedora",
      itens: [
        `Cláusula ${ordinal(5)}: Se o produto apresentar falha ou vício de fabricação dentro do prazo de garantia, o comprador deverá acionar o fabricante, sem submetê-lo a avaliação ou reparo de terceiro não autorizado, sob pena de perda da garantia do fabricante. A ${loja} permanece responsável nos limites do Código de Defesa do Consumidor.`,
        `Cláusula ${ordinal(6)}: A ${loja} prestará ao comprador as orientações necessárias para o exercício da garantia junto ao fabricante.`,
        `Cláusula ${ordinal(7)}: Se o reparo exigir formatação, cabe ao comprador manter cópia de segurança dos seus dados. A ${loja} não responde por contatos, imagens, vídeos ou demais dados que o comprador não tenha preservado.`,
      ],
    },
    {
      titulo: "Da garantia do produto",
      itens: [
        `Cláusula ${ordinal(8)}: A garantia contratual do fabricante é de 12 (doze) meses, contados da entrega ou da retirada em loja, e será exercida pelos procedimentos do fabricante, sem prejuízo da garantia legal.`,
        `Cláusula ${ordinal(9)}: Não estão cobertos pela garantia os seguintes casos: ${EXCLUSOES}`,
        `Cláusula ${ordinal(10)}: Constatada alguma dessas hipóteses de exclusão pela ${loja} ou pelo fabricante, o comprador será comunicado de que o reparo não será coberto de forma gratuita.`,
        `Cláusula ${ordinal(11)}: Depois dessa comunicação, o aparelho ficará à disposição para retirada na loja, mediante agendamento.`,
      ],
    },
  ]
}

export const TITULO_MANUTENCAO = "Termo de guarda para manutenção"
export const CORPO_MANUTENCAO = "A {{loja}} fica com o aparelho do cliente para manutenção. O aparelho será devolvido ao cliente ao fim do serviço."

export type TextoImpressao = {
  code: number
  nome: string
  titulo: string
  categoria: string
  corpo: string
  chave: string
  destino: string
  ordem: string
  ativo: boolean
}

export async function carregarTextosRecibo() {
  const items = await listCatalog("letter")
  return items.map((item) => ({
    code: item.code,
    nome: item.name,
    titulo: String(item.payload.titulo || ""),
    categoria: String(item.payload.categoria || ""),
    corpo: String(item.payload.corpo || ""),
    chave: String(item.payload.chave || ""),
    destino: String(item.payload.destino || ""),
    ordem: String(item.payload.ordem || ""),
    ativo: item.active !== false,
  }))
}

export function preencherTermoManutencao(corpo: string, dados: Record<string, string>) {
  let texto = corpo
  for (const [chave, valor] of Object.entries(dados)) {
    texto = texto.replaceAll(`{{${chave}}}`, valor || "")
  }
  return texto.trim()
}

export function textoDaManutencao(textos: TextoImpressao[]) {
  const lista = textos.filter((texto) => texto.ativo && texto.corpo.trim() && (texto.destino === "Manutenção" || (texto.chave === "manutencao" && texto.destino !== "Vendas")))
  lista.sort((a, b) => b.code - a.code)
  return lista[0]
}

let garantiaRecibo: Promise<void> | null = null

export function garantirTextosRecibo() {
  if (!garantiaRecibo) {
    garantiaRecibo = criarTextosRecibo().catch((error) => {
      garantiaRecibo = null
      throw error
    })
  }
  return garantiaRecibo
}

async function criarTextosRecibo() {
  const [cartas, categorias] = await Promise.all([
    listCatalog("letter"),
    listCatalog("product_category"),
  ])
  const vazio = cartas.find((item) => item.name === "RECIBO" && !String(item.payload.corpo || "").trim() && !String(item.payload.chave || ""))
  if (vazio) await deleteCatalog("letter", [vazio.code])
  const nomes = categorias.map((item) => item.name)
  const pares = [
    { condicao: "seminovo" as const, nome: "TERMO SEMINOVOS", titulo: "Termo de seminovos", ordem: "2" },
    { condicao: "novo" as const, nome: "TERMO NOVOS", titulo: "Termo de novos", ordem: "3" },
  ]
  for (const par of pares) {
    const chave = `recibo-${par.condicao}`
    if (cartas.some((item) => String(item.payload.chave || "") === chave)) continue
    const categoria = nomes.find((nome) => condicaoDoItem(nome) === par.condicao) || ""
    await createCatalog("letter", {
      name: par.nome,
      active: true,
      payload: {
        tipo: "Impressão",
        titulo: par.titulo,
        ordem: par.ordem,
        corpo: corpoDoTermo(par.condicao),
        categoria,
        chave,
        destino: "Vendas",
      },
    })
  }
  for (const carta of cartas) {
    const chave = String(carta.payload.chave || "")
    if (String(carta.payload.destino || "")) continue
    if (chave !== "recibo-seminovo" && chave !== "recibo-novo") continue
    await updateCatalog("letter", carta.code, { payload: { destino: "Vendas" } })
  }
  if (!cartas.some((item) => String(item.payload.chave || "") === "manutencao")) {
    await createCatalog("letter", {
      name: "TERMO DE MANUTENÇÃO",
      active: true,
      payload: {
        tipo: "Impressão",
        titulo: TITULO_MANUTENCAO,
        ordem: "4",
        corpo: CORPO_MANUTENCAO,
        categoria: "",
        chave: "manutencao",
        destino: "Manutenção",
      },
    })
  }
}

export function corpoDoTermo(condicao: "seminovo" | "novo") {
  const blocos = condicao === "seminovo" ? termoSeminovo("{{loja}}") : termoNovo("{{loja}}")
  return blocos.map((bloco) => [bloco.titulo.toUpperCase(), ...bloco.itens].join("\n")).join("\n\n")
}

function blocosDoCorpo(texto: TextoImpressao, loja: string, prefixo: string) {
  const linhas = texto.corpo.replaceAll("{{loja}}", loja).split("\n").map((linha) => linha.trim()).filter(Boolean)
  const blocos: Array<{ titulo: string; itens: string[]; chave: string }> = []
  let atual = { titulo: texto.titulo || texto.nome, itens: [] as string[], chave: `${prefixo}-0` }
  linhas.forEach((linha, index) => {
    const clausula = linha.toLowerCase().startsWith("cláusula") || linha.toLowerCase().startsWith("clausula")
    if (!clausula && atual.itens.length) {
      blocos.push(atual)
      atual = { titulo: linha, itens: [], chave: `${prefixo}-${index}` }
      return
    }
    if (!clausula) {
      atual.titulo = linha
      return
    }
    atual.itens.push(linha)
  })
  if (atual.itens.length || atual.titulo) blocos.push(atual)
  return blocos
}

function textoDaCondicao(textos: TextoImpressao[], condicao: "seminovo" | "novo") {
  return textos.find((texto) => texto.corpo.trim() && (texto.chave === `recibo-${condicao}` || condicaoDoItem(texto.categoria) === condicao))
}

function termosDaNota(loja: string, lines: ReciboLinha[], textos: TextoImpressao[] = []) {
  const condicoes = lines.map((line) => condicaoDoItem(line.category, line.name))
  const temSeminovo = condicoes.includes("seminovo")
  const temNovo = condicoes.includes("novo")
  const seminovo = temSeminovo || !temNovo
  const novo = temNovo
  const ambos = seminovo && novo
  const blocos: Array<{ titulo: string; itens: string[]; chave: string }> = []
  const salvoSeminovo = seminovo ? textoDaCondicao(textos, "seminovo") : undefined
  const salvoNovo = novo ? textoDaCondicao(textos, "novo") : undefined
  if (salvoSeminovo) blocos.push(...blocosDoCorpo(salvoSeminovo, loja, "s"))
  else if (seminovo) {
    for (const bloco of termoSeminovo(loja)) {
      blocos.push({ ...bloco, titulo: ambos ? `${bloco.titulo} — seminovos` : bloco.titulo, chave: `s-${bloco.titulo}` })
    }
  }
  if (salvoNovo) blocos.push(...blocosDoCorpo(salvoNovo, loja, "n"))
  else if (novo) {
    for (const bloco of termoNovo(loja)) {
      blocos.push({ ...bloco, titulo: ambos ? `${bloco.titulo} — novos` : bloco.titulo, chave: `n-${bloco.titulo}` })
    }
  }
  const garantia = ambos
    ? `Cláusula 4ª: A garantia é exercida pelo comprador qualificado neste recibo, mediante a apresentação deste termo. No produto seminovo, o acionamento é feito perante a ${loja}. No produto novo, a garantia do fabricante observa os procedimentos do fabricante, com o auxílio da ${loja}.`
    : seminovo
      ? `Cláusula 4ª: A garantia deste termo é exercida exclusivamente pelo comprador nele qualificado, perante a ${loja}, mediante a apresentação deste recibo.`
      : `Cláusula 4ª: A garantia deste termo é exercida pelo comprador nele qualificado, mediante a apresentação deste recibo, observando-se os procedimentos do fabricante, com o auxílio da ${loja}.`
  blocos.push({
    chave: "gerais",
    titulo: "Disposições gerais",
    itens: [
      `Cláusula 1ª: Ao assinar este instrumento, o comprador autoriza a ${loja} a utilizar sua imagem, em fotografia ou vídeo, nas redes da loja, para divulgação comercial, de forma gratuita. A autorização pode ser revogada para usos futuros, por pedido dirigido à ${loja}, sem atingir material já publicado de boa-fé.`,
      `Cláusula 2ª: A cessão de uso da imagem não gera pagamento ao comprador e ocorre de forma voluntária, limitada à finalidade indicada na cláusula anterior.`,
      `Cláusula 3ª: A empresa participante desta negociação é a ${loja}, identificada pelo documento constante deste recibo.`,
      garantia,
    ],
  })
  return blocos
}

export function ReciboNota({
  codigo,
  data,
  emitente,
  destinatario,
  vendedor,
  notas,
  lines,
  payments,
  total,
  received,
  changeAmount,
  taxaEntrega = 0,
  textos = [],
}: {
  codigo: string
  data: string
  emitente: ReciboEmitente
  destinatario: ReciboDestinatario
  vendedor: string
  notas: string
  lines: ReciboLinha[]
  payments: ReciboPagamento[]
  total: number
  received: number
  changeAmount: number
  taxaEntrega?: number
  textos?: TextoImpressao[]
}) {
  const loja = emitente.name || "Loja"
  const documentoLoja = texto(emitente.document)
  const rotuloLoja = rotuloDocumento(documentoLoja)
  const pago = payments.reduce((sum, pay) => sum + pay.amount, 0)
  const desconto = lines.reduce((sum, line) => sum + Math.max(0, line.discount) * line.qty, 0)
  const entrega = Math.max(0, Number(taxaEntrega) || 0)
  const documento = texto(destinatario.documento)
  return (
    <article className="nf-sheet">
      <div className="nf-canhoto">
        <p>
          RECIBO DE {loja.toUpperCase()}
          {documentoLoja ? ` — ${rotuloLoja} ${docMascara(documentoLoja)}` : ""}
          {" — OS PRODUTOS E/OU SERVIÇOS CONSTANTES NO PEDIDO"}
        </p>
        <div className="nf-canhoto-cols">
          <div>
            <span>Data de recebimento</span>
            <strong>{data}</strong>
          </div>
          <div>
            <span>Identificação e assinatura do recebedor</span>
          </div>
        </div>
      </div>

      <header className="nf-emit">
        <div>
          <strong>{loja}</strong>
          {texto(emitente.address) ? <p>{emitente.address}</p> : null}
          {texto(emitente.city) ? <p>{emitente.city}</p> : null}
          <p>
            {rotuloLoja}: {documentoLoja ? docMascara(documentoLoja) : "—"}
          </p>
          <p>Telefone: {texto(emitente.phone) || "—"}</p>
        </div>
        <div className="nf-emit-id">
          <p>{data}</p>
          <p>VENDEDOR: {texto(vendedor) || "—"}</p>
          <span>Recibo da venda</span>
          <strong>{codigo || "—"}</strong>
        </div>
      </header>

      <section className="nf-box">
        <h3>Destinatário / Remetente</h3>
        <div className="nf-grid nf-grid-4">
          <Campo label="Nome / Razão social" value={destinatario.nome || "Consumidor final"} largo />
          <Campo label="Telefone" value={destinatario.telefone} />
          <Campo label="CPF" value={documento ? docMascara(documento) : ""} />
          <Campo label="E-mail" value={destinatario.email} />
        </div>
        <div className="nf-grid nf-grid-4">
          <Campo label="Endereço" value={destinatario.endereco} largo />
          <Campo label="CEP" value={destinatario.cep} />
          <Campo label="Cidade" value={destinatario.cidade} />
          <Campo label="Estado" value={destinatario.uf} />
        </div>
      </section>

      <section className="nf-box">
        <h3>Dados do produto</h3>
        <table>
          <thead>
            <tr>
              <th>Cód.</th>
              <th>Produto</th>
              <th className="nf-num">Qtd</th>
              <th className="nf-num">Valor unitário</th>
              <th className="nf-num">Desconto</th>
              <th className="nf-num">Valor total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const ajuste = Number(line.discount) || 0
              const unit = Math.max(0, line.price - (ajuste < 0 ? ajuste : 0))
              const off = ajuste > 0 ? ajuste : 0
              const seriais = (line.serials || []).map((item) => item.trim()).filter(Boolean)
              return (
                <tr key={`${line.name}-${index}`}>
                  <td>{line.code || "—"}</td>
                  <td>
                    {line.name}
                    {seriais.length ? <div>IMEI/Serial: {seriais.map((item, serialIndex) => textoImei(item, line.baterias?.[serialIndex])).join(" · ")}</div> : null}
                  </td>
                  <td className="nf-num">{line.qty}</td>
                  <td className="nf-num">{formatMoneyRs(unit)}</td>
                  <td className="nf-num">{ajuste < 0 ? "" : off > 0 ? formatMoneyRs(off) : ""}</td>
                  <td className="nf-num">{formatMoneyRs(line.qty * Math.max(0, unit - (ajuste > 0 ? ajuste : 0)))}</td>
                </tr>
              )
            })}
            {entrega > 0 ? (
              <tr>
                <td />
                <td>Taxa de entrega</td>
                <td className="nf-num">1</td>
                <td className="nf-num">{formatMoneyRs(entrega)}</td>
                <td />
                <td className="nf-num">{formatMoneyRs(entrega)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Total</td>
              <td className="nf-num">{desconto > 0 ? formatMoneyRs(desconto) : ""}</td>
              <td className="nf-num">{formatMoneyRs(total)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="nf-box">
        <h3>Pagamento</h3>
        <table>
          <thead>
            <tr>
              <th>Forma de pagamento</th>
              <th>Detalhes</th>
              <th className="nf-num">Valor pago</th>
              <th className="nf-num">Parcelas</th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={4}>Sem pagamento informado</td>
              </tr>
            ) : payments.map((pay, index) => {
              const troca = detalheTroca(pay)
              return (
                <tr key={`${pay.method}-${index}`}>
                  <td>{pay.method}</td>
                  <td>
                    {troca ? (
                      <>
                        {troca.code ? <div>Cód. {troca.code}</div> : null}
                        <div>{troca.name || "Aparelho da troca"}</div>
                        {troca.imei ? <div>IMEI: {textoImei(troca.imei, troca.bateria)}</div> : null}
                      </>
                    ) : (texto(pay.detalhe) || "")}
                  </td>
                  <td className="nf-num">{formatMoneyRs(pay.amount)}</td>
                  <td className="nf-num">{pay.parcelas && pay.parcelas > 1 ? pay.parcelas : 1}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              <td className="nf-num">{formatMoneyRs(payments.length ? pago : received)}</td>
              <td />
            </tr>
            {changeAmount > 0 ? (
              <tr>
                <td colSpan={2}>Troco</td>
                <td className="nf-num">{formatMoneyRs(changeAmount)}</td>
                <td />
              </tr>
            ) : null}
          </tfoot>
        </table>
      </section>

      <section className="nf-box">
        <h3>Observação</h3>
        <p className="nf-note">{texto(notas) || "\u00a0"}</p>
      </section>

      <section className="nf-box nf-clausulas">
        <h3>Dados adicionais</h3>
        {termosDaNota(loja, lines, textos).map((bloco) => (
          <div key={bloco.chave}>
            <h4>{bloco.titulo}</h4>
            {bloco.itens.map((item) => <p key={item.slice(0, 40)}>{item}</p>)}
          </div>
        ))}
      </section>

      <footer className="nf-sign">
        <div className="nf-sign-lines">
          <span />
          <span />
          <span />
        </div>
        <div className="nf-sign-names">
          <strong>{destinatario.nome || "Recebedor"}</strong>
          <em>Obrigado pela preferência.</em>
          <strong>{loja}</strong>
        </div>
      </footer>
    </article>
  )
}
