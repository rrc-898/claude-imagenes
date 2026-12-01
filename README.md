# imagenes

Mod de Claude Code que añade la herramienta `mostrar_imagen`: Claude pinta una
imagen local **dentro de la conversación**, justo debajo de la llamada, con el
protocolo gráfico de la terminal.

- Acepta PNG, JPG, WebP, GIF, SVG, BMP, TIFF, HEIC… (todo lo que lea ImageMagick).
  Lo que no es PNG, o pasa de 2048 px, se convierte a PNG con la orientación EXIF aplicada.
- Conserva la proporción, se ajusta al ancho de la ventana y no pasa de 40 filas.
- Argumentos: `ruta` (absoluta, relativa o con `~`), `columnas` (opcional, 80 por defecto)
  y `titulo` (pie opcional).
- Al modelo solo le llega una línea de texto, así que no gasta contexto en píxeles.

## Requisitos

- Una terminal con gráficos: **kitty** o **Ghostty** (o iTerm2 3.5+ en modo de pantalla completa).
  En otras se ve el texto `[imagen: ruta]`.
- `magick` (ImageMagick 7) en el `PATH`, y `realpath`.

## Instalación

En el prompt de una sesión de Claude Code en la terminal:

```
/plugin install imagenes --marketplace rrc-898/claude-imagenes
```

Responde `y` para añadir el marketplace y elige el ámbito (el de usuario, el primero,
lo carga en todas las sesiones).

Desde una shell:

```
claude plugin install imagenes --marketplace rrc-898/claude-imagenes
```

En la app de escritorio, donde `/plugin` no funciona: pulsa + junto al cuadro del prompt,
luego Plugins, Add marketplace con `rrc-898/claude-imagenes`, y después Add plugin.

## Uso

Pídele a Claude que te enseñe una imagen: «enséñame la captura de ~/Imágenes/Screenshots/…»,
«muéstrame el render». Llamará a `mostrar_imagen` y la verás bajo la llamada.

## Licencia

MIT
