import { test as base, expect } from '@playwright/test'

export const test = base.extend<{ signedIn: void }>({
  signedIn: [
    async ({ context }, use, info) => {
      const response = await context.request.post('/api/auth/register', {
        data: {
          name: 'Teste automático',
          email: `e2e-${Date.now()}-${info.testId.replace(/\W/g, '')}@example.com`,
          password: 'teste-seguro-123',
        },
      })
      expect(response.status()).toBe(201)
      await use()
    },
    { auto: true },
  ],
})
export { expect }
