import { api } from "./api"

export type VilaVaultLinkItem = {
  id: string
  partnerId: string | null
  partnerName: string | null
  clientId: string | null
  clientName: string | null
  clientDocument: string | null
  accountId: string | null
  accountDocument: string | null
  accountName: string | null
  accountNumber: string | null
  autoDebit: boolean
  abaterFornecedor: boolean
  linkedAt: string
  balance?: number | null
}

export type VilaVaultAbatimentoItem = {
  id: string
  kind: "REPASSE" | "PAGAR_FORNECEDOR" | "DEBITO"
  reference: string
  partnerId: string
  clientId: string | null
  accountId: string | null
  accountDocument: string | null
  supplierCode: string | null
  supplierName: string | null
  amount: number
  description: string
  transactionId: string | null
  balanceBefore: number | null
  balanceAfter: number | null
  createdAt: string
}

export type VilaVaultAccountCandidate = {
  accountId: string
  name: string
  document: string
  accountNumber?: string | null
}

export async function listarVinculosBanco(): Promise<VilaVaultLinkItem[]> {
  const { data } = await api.get<{ links: VilaVaultLinkItem[] }>("/backoffice/vila-vault/vinculos")
  return data.links || []
}

export async function obterVinculoPorCaixa(partnerId: string): Promise<{
  link: VilaVaultLinkItem | null
  abatimentos: VilaVaultAbatimentoItem[]
}> {
  const { data } = await api.get<{
    link: VilaVaultLinkItem | null
    abatimentos: VilaVaultAbatimentoItem[]
  }>(`/backoffice/vila-vault/vinculos/partner/${partnerId}`)
  return {
    link: data.link || null,
    abatimentos: data.abatimentos || [],
  }
}

export async function salvarVinculoBanco(payload: {
  partnerId?: string | null
  clientId?: string | null
  storeId?: string | null
  accountId?: string | null
  accountDocument?: string | null
  accountName?: string | null
  accountNumber?: string | null
  autoDebit: boolean
  abaterFornecedor: boolean
}): Promise<VilaVaultLinkItem> {
  const { data } = await api.put<{ link: VilaVaultLinkItem }>("/backoffice/vila-vault/vinculos", payload)
  return data.link
}

export async function desvincularContaBanco(idOrTarget: string): Promise<void> {
  await api.delete(`/backoffice/vila-vault/vinculos/${idOrTarget}`)
}

export async function buscarContasBanco(search: string): Promise<VilaVaultAccountCandidate[]> {
  const { data } = await api.get<{ accounts: VilaVaultAccountCandidate[] }>("/backoffice/vila-vault/contas", {
    params: { search },
  })
  return data.accounts || []
}

export async function abaterRepasseNoCaixa(payload: {
  partnerId?: string | null
  clientId?: string | null
  amount: number
  reference?: string
  description?: string
}) {
  const { data } = await api.post("/backoffice/vila-vault/repasses/debitar", payload)
  return data
}

export async function abaterFornecedorNoCaixa(payload: {
  partnerId?: string | null
  clientId?: string | null
  amount: number
  supplierCode?: string
  supplierName?: string
  reference?: string
  description?: string
}) {
  const { data } = await api.post("/backoffice/vila-vault/pagamentos-fornecedor", payload)
  return data
}

export function formatarDocumentoBanco(raw?: string | null) {
  const d = (raw || "").replace(/\D/g, "").slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
  }
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2")
}
