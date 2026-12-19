function estilosDaPagina() {
  const folhas = [...document.querySelectorAll("link[rel='stylesheet']")]
    .map((folha) => (folha as HTMLLinkElement).href)
    .filter(Boolean)
    .map((href) => `<link rel="stylesheet" href="${href}">`)
    .join("")
  const estilos = [...document.querySelectorAll("style")].map((folha) => folha.textContent || "").join("\n")
  const ajuste = `
    html, body { margin: 0; padding: 8px; background: #fff; color: #000; height: auto; }
    body * { visibility: visible !important; }
    .cx-print, .nf-print, .nf-print:not(.nf-cupom) {
      display: block !important; position: static !important; top: auto !important; left: auto !important;
      width: 190mm !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important;
    }
    .nf-sheet { font-size: 11px !important; line-height: 1.4 !important; }
    .nf-sheet th, .nf-sheet td {
      padding: 8px 7px 7px !important;
      line-height: 1.4 !important;
      vertical-align: middle !important;
    }
    .nf-box h3 { padding: 8px 8px 7px !important; line-height: 1.35 !important; }
    .nf-campo { min-height: 12mm !important; padding: 7px 8px 8px !important; }
    .nf-campo span, .nf-canhoto-cols span, .nf-emit-id span { display: block !important; margin: 0 0 3px !important; line-height: 1.3 !important; }
    .nf-canhoto-cols > div { padding: 7px 4px 5px !important; }
    .nf-clausulas p { line-height: 1.4 !important; margin: 0 6px 5px !important; }
    .nf-sign { margin-top: 12px !important; overflow: visible !important; }
    .nf-sign-lines span:first-child, .nf-sign-lines span:last-child { margin-top: 10mm !important; }
    .nf-sign-names { margin-top: 0 !important; align-items: start !important; overflow: visible !important; }
    .nf-sign-names strong, .nf-sign em {
      display: block !important;
      padding: 6px 2mm 3px !important;
      line-height: 1.4 !important;
      letter-spacing: 0 !important;
      white-space: normal !important;
      overflow: visible !important;
    }
  `
  return `${folhas}<style>${estilos}</style><style>${ajuste}</style>`
}

function esperarEstilos(doc: Document) {
  const links = [...doc.querySelectorAll("link[rel='stylesheet']")] as HTMLLinkElement[]
  return Promise.all(links.map((link) => {
    if (link.sheet) return Promise.resolve()
    return new Promise<void>((resolve) => {
      link.addEventListener("load", () => resolve(), { once: true })
      link.addEventListener("error", () => resolve(), { once: true })
    })
  }))
}

export async function pdfDoRecibo() {
  const node = document.querySelector(".nf-print")
  if (!node) return null
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;left:-12000px;top:0;width:794px;height:2200px;border:0;pointer-events:none"
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    return null
  }
  doc.open()
  doc.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">${estilosDaPagina()}</head><body>${node.outerHTML}</body></html>`)
  doc.close()
  try {
    if (frame.contentDocument) await esperarEstilos(frame.contentDocument)
    await new Promise((resolve) => window.setTimeout(resolve, 80))
    const alvo = frame.contentDocument?.querySelector(".nf-print") as HTMLElement | null
    if (!alvo) return null
    const html2canvas = (await import("html2canvas")).default
    const canvas = await html2canvas(alvo, {
      scale: 2,
      backgroundColor: "#ffffff",
      windowWidth: 794,
      width: alvo.scrollWidth,
      height: alvo.scrollHeight,
    })
    const { jsPDF } = await import("jspdf")
    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true })
    const margem = 8
    const largura = 210 - margem * 2
    const alturaPagina = 297 - margem * 2
    const alturaImg = (canvas.height * largura) / canvas.width
    const imagem = canvas.toDataURL("image/jpeg", 0.92)
    let restante = alturaImg
    let deslocamento = 0
    pdf.addImage(imagem, "JPEG", margem, margem, largura, alturaImg)
    restante -= alturaPagina
    while (restante > 1) {
      deslocamento += alturaPagina
      pdf.addPage()
      pdf.addImage(imagem, "JPEG", margem, margem - deslocamento, largura, alturaImg)
      restante -= alturaPagina
    }
    return pdf.output("blob")
  } finally {
    frame.remove()
  }
}

export function arquivoDoRecibo(blob: Blob, code: string) {
  return new File([blob], `recibo-venda-${code}.pdf`, { type: "application/pdf" })
}

export function baixarRecibo(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function whatsappDoCliente(phone: string) {
  const digits = phone.replace(/\D/g, "")
  const numero = digits.startsWith("55") && digits.length >= 12 ? digits : digits.length >= 10 && digits.length <= 11 ? `55${digits}` : ""
  return numero ? `https://wa.me/${numero}` : "https://wa.me/"
}

export function podeEnviarArquivo(file: File) {
  return Boolean(navigator.canShare?.({ files: [file] }) && navigator.share)
}
