import { useState } from "react"
import { CONFIG_SECTIONS, type StoreConfiguracoes } from "./types"

export default function TabConfiguracoes({
  value,
  onChange,
}: {
  value: StoreConfiguracoes
  onChange: (next: StoreConfiguracoes) => void
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ produto: true })

  function setAll(next: boolean) {
    const map: Record<string, boolean> = {}
    for (const section of CONFIG_SECTIONS) map[section.id] = next
    setOpen(map)
  }

  return (
    <div>
      <div className="pdv-cad-actions">
        <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" onClick={() => setAll(true)}>
          + Expandir Todos
        </button>
        <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" onClick={() => setAll(false)}>
          - Recolher Todos
        </button>
      </div>
      {CONFIG_SECTIONS.map((section) => {
        const expanded = Boolean(open[section.id])
        return (
          <section className="loja-accordion" key={section.id}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => {
                setOpen((current) => ({ ...current, [section.id]: !current[section.id] }))
                if (!value[section.id]) onChange({ ...value, [section.id]: {} })
              }}
            >
              {section.label}
              {"info" in section && section.info ? (
                <i title="sem parâmetros neste print" aria-label="Informação sobre Grupos">
                  i
                </i>
              ) : null}
              <span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
            </button>
            {expanded ? (
              <div className="loja-accordion-body">
                {section.id === "produto" ? (
                  <div className="loja-preco-universal">
                    <label>
                      <input
                        type="checkbox"
                        checked={value.produto?.precoUniversal === true}
                        onChange={(event) =>
                          onChange({
                            ...value,
                            produto: { ...(value.produto || {}), precoUniversal: event.target.checked },
                          })
                        }
                      />
                      Preço universal
                    </label>
                    <p>
                      Ligado, o preço de venda desta loja passa para as outras lojas da mesma base que também estão ligadas.
                      Desligado, esta loja não envia e não recebe. Ligar não copia preço nenhum. Loja de outra base não entra.
                    </p>
                  </div>
                ) : (
                  "sem parâmetros neste print"
                )}
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
