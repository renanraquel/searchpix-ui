/**
 * Gera o receituário como PDF A4 no próprio navegador, sem passar pela impressão
 * (window.print em iframe oculto sai em branco em navegadores de celular).
 * Cada página é desenhada em canvas e embutida no PDF como JPEG.
 */
const PAGE_W = 1654 // A4 a 200 dpi
const PAGE_H = 2339
const PT = 200 / 72 // 1 ponto tipográfico em pixels do canvas
const A4_W_PT = 595.28
const A4_H_PT = 841.89

const FONT = "Arial, Helvetica, sans-serif"
const COLOR = "#111"

/** Posições sobre o template, em fração da página. */
const NOME = { x: 0.17, baseline: 0.281, width: 0.52 }
const DESC = { x: 0.08, top: 0.31, width: 0.84, height: 0.38 }
const DATA = { x: 0.16, baseline: 0.728 }

const DESC_SIZES_PT = [14, 13, 12, 11]
const LINE_HEIGHT = 1.4

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Modelo do receituário não carregou."))
    img.src = url
  })
}

function setFont(ctx, sizePt, weight = "normal") {
  ctx.font = `${weight} ${sizePt * PT}px ${FONT}`
}

/** Quebra o texto em linhas que cabem na largura, preservando as quebras digitadas. */
function wrapText(ctx, text, maxWidth) {
  const lines = []
  for (const paragraph of text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")) {
    let line = ""
    for (const token of paragraph.split(/(\s+)/)) {
      if (ctx.measureText(line + token).width <= maxWidth) {
        line += token
        continue
      }
      if (line.trim()) lines.push(line.trimEnd())
      line = ""
      if (!token.trim()) continue
      // Palavra maior que a linha inteira: quebra por caractere
      for (const char of token) {
        if (line && ctx.measureText(line + char).width > maxWidth) {
          lines.push(line)
          line = ""
        }
        line += char
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/** Reduz a letra até caber em uma página; se nem assim couber, divide em mais páginas. */
function layoutDescricao(ctx, text) {
  let result
  for (const size of DESC_SIZES_PT) {
    setFont(ctx, size)
    const lines = wrapText(ctx, text, DESC.width * PAGE_W)
    const perPage = Math.floor((DESC.height * PAGE_H) / (size * PT * LINE_HEIGHT))
    result = { size, lines, perPage }
    if (lines.length <= perPage) break
  }
  const pages = []
  for (let i = 0; i < result.lines.length; i += result.perPage) {
    pages.push(result.lines.slice(i, i + result.perPage))
  }
  return { size: result.size, pages }
}

function drawPage(ctx, template, { nome, data, lines, size, pageNumber, pageCount }) {
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, PAGE_W, PAGE_H)
  ctx.drawImage(template, 0, 0, PAGE_W, PAGE_H)
  ctx.fillStyle = COLOR
  ctx.textBaseline = "alphabetic"

  const nomeWidth = NOME.width * PAGE_W
  let nomeSize = 14
  setFont(ctx, nomeSize, "bold")
  while (nomeSize > 9 && ctx.measureText(nome).width > nomeWidth) {
    nomeSize -= 0.5
    setFont(ctx, nomeSize, "bold")
  }
  ctx.fillText(nome, NOME.x * PAGE_W, NOME.baseline * PAGE_H, nomeWidth)

  setFont(ctx, size)
  const lineHeight = size * PT * LINE_HEIGHT
  lines.forEach((line, i) => {
    ctx.fillText(line, DESC.x * PAGE_W, DESC.top * PAGE_H + size * PT + i * lineHeight)
  })

  setFont(ctx, 14, "bold")
  ctx.fillText(data, DATA.x * PAGE_W, DATA.baseline * PAGE_H)

  if (pageCount > 1) {
    setFont(ctx, 10)
    ctx.textAlign = "right"
    ctx.fillText(
      `Página ${pageNumber} de ${pageCount}`,
      (DESC.x + DESC.width) * PAGE_W,
      DATA.baseline * PAGE_H
    )
    ctx.textAlign = "left"
  }
}

function dataUrlToBytes(dataUrl) {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/** Monta um PDF mínimo com uma imagem JPEG por página. */
function buildPdf(jpegs) {
  const encoder = new TextEncoder()
  const parts = []
  const offsets = []
  let length = 0

  const push = (chunk) => {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk
    parts.push(bytes)
    length += bytes.length
  }
  const object = (id, ...chunks) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    chunks.forEach(push)
    push("\nendobj\n")
  }

  // Objetos: 1 = catálogo, 2 = lista de páginas, depois 3 por página
  const pageId = (i) => 3 + i * 3
  push("%PDF-1.4\n")
  object(1, "<< /Type /Catalog /Pages 2 0 R >>")
  object(
    2,
    `<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`
  )
  jpegs.forEach((jpeg, i) => {
    const id = pageId(i)
    const content = `q ${A4_W_PT} 0 0 ${A4_H_PT} 0 0 cm /Im0 Do Q`
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT} ${A4_H_PT}] ` +
        `/Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`
    )
    object(id + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${PAGE_W} /Height ${PAGE_H} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      "\nendstream"
    )
  })

  const xref = length
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  offsets.slice(1).forEach((offset) => push(`${String(offset).padStart(10, "0")} 00000 n \n`))
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: "application/pdf" })
}

function buildFileName(nome, data) {
  const slug = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60)
  return `receita-${slug || "paciente"}-${data.replace(/\D/g, "-")}.pdf`
}

/** Retorna o arquivo PDF e as imagens das páginas (usadas na prévia e na impressão). */
export async function gerarReceituario({ nome, descricao, data }, templateUrl) {
  const template = await loadImage(templateUrl)
  const canvas = document.createElement("canvas")
  canvas.width = PAGE_W
  canvas.height = PAGE_H
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas indisponível.")

  const { size, pages } = layoutDescricao(ctx, descricao)
  const images = pages.map((lines, i) => {
    drawPage(ctx, template, {
      nome,
      data,
      lines,
      size,
      pageNumber: i + 1,
      pageCount: pages.length,
    })
    return canvas.toDataURL("image/jpeg", 0.92)
  })
  const pdf = buildPdf(images.map(dataUrlToBytes))
  const file = new File([pdf], buildFileName(nome, data), { type: "application/pdf" })
  return { file, images }
}
