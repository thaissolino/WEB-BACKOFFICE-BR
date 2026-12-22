import { useEffect, useState } from "react"
import { useClientAuth } from "../../../../hooks/clientAuth"
import { useAuthBackoffice } from "../../../../hooks/authBackoffice"
import { listCatalog } from "../catalog/catalogApi"
import { carregarEventos, observarEventos, permissaoDaSessao, usuarioDaConta } from "./acessoEvento"
import { EVENTO_ALTERAR_IMEI_VENDA, EVENTO_ALTERAR_PAGAMENTO_VENDA, EVENTO_ALTERAR_PRECO, EVENTO_ALTERAR_PRODUTO_COMPRA, EVENTO_ATUALIZAR_ESTOQUE, EVENTO_ATUALIZAR_ESTOQUE_FIXO, EVENTO_ATUALIZAR_PESO, EVENTO_ATUALIZAR_PRODUTO, EVENTO_EDITAR_LISTA, EVENTO_ESTOQUE_LISTA, EVENTO_ESTORNAR_COMPRA, EVENTO_ESTORNAR_VENDA, EVENTO_VER_CUSTO, EVENTO_VER_ESTOQUE_OUTRAS, EVENTO_VER_LUCRO_PAINEL, EVENTO_VER_PAINEL, EVENTO_VER_RANKING, EVENTO_VER_VENDA, eventoPermitido } from "./groupEvents"

function custoDaSessao(email: string, username: string) {
  return permissaoDaSessao(email, username, EVENTO_VER_CUSTO)
}

export function useVerCusto() {
  const { client } = useClientAuth()
  const email = client?.email.trim().toLowerCase() || ""
  const username = client?.username.trim().toLowerCase() || ""
  const [pode, setPode] = useState(() => custoDaSessao(email, username) === true)

  useEffect(() => {
    if (!client) return
    let ativo = true
    const aplicar = (valor: boolean) => {
      if (ativo) setPode((atual) => atual === valor ? atual : valor)
    }
    const imediato = custoDaSessao(email, username)
    if (imediato !== null) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = custoDaSessao(email, username)
      if (valor !== null) aplicar(valor)
    })
    Promise.all([listCatalog("user", true), listCatalog("group", true)])
      .then(([users, groups]) => {
        if (!ativo) return
        const user = usuarioDaConta(users, email, username)
        if (!user) {
          aplicar(true)
          return
        }
        const nomeGrupo = String(user.payload.grupo || "").trim().toLocaleUpperCase("pt-BR")
        const group = groups.find((item) => item.name.trim().toLocaleUpperCase("pt-BR") === nomeGrupo)
        aplicar(eventoPermitido(group?.payload.eventos, EVENTO_VER_CUSTO))
      })
      .catch(() => {
        if (ativo && custoDaSessao(email, username) !== true) aplicar(false)
      })
    return () => {
      ativo = false
      parar()
    }
  }, [client, email, username])

  return pode
}

export type PermissaoPainel = {
  painel: boolean
  lucro: boolean
  ranking: boolean
}

function painelDaSessao(email: string, username: string): PermissaoPainel | null {
  const painel = permissaoDaSessao(email, username, EVENTO_VER_PAINEL)
  const lucro = permissaoDaSessao(email, username, EVENTO_VER_LUCRO_PAINEL)
  const ranking = permissaoDaSessao(email, username, EVENTO_VER_RANKING)
  if (painel === null || lucro === null || ranking === null) return null
  return { painel, lucro, ranking }
}

function painelGuardado(clientId: string): PermissaoPainel | null {
  if (!clientId) return null
  try {
    const cru = JSON.parse(localStorage.getItem("gv-painel-acesso:" + clientId) || "") as PermissaoPainel
    if (typeof cru?.painel !== "boolean" || typeof cru?.lucro !== "boolean" || typeof cru?.ranking !== "boolean") return null
    return cru
  } catch {
    return null
  }
}

function guardarPainelAcesso(clientId: string, valor: PermissaoPainel) {
  if (!clientId) return
  try {
    localStorage.setItem("gv-painel-acesso:" + clientId, JSON.stringify(valor))
  } catch { /* a próxima entrada confere de novo */ }
}

export function usePainelVendas() {
  const { client } = useClientAuth()
  const email = client?.email.trim().toLowerCase() || ""
  const username = client?.username.trim().toLowerCase() || ""
  const [flags, setFlags] = useState<PermissaoPainel | null>(() => painelDaSessao(email, username) || painelGuardado(client?.id || ""))

  useEffect(() => {
    if (!client) return
    let ativo = true
    const aplicar = (valor: PermissaoPainel) => {
      guardarPainelAcesso(client.id, valor)
      if (ativo) setFlags((atual) => atual && atual.painel === valor.painel && atual.lucro === valor.lucro && atual.ranking === valor.ranking ? atual : valor)
    }
    const imediato = painelDaSessao(email, username) || painelGuardado(client.id)
    if (imediato) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = painelDaSessao(email, username)
      if (valor) aplicar(valor)
    })
    Promise.all([listCatalog("user", true), listCatalog("group", true)])
      .then(([users, groups]) => {
        if (!ativo) return
        const user = usuarioDaConta(users, email, username)
        if (!user) {
          aplicar({ painel: true, lucro: true, ranking: true })
          return
        }
        const nomeGrupo = String(user.payload.grupo || "").trim().toLocaleUpperCase("pt-BR")
        const eventos = groups.find((item) => item.name.trim().toLocaleUpperCase("pt-BR") === nomeGrupo)?.payload.eventos
        aplicar({
          painel: eventoPermitido(eventos, EVENTO_VER_PAINEL),
          lucro: eventoPermitido(eventos, EVENTO_VER_LUCRO_PAINEL),
          ranking: eventoPermitido(eventos, EVENTO_VER_RANKING),
        })
      })
      .catch(() => {
        if (ativo && !painelDaSessao(email, username)) aplicar({ painel: false, lucro: false, ranking: false })
      })
    return () => {
      ativo = false
      parar()
    }
  }, [client, email, username])

  return flags
}

export function useVerCustoGestao() {
  const { user } = useAuthBackoffice()
  if (!user) return false
  if (user.role === "MASTER" || user.role === "ADMIN" || user.role === "ADMIN_BAG") return true
  return user.permissions?.GERENCIAR_INVOICES?.VER_PRECO_CUSTO === true
}

export type PermissoesProduto = {
  verVenda: boolean
  editarVenda: boolean
  editarEstoque: boolean
  editarFixo: boolean
  editarPeso: boolean
  editarLista: boolean
  editarProduto: boolean
  verOutras: boolean
}

const PERMISSOES_FECHADAS: PermissoesProduto = {
  verVenda: false,
  editarVenda: false,
  editarEstoque: false,
  editarFixo: false,
  editarPeso: false,
  editarLista: false,
  editarProduto: false,
  verOutras: false,
}

const PERMISSOES_ABERTAS: PermissoesProduto = {
  verVenda: true,
  editarVenda: true,
  editarEstoque: true,
  editarFixo: true,
  editarPeso: true,
  editarLista: true,
  editarProduto: true,
  verOutras: true,
}

function permissoesIguais(a: PermissoesProduto, b: PermissoesProduto) {
  return a.verVenda === b.verVenda
    && a.editarVenda === b.editarVenda
    && a.editarEstoque === b.editarEstoque
    && a.editarFixo === b.editarFixo
    && a.editarPeso === b.editarPeso
    && a.editarLista === b.editarLista
    && a.editarProduto === b.editarProduto
    && a.verOutras === b.verOutras
}

function permissoesDaSessao(email: string, username: string): PermissoesProduto | null {
  const ver = permissaoDaSessao(email, username, EVENTO_VER_VENDA)
  if (ver === null) return null
  const ligado = (key: string) => permissaoDaSessao(email, username, key) === true
  return {
    verVenda: ver,
    editarVenda: ligado(EVENTO_ALTERAR_PRECO),
    editarEstoque: ligado(EVENTO_ATUALIZAR_ESTOQUE) || ligado(EVENTO_ESTOQUE_LISTA),
    editarFixo: ligado(EVENTO_ATUALIZAR_ESTOQUE_FIXO),
    editarPeso: ligado(EVENTO_ATUALIZAR_PESO),
    editarLista: ligado(EVENTO_EDITAR_LISTA),
    editarProduto: ligado(EVENTO_ATUALIZAR_PRODUTO),
    verOutras: permissaoDaSessao(email, username, EVENTO_VER_ESTOQUE_OUTRAS) !== false,
  }
}

export function usePermissoesProduto() {
  const { client } = useClientAuth()
  const email = client?.email.trim().toLowerCase() || ""
  const username = client?.username.trim().toLowerCase() || ""
  const [flags, setFlags] = useState<PermissoesProduto>(() => permissoesDaSessao(email, username) || PERMISSOES_FECHADAS)

  useEffect(() => {
    if (!client) return
    let ativo = true
    const aplicar = (valor: PermissoesProduto) => {
      if (ativo) setFlags((atual) => permissoesIguais(atual, valor) ? atual : valor)
    }
    const imediato = permissoesDaSessao(email, username)
    if (imediato) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = permissoesDaSessao(email, username)
      if (valor) aplicar(valor)
    })
    Promise.all([listCatalog("user", true), listCatalog("group", true)])
      .then(([users, groups]) => {
        if (!ativo) return
        const user = usuarioDaConta(users, email, username)
        if (!user) {
          aplicar(PERMISSOES_ABERTAS)
          return
        }
        const group = groups.find((item) => item.name === String(user.payload.grupo || ""))
        const eventos = group?.payload.eventos
        aplicar({
          verVenda: eventoPermitido(eventos, EVENTO_VER_VENDA),
          editarVenda: eventoPermitido(eventos, EVENTO_ALTERAR_PRECO),
          editarEstoque: eventoPermitido(eventos, EVENTO_ATUALIZAR_ESTOQUE) || eventoPermitido(eventos, EVENTO_ESTOQUE_LISTA),
          editarFixo: eventoPermitido(eventos, EVENTO_ATUALIZAR_ESTOQUE_FIXO),
          editarPeso: eventoPermitido(eventos, EVENTO_ATUALIZAR_PESO),
          editarLista: eventoPermitido(eventos, EVENTO_EDITAR_LISTA),
          editarProduto: eventoPermitido(eventos, EVENTO_ATUALIZAR_PRODUTO),
          verOutras: eventoPermitido(eventos, EVENTO_VER_ESTOQUE_OUTRAS),
        })
      })
      .catch(() => {
        if (ativo && !permissoesDaSessao(email, username)) aplicar(PERMISSOES_FECHADAS)
      })
    return () => {
      ativo = false
      parar()
    }
  }, [client, email, username])

  return flags
}

const estornoVendaMemoria = new Map<string, boolean>()

function lerEstornoVenda(chave: string) {
  if (!chave) return null
  if (estornoVendaMemoria.has(chave)) return estornoVendaMemoria.get(chave) ?? null
  try {
    const bruto = sessionStorage.getItem("gv-estorno-venda")
    if (!bruto) return null
    const mapa = JSON.parse(bruto) as Record<string, boolean>
    if (typeof mapa[chave] !== "boolean") return null
    estornoVendaMemoria.set(chave, mapa[chave])
    return mapa[chave]
  } catch {
    return null
  }
}

function gravarEstornoVenda(chave: string, pode: boolean) {
  if (!chave) return
  estornoVendaMemoria.set(chave, pode)
  try {
    const bruto = sessionStorage.getItem("gv-estorno-venda")
    const mapa = bruto ? JSON.parse(bruto) as Record<string, boolean> : {}
    mapa[chave] = pode
    sessionStorage.setItem("gv-estorno-venda", JSON.stringify(mapa))
  } catch {
    /* a sessão encheu; a memória desta aba segue valendo */
  }
}

export function usePodeEstornarVenda() {
  const { client } = useClientAuth()
  const chave = client?.id || ""
  const [pode, setPode] = useState<boolean | null>(() => lerEstornoVenda(chave))

  useEffect(() => {
    if (!client) return
    const guardado = lerEstornoVenda(chave)
    if (guardado !== null) setPode(guardado)
    let ativo = true
    const email = client.email.trim().toLowerCase()
    const username = client.username.trim().toLowerCase()
    Promise.all([listCatalog("user", true), listCatalog("group", true)])
      .then(([users, groups]) => {
        if (!ativo) return
        const user = usuarioDaConta(users, email, username)
        const valor = !user
          ? true
          : eventoPermitido(groups.find((item) => item.name === String(user.payload.grupo || ""))?.payload.eventos, EVENTO_ESTORNAR_VENDA)
        gravarEstornoVenda(chave, valor)
        setPode((atual) => atual === valor ? atual : valor)
      })
      .catch(() => {
        if (!ativo || guardado !== null) return
        setPode(false)
      })
    return () => {
      ativo = false
    }
  }, [client, chave])

  return pode
}

export function usePodeEstornarCompra() {
  const { client } = useClientAuth()
  const email = client?.email.trim().toLowerCase() || ""
  const username = client?.username.trim().toLowerCase() || ""
  const [pode, setPode] = useState<boolean | null>(() => permissaoDaSessao(email, username, EVENTO_ESTORNAR_COMPRA))

  useEffect(() => {
    if (!client) return
    let ativo = true
    const aplicar = (valor: boolean) => {
      if (ativo) setPode((atual) => atual === valor ? atual : valor)
    }
    const imediato = permissaoDaSessao(email, username, EVENTO_ESTORNAR_COMPRA)
    if (imediato !== null) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = permissaoDaSessao(email, username, EVENTO_ESTORNAR_COMPRA)
      if (valor !== null) aplicar(valor)
    })
    carregarEventos(email, username)
      .then((sessao) => {
        if (!ativo) return
        aplicar(!sessao.catalogo || eventoPermitido(sessao.eventos, EVENTO_ESTORNAR_COMPRA))
      })
      .catch(() => {
        if (ativo && permissaoDaSessao(email, username, EVENTO_ESTORNAR_COMPRA) !== true) aplicar(false)
      })
    return () => {
      ativo = false
      parar()
    }
  }, [client, email, username])

  return pode
}

function usePodeEventoVenda(key: string) {
  const { client } = useClientAuth()
  const email = client?.email.trim().toLowerCase() || ""
  const username = client?.username.trim().toLowerCase() || ""
  const [pode, setPode] = useState<boolean | null>(() => permissaoDaSessao(email, username, key))
  useEffect(() => {
    if (!client) return
    let ativo = true
    const aplicar = (valor: boolean) => { if (ativo) setPode((atual) => atual === valor ? atual : valor) }
    const imediato = permissaoDaSessao(email, username, key)
    if (imediato !== null) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = permissaoDaSessao(email, username, key)
      if (valor !== null) aplicar(valor)
    })
    carregarEventos(email, username)
      .then((sessao) => { if (ativo) aplicar(!sessao.catalogo || eventoPermitido(sessao.eventos, key)) })
      .catch(() => { if (ativo && permissaoDaSessao(email, username, key) !== true) aplicar(false) })
    return () => { ativo = false; parar() }
  }, [client, email, username, key])
  return pode
}

/** Evento 938: forma de pagamento da venda concluída (gerente/supervisor/diretor no padrão). */
export function usePodeAlterarPagamentoVenda() {
  return usePodeEventoVenda(EVENTO_ALTERAR_PAGAMENTO_VENDA)
}

/** Evento 939: IMEI da venda concluída (só supervisor/diretor no padrão). */
export function usePodeAlterarImeiVenda() {
  return usePodeEventoVenda(EVENTO_ALTERAR_IMEI_VENDA)
}

/** Evento 940: produto da compra concluída (só diretor no padrão). */
export function usePodeAlterarProdutoCompra() {
  return usePodeEventoVenda(EVENTO_ALTERAR_PRODUTO_COMPRA)
}
