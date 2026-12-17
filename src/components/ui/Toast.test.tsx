import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './Toast'
import { useToast, type ToastApi } from './useToast'

let api: ToastApi
function Capture() {
  api = useToast()
  return null
}

function renderApi() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>
  )
  return api
}

function Trigger({ kind, text }: { kind: 'success' | 'error'; text: string }) {
  const toast = useToast()
  return <button onClick={() => toast[kind](text)}>disparar</button>
}

function renderTrigger(kind: 'success' | 'error', text: string) {
  render(
    <ToastProvider>
      <Trigger kind={kind} text={text} />
    </ToastProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'disparar' }))
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('success toast disappears after 4000ms', () => {
    renderTrigger('success', 'ok')
    expect(screen.getByRole('status')).toHaveTextContent('ok')

    act(() => vi.advanceTimersByTime(3999))
    expect(screen.getByText('ok')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('ok')).not.toBeInTheDocument()
  })

  it('error toast stays until closed', () => {
    renderTrigger('error', 'falhou')
    expect(screen.getByRole('alert')).toHaveTextContent('falhou')

    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByText('falhou')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByText('falhou')).not.toBeInTheDocument()
  })

  it('success toast can carry a link', () => {
    const onFollow = vi.fn()
    function LinkTrigger() {
      const toast = useToast()
      return <button onClick={() => toast.success('Série adicionada', { label: 'Ver série', href: '/sonarr/7', onFollow })}>disparar</button>
    }
    render(
      <ToastProvider>
        <LinkTrigger />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'disparar' }))

    const link = within(screen.getByRole('status')).getByRole('link', { name: 'Ver série' })
    expect(link).toHaveAttribute('href', '/sonarr/7')
    fireEvent.click(link)
    expect(onFollow).toHaveBeenCalledWith('/sonarr/7')
  })

  it('success toast can be closed before it times out', () => {
    renderTrigger('success', 'ok')
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByText('ok')).not.toBeInTheDocument()
  })

  it('loading toast spins, stays, and turns into success in place', () => {
    const toast = renderApi()
    let id = 0
    act(() => { id = toast.loading('Importando 1 arquivo — Show') })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Importando 1 arquivo — Show')
    expect(status.querySelector('.animate-spin')).not.toBeNull()
    expect(within(status).getByRole('button', { name: 'Fechar' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByText('Importando 1 arquivo — Show')).toBeInTheDocument()

    act(() => toast.update(id, 'success', 'Importação concluída'))
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Importação concluída')
    expect(screen.getByRole('status').querySelector('.animate-spin')).toBeNull()
    act(() => vi.advanceTimersByTime(4000))
    expect(screen.queryByText('Importação concluída')).not.toBeInTheDocument()
  })

  it('loading toast turns into an error that stays', () => {
    const toast = renderApi()
    let id = 0
    act(() => { id = toast.loading('Importando') })
    act(() => toast.update(id, 'error', 'falhou'))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('falhou')
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('updating a closed toast shows the result as a new toast', () => {
    const toast = renderApi()
    let id = 0
    act(() => { id = toast.loading('Importando') })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByText('Importando')).not.toBeInTheDocument()

    act(() => toast.update(id, 'success', 'Importação concluída'))
    expect(screen.getByRole('status')).toHaveTextContent('Importação concluída')
  })

  it('close all appears with two or more toasts and clears them', () => {
    const toast = renderApi()
    act(() => toast.error('um'))
    expect(screen.queryByRole('button', { name: 'Fechar todos' })).not.toBeInTheDocument()
    act(() => { toast.loading('dois') })
    act(() => toast.success('três'))
    fireEvent.click(screen.getByRole('button', { name: 'Fechar todos' }))
    for (const text of ['um', 'dois', 'três']) expect(screen.queryByText(text)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fechar todos' })).not.toBeInTheDocument()
  })
})
