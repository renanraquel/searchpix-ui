import { useEffect, useRef, useState } from "react"
import { gerarReceituario } from "../utils/receituarioPdf"

const TEMPLATE_URL = "/receituario-template.jpg"

function formatDataHoje() {
  return new Date().toLocaleDateString("pt-BR")
}

function podeCompartilhar(file) {
  try {
    return Boolean(navigator.canShare?.({ files: [file] }))
  } catch {
    return false
  }
}

/** Celular/tablet: a impressão direta do navegador não é confiável; lá se usa o PDF. */
function isTouchDevice() {
  return window.matchMedia?.("(pointer: coarse)").matches ?? false
}

function baixarArquivo(file) {
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  // O celular pode demorar a ler o arquivo; liberar cedo demais cancela o download
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

function buildPrintHtml(images) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title></title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    html, body { margin: 0; padding: 0; }
    img { display: block; width: 210mm; height: 296.9mm; break-after: page; }
    img:last-child { break-after: auto; }
  </style>
</head>
<body>${images.map((src) => `<img src="${src}" alt="" />`).join("")}</body>
</html>`
}

export default function Receituario() {
  const [nomePaciente, setNomePaciente] = useState("")
  const [descricao, setDescricao] = useState("")
  const [receita, setReceita] = useState(null)
  const [gerando, setGerando] = useState(false)
  const [error, setError] = useState("")
  const previewRef = useRef(null)

  useEffect(() => {
    if (receita) previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [receita])

  function handleCancelar() {
    setNomePaciente("")
    setDescricao("")
    setReceita(null)
    setError("")
  }

  /** Alterar o texto descarta a receita gerada, para não salvar uma versão antiga. */
  function handleChange(setter) {
    return (e) => {
      setter(e.target.value)
      setReceita(null)
    }
  }

  async function handleGerar(e) {
    e.preventDefault()
    const nome = nomePaciente.trim()
    const texto = descricao.trim()
    setReceita(null)
    if (!nome) {
      setError("Informe o nome do paciente.")
      return
    }
    if (!texto) {
      setError("Informe a descrição da receita.")
      return
    }
    setError("")
    setGerando(true)
    try {
      setReceita(await gerarReceituario({ nome, descricao: texto, data: formatDataHoje() }, TEMPLATE_URL))
    } catch {
      setError("Não foi possível gerar a receita. Verifique a internet e tente novamente.")
    } finally {
      setGerando(false)
    }
  }

  async function handleCompartilhar() {
    setError("")
    try {
      await navigator.share({ files: [receita.file] })
    } catch (err) {
      if (err?.name !== "AbortError") {
        setError("Não foi possível compartilhar. Use o botão Salvar PDF.")
      }
    }
  }

  function handleImprimir() {
    setError("")
    document.getElementById("receituario-print-frame")?.remove()

    const iframe = document.createElement("iframe")
    iframe.id = "receituario-print-frame"
    iframe.title = "Impressão receituário"
    iframe.setAttribute("aria-hidden", "true")
    Object.assign(iframe.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: "210mm",
      height: "297mm",
      border: "0",
    })
    iframe.onload = () => {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    }
    iframe.srcdoc = buildPrintHtml(receita.images)
    document.body.appendChild(iframe)
  }

  return (
    <div className="receituario-page">
      <div className="page-header">
        <h3 className="page-title">Receituário</h3>
      </div>

      {error && (
        <div className="cp-alert cp-alert-danger" role="alert">
          {error}
        </div>
      )}

      <div className="card mb-4">
        <div className="card-body">
          <form onSubmit={handleGerar}>
            <fieldset disabled={gerando}>
              <div className="form-group">
                <label htmlFor="receituario-nome">NOME DO PACIENTE:</label>
                <input
                  id="receituario-nome"
                  type="text"
                  className="form-control"
                  value={nomePaciente}
                  onChange={handleChange(setNomePaciente)}
                  autoComplete="off"
                  autoCapitalize="words"
                />
              </div>
              <div className="form-group">
                <label htmlFor="receituario-descricao">DESCRIÇÃO:</label>
                <textarea
                  id="receituario-descricao"
                  className="form-control"
                  rows={14}
                  value={descricao}
                  onChange={handleChange(setDescricao)}
                />
              </div>
              <div className="receituario-actions">
                <button type="submit" className="btn btn-primary">
                  {gerando ? "Gerando..." : "Gerar"}
                </button>
                <button type="button" className="btn btn-light" onClick={handleCancelar}>
                  Cancelar
                </button>
              </div>
            </fieldset>
          </form>
        </div>
      </div>

      {receita && (
        <div className="card receituario-preview-card" ref={previewRef}>
          <div className="card-body">
            <div className="receituario-actions mb-3">
              <button
                type="button"
                className="btn btn-success"
                onClick={() => baixarArquivo(receita.file)}
              >
                Salvar PDF
              </button>
              {podeCompartilhar(receita.file) && (
                <button type="button" className="btn btn-primary" onClick={handleCompartilhar}>
                  Compartilhar
                </button>
              )}
              {!isTouchDevice() && (
                <button type="button" className="btn btn-light" onClick={handleImprimir}>
                  Imprimir
                </button>
              )}
            </div>
            {receita.images.map((src, i) => (
              <img
                key={i}
                src={src}
                className="receituario-sheet"
                alt={`Pré-visualização da receita, página ${i + 1} de ${receita.images.length}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
