const ROTULOS: Record<string, string> = {
  "model description": "Descrição do modelo",
  model: "Modelo",
  "model name": "Nome do modelo",
  manufacturer: "Fabricante",
  "imei number": "IMEI",
  "imei2 number": "IMEI 2",
  imei2: "IMEI 2",
  "meid number": "MEID",
  "serial number": "Número de série",
  "telephone technical support expires in": "Suporte técnico vence em",
  "telephone technical support expiration date": "Suporte técnico até",
  "telephone technical support": "Suporte técnico por telefone",
  "repairs and service coverage": "Cobertura de reparo",
  "repairs and service expires in": "Reparo vence em",
  "repairs and service expired by": "Reparo expirado há",
  "repairs and service expiration date": "Reparo válido até",
  "estimated purchase date": "Data estimada de compra",
  "warranty status": "Garantia",
  "icloud lock": "iCloud",
  "icloud status": "Situação do iCloud",
  "find my iphone": "Buscar iPhone",
  fmi: "Buscar iPhone",
  "demo unit": "Aparelho de demonstração",
  "loaner device": "Aparelho de empréstimo",
  "replaced device": "Aparelho substituído",
  "replacement device": "Aparelho de reposição",
  "refurbished device": "Aparelho recondicionado",
  "applecare eligible": "Elegível ao AppleCare",
  "valid purchase date": "Data de compra válida",
  "activation status": "Ativação",
  "registration status": "Registro",
  "blacklist status": "Blacklist",
  "general list status": "Lista geral",
  "blacklist records": "Registros na blacklist",
  "blacklisted by": "Bloqueado por",
  "blacklisted country": "País do bloqueio",
  "blacklisted on": "Bloqueado em",
  "blacklist reason": "Motivo da blacklist",
  "purchase country": "País de compra",
  "locked carrier": "Operadora",
  "sim-lock status": "Bloqueio de chip",
  "sim-lock": "Bloqueio de chip",
  "simlock status": "Bloqueio de chip",
  "mdm lock": "MDM",
}

const VALORES: Record<string, string> = {
  expired: "Expirado",
  active: "Ativo",
  "out of warranty": "Fora da garantia",
  "out of warranty (no coverage)": "Fora da garantia",
  "limited warranty": "Garantia limitada",
  "apple limited warranty": "Garantia limitada da Apple",
  off: "Desligado",
  on: "Ligado",
  yes: "Sim",
  no: "Não",
  activated: "Ativado",
  registered: "Registrado",
  clean: "Limpo",
  blacklisted: "Bloqueado",
  "stolen or lost": "Roubado ou perdido",
  stolen: "Roubado",
  lost: "Perdido",
  locked: "Bloqueado",
  unlocked: "Desbloqueado",
  "united states": "Estados Unidos",
  "united kingdom": "Reino Unido",
  brazil: "Brasil",
}

function chave(texto: string) {
  return texto.trim().toLowerCase().replace(/\s+/g, " ")
}

function traduzirDuracao(texto: string) {
  return texto
    .replace(/\b(\d+)\s+years\b/gi, "$1 anos")
    .replace(/\b(\d+)\s+year\b/gi, "$1 ano")
    .replace(/\b(\d+)\s+months\b/gi, "$1 meses")
    .replace(/\b(\d+)\s+month\b/gi, "$1 mês")
    .replace(/\b(\d+)\s+days\b/gi, "$1 dias")
    .replace(/\b(\d+)\s+day\b/gi, "$1 dia")
    .replace(/\band\b/gi, "e")
}

function traduzirValor(valor: string) {
  const direto = VALORES[chave(valor)]
  if (direto) return direto
  const politica = valor.match(/^(\d+)\s*-\s*US\s+(.+?)\s+Activation Policy$/i)
  if (politica) return `${politica[1]} - política de ativação ${politica[2]} (EUA)`
  return traduzirDuracao(valor)
}

function traduzirLinha(linha: string) {
  const corte = linha.indexOf(":")
  if (corte < 1) return linha
  const rotulo = linha.slice(0, corte).trim()
  const valor = linha.slice(corte + 1).trim()
  const nome = ROTULOS[chave(rotulo)] || rotulo
  return `${nome}: ${traduzirValor(valor)}`
}

export function linhasDoTexto(texto: string) {
  return texto
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, "")
    .split(/\r?\n/)
    .map((l) => traduzirLinha(l.trim()))
    .filter(Boolean)
}

export function valorDaLinha(linhas: string[], rotulo: string) {
  const prefixo = `${rotulo.toLowerCase()}:`
  const linha = linhas.find((item) => item.toLowerCase().startsWith(prefixo))
  return linha ? linha.slice(prefixo.length).trim() : ""
}

export function buscaDoModelo(modelo: string) {
  const antes = modelo.split(",")[0]?.trim() || modelo.trim()
  const semCapacidade = antes.replace(/\b\d+\s*(gb|tb)\b.*$/i, "").trim()
  return semCapacidade || antes
}

const ROTULOS_DA_APPLE = new Set([
  "descrição do modelo",
  "modelo",
  "nome do modelo",
  "fabricante",
  "imei",
  "imei 2",
  "meid",
  "número de série",
])

export function juntarConsultaCompleta(textoApple: string, textoBlacklist: string) {
  const apple = textoApple
    ? linhasDoTexto(textoApple).filter((linha) => !/^blacklist\s*:/i.test(linha))
    : ["Consulta da Apple: Não conferida"]
  const mundial = textoBlacklist ? linhasDoTexto(textoBlacklist) : ["Blacklist mundial: Não conferida"]
  const ja = new Set(apple.map((linha) => linha.toLowerCase()))
  const extras = mundial.filter((linha) => {
    const corte = linha.indexOf(":")
    const rotulo = (corte > 0 ? linha.slice(0, corte) : linha).trim().toLowerCase()
    if (ROTULOS_DA_APPLE.has(rotulo)) return false
    return !ja.has(linha.toLowerCase())
  })
  return [...apple, ...extras].join("\n")
}

export function aparelhoWifiSemChip(linhas: string[]) {
  const modelo = [
    valorDaLinha(linhas, "Descrição do modelo"),
    valorDaLinha(linhas, "Modelo"),
    valorDaLinha(linhas, "Nome do modelo"),
  ].join(" ")
  const operadora = valorDaLinha(linhas, "Operadora")
  const chip = valorDaLinha(linhas, "Bloqueio de chip")
  const ipad = /ipad/i.test(modelo)
  const wifi = /wi-?fi/i.test(modelo) || /wi-?fi/i.test(operadora)
  const celular = /cellular|celular|\b4g\b|\b5g\b|\blte\b/i.test(`${modelo} ${operadora}`)
  const semChip = !chip || /^n\/?a\b/i.test(chip) || /wi-?fi/i.test(operadora)
  return ipad && wifi && !celular && semChip
}

export function linhaImpedeSeguir(linha: string, linhas?: string[]) {
  const corte = linha.indexOf(":")
  const rotulo = corte > 0 ? linha.slice(0, corte).trim() : ""
  const valor = corte > 0 ? linha.slice(corte + 1).trim() : linha
  if ((rotulo === "iCloud" || rotulo === "Buscar iPhone") && /^ligado$/i.test(valor)) return true
  if (rotulo === "Blacklist" && valor && !/^limpo$/i.test(valor)) return true
  if (rotulo === "Motivo da blacklist" || rotulo === "Bloqueado por" || rotulo === "Bloqueado em" || rotulo === "País do bloqueio") return true
  if (rotulo === "Registros na blacklist" && /^[1-9]/.test(valor)) return true
  if (/não conferida|não concluída/i.test(valor)) {
    if (linhas && aparelhoWifiSemChip(linhas) && /^blacklist mundial$/i.test(rotulo)) return false
    return true
  }
  if (rotulo === "Bloqueio de chip" && /bloqueado/i.test(valor) && !/desbloqueado/i.test(valor)) return true
  if (rotulo === "MDM" && /^ligado$/i.test(valor)) return true
  if (/chimaera|roubado|perdido|stolen|lost/i.test(linha) && !/limpo/i.test(linha)) return true
  return false
}

const IMEIS_ICLOUD_LIBERADO = new Set(["358902518488692", "358902518415919"])

function soDigitos(valor: string) {
  return valor.replace(/\D/g, "")
}

function icloudLiberadoNesteAparelho(linhas: string[], imeiConsultado?: string) {
  const candidatos = [
    soDigitos(imeiConsultado || ""),
    soDigitos(valorDaLinha(linhas, "IMEI")),
    soDigitos(valorDaLinha(linhas, "IMEI 2")),
  ]
  return candidatos.some((imei) => IMEIS_ICLOUD_LIBERADO.has(imei))
}

export function motivosDeBloqueio(linhas: string[], imeiConsultado?: string) {
  const motivos: string[] = []
  const icloud = valorDaLinha(linhas, "iCloud") || valorDaLinha(linhas, "Buscar iPhone")
  if (/^ligado$/i.test(icloud) && !icloudLiberadoNesteAparelho(linhas, imeiConsultado)) motivos.push("iCloud ligado")
  const blacklist = linhas
    .filter((linha) => /^blacklist\s*:/i.test(linha))
    .map((linha) => linha.slice(linha.indexOf(":") + 1).trim())
    .find((valor) => valor && !/^limpo$/i.test(valor))
  if (blacklist) motivos.push(`Blacklist: ${blacklist}`)
  const registros = valorDaLinha(linhas, "Registros na blacklist")
  if (/^[1-9]/.test(registros) && !motivos.some((item) => item.startsWith("Blacklist:"))) motivos.push("Blacklist com registro")
  if (linhas.some((linha) => /^blacklist mundial:/i.test(linha) && /não conferida/i.test(linha)) && !aparelhoWifiSemChip(linhas)) {
    motivos.push("Blacklist mundial não conferida")
  }
  if (linhas.some((linha) => /^consulta da apple:/i.test(linha) && /não conferida/i.test(linha))) {
    motivos.push("Consulta da Apple não concluída")
  }
  const chip = valorDaLinha(linhas, "Bloqueio de chip")
  if (/bloqueado/i.test(chip) && !/desbloqueado/i.test(chip)) motivos.push("Chip bloqueado na operadora")
  const mdm = valorDaLinha(linhas, "MDM")
  if (/^ligado$/i.test(mdm)) motivos.push("MDM ligado")
  if (linhas.some((linha) => /chimaera|roubado|perdido|stolen|lost/i.test(linha) && !/limpo/i.test(linha))) {
    motivos.push("Aparelho marcado como roubado ou perdido")
  }
  return motivos
}
