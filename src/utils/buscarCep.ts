export type EnderecoCep = {
  address: string
  neighborhood: string
  city: string
  state: string
  complement: string
  parcial: boolean
}

function texto(value: unknown) {
  return String(value || "").trim()
}

function maiusculo(value: string) {
  return value.toLocaleUpperCase("pt-BR")
}

function endereco(parts: {
  address?: unknown
  neighborhood?: unknown
  city?: unknown
  state?: unknown
  complement?: unknown
}, parcial = false): EnderecoCep | null {
  const city = maiusculo(texto(parts.city))
  const state = maiusculo(texto(parts.state)).slice(0, 2)
  if (!city || state.length !== 2) return null
  const address = maiusculo(texto(parts.address))
  return {
    address,
    neighborhood: maiusculo(texto(parts.neighborhood)),
    city,
    state,
    complement: maiusculo(texto(parts.complement)),
    parcial: parcial || !address,
  }
}

async function lerJson(url: string) {
  const control = new AbortController()
  const timer = window.setTimeout(() => control.abort(), 4000)
  try {
    const response = await fetch(url, { signal: control.signal })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

async function peloViaCep(digits: string) {
  const data = await lerJson(`https://viacep.com.br/ws/${digits}/json/`)
  if (!data || data.erro) return null
  return endereco({
    address: data.logradouro,
    neighborhood: data.bairro,
    city: data.localidade,
    state: data.uf,
    complement: data.complemento,
  })
}

async function peloOpenCep(digits: string) {
  const data = await lerJson(`https://opencep.com/v1/${digits}`)
  if (!data || data.error) return null
  return endereco({
    address: data.logradouro,
    neighborhood: data.bairro,
    city: data.localidade,
    state: data.uf,
    complement: data.complemento,
  })
}

async function pelaBrasilApi(digits: string) {
  const data = await lerJson(`https://brasilapi.com.br/api/cep/v2/${digits}`)
  if (!data || data.name || !data.city) return null
  return endereco({
    address: data.street,
    neighborhood: data.neighborhood,
    city: data.city,
    state: data.state,
  })
}

async function peloPrefixo(digits: string) {
  const base = Number(digits.slice(0, 5)) * 1000
  for (const offset of [1, 4, 10, 30]) {
    const vizinho = String(base + offset).padStart(8, "0")
    if (vizinho === digits) continue
    const achou = await peloViaCep(vizinho)
    if (!achou) continue
    return { ...achou, address: "", complement: "", parcial: true }
  }
  return null
}

export async function buscarEnderecoPorCep(digits: string) {
  const limpo = digits.replace(/\D/g, "")
  if (limpo.length !== 8) return null
  for (const fonte of [peloViaCep, peloOpenCep, pelaBrasilApi]) {
    const achou = await fonte(limpo)
    if (achou) return achou
  }
  return peloPrefixo(limpo)
}
