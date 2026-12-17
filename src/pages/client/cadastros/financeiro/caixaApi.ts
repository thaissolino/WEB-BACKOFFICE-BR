import { api } from "../../../../services/api"

export type LojaCaixa = {
  code: number
  name: string
  active: boolean
  payload: Record<string, unknown>
  createdAt: string
}

export async function listLojaCaixas(ativo?: boolean, storeId?: string) {
  const { data } = await api.get("/clients/caixas", {
    params: {
      ...(ativo === undefined ? {} : { ativo: ativo ? "1" : "0" }),
      ...(storeId ? { storeId } : {}),
    },
  })
  return (data.items as LojaCaixa[]) ?? []
}

export async function createLojaCaixa(name: string, storeId: string, payload?: Record<string, unknown>) {
  const { data } = await api.post("/clients/caixas", { name, storeId, ...(payload ? { payload } : {}) })
  return data.item as LojaCaixa
}

export async function updateLojaCaixa(
  code: number,
  body: { name?: string; active?: boolean; payload?: Record<string, unknown>; storeId: string },
) {
  const { data } = await api.put(`/clients/caixas/${code}`, body)
  return data.item as LojaCaixa
}

export async function deleteLojaCaixas(codes: number[], storeId: string) {
  await api.post("/clients/caixas/delete", { codes, storeId })
}
