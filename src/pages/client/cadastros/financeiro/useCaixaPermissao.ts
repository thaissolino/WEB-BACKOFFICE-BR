import { useEffect, useState } from "react"
import { useClientAuth } from "../../../../hooks/clientAuth"
import { carregarEventos, observarEventos, permissaoDaSessao } from "../usuarios/acessoEvento"
import { EVENTO_CRIAR_CAIXA, EVENTO_EDITAR_CAIXA, EVENTO_EXCLUIR_CAIXA, eventoPermitido } from "../usuarios/groupEvents"

export type CaixaPermissao = { criar: boolean; editar: boolean; excluir: boolean }

const FECHADO: CaixaPermissao = { criar: false, editar: false, excluir: false }
const ABERTO: CaixaPermissao = { criar: true, editar: true, excluir: true }

function naGestao() {
  return typeof window !== "undefined" && window.location.pathname.startsWith("/gestao/")
}

function daSessao(email: string, username: string): CaixaPermissao | null {
  const criar = permissaoDaSessao(email, username, EVENTO_CRIAR_CAIXA)
  if (criar === null) return null
  return {
    criar,
    editar: permissaoDaSessao(email, username, EVENTO_EDITAR_CAIXA) === true,
    excluir: permissaoDaSessao(email, username, EVENTO_EXCLUIR_CAIXA) === true,
  }
}

function dosEventos(eventos: unknown): CaixaPermissao {
  return {
    criar: eventoPermitido(eventos, EVENTO_CRIAR_CAIXA),
    editar: eventoPermitido(eventos, EVENTO_EDITAR_CAIXA),
    excluir: eventoPermitido(eventos, EVENTO_EXCLUIR_CAIXA),
  }
}

export function useCaixaPermissao() {
  const { client } = useClientAuth()
  const email = client?.email || ""
  const username = client?.username || ""
  const [flags, setFlags] = useState<CaixaPermissao>(() => {
    if (naGestao()) return ABERTO
    return client ? daSessao(email, username) || FECHADO : FECHADO
  })

  useEffect(() => {
    if (naGestao()) {
      setFlags(ABERTO)
      return
    }
    if (!client) {
      setFlags(FECHADO)
      return
    }
    const aplicar = (valor: CaixaPermissao) => setFlags(valor)
    const imediato = daSessao(email, username)
    if (imediato) aplicar(imediato)
    const parar = observarEventos(() => {
      const valor = daSessao(email, username)
      if (valor) aplicar(valor)
    })
    let vivo = true
    carregarEventos(email, username)
      .then((sessao) => {
        if (!vivo) return
        aplicar(sessao.catalogo ? dosEventos(sessao.eventos) : { criar: true, editar: true, excluir: true })
      })
      .catch(() => {
        if (vivo && !daSessao(email, username)) aplicar(FECHADO)
      })
    return () => {
      vivo = false
      parar()
    }
  }, [client, email, username])

  return flags
}
