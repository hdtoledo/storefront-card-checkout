import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { Modal } from './Modal'

function renderModal(props: Partial<ComponentProps<typeof Modal>> = {}) {
  const onClose = jest.fn()
  const utils = render(
    <Modal title="Resumen" onClose={onClose} footer={<button type="button">Pie</button>} {...props}>
      <input aria-label="campo" />
      <button type="button">Acción</button>
    </Modal>,
  )
  return { onClose, ...utils }
}

describe('Modal', () => {
  it('expone role dialog con el título como nombre accesible', () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: 'Resumen' })).toHaveAttribute('aria-modal', 'true')
  })

  it('enfoca el primer campo (no el botón de cerrar) y bloquea el scroll del body', () => {
    renderModal()
    expect(screen.getByLabelText('campo')).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('en pantallas táctiles no enfoca un campo: enfoca el panel', () => {
    const original = window.matchMedia
    window.matchMedia = (query: string) => ({ ...original(query), matches: true })
    try {
      renderModal()
      expect(screen.getByRole('dialog')).toHaveFocus()
    } finally {
      window.matchMedia = original
    }
  })

  it('si no es descartable enfoca el primer campo y no muestra el botón cerrar', () => {
    renderModal({ dismissible: false })
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('campo')).toHaveFocus()
  })

  it('Esc cierra si es descartable', async () => {
    const { onClose } = renderModal()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Esc no cierra si dismissible=false', async () => {
    const { onClose } = renderModal({ dismissible: false })
    await userEvent.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('el botón Cerrar y el fondo cierran', async () => {
    const { onClose, container } = renderModal()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    const backdrop = container.querySelector('[aria-hidden="true"]') as HTMLElement
    await userEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('el fondo no cierra si dismissible=false', async () => {
    const { onClose, container } = renderModal({ dismissible: false })
    await userEvent.click(container.querySelector('[aria-hidden="true"]') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Tab desde el último elemento vuelve al primero', () => {
    renderModal()
    screen.getByRole('button', { name: 'Pie' }).focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
  })

  it('Shift+Tab desde el primero salta al último', () => {
    renderModal()
    screen.getByRole('button', { name: 'Cerrar' }).focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Pie' })).toHaveFocus()
  })

  it('Tab en un elemento intermedio no se intercepta y otras teclas se ignoran', () => {
    renderModal()
    screen.getByLabelText('campo').focus()
    const notPrevented = fireEvent.keyDown(document, { key: 'Tab' })
    expect(notPrevented).toBe(true)
    fireEvent.keyDown(document, { key: 'a' })
    expect(screen.getByLabelText('campo')).toHaveFocus()
  })

  it('restaura el foco y el overflow al desmontar', () => {
    document.body.style.overflow = 'auto'
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const { unmount } = renderModal()
    expect(trigger).not.toHaveFocus()
    unmount()
    expect(trigger).toHaveFocus()
    expect(document.body.style.overflow).toBe('auto')
    trigger.remove()
    document.body.style.overflow = ''
  })

  it('el foco vuelve al botón original tras dos modales consecutivos (el segundo se monta con el foco en body)', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()

    const first = renderModal()
    expect(trigger).not.toHaveFocus()
    first.unmount()

    trigger.blur()
    expect(document.activeElement).toBe(document.body)

    const second = renderModal()
    second.unmount()
    expect(trigger).toHaveFocus()
    trigger.remove()
  })

  it('usa la última versión de onClose sin reinstalar listeners', async () => {
    const first = jest.fn()
    const second = jest.fn()
    const { rerender } = render(
      <Modal title="T" onClose={first}>
        contenido
      </Modal>,
    )
    rerender(
      <Modal title="T" onClose={second}>
        contenido
      </Modal>,
    )
    await userEvent.keyboard('{Escape}')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('cambiar dismissible no mueve el foco y Esc usa el valor vigente', async () => {
    const onClose = jest.fn()
    const { rerender } = render(
      <Modal title="T" onClose={onClose}>
        <input aria-label="campo" />
      </Modal>,
    )
    expect(screen.getByLabelText('campo')).toHaveFocus()
    ;(screen.getByRole('dialog') as HTMLElement).focus()
    rerender(
      <Modal title="T" onClose={onClose} dismissible={false}>
        <input aria-label="campo" />
      </Modal>,
    )
    expect(screen.getByRole('dialog')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('sin elementos enfocables enfoca el panel y Tab no falla', () => {
    render(
      <Modal title="T" onClose={jest.fn()} dismissible={false}>
        solo texto
      </Modal>,
    )
    expect(screen.getByRole('dialog')).toHaveFocus()
    expect(() => fireEvent.keyDown(document, { key: 'Tab' })).not.toThrow()
  })
})
