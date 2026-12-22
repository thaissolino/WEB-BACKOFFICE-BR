import { FormEvent, useEffect, useState } from "react"
import { Loader2, Search, Unlink, X } from "lucide-react"
import { parseError } from "../../../../services/api"
import {
  buscarContasBanco,
  desvincularContaBanco,
  formatarDocumentoBanco,
  salvarVinculoBanco,
  type VilaVaultAccountCandidate,
  type VilaVaultLinkItem,
} from "../../../../services/vilaVault"

type Props = {
  open: boolean
  title: string
  partnerId?: string | null
  clientId?: string | null
  storeId?: string | null
  defaultDocument?: string | null
  defaultName?: string | null
  currentLink: VilaVaultLinkItem | null
  onClose: () => void
  onSaved: (link: VilaVaultLinkItem | null) => void
}

export default function ModalVinculoBanco({
  open,
  title,
  partnerId,
  clientId,
  storeId,
  defaultDocument,
  defaultName,
  currentLink,
  onClose,
  onSaved,
}: Props) {
  const [accountDocument, setAccountDocument] = useState("")
  const [accountName, setAccountName] = useState("")
  const [accountNumber, setAccountNumber] = useState("")
  const [accountId, setAccountId] = useState("")
  const [autoDebit, setAutoDebit] = useState(true)
  const [abaterFornecedor, setAbaterFornecedor] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [searching, setSearching] = useState(false)
  const [candidates, setCandidates] = useState<VilaVaultAccountCandidate[]>([])
  const [searchedOnce, setSearchedOnce] = useState(false)
  const [saving, setSaving] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setAccountDocument(formatarDocumentoBanco(currentLink?.accountDocument || defaultDocument || ""))
    const nomeSalvo = (currentLink?.accountName || "").trim()
    const nomeLoja = (defaultName || "").trim()
    setAccountName(
      nomeSalvo && nomeSalvo.toLocaleUpperCase("pt-BR") !== nomeLoja.toLocaleUpperCase("pt-BR") ? nomeSalvo : "",
    )
    setAccountNumber(currentLink?.accountNumber || "")
    setAccountId(currentLink?.accountId || "")
    setAutoDebit(currentLink ? currentLink.autoDebit : true)
    setAbaterFornecedor(currentLink ? currentLink.abaterFornecedor : true)
    setSearchTerm("")
    setCandidates([])
    setSearchedOnce(false)
    setError("")
  }, [open, currentLink, defaultDocument, defaultName])

  useEffect(() => {
    if (!open) return
    const doc = (currentLink?.accountDocument || defaultDocument || "").replace(/\D/g, "")
    const number = (currentLink?.accountNumber || "").trim()
    const id = (currentLink?.accountId || "").trim()
    const term = doc || number || id
    if (term.length < 3) return
    let cancel = false
    void buscarContasBanco(term)
      .then((list) => {
        if (cancel || !list.length) return
        const sameDoc = doc ? list.filter((item) => item.document.replace(/\D/g, "") === doc && item.name) : []
        const pool = sameDoc.length ? sameDoc : list.filter((item) => item.name)
        const names = new Set(pool.map((item) => item.name.toLocaleUpperCase("pt-BR")))
        if (names.size !== 1 || !pool[0]?.name) return
        const match = pool[0]
        setAccountName(match.name)
        if (match.accountId) setAccountId((prev) => prev || match.accountId)
        if (match.accountNumber) setAccountNumber((prev) => prev || match.accountNumber || "")
      })
      .catch(() => undefined)
    return () => {
      cancel = true
    }
  }, [open, currentLink, defaultDocument])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !unlinking) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, saving, unlinking, onClose])

  if (!open) return null

  async function handleSearch() {
    const q = searchTerm.trim()
    if (!q || searching) return
    setSearching(true)
    setError("")
    try {
      const list = await buscarContasBanco(q)
      setCandidates(list)
      setSearchedOnce(true)
    } catch {
      setCandidates([])
      setSearchedOnce(true)
    } finally {
      setSearching(false)
    }
  }

  function pickCandidate(item: VilaVaultAccountCandidate) {
    setAccountId(item.accountId || "")
    setAccountName(item.name || accountName)
    if (item.document) setAccountDocument(formatarDocumentoBanco(item.document))
    if (item.accountNumber) setAccountNumber(item.accountNumber)
    setCandidates([])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving || unlinking) return
    const docDigits = accountDocument.replace(/\D/g, "")
    if (!docDigits && !accountNumber.trim() && !accountId.trim()) {
      setError("Informe o CPF/CNPJ, o número da conta ou o ID da conta no banco.")
      return
    }
    if (docDigits && docDigits.length !== 11 && docDigits.length !== 14) {
      setError("CPF/CNPJ inválido. Informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).")
      return
    }
    let idConfirmado = accountId.trim()
    if (docDigits) {
      try {
        const lista = await buscarContasBanco(docDigits)
        const achou = lista.find((item) => item.document.replace(/\D/g, "") === docDigits && item.accountId)
        if (achou?.accountId) idConfirmado = achou.accountId
      } catch {
        if (!idConfirmado) idConfirmado = ""
      }
    }
    if (!idConfirmado) {
      setError("Esse documento não está no banco. Fica sem vínculo.")
      return
    }
    setSaving(true)
    setError("")
    try {
      const saved = await salvarVinculoBanco({
        partnerId: partnerId || null,
        clientId: clientId || null,
        storeId: storeId || null,
        accountDocument: docDigits || null,
        accountName: accountName.trim() || null,
        accountNumber: accountNumber.trim() || null,
        accountId: idConfirmado,
        autoDebit,
        abaterFornecedor,
      })
      onSaved(saved)
      onClose()
    } catch (err) {
      const parsed = parseError(err)
      setError(parsed.friend || parsed.message || "Não foi possível salvar o vínculo com a conta do banco.")
    } finally {
      setSaving(false)
    }
  }

  async function handleUnlink() {
    if (!currentLink || unlinking || saving) return
    setUnlinking(true)
    setError("")
    try {
      await desvincularContaBanco(currentLink.id)
      onSaved(null)
      onClose()
    } catch (err) {
      const parsed = parseError(err)
      setError(parsed.friend || parsed.message || "Não foi possível desvincular a conta.")
    } finally {
      setUnlinking(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-vinculo-banco-titulo"
    >
      <div className="pdv-loj-modal" style={{ maxWidth: "32rem" }}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="modal-vinculo-banco-titulo" className="text-lg font-bold">
              Vincular conta do banco
            </h2>
            <p className="pdv-loj-hint">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || unlinking}
            className="pdv-loj-btn pdv-loj-btn-icon"
            aria-label="Fechar"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="pdv-loj-note" style={{ marginTop: 0 }}>
          <label className="pdv-loj-field" htmlFor="vv-search-account">
            Buscar conta no banco (opcional)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              id="vv-search-account"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  void handleSearch()
                }
              }}
              placeholder="Nome, CPF/CNPJ ou nº da conta..."
              className="min-w-0 flex-1 px-3"
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={searching || !searchTerm.trim()}
              className="pdv-loj-btn"
            >
              {searching ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Search size={14} aria-hidden />}
              Buscar
            </button>
          </div>
          {candidates.length > 0 && (
            <ul className="pdv-loj-scroll mt-2">
              {candidates.map((item) => (
                <li key={item.accountId || item.document}>
                  <button
                    type="button"
                    onClick={() => pickCandidate(item)}
                    className="flex w-full items-center justify-between gap-2 py-1 text-left text-xs"
                  >
                    <span className="font-medium text-gray-900">{item.name || "Conta sem nome"}</span>
                    <span className="text-gray-500">
                      {formatarDocumentoBanco(item.document)}
                      {item.accountNumber ? ` · #${item.accountNumber}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchedOnce && candidates.length === 0 && (
            <p className="pdv-loj-hint mt-2">
              Nenhuma conta retornada pela busca automática. Preencha o CPF/CNPJ ou ID abaixo manualmente.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="vv-doc" className="pdv-loj-field">
                CPF / CNPJ da conta no banco
              <input
                id="vv-doc"
                type="text"
                inputMode="numeric"
                value={accountDocument}
                onChange={(e) => setAccountDocument(formatarDocumentoBanco(e.target.value))}
                placeholder="00.000.000/0000-00"
                className="w-full px-3"
              />
              </label>
            </div>

            <div>
              <label htmlFor="vv-number" className="pdv-loj-field">
                Número da conta (opcional)
              <input
                id="vv-number"
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Ex.: 0001234"
                className="w-full px-3"
              />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="vv-name" className="pdv-loj-field">
              Nome da conta no banco
            <input
              id="vv-name"
              type="text"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Nome real da conta no banco"
              className="w-full px-3"
            />
            </label>
          </div>

          <div>
            <label htmlFor="vv-id" className="pdv-loj-field">
              ID da conta no banco (opcional)
            <input
              id="vv-id"
              type="text"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="Preenchido na busca, se a conta tiver ID"
              className="w-full px-3"
            />
            </label>
          </div>

          <div className="pdv-loj-note space-y-2" style={{ marginTop: 0 }}>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={autoDebit}
                onChange={(e) => setAutoDebit(e.target.checked)}
                className="mt-1"
              />
              <span>
                <strong>Repasses debitam neste caixa</strong>
                <span className="pdv-loj-hint block">
                  Quando houver desconto de repasse no banco, o valor abate este caixa.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={abaterFornecedor}
                onChange={(e) => setAbaterFornecedor(e.target.checked)}
                className="mt-1"
              />
              <span>
                <strong>Pagar fornecedor abate neste caixa</strong>
                <span className="pdv-loj-hint block">
                  Pagamento ao fornecedor no banco abate o saldo deste caixa.
                </span>
              </span>
            </label>
          </div>

          {error && (
            <div className="pdv-loj-alert" role="alert">
              {error}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {currentLink ? (
              <button
                type="button"
                onClick={handleUnlink}
                disabled={unlinking || saving}
                className="pdv-loj-btn pdv-loj-btn-danger"
              >
                {unlinking ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Unlink size={14} aria-hidden />}
                Desvincular
              </button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving || unlinking}
                className="pdv-loj-btn"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || unlinking}
                className="pdv-loj-btn pdv-loj-btn-ink"
              >
                {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
                Salvar vínculo
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
