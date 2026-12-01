import type { Register } from 'claude-code'

// Herramienta que Claude llama para enseñar una imagen local en la conversación.
// La imagen la pinta la terminal (protocolo gráfico de kitty / Ghostty) bajo la
// fila de la llamada; al modelo solo le llega un texto corto.

const TOOL = 'mcp__imagenes__mostrar_imagen'
const MAX_LADO = 2048 // px: lo que pase de aquí se reduce antes de pintarlo
const MAX_FILAS = 40 // alto máximo en filas de terminal
const ASPECTO_CELDA = 0.5 // ancho/alto de una celda de terminal (aprox.)

type Mostrada = {
  ruta: string
  png: string
  ancho: number
  alto: number
  columnas?: number
  titulo?: string
}

const esMostrada = (v: unknown): v is Mostrada => {
  const o = typeof v === 'string' ? tryParse(v) : v
  return (
    typeof o === 'object' &&
    o !== null &&
    typeof (o as Mostrada).png === 'string' &&
    typeof (o as Mostrada).ancho === 'number' &&
    typeof (o as Mostrada).alto === 'number'
  )
}

const tryParse = (s: string): unknown => {
  try {
    return JSON.parse(s)
  } catch {
    return undefined
  }
}

const aMostrada = (v: unknown): Mostrada | undefined => {
  const o = typeof v === 'string' ? tryParse(v) : v
  return esMostrada(o) ? o : undefined
}

// Columnas × filas para la caja de celdas, conservando la proporción.
const tamano = (m: Mostrada, anchoVista: number) => {
  let cols = Math.min(m.columnas ?? 80, Math.max(10, anchoVista - 6), 255)
  let filas = Math.round(((cols * m.alto) / m.ancho) * ASPECTO_CELDA)
  if (filas > MAX_FILAS) {
    cols = Math.max(1, Math.round((MAX_FILAS * m.ancho) / m.alto / ASPECTO_CELDA))
    filas = MAX_FILAS
  }
  return { cols: Math.max(1, Math.min(255, cols)), filas: Math.max(1, Math.min(255, filas)) }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'mostrar_imagen',
      title: 'Mostrar imagen',
      description:
        'Muestra una imagen local (PNG, JPG, WebP, GIF, SVG, BMP, TIFF, HEIC...) dentro de la ' +
        'conversación, pintada por la terminal bajo esta llamada. Úsala cuando el usuario quiera ' +
        'ver una imagen, captura, render o gráfico, o cuando enseñar el resultado visual ayude. ' +
        'Tú no recibes los píxeles: para mirarla tú, usa Read sobre el fichero.',
      inputSchema: {
        type: 'object',
        properties: {
          ruta: { type: 'string', description: 'Ruta del fichero (absoluta, relativa al directorio de trabajo o con ~).' },
          columnas: {
            type: 'integer',
            minimum: 10,
            maximum: 255,
            description: 'Ancho en columnas de terminal (por defecto 80, limitado al ancho de la ventana).',
          },
          titulo: { type: 'string', description: 'Pie opcional que se pinta bajo la imagen.' },
        },
        required: ['ruta'],
      },
      isDeferred: false,
      isReadOnly: true,
      isConcurrencySafe: true,
    })
    return next(e)
  })

  on('tool.run', { tool: TOOL }, async ($, e) => {
    // Los argumentos de la herramienta van planos en `e`, junto a tool y tool_use_id.
    const input = e as unknown as { ruta?: unknown; columnas?: unknown; titulo?: unknown }
    if (typeof input.ruta !== 'string' || input.ruta.trim() === '')
      return { deny: 'Falta `ruta`.' }

    const env = await $.process.hookEnv()
    const home = env.HOME ?? (await $.process.run(['sh', '-c', 'printf %s "$HOME"'])).stdout
    const crudo = input.ruta.trim().replace(/^~(?=\/|$)/, home)

    const real = await $.process.run(['realpath', '-e', '--', crudo])
    if (real.exitCode !== 0) return { deny: `No existe: ${input.ruta}` }
    const ruta = real.stdout.trim()

    const id = await $.process.run(['magick', 'identify', '-format', '%w %h %m\n', `${ruta}[0]`])
    const [w, h, fmt] = id.stdout.split('\n')[0]?.trim().split(' ') ?? []
    const ancho = Number(w)
    const alto = Number(h)
    if (id.exitCode !== 0 || !(ancho > 0) || !(alto > 0))
      return { deny: `No se pudo leer como imagen: ${ruta}\n${id.stderr.slice(0, 400)}` }

    // PNG pequeños se pintan tal cual; el resto se pasa a PNG (primer fotograma,
    // orientación EXIF aplicada, como mucho MAX_LADO px por lado).
    let png = ruta
    let pw = ancho
    let ph = alto
    if (fmt !== 'PNG' || ancho > MAX_LADO || alto > MAX_LADO) {
      const dir = env.CLAUDE_PLUGIN_DATA
      png = `${dir}/${e.tool_use_id}.png`
      const conv = await $.process.run(
        ['magick', `${ruta}[0]`, '-auto-orient', '-resize', `${MAX_LADO}x${MAX_LADO}>`, `PNG32:${png}`],
        { timeoutMs: 60_000 },
      )
      if (conv.exitCode !== 0) return { deny: `No se pudo convertir a PNG: ${conv.stderr.slice(0, 400)}` }
      const id2 = await $.process.run(['magick', 'identify', '-format', '%w %h', png])
      const [w2 = 0, h2 = 0] = id2.stdout.trim().split(' ').map(Number)
      if (w2 > 0 && h2 > 0) [pw, ph] = [w2, h2]
    }

    const mostrada: Mostrada = {
      ruta,
      png,
      ancho: pw,
      alto: ph,
      ...(typeof input.columnas === 'number' ? { columnas: input.columnas } : {}),
      ...(typeof input.titulo === 'string' && input.titulo !== '' ? { titulo: input.titulo } : {}),
    }
    return {
      // El resultado de una herramienta de mod tiene que ser texto: va como JSON.
      result: JSON.stringify(mostrada),
      content: [
        { type: 'text', text: `Imagen mostrada al usuario: ${ruta} (${ancho}×${alto}, ${fmt}).` },
      ],
    }
  }).catch(() => ({
    deny: 'mostrar_imagen falló (¿está instalado ImageMagick, `magick`, en el PATH?).',
  }))

  // La fila de la llamada, con la imagen debajo.
  on('ui.render', { component: 'ToolUse', props: { tool: TOOL } }, async ($, e, next) => {
    const fila = await next(e)
    const m = aMostrada(e.props.output)
    if (e.surface !== 'terminal' || e.props.isErrored || !m) return fila

    const { Box, Text, Image } = $.ui.resolve(e)
    const { cols, filas } = tamano(m, e.viewport?.columns ?? 100)
    return (
      <Box flexDirection="column">
        {fila}
        <Box paddingLeft={2} flexDirection="column">
          <Image source={{ file: m.png, format: 'png' }} columns={cols} rows={filas} alt={`[imagen: ${m.ruta}]`} />
          {m.titulo && <Text dimColor>{m.titulo}</Text>}
        </Box>
      </Box>
    )
  })

  // El bloque de resultado sería el JSON de arriba: se cambia por una línea.
  on('ui.render', { component: 'ToolResult', props: { tool: TOOL } }, async ($, e, next) => {
    const m = aMostrada(e.props.output)
    if (!m) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>{m.ruta}</Text>
  })
}
