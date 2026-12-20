import { useRef, useState } from "react"

/**
 * Fotos opcionais do aparelho na avaliação de troca: até 4, com prévia
 * e remover, câmera ou galeria no celular. A foto é reduzida aqui no
 * navegador (maior lado 1280px, JPEG) antes de subir, para não pesar
 * no envio nem no laudo guardado no servidor. Não é obrigatório:
 * quem não quiser foto só continua o passo a passo.
 */

export const MAX_FOTOS_APARELHO = 4

const ROTULOS = ["Frente", "Trás", "Laterais", "Detalhe / defeito"]

async function reduzirFoto(arquivo: File): Promise<string> {
  const url = URL.createObjectURL(arquivo)
  try {
    const imagem = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("foto ilegível"))
      img.src = url
    })
    const maiorLado = Math.max(imagem.naturalWidth, imagem.naturalHeight)
    const escala = maiorLado > 1280 ? 1280 / maiorLado : 1
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(imagem.naturalWidth * escala))
    canvas.height = Math.max(1, Math.round(imagem.naturalHeight * escala))
    const contexto = canvas.getContext("2d")
    if (!contexto) throw new Error("sem canvas")
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL("image/jpeg", 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function FotosAparelho({
  fotos,
  onChange,
}: {
  fotos: string[]
  onChange: (fotos: string[]) => void
}) {
  const entradaRef = useRef<HTMLInputElement>(null)
  const [erro, setErro] = useState("")
  const [processando, setProcessando] = useState(false)
  const restantes = MAX_FOTOS_APARELHO - fotos.length

  async function escolher(arquivos: FileList | null) {
    if (!arquivos?.length) return
    setErro("")
    setProcessando(true)
    try {
      const novas: string[] = []
      for (const arquivo of Array.from(arquivos).slice(0, restantes)) {
        if (!arquivo.type.startsWith("image/")) continue
        try {
          novas.push(await reduzirFoto(arquivo))
        } catch {
          setErro("Não consegui ler uma das fotos. Tente outra ou continue sem foto.")
        }
      }
      if (novas.length) onChange([...fotos, ...novas].slice(0, MAX_FOTOS_APARELHO))
    } finally {
      setProcessando(false)
      if (entradaRef.current) entradaRef.current.value = ""
    }
  }

  return (
    <div className="up-fotos">
      <div className="up-fotos-grade">
        {ROTULOS.map((rotulo, indice) => {
          const foto = fotos[indice]
          return (
            <div key={rotulo} className={foto ? "up-fotos-espaco com-foto" : "up-fotos-espaco"}>
              {foto ? (
                <>
                  <img src={foto} alt={`Foto do aparelho: ${rotulo}`} />
                  <span className="up-fotos-rotulo">{rotulo}</span>
                  <button
                    type="button"
                    className="up-fotos-remover"
                    aria-label={`Remover foto ${rotulo}`}
                    onClick={() => onChange(fotos.filter((_, item) => item !== indice))}
                  >
                    ×
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="up-fotos-vazia"
                  disabled={processando}
                  onClick={() => entradaRef.current?.click()}
                >
                  <span aria-hidden="true">+</span>
                  {rotulo}
                </button>
              )}
            </div>
          )
        })}
      </div>
      <input
        ref={entradaRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => void escolher(event.target.files)}
      />
      <button
        type="button"
        className="up-fotos-adicionar"
        disabled={processando || restantes <= 0}
        onClick={() => entradaRef.current?.click()}
      >
        {processando
          ? "Preparando fotos…"
          : restantes <= 0
            ? "4 fotos colocadas"
            : fotos.length
              ? `Adicionar mais fotos (${fotos.length} de ${MAX_FOTOS_APARELHO})`
              : "Adicionar fotos do aparelho"}
      </button>
      {erro ? <p className="up-publico-erro">{erro}</p> : null}
    </div>
  )
}
