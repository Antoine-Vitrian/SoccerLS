export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('soccerls-auth-required'))
    const error = await response
      .json()
      .catch(() => ({ detail: 'Não foi possível conectar ao servidor.' }))
    throw new Error(
      typeof error.detail === 'string' ? error.detail : 'Confira os dados informados.',
    )
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
export const post = <T>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) })
