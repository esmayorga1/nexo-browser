import { describe, expect, it } from 'vitest'
import { clampViewportBounds } from '@shared/validation'

describe('clampViewportBounds', () => {
  it('mantiene sin cambios unas dimensiones válidas dentro del contenedor', () => {
    const result = clampViewportBounds(
      { x: 248, y: 48, width: 1032, height: 672 },
      1280,
      720
    )

    expect(result).toEqual({ x: 248, y: 48, width: 1032, height: 672 })
  })

  it('redondea decimales a enteros y aplica suelo al tamaño del contenedor', () => {
    const result = clampViewportBounds(
      { x: 10.4, y: 20.6, width: 300.5, height: 400.2 },
      1000.9,
      800.7
    )

    expect(result).toEqual({ x: 10, y: 21, width: 301, height: 400 })
  })

  it('recorta ancho y alto cuando x + width o y + height superan el contenedor', () => {
    const result = clampViewportBounds(
      { x: 900, y: 500, width: 600, height: 400 },
      1280,
      720
    )

    expect(result).toEqual({ x: 900, y: 500, width: 380, height: 220 })
  })

  it('recorta a ancho y alto cero cuando x o y superan el tamaño del contenedor', () => {
    const result = clampViewportBounds(
      { x: 1500, y: 900, width: 500, height: 400 },
      1280,
      720
    )

    expect(result).toEqual({ x: 1280, y: 720, width: 0, height: 0 })
  })

  it('normaliza de forma segura valores negativos en bounds', () => {
    const result = clampViewportBounds(
      { x: -40, y: -20, width: -100, height: -50 },
      1280,
      720
    )

    expect(result).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })

  it('maneja de forma segura una ventana colapsada (0x0) o con dimensiones negativas', () => {
    expect(
      clampViewportBounds({ x: 100, y: 50, width: 800, height: 600 }, 0, 0)
    ).toEqual({ x: 0, y: 0, width: 0, height: 0 })

    expect(
      clampViewportBounds({ x: 100, y: 50, width: 800, height: 600 }, -200, -100)
    ).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })
})
